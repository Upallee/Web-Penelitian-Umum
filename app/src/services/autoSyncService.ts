import { db, getAppSettings, updateAppSettings } from '../db/dexieDb';
import { SYSTEM_CONFIG } from './appConfig';
import {
  EMPTY_BACKUP_PROTECTED_ERROR,
  getCachedGoogleToken,
  uploadBackupToGoogleDrive,
} from './googleDriveBackup';
import { syncCollabRoom } from './serverApi';

const QUEUE_KEY = 'agronote_auto_sync_queue_v1';

export type AutoSyncStatus = 'idle' | 'syncing' | 'queued' | 'synced';

export interface AutoSyncSnapshot {
  status: AutoSyncStatus;
  pendingCollabCount: number;
  pendingDrive: boolean;
  needsDriveReauth: boolean;
  lastSyncedAt: string | null;
}

interface PersistedQueue {
  collabProjectIds: string[];
  driveBackupPending: boolean;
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
        lastSyncedAt: parsed.lastSyncedAt || null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { collabProjectIds: [], driveBackupPending: false, lastSyncedAt: null };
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
    const hasPending = q.collabProjectIds.length > 0 || q.driveBackupPending;
    let status: AutoSyncStatus = 'idle';
    if (this.isFlushing) status = 'syncing';
    else if (hasPending) status = 'queued';
    else if (q.lastSyncedAt) status = 'synced';

    return {
      status,
      pendingCollabCount: q.collabProjectIds.length,
      pendingDrive: q.driveBackupPending,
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
      if (q.collabProjectIds.length > 0 || q.driveBackupPending) {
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

  async queueChange(projectId: string, options?: { syncCollab?: boolean; syncDrive?: boolean }): Promise<void> {
    const q = readQueue();
    if (options?.syncCollab !== false && projectId && !q.collabProjectIds.includes(projectId)) {
      const proj = await db.projects.get(projectId);
      if (proj?.collabCode) {
        q.collabProjectIds.push(projectId);
      }
    }

    if (options?.syncDrive !== false) {
      const cfg = await getAppSettings();
      if (cfg.driveAutoBackup && cfg.localProfile?.authProvider === 'google') {
        q.driveBackupPending = true;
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

  async flushNow(): Promise<void> {
    if (this.isFlushing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emit();
      return;
    }

    const q = readQueue();
    if (q.collabProjectIds.length === 0 && !q.driveBackupPending) {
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

      // 2. Flush pending Google Drive Auto-Backup
      let remainingDrive = q.driveBackupPending;
      if (remainingDrive && cfg.driveAutoBackup) {
        const token = getCachedGoogleToken();
        if (token) {
          this.needsDriveReauth = false;
          try {
            const res = await uploadBackupToGoogleDrive(token);
            await updateAppSettings({ lastDriveBackupAt: res.timestamp });
            remainingDrive = false;
          } catch (err) {
            if (err instanceof Error && err.message === EMPTY_BACKUP_PROTECTED_ERROR) {
              remainingDrive = false;
            }
            // Otherwise keep queued to retry automatically
          }
        } else {
          // Token expired; don't interrupt user with popup, mark soft notice
          this.needsDriveReauth = true;
        }
      } else {
        remainingDrive = false;
      }

      const nextQueue: PersistedQueue = {
        collabProjectIds: remainingCollab,
        driveBackupPending: remainingDrive,
        lastSyncedAt:
          remainingCollab.length === 0 && !remainingDrive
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
