import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db } from '../db/dexieDb';
import type {
  ObservationEntry,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';

export interface AgroNoteBackupBundle {
  format: 'agronote-backup-v1';
  exportedAt: string;
  projects: ResearchProject[];
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
}

export async function buildBackupBundle(): Promise<AgroNoteBackupBundle> {
  const [projects, parameters, entries, plantStatuses] = await Promise.all([
    db.projects.toArray(),
    db.parameters.toArray(),
    db.entries.toArray(),
    db.plantStatuses.toArray(),
  ]);

  return {
    format: 'agronote-backup-v1',
    exportedAt: new Date().toISOString(),
    projects,
    parameters,
    entries,
    plantStatuses,
  };
}

export async function restoreBackupBundle(
  bundle: AgroNoteBackupBundle,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ projects: number; parameters: number; entries: number }> {
  if (!bundle || bundle.format !== 'agronote-backup-v1') {
    throw new Error('Format file backup tidak valid.');
  }

  await db.transaction('rw', db.projects, db.parameters, db.entries, db.plantStatuses, async () => {
    if (mode === 'replace') {
      await Promise.all([
        db.projects.clear(),
        db.parameters.clear(),
        db.entries.clear(),
        db.plantStatuses.clear(),
      ]);
    }
    if (bundle.projects?.length) await db.projects.bulkPut(bundle.projects);
    if (bundle.parameters?.length) await db.parameters.bulkPut(bundle.parameters);
    if (bundle.entries?.length) await db.entries.bulkPut(bundle.entries);
    if (bundle.plantStatuses?.length) await db.plantStatuses.bulkPut(bundle.plantStatuses);
  });

  return {
    projects: bundle.projects?.length || 0,
    parameters: bundle.parameters?.length || 0,
    entries: bundle.entries?.length || 0,
  };
}

export async function exportLocalBackupFile(): Promise<void> {
  const bundle = await buildBackupBundle();
  const json = JSON.stringify(bundle, null, 2);
  const filename = `AgroNote_Backup_${new Date().toISOString().slice(0, 10)}.json`;

  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: filename,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'Backup Data AgroNote',
      text: 'File backup seluruh proyek & pengamatan AgroNote',
      url: result.uri,
    });
    return;
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ────────────────────────────────────────────────────────────
// Google Drive OAuth Backup (Client-side, user's own Drive)
// ────────────────────────────────────────────────────────────
interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (resp: GoogleTokenResponse) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

export function requestGoogleDriveToken(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!clientId.trim()) {
      reject(new Error('Google OAuth Client ID belum diisi di Pengaturan.'));
      return;
    }
    const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
    if (!initTokenClient) {
      reject(new Error('Google Identity Services belum termuat (cek koneksi internet).'));
      return;
    }
    const client = initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Gagal mendapatkan izin Google Drive.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<{
  name: string;
  email: string;
}> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { name: 'Pengguna Google', email: '' };
  }
  const data = (await res.json()) as { name?: string; email?: string };
  return {
    name: data.name || data.email || 'Pengguna Google',
    email: data.email || '',
  };
}

export async function signInWithGoogleAndCollectSave(clientId: string): Promise<{
  accessToken: string;
  profile: { name: string; email: string };
  restored: { found: boolean; projects: number; parameters: number; entries: number };
}> {
  const accessToken = await requestGoogleDriveToken(clientId);
  const profile = await fetchGoogleUserProfile(accessToken);
  const existingId = await findExistingDriveBackupFile(accessToken);
  if (!existingId) {
    return {
      accessToken,
      profile,
      restored: { found: false, projects: 0, parameters: 0, entries: 0 },
    };
  }
  const bundle = await downloadBackupFromGoogleDrive(accessToken);
  const stats = await restoreBackupBundle(bundle, 'merge');
  return {
    accessToken,
    profile,
    restored: { found: true, ...stats },
  };
}

const DRIVE_BACKUP_FILENAME = 'AgroNote_AutoBackup.json';

async function findExistingDriveBackupFile(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${DRIVE_BACKUP_FILENAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error('Gagal mencari file backup di Google Drive.');
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id || null;
}

export async function uploadBackupToGoogleDrive(accessToken: string): Promise<{ fileId: string; timestamp: string }> {
  const bundle = await buildBackupBundle();
  const content = JSON.stringify(bundle);
  const existingId = await findExistingDriveBackupFile(accessToken);

  const boundary = 'agronote_drive_boundary_771';
  const metadata = JSON.stringify({
    name: DRIVE_BACKUP_FILENAME,
    mimeType: 'application/json',
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

  const res = await fetch(uploadUrl, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload Google Drive gagal: ${errText}`);
  }
  const saved = (await res.json()) as { id: string };
  return { fileId: saved.id, timestamp: bundle.exportedAt };
}

export async function downloadBackupFromGoogleDrive(accessToken: string): Promise<AgroNoteBackupBundle> {
  const existingId = await findExistingDriveBackupFile(accessToken);
  if (!existingId) {
    throw new Error('Belum ada file AgroNote_AutoBackup.json di Google Drive Anda.');
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${existingId}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error('Gagal mengunduh backup dari Google Drive.');
  }
  return (await res.json()) as AgroNoteBackupBundle;
}
