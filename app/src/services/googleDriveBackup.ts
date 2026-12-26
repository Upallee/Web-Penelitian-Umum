import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db } from '../db/dexieDb';
import { SYSTEM_CONFIG } from './appConfig';
import { buildProjectExcelBytes } from './rekapEngine';
import { dataUrlToBlob } from '../utils/photoUtils';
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
// Google Drive OAuth Backup (Redirect Flow + Android Chrome Tab Bridge)
// Menghindari bug popup /gsi/transform blank putih di Mobile PWA & WebView
// ────────────────────────────────────────────────────────────
const TOKEN_CACHE_KEY = 'agronote_google_token_cache';
const REFRESH_SESSION_KEY = 'agronote_google_refresh_session';
const PENDING_ACTION_KEY = 'agronote_google_pending_action';
const OAUTH_STATE_KEY = 'agronote_google_oauth_state';
const OAUTH_SCOPES =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

export type GooglePendingAction = 'login' | 'backup' | 'restore';

export const OAUTH_REDIRECT_STARTED = 'OAUTH_REDIRECT_STARTED';

function resolveServerBase(serverUrl?: string): string {
  return (serverUrl || SYSTEM_CONFIG.serverUrl || '').trim().replace(/\/+$/, '');
}

function saveCachedToken(token: string, expiresInSec = 3500): void {
  try {
    const expiresAt = Date.now() + expiresInSec * 1000;
    const payload = JSON.stringify({ token, expiresAt });
    sessionStorage.setItem(TOKEN_CACHE_KEY, payload);
    localStorage.setItem(TOKEN_CACHE_KEY, payload);
  } catch {
    // ignore storage errors
  }
}

export function saveRefreshSessionToken(refreshSessionToken?: string | null): void {
  try {
    if (!refreshSessionToken) return;
    localStorage.setItem(REFRESH_SESSION_KEY, refreshSessionToken);
  } catch {
    // ignore
  }
}

export function getRefreshSessionToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_SESSION_KEY);
  } catch {
    return null;
  }
}

export function getCachedGoogleToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_CACHE_KEY) || sessionStorage.getItem(TOKEN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number };
    if (parsed.token && parsed.expiresAt && parsed.expiresAt > Date.now() + 60_000) {
      return parsed.token;
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearCachedGoogleToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_CACHE_KEY);
    localStorage.removeItem(TOKEN_CACHE_KEY);
    localStorage.removeItem(REFRESH_SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function exchangeGoogleAuthCode(
  code: string,
  serverUrl?: string
): Promise<{
  accessToken: string;
  expiresIn: number;
  refreshSessionToken?: string;
  profile: { name: string; email: string };
}> {
  const base = resolveServerBase(serverUrl);
  if (!base) {
    throw new Error('URL Server (VITE_SERVER_URL) belum dikonfigurasi untuk menukar kode Google OAuth.');
  }
  const redirectUri = resolveRedirectUri(serverUrl);
  const res = await fetch(`${base}/api/google/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, redirectUri }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    accessToken?: string;
    expiresIn?: number;
    refreshSessionToken?: string;
    profile?: { name: string; email: string };
    error?: string;
  };
  if (!res.ok || !data.accessToken) {
    throw new Error(data.error || 'Gagal menukar kode OAuth Google di server.');
  }
  saveCachedToken(data.accessToken, data.expiresIn || 3500);
  if (data.refreshSessionToken) {
    saveRefreshSessionToken(data.refreshSessionToken);
  }
  return {
    accessToken: data.accessToken,
    expiresIn: data.expiresIn || 3500,
    refreshSessionToken: data.refreshSessionToken,
    profile: data.profile || { name: 'Pengguna Google', email: '' },
  };
}

export async function getValidGoogleAccessToken(serverUrl?: string): Promise<string | null> {
  const cached = getCachedGoogleToken();
  if (cached) return cached;

  const refreshSessionToken = getRefreshSessionToken();
  const base = resolveServerBase(serverUrl);
  if (!refreshSessionToken || !base) return null;

  try {
    const res = await fetch(`${base}/api/google/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshSessionToken }),
    });
    if (!res.ok) {
      if (res.status === 401) {
        localStorage.removeItem(REFRESH_SESSION_KEY);
      }
      return null;
    }
    const data = (await res.json()) as { accessToken?: string; expiresIn?: number };
    if (data.accessToken) {
      saveCachedToken(data.accessToken, data.expiresIn || 3500);
      return data.accessToken;
    }
  } catch {
    // offline or transient error
  }
  return null;
}

function resolveRedirectUri(serverUrl?: string): string {
  if (!Capacitor.isNativePlatform()) {
    return `${window.location.origin}/oauth-bridge.html`;
  }
  const base = (SYSTEM_CONFIG.webAppUrl || serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) {
    throw new Error('URL Web App (VITE_WEB_APP_URL) belum dikonfigurasi untuk login Google di Android.');
  }
  return `${base}/oauth-bridge.html`;
}

function generateOAuthState(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const state = `${prefix}:${rand}`;
  try {
    const payload = JSON.stringify({ state, expiresAt: Date.now() + 10 * 60_000 });
    sessionStorage.setItem(OAUTH_STATE_KEY, payload);
    localStorage.setItem(OAUTH_STATE_KEY, payload);
  } catch {
    // ignore
  }
  return state;
}

function consumeAndValidateOAuthState(returnedState: string | null): boolean {
  let expectedState: string | null = null;
  let expiresAt = 0;
  try {
    const raw = sessionStorage.getItem(OAUTH_STATE_KEY) || localStorage.getItem(OAUTH_STATE_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    localStorage.removeItem(OAUTH_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: string; expiresAt?: number };
      expectedState = parsed.state || null;
      expiresAt = parsed.expiresAt || 0;
    }
  } catch {
    // ignore
  }
  if (!expectedState) return true; // no stored state (e.g. storage cleared), do not false-fail
  if (expiresAt && Date.now() > expiresAt) return false;
  return returnedState === expectedState;
}

function buildGoogleAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    scope: OAUTH_SCOPES,
    include_granted_scopes: 'true',
    prompt: 'select_account consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function requestGoogleDriveToken(
  clientId: string,
  options?: { pendingAction?: GooglePendingAction; serverUrl?: string; forceFresh?: boolean }
): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('Google OAuth Client ID belum dikonfigurasi.');
  }

  if (!options?.forceFresh) {
    const valid = await getValidGoogleAccessToken(options?.serverUrl);
    if (valid) return valid;
  }

  const redirectUri = resolveRedirectUri(options?.serverUrl);
  const isNative = Capacitor.isNativePlatform();
  const state = generateOAuthState(isNative ? 'android_app' : 'web_app');
  const authUrl = buildGoogleAuthUrl(clientId, redirectUri, state);

  if (!isNative) {
    try {
      sessionStorage.setItem(PENDING_ACTION_KEY, options?.pendingAction || 'login');
    } catch {
      // ignore
    }
    window.location.assign(authUrl);
    throw new Error(OAUTH_REDIRECT_STARTED);
  }

  // Native Android: Chrome Custom Tab -> Netlify/Server oauth-bridge.html -> id.agronote.app://oauth
  return new Promise((resolve, reject) => {
    let settled = false;
    let handleRef: { remove: () => Promise<void> } | null = null;
    let browserClosedRef: { remove: () => Promise<void> } | null = null;

    const cleanup = () => {
      void handleRef?.remove();
      void browserClosedRef?.remove();
    };

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Login Google timeout. Silakan coba lagi.'));
      }
    }, 180_000);

    CapApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !url.startsWith('id.agronote.app://oauth')) return;
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      try {
        await Browser.close();
      } catch {
        // ignore if already closed
      }
      const queryPart = url.includes('?') ? url.split('?')[1].split('#')[0] : '';
      const hashPart = url.includes('#') ? url.split('#')[1] : '';
      const queryParams = new URLSearchParams(queryPart);
      const hashParams = new URLSearchParams(hashPart);

      const err = queryParams.get('error') || hashParams.get('error');
      const code = queryParams.get('code');
      const returnedState = queryParams.get('state') || hashParams.get('state');
      const token = hashParams.get('access_token') || queryParams.get('access_token');
      const expiresIn = Number(hashParams.get('expires_in') || queryParams.get('expires_in') || '3500');

      if (!consumeAndValidateOAuthState(returnedState)) {
        reject(new Error('Validasi keamanan OAuth (state) gagal. Silakan ulangi login Google.'));
        return;
      }

      if (err) {
        reject(new Error(err || 'Izin Google ditolak atau gagal.'));
        return;
      }
      if (code) {
        try {
          const exchanged = await exchangeGoogleAuthCode(code, options?.serverUrl);
          resolve(exchanged.accessToken);
        } catch (exchangeErr) {
          reject(exchangeErr);
        }
        return;
      }
      if (!token) {
        reject(new Error('Izin Google ditolak atau gagal.'));
        return;
      }
      saveCachedToken(token, expiresIn);
      resolve(token);
    }).then((h) => {
      handleRef = h;
    });

    Browser.addListener('browserFinished', () => {
      setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          cleanup();
          reject(new Error('Login Google dibatalkan.'));
        }
      }, 1000);
    }).then((h) => {
      browserClosedRef = h;
    });

    void Browser.open({ url: authUrl });
  });
}

export function consumeGoogleOAuthRedirectFromUrl(): {
  accessToken: string | null;
  code: string | null;
  error: string | null;
  pendingAction: GooglePendingAction;
} {
  if (typeof window === 'undefined') {
    return { accessToken: null, code: null, error: null, pendingAction: 'login' };
  }
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  const hasSearchAuth = search.includes('code=') || search.includes('error=');
  const hasHashAuth = hash.includes('access_token=') || hash.includes('error=');
  if (!hasSearchAuth && !hasHashAuth) {
    return { accessToken: null, code: null, error: null, pendingAction: 'login' };
  }

  const searchParams = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
  const code = searchParams.get('code');
  const returnedState = searchParams.get('state') || hashParams.get('state');
  const accessToken = hashParams.get('access_token') || searchParams.get('access_token');
  const error = searchParams.get('error') || hashParams.get('error');
  const expiresIn = Number(hashParams.get('expires_in') || '3500');

  let pendingAction: GooglePendingAction = 'login';
  try {
    const savedAction = sessionStorage.getItem(PENDING_ACTION_KEY) as GooglePendingAction | null;
    if (savedAction) pendingAction = savedAction;
    sessionStorage.removeItem(PENDING_ACTION_KEY);
  } catch {
    // ignore
  }

  // Clean auth params from address bar immediately
  ['code', 'state', 'scope', 'authuser', 'prompt', 'error'].forEach((k) => searchParams.delete(k));
  const cleanSearch = searchParams.toString();
  const nextUrl = window.location.pathname + (cleanSearch ? `?${cleanSearch}` : '');
  window.history.replaceState({}, document.title, nextUrl);

  if (!consumeAndValidateOAuthState(returnedState)) {
    return {
      accessToken: null,
      code: null,
      error: 'Validasi keamanan OAuth (state) gagal. Silakan ulangi login Google.',
      pendingAction,
    };
  }

  if (accessToken) {
    saveCachedToken(accessToken, expiresIn);
  }

  return { accessToken, code, error, pendingAction };
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<{
  name: string;
  email: string;
  avatarUrl?: string;
}> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { name: 'Pengguna Google', email: '' };
  }
  const data = (await res.json()) as { name?: string; email?: string; picture?: string };
  return {
    name: data.name || data.email || 'Pengguna Google',
    email: data.email || '',
    avatarUrl: data.picture || undefined,
  };
}

export async function completeGoogleLoginWithToken(accessToken: string): Promise<{
  accessToken: string;
  profile: { name: string; email: string; avatarUrl?: string };
  restored: { found: boolean; projects: number; parameters: number; entries: number };
}> {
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

export async function signInWithGoogleAndCollectSave(
  clientId: string,
  serverUrl?: string
): Promise<{
  accessToken: string;
  profile: { name: string; email: string; avatarUrl?: string };
  restored: { found: boolean; projects: number; parameters: number; entries: number };
}> {
  const accessToken = await requestGoogleDriveToken(clientId, {
    pendingAction: 'login',
    serverUrl,
    forceFresh: true,
  });
  return completeGoogleLoginWithToken(accessToken);
}

const DRIVE_ROOT_FOLDER = 'AgroNote';
const DRIVE_SYSTEM_FOLDER = '_Backup_Sistem';
const DRIVE_DOCS_FOLDER = 'Dokumentasi';
const DRIVE_BACKUP_FILENAME = 'AgroNote_AutoBackup.json';

function sanitizeDriveName(name: string, fallback = 'Tanpa Nama'): string {
  const cleaned = (name || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function ensureDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const safeName = sanitizeDriveName(name);
  const parentClause = parentId ? ` and '${escapeDriveQuery(parentId)}' in parents` : ` and 'root' in parents`;
  const q = encodeURIComponent(
    `name='${escapeDriveQuery(safeName)}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parentClause}`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) {
    throw new Error(`Gagal memeriksa folder "${safeName}" di Google Drive.`);
  }
  const searchData = (await searchRes.json()) as { files?: { id: string }[] };
  if (searchData.files?.[0]?.id) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Gagal membuat folder "${safeName}" di Google Drive.`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function findFileInFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string | null> {
  const parentClause = parentId ? ` and '${escapeDriveQuery(parentId)}' in parents` : '';
  const q = encodeURIComponent(
    `name='${escapeDriveQuery(name)}' and mimeType!='application/vnd.google-apps.folder' and trashed=false${parentClause}`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error('Gagal mencari file di Google Drive.');
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id || null;
}

async function uploadMultipartToDrive(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    parentId?: string;
    existingId?: string | null;
    bodyBlob: Blob;
  }
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
  };
  if (!options.existingId && options.parentId) {
    metadata.parents = [options.parentId];
  }

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', options.bodyBlob);

  const uploadUrl = options.existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${options.existingId}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

  const res = await fetch(uploadUrl, {
    method: options.existingId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload Google Drive gagal: ${errText}`);
  }
  const saved = (await res.json()) as { id: string };
  return saved.id;
}

async function findExistingDriveBackupFile(accessToken: string): Promise<string | null> {
  try {
    const rootFolderId = await ensureDriveFolder(accessToken, DRIVE_ROOT_FOLDER);
    const systemFolderId = await ensureDriveFolder(accessToken, DRIVE_SYSTEM_FOLDER, rootFolderId);
    const inSystem = await findFileInFolder(accessToken, DRIVE_BACKUP_FILENAME, systemFolderId);
    if (inSystem) return inSystem;
  } catch {
    // fallback to global search
  }
  // Backward compatibility: check root / anywhere in Drive for older backups
  return findFileInFolder(accessToken, DRIVE_BACKUP_FILENAME);
}

export const EMPTY_BACKUP_PROTECTED_ERROR =
  'Data lokal masih kosong (0 proyek & 0 entri). Backup dibatalkan otomatis agar file backup Anda di Google Drive tidak tertimpa data kosong.';

export async function uploadBackupToGoogleDrive(
  accessToken: string,
  options?: { allowEmptyOverwrite?: boolean; includeExcel?: boolean }
): Promise<{ fileId: string; timestamp: string }> {
  const bundle = await buildBackupBundle();
  const content = JSON.stringify(bundle);

  const rootFolderId = await ensureDriveFolder(accessToken, DRIVE_ROOT_FOLDER);
  const systemFolderId = await ensureDriveFolder(accessToken, DRIVE_SYSTEM_FOLDER, rootFolderId);
  const existingInSystemId = await findFileInFolder(accessToken, DRIVE_BACKUP_FILENAME, systemFolderId);
  const anyExistingId = existingInSystemId || (await findFileInFolder(accessToken, DRIVE_BACKUP_FILENAME));

  const isLocalEmpty =
    bundle.projects.length === 0 &&
    bundle.parameters.length === 0 &&
    bundle.entries.length === 0 &&
    bundle.plantStatuses.length === 0;

  if (anyExistingId && isLocalEmpty && !options?.allowEmptyOverwrite) {
    throw new Error(EMPTY_BACKUP_PROTECTED_ERROR);
  }

  const fileId = await uploadMultipartToDrive(accessToken, {
    name: DRIVE_BACKUP_FILENAME,
    mimeType: 'application/json',
    parentId: systemFolderId,
    existingId: existingInSystemId,
    bodyBlob: new Blob([content], { type: 'application/json' }),
  });

  // Upload human-readable Excel per project into My Drive/AgroNote/[Nama Penelitian]/
  if (options?.includeExcel !== false && !isLocalEmpty) {
    for (const project of bundle.projects) {
      try {
        const projParams = bundle.parameters.filter((p) => p.projectId === project.id);
        const projEntries = bundle.entries.filter((e) => e.projectId === project.id);
        const { bytes, filename } = await buildProjectExcelBytes(
          project,
          projParams,
          projEntries,
          'skripsi'
        );
        const projFolderId = await ensureDriveFolder(accessToken, project.name, rootFolderId);
        const existingExcelId = await findFileInFolder(accessToken, filename, projFolderId);
        const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await uploadMultipartToDrive(accessToken, {
          name: filename,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          parentId: projFolderId,
          existingId: existingExcelId,
          bodyBlob: new Blob([arrayBuf], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
        });
      } catch {
        // Non-blocking: JSON backup already succeeded
      }
    }
  }

  return { fileId, timestamp: bundle.exportedAt };
}

export async function uploadEntryPhotoToDrive(
  accessToken: string,
  params: {
    projectTitle: string;
    parameterName: string;
    fileName: string;
    photoDataUrl: string;
  }
): Promise<{ fileId: string; fileName: string }> {
  const rootFolderId = await ensureDriveFolder(accessToken, DRIVE_ROOT_FOLDER);
  const projFolderId = await ensureDriveFolder(accessToken, params.projectTitle, rootFolderId);
  const docsFolderId = await ensureDriveFolder(accessToken, DRIVE_DOCS_FOLDER, projFolderId);
  const paramFolderId = await ensureDriveFolder(accessToken, params.parameterName, docsFolderId);

  const safeFileName = sanitizeDriveName(params.fileName, `Foto_${Date.now()}.jpg`);
  const existingId = await findFileInFolder(accessToken, safeFileName, paramFolderId);
  const blob = dataUrlToBlob(params.photoDataUrl);
  const fileId = await uploadMultipartToDrive(accessToken, {
    name: safeFileName,
    mimeType: blob.type || 'image/jpeg',
    parentId: paramFolderId,
    existingId,
    bodyBlob: blob,
  });
  return { fileId, fileName: safeFileName };
}

export async function downloadDriveFileBlobUrl(accessToken: string, fileId: string): Promise<string> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Gagal mengunduh foto resolusi penuh dari Google Drive.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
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
