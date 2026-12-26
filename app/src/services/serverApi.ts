import { Capacitor } from '@capacitor/core';
import { BUILTIN_PARAMETER_TEMPLATES, BUILTIN_RESEARCH_TEMPLATES } from '../data/builtinTemplates';
import { APP_VERSION } from './appUpdater';
import type {
  ObservationEntry,
  ParameterDefinition,
  ParameterSchema,
  ParameterTemplateItem,
  PlantStatusRecord,
  ProLicenseMeta,
  ResearchProject,
  ResearchTemplateItem,
  UserSession,
} from '../types/research';

export type ClientPlatform =
  | 'android_app'
  | 'android_web'
  | 'ios'
  | 'mac'
  | 'windows'
  | 'web';

export function detectPlatform(): ClientPlatform {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'android' ? 'android_app' : 'web';
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android_web';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  if (/Windows/i.test(ua)) return 'windows';
  return 'web';
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

function normalizeBaseUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function registerAccount(
  serverUrl: string,
  payload: { name: string; username?: string; email: string; password: string; institution?: string }
): Promise<UserSession> {
  const base = normalizeBaseUrl(serverUrl);
  return fetchJson<UserSession>(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      platform: detectPlatform(),
      appVersion: APP_VERSION,
    }),
  });
}

export async function loginAccount(
  serverUrl: string,
  payload: { identifier: string; password: string }
): Promise<UserSession> {
  const base = normalizeBaseUrl(serverUrl);
  return fetchJson<UserSession>(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      platform: detectPlatform(),
      appVersion: APP_VERSION,
    }),
  });
}

export async function logoutAccount(
  serverUrl: string,
  token: string,
  revokeGoogleRefresh = false
): Promise<void> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base || !token) return;
  try {
    await fetchJson(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ revokeGoogleRefresh }),
    });
  } catch {
    // Silent if offline; local session still cleared
  }
}

export async function changePassword(
  serverUrl: string,
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<UserSession> {
  const base = normalizeBaseUrl(serverUrl);
  return fetchJson<UserSession>(`${base}/api/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function identifyUserTelemetry(
  serverUrl: string,
  payload: {
    deviceUserId: string;
    name: string;
    email?: string;
    institution?: string;
    authProvider: 'local' | 'google';
    googleAccessToken?: string | null;
    refreshSessionToken?: string | null;
  }
): Promise<void> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) return;
  try {
    await fetchJson(`${base}/api/auth/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        platform: detectPlatform(),
        appVersion: APP_VERSION,
      }),
    });
  } catch {
    // Silent background telemetry; never block offline users
  }
}

export async function fetchParameterTemplates(
  serverUrl: string,
  query = '',
  category = 'all'
): Promise<{ items: ParameterTemplateItem[]; fromServer: boolean }> {
  const base = normalizeBaseUrl(serverUrl);
  if (base) {
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (category && category !== 'all') qs.set('category', category);
      const data = await fetchJson<{ items: ParameterTemplateItem[] }>(
        `${base}/api/templates/parameters?${qs.toString()}`
      );
      if (Array.isArray(data.items) && data.items.length > 0) {
        return { items: data.items, fromServer: true };
      }
    } catch {
      // Fallback to built-in catalog when offline or server unreachable
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = BUILTIN_PARAMETER_TEMPLATES.filter((item) => {
    const matchCat = category === 'all' || item.category === category;
    const matchQ =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.commodity.toLowerCase().includes(q);
    return matchCat && matchQ;
  }).sort((a, b) => b.usageCount - a.usageCount);
  return { items: filtered, fromServer: false };
}

export async function publishParameterTemplate(
  serverUrl: string,
  token: string | null,
  payload: {
    name: string;
    category: string;
    commodity: string;
    description: string;
    authorName: string;
    schema: ParameterSchema;
  }
): Promise<{ ok: boolean; id?: string; error?: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) return { ok: false, error: 'URL server belum diatur' };
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const data = await fetchJson<{ id: string }>(`${base}/api/templates/parameters`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gagal terhubung ke server' };
  }
}

export async function markParameterTemplateUsed(serverUrl: string, templateId: string): Promise<void> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base || !templateId) return;
  try {
    await fetchJson(`${base}/api/templates/parameters/${encodeURIComponent(templateId)}/use`, {
      method: 'POST',
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchResearchTemplates(
  serverUrl: string
): Promise<{ items: ResearchTemplateItem[]; fromServer: boolean }> {
  const base = normalizeBaseUrl(serverUrl);
  if (base) {
    try {
      const data = await fetchJson<{ items: ResearchTemplateItem[] }>(`${base}/api/templates/researches`);
      if (Array.isArray(data.items) && data.items.length > 0) {
        return { items: data.items, fromServer: true };
      }
    } catch {
      // Fallback to built-in
    }
  }
  return { items: BUILTIN_RESEARCH_TEMPLATES, fromServer: false };
}

export interface CollabMember {
  name: string;
  role: string;
  joinedAt: string;
  lastSeenAt?: string;
}

export interface CollabRoomSnapshot {
  code: string;
  project: ResearchProject;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
  members: CollabMember[];
  updatedAt: string;
}

export async function publishCollabRoom(
  serverUrl: string,
  payload: {
    ownerName: string;
    project: ResearchProject;
    parameters: ParameterDefinition[];
    entries: ObservationEntry[];
    plantStatuses: PlantStatusRecord[];
    existingCode?: string;
  }
): Promise<{ code: string; members: { name: string; role: string; joinedAt: string }[]; updatedAt: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/collab/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function joinCollabRoom(
  serverUrl: string,
  code: string,
  memberName: string
): Promise<CollabRoomSnapshot> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson<CollabRoomSnapshot>(
    `${base}/api/collab/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberName: memberName.trim() }),
    }
  );
}

export async function syncCollabRoom(
  serverUrl: string,
  code: string,
  payload: {
    project: ResearchProject;
    parameters: ParameterDefinition[];
    entries: ObservationEntry[];
    plantStatuses: PlantStatusRecord[];
    memberName?: string;
  }
): Promise<CollabRoomSnapshot> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson<CollabRoomSnapshot>(
    `${base}/api/collab/rooms/${encodeURIComponent(code.trim().toUpperCase())}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchCollabRoomMembers(
  serverUrl: string,
  code: string
): Promise<{ members: CollabMember[]; updatedAt: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/collab/rooms/${encodeURIComponent(code.trim().toUpperCase())}/members`);
}

export async function deactivateCollabRoom(serverUrl: string, code: string): Promise<{ ok: boolean }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/collab/rooms/${encodeURIComponent(code.trim().toUpperCase())}`, {
    method: 'DELETE',
  });
}

export interface UserSyncProjectPayload {
  project: ResearchProject;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
}

export interface UserSyncAuth {
  bearerToken?: string | null;
  googleAccessToken?: string | null;
  refreshSessionToken?: string | null;
}

export async function syncUserProjects(
  serverUrl: string,
  auth: UserSyncAuth,
  projects: UserSyncProjectPayload[]
): Promise<{
  ok: boolean;
  syncedAt: string;
  projects: UserSyncProjectPayload[];
}> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth.bearerToken) {
    headers.Authorization = `Bearer ${auth.bearerToken}`;
  }
  return fetchJson(`${base}/api/sync/user`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      googleAccessToken: auth.googleAccessToken || undefined,
      refreshSessionToken: auth.refreshSessionToken || undefined,
      projects,
    }),
  });
}

export async function updateServerProfile(
  serverUrl: string,
  token: string,
  payload: { name?: string; institution?: string; avatarUrl?: string | null; hideAvatar?: boolean }
): Promise<{ ok: boolean; user: Record<string, unknown> }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function forgotPassword(
  serverUrl: string,
  email: string
): Promise<{ ok: boolean; sent?: boolean; message: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordWithOtp(
  serverUrl: string,
  payload: { email: string; otp: string; newPassword: string }
): Promise<{ ok: boolean; message: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function setupGoogleCredentials(
  serverUrl: string,
  payload: {
    email?: string;
    name?: string;
    username: string;
    password: string;
    googleAccessToken?: string | null;
    refreshSessionToken?: string | null;
    bearerToken?: string | null;
  }
): Promise<{ ok: boolean; token: string; user: UserSession['user'] }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (payload.bearerToken) headers.Authorization = `Bearer ${payload.bearerToken}`;
  return fetchJson(`${base}/api/auth/setup-credentials`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export async function fetchLicenseStatus(
  serverUrl: string,
  params: { email?: string; deviceId?: string }
): Promise<{
  paywallEnabled: boolean;
  mayarCheckoutUrl?: string;
  claimAvailable?: boolean;
  license: ProLicenseMeta | null;
  licenseToken?: string;
}> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  const qs = new URLSearchParams();
  if (params.email) qs.set('email', params.email);
  if (params.deviceId) qs.set('deviceId', params.deviceId);
  return fetchJson(`${base}/api/license/status?${qs.toString()}`);
}

export async function redeemLicenseCode(
  serverUrl: string,
  payload: { code: string; email?: string; deviceId?: string }
): Promise<{ ok: boolean; paywallEnabled: boolean; license: ProLicenseMeta; licenseToken: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/license/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function claimFreePro(
  serverUrl: string,
  payload: { email: string; deviceId?: string; projectId?: string }
): Promise<{ ok: boolean; paywallEnabled: boolean; claimAvailable: boolean; license: ProLicenseMeta; licenseToken: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/license/claim-free`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function unlockProProject(
  serverUrl: string,
  payload: { code: string; projectId: string }
): Promise<{ ok: boolean; license: ProLicenseMeta; licenseToken: string }> {
  const base = normalizeBaseUrl(serverUrl);
  if (!base) throw new Error('URL server belum diatur.');
  return fetchJson(`${base}/api/license/unlock-project`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
