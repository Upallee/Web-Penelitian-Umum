import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { SYSTEM_CONFIG } from './appConfig';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const APP_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export const DEFAULT_GITHUB_REPO = SYSTEM_CONFIG.githubRepo;

export interface ApkDownloadProgress {
  percent: number;
  receivedBytes: number;
  totalBytes: number;
}

interface ApkUpdaterPlugin {
  downloadApk(options: { url: string }): Promise<{ filePath: string; fileSize: number }>;
  installApk(options: { filePath?: string }): Promise<{ needsPermission?: boolean; launched?: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const ApkUpdater = registerPlugin<ApkUpdaterPlugin>('ApkUpdater');

export async function downloadApkInApp(
  url: string,
  onProgress: (p: ApkDownloadProgress) => void
): Promise<{ filePath: string; fileSize: number }> {
  const handle = await ApkUpdater.addListener('downloadProgress', onProgress);
  try {
    return await ApkUpdater.downloadApk({ url });
  } finally {
    await handle.remove();
  }
}

export async function installDownloadedApk(
  filePath: string
): Promise<{ needsPermission?: boolean; launched?: boolean }> {
  return ApkUpdater.installApk({ filePath });
}

export interface UpdateAvailableInfo {
  source: 'pwa_sw' | 'web_version' | 'github_apk';
  latestVersion: string;
  notes?: string;
  downloadUrl?: string;
  isDirectApk?: boolean;
}

export function normalizeGithubRepo(repo: string): string {
  return (repo || DEFAULT_GITHUB_REPO)
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function fetchLatestGithubRelease(githubRepo: string): Promise<{
  version: string;
  releaseUrl: string;
  apkUrl: string | null;
  notes: string;
} | null> {
  const repo = normalizeGithubRepo(githubRepo);
  if (!repo || !repo.includes('/')) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const apkAsset = (data.assets || []).find((a) => a.name?.toLowerCase().endsWith('.apk'));
    return {
      version: (data.tag_name || '').replace(/^v/i, '') || APP_VERSION,
      releaseUrl: data.html_url || `https://github.com/${repo}/releases/latest`,
      apkUrl: apkAsset?.browser_download_url || null,
      notes: data.body || '',
    };
  } catch {
    return null;
  }
}

export async function checkForRemoteUpdate(githubRepo: string): Promise<UpdateAvailableInfo | null> {
  if (Capacitor.isNativePlatform()) {
    const release = await fetchLatestGithubRelease(githubRepo);
    if (release && compareSemver(release.version, APP_VERSION) > 0) {
      return {
        source: 'github_apk',
        latestVersion: release.version,
        notes: release.notes || 'Versi baru aplikasi Android (.apk) tersedia di GitHub Releases.',
        downloadUrl: release.apkUrl || release.releaseUrl,
        isDirectApk: Boolean(release.apkUrl),
      };
    }
    return null;
  }

  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: string; buildId?: string; notes?: string };
    const versionNewer = data.version ? compareSemver(data.version, APP_VERSION) > 0 : false;
    const buildChanged =
      Boolean(data.buildId) && APP_BUILD_ID !== 'dev' && data.buildId !== APP_BUILD_ID;

    if (versionNewer || buildChanged) {
      return {
        source: 'web_version',
        latestVersion: data.version || APP_VERSION,
        notes: data.notes || 'Versi terbaru aplikasi web tersedia. Reset cache untuk memuat pembaruan.',
      };
    }
  } catch {
    // Ignore when offline
  }

  return null;
}

export async function applyWebUpdateAndResetCache(swUpdateFn?: (reloadPage?: boolean) => Promise<void>): Promise<void> {
  try {
    if (swUpdateFn) {
      await swUpdateFn(false);
    }
  } catch {
    // Continue to cache purge regardless
  }

  if ('caches' in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // Ignore cache API error
    }
  }

  if ('serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
    } catch {
      // Ignore SW error
    }
  }

  const url = new URL(window.location.href);
  url.searchParams.set('_u', String(Date.now()));
  window.location.replace(url.toString());
}
