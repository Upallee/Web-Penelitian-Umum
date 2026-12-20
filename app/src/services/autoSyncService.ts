import { db, getAppSettings, updateAppSettings } from '../db/dexieDb';
import { createThumbnailDataUrl } from '../utils/photoUtils';
import { SYSTEM_CONFIG } from './appConfig';
import {
  EMPTY_BACKUP_PROTECTED_ERROR,
  getRefreshSessionToken,
  getValidGoogleAccessToken,
  uploadBackupToGoogleDrive,
  uploadEntryPhotoToDrive,
} from './googleDriveBackup';
import {
  syncCollabRoom,
  syncUserProjects,
  type UserSyncAuth,
  type UserSyncProjectPayload,
} from './serverApi';

const QUEUE_KEY = 'agronote_auto_sync_queue_v1';

export type AutoSyncStatus = 'idle' | 'syncing' | 'queued' | 'synced';

export interface AutoSyncSnapshot {
  status: AutoSyncStatus;
  pendingCollabCount: number;
  pendingDrive: boolean;
  pendingUserSync?: boolean;
  needsDriveReauth: boolean;
  lastSyncedAt: string | null;
}

interface PersistedQueue {
  collabProjectIds: string[];
  driveBackupPending: boolean;
  userSyncPending?: boolean;
  lastSyncedAt: string | null;
}

function readQueue(): PersistedQueue {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedQueue>;
      return {
        collabProjectIds: Array.isArray(parsed.collabProjectIds) ? parsed.collabProjectIds : [],
        driveBackupPending: Boolean(parsed.driveBackupPending),
        userSyncPending: Boolean(parsed.userSyncPending),
        lastSyncedAt: parsed.lastSyncedAt || null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { collabProjectIds: [], driveBackupPending: false, userSyncPending: false, lastSyncedAt: null };
}

function writeQueue(q: PersistedQueue): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    // ignore storage errors
  }
}

class AutoSyncManager {
  private listeners = new Set<(snap: AutoSyncSnapshot) => void>();
  private onDataUpdatedCb: (() => Promise<void>) | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private isFlushing = false;
  private needsDriveReauth = false;
  private started = false;

  getSnapshot(): AutoSyncSnapshot {
    const q = readQueue();
    const hasPending = q.collabProjectIds.length > 0 || q.driveBackupPending || Boolean(q.userSyncPending);
    let status: AutoSyncStatus = 'idle';
    if (this.isFlushing) status = 'syncing';
    else if (hasPending) status = 'queued';
    else if (q.lastSyncedAt) status = 'synced';

    return {
      status,
      pendingCollabCount: q.collabProjectIds.length,
      pendingDrive: q.driveBackupPending,
      pendingUserSync: Boolean(q.userSyncPending),
      needsDriveReauth: this.needsDriveReauth,
      lastSyncedAt: q.lastSyncedAt,
    };
  }

  subscribe(fn: (snap: AutoSyncSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  clearDriveReauth(): void {
    this.needsDriveReauth = false;
    const q = readQueue();
    if (q.driveBackupPending) {
      writeQueue({ ...q, driveBackupPending: false, lastSyncedAt: new Date().toISOString() });
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  start(onDataUpdated: () => Promise<void>): () => void {
    this.onDataUpdatedCb = onDataUpdated;
    if (this.started) return () => {};
    this.started = true;

    const handleOnline = () => {
      void this.flushNow();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void this.flushNow();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    this.intervalTimer = setInterval(() => {
      const q = readQueue();
      if (q.collabProjectIds.length > 0 || q.driveBackupPending || q.userSyncPending) {
        void this.flushNow();
      }
    }, 30_000);

    // Initial flush if there were queued items from an earlier offline session,
    // delayed slightly so initial OAuth hash consumption runs first.
    setTimeout(() => {
      void this.flushNow();
    }, 800);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (this.intervalTimer) clearInterval(this.intervalTimer);
      this.started = false;
    };
  }

  async queueChange(
    projectId: string,
    options?: { syncCollab?: boolean; syncDrive?: boolean; syncUser?: boolean }
  ): Promise<void> {
    const q = readQueue();
    if (options?.syncCollab !== false && projectId && !q.collabProjectIds.includes(projectId)) {
      const proj = await db.projects.get(projectId);
      if (proj?.collabCode) {
        q.collabProjectIds.push(projectId);
      }
    }

    const cfg = await getAppSettings();
    if (options?.syncDrive !== false) {
      if (cfg.driveAutoBackup && cfg.localProfile?.authProvider === 'google') {
        q.driveBackupPending = true;
      }
    }

    if (options?.syncUser !== false) {
      if (cfg.session?.token || cfg.localProfile?.authProvider === 'google') {
        q.userSyncPending = true;
      }
    }

    writeQueue(q);
    this.emit();

    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      void this.flushNow();
    }, 1500);
  }

  async pullProjectIfCollab(projectId: string): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const project = await db.projects.get(projectId);
    if (!project?.collabCode) return;
    await this.queueChange(projectId, { syncCollab: true, syncDrive: false });
  }

  async syncAllUserProjects(
    serverUrlOverride?: string,
    authOverride?: UserSyncAuth
  ): Promise<{ syncedAt: string; mergedProjects: number } | null> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const cfg = await getAppSettings();
    const serverUrl = (serverUrlOverride || cfg.serverUrl || SYSTEM_CONFIG.serverUrl).trim();
    if (!serverUrl) return null;

    const bearerToken = authOverride?.bearerToken ?? cfg.session?.token ?? null;
    const googleAccessToken =
      authOverride?.googleAccessToken ?? (await getValidGoogleAccessToken(serverUrl));
    const refreshSessionToken = authOverride?.refreshSessionToken ?? getRefreshSessionToken();

    if (!bearerToken && !googleAccessToken && !refreshSessionToken) {
      return null;
    }

    const [projects, parameters, entries, plantStatuses] = await Promise.all([
      db.projects.toArray(),
      db.parameters.toArray(),
      db.entries.toArray(),
      db.plantStatuses.toArray(),
    ]);

    const payload: UserSyncProjectPayload[] = await Promise.all(
      projects.map(async (project) => {
        const projParams = parameters.filter((p) => p.projectId === project.id);
        const projEntries = await Promise.all(
          entries
            .filter((e) => e.projectId === project.id)
            .map(async (e) => {
              if (e.driveFileId) {
                return { ...e, photoDataUrl: undefined };
              }
              if (e.photoDataUrl) {
                const thumb = await createThumbnailDataUrl(e.photoDataUrl);
                return { ...e, photoDataUrl: thumb };
              }
              return e;
            })
        );
        const projStatuses = plantStatuses.filter((s) => s.projectId === project.id);
        return {
          project,
          parameters: projParams,
          entries: projEntries,
          plantStatuses: projStatuses,
        };
      })
    );

    const res = await syncUserProjects(
      serverUrl,
      { bearerToken, googleAccessToken, refreshSessionToken },
      payload
    );

    if (res.projects?.length) {
      await db.transaction('rw', db.projects, db.parameters, db.entries, db.plantStatuses, async () => {
        for (const sp of res.projects) {
          await db.projects.put(sp.project);
          if (sp.parameters?.length) await db.parameters.bulkPut(sp.parameters);
          if (sp.entries?.length) {
            const entriesToPut = await Promise.all(
              sp.entries.map(async (remoteEntry) => {
                if (!remoteEntry.photoDataUrl) {
                  const localExisting = await db.entries.get(remoteEntry.id);
                  if (localExisting?.photoDataUrl) {
                    return { ...remoteEntry, photoDataUrl: localExisting.photoDataUrl };
                  }
                }
                return remoteEntry;
              })
            );
            await db.entries.bulkPut(entriesToPut);
          }
          if (sp.plantStatuses?.length) await db.plantStatuses.bulkPut(sp.plantStatuses);
        }
      });
    }

    return { syncedAt: res.syncedAt, mergedProjects: res.projects?.length || 0 };
  }

  async flushNow(): Promise<void> {
    if (this.isFlushing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emit();
      return;
    }

    const q = readQueue();
    if (q.collabProjectIds.length === 0 && !q.driveBackupPending && !q.userSyncPending) {
      return;
    }

    this.isFlushing = true;
    this.emit();

    try {
      const cfg = await getAppSettings();
      const serverUrl = (cfg.serverUrl || SYSTEM_CONFIG.serverUrl).trim();
      let remoteMerged = false;

      // 1. Flush queued Team Collaboration projects
      const remainingCollab: string[] = [];
      for (const projId of q.collabProjectIds) {
        const project = await db.projects.get(projId);
        if (!project || !project.collabCode) continue;

        try {
          const [parameters, entries, plantStatuses] = await Promise.all([
            db.parameters.where('projectId').equals(projId).toArray(),
            db.entries.where('projectId').equals(projId).toArray(),
            db.plantStatuses.where('projectId').equals(projId).toArray(),
          ]);

          const snapshot = await syncCollabRoom(serverUrl, project.collabCode, {
            project,
            parameters,
            entries,
            plantStatuses,
          });

          await db.transaction('rw', db.projects, db.parameters, db.entries, db.plantStatuses, async () => {
            await db.projects.put({ ...snapshot.project, collabCode: snapshot.code });
            if (snapshot.parameters?.length) await db.parameters.bulkPut(snapshot.parameters);
            if (snapshot.entries?.length) await db.entries.bulkPut(snapshot.entries);
            if (snapshot.plantStatuses?.length) await db.plantStatuses.bulkPut(snapshot.plantStatuses);
          });
          remoteMerged = true;
        } catch {
          // Keep in queue for automatic retry when connection improves
          remainingCollab.push(projId);
        }
      }

      // 2. Upload pending full-size entry photos to Drive & Flush Google Drive Auto-Backup
      let remainingDrive = q.driveBackupPending;
      const isGoogleUser = cfg.localProfile?.authProvider === 'google';
      if (isGoogleUser && (remainingDrive || q.userSyncPending)) {
        const token = await getValidGoogleAccessToken(serverUrl);
        if (token) {
          this.needsDriveReauth = false;

          // 2a. Upload any local entry photos that don't have driveFileId yet
          try {
            const [allProjects, allParams, allEntries] = await Promise.all([
              db.projects.toArray(),
              db.parameters.toArray(),
              db.entries.toArray(),
            ]);
            const projectById = new Map(allProjects.map((p) => [p.id, p]));
            const paramById = new Map(allParams.map((p) => [p.id, p]));

            for (const entry of allEntries) {
              if (!entry.photoDataUrl || entry.driveFileId) continue;
              const proj = projectById.get(entry.projectId);
              const param = paramById.get(entry.parameterId);
              if (!proj || !param) continue;
              const plotLabel = `U${entry.replication}-${entry.treatmentCode}`;
              const slotPart = (entry.scheduleSlot || 'default').replace(/\s+/g, '');
              const datePart = (entry.dateObserved || new Date().toISOString().slice(0, 10)).slice(0, 10);
              const samplePart = entry.sampleIndex ? `S${entry.sampleIndex}_` : '';
              const fileName = `${plotLabel}_${samplePart}${slotPart}_${datePart}.jpg`;

              try {
                const uploaded = await uploadEntryPhotoToDrive(token, {
                  projectTitle: proj.name,
                  parameterName: param.name,
                  fileName,
                  photoDataUrl: entry.photoDataUrl,
                });
                await db.entries.update(entry.id, {
                  driveFileId: uploaded.fileId,
                  driveFileName: uploaded.fileName,
                });
                remoteMerged = true;
              } catch {
                // Retry on next flush
              }
            }
          } catch {
            // Non-blocking
          }

          // 2b. Upload structured Drive backup (JSON + Excel)
          if (remainingDrive && cfg.driveAutoBackup) {
            try {
              const res = await uploadBackupToGoogleDrive(token);
              await updateAppSettings({ lastDriveBackupAt: res.timestamp });
              remainingDrive = false;
            } catch (err) {
              if (err instanceof Error && err.message === EMPTY_BACKUP_PROTECTED_ERROR) {
                remainingDrive = false;
              }
            }
          } else {
            remainingDrive = false;
          }
        } else if (remainingDrive && cfg.driveAutoBackup) {
          this.needsDriveReauth = true;
        } else {
          remainingDrive = false;
        }
      } else {
        remainingDrive = false;
      }

      // 3. Flush per-account cloud sync (Turso 90-day bridge)
      let remainingUserSync = Boolean(q.userSyncPending);
      if (remainingUserSync && (cfg.session?.token || isGoogleUser)) {
        try {
          const syncRes = await this.syncAllUserProjects(serverUrl);
          if (syncRes) {
            remainingUserSync = false;
            remoteMerged = true;
          }
        } catch {
          // Keep queued for retry
        }
      } else {
        remainingUserSync = false;
      }

      const nextQueue: PersistedQueue = {
        collabProjectIds: remainingCollab,
        driveBackupPending: remainingDrive,
        userSyncPending: remainingUserSync,
        lastSyncedAt:
          remainingCollab.length === 0 && !remainingDrive && !remainingUserSync
            ? new Date().toISOString()
            : q.lastSyncedAt,
      };
      writeQueue(nextQueue);

      if (remoteMerged && this.onDataUpdatedCb) {
        await this.onDataUpdatedCb();
      }
    } finally {
      this.isFlushing = false;
      this.emit();
    }
  }
}

export const autoSyncService = new AutoSyncManager();
