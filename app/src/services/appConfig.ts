function inferGithubRepoFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const { hostname, pathname } = window.location;
  if (hostname.endsWith('.github.io')) {
    const owner = hostname.replace(/\.github\.io$/, '');
    const repo = pathname.split('/').filter(Boolean)[0];
    if (owner && repo) return `${owner}/${repo}`;
  }
  return '';
}

function inferWebAppUrl(): string {
  const fromEnv = (import.meta.env?.VITE_WEB_APP_URL || '').trim().replace(/\/+$/, '');
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && window.location.hostname !== 'localhost') {
    return window.location.origin;
  }
  return '';
}

export const SYSTEM_CONFIG = {
  serverUrl: (import.meta.env?.VITE_SERVER_URL || 'http://localhost:4000').trim(),
  googleClientId: (import.meta.env?.VITE_GOOGLE_CLIENT_ID || '').trim(),
  githubRepo: (import.meta.env?.VITE_GITHUB_REPO || '').trim() || inferGithubRepoFromLocation(),
  webAppUrl: inferWebAppUrl(),
  feedbackUrl: 'https://forms.gle/pbtWtRTHDvyQGmcE9',
  donationUrl: 'https://trakteer.id/upallee/tip',
  mayarCheckoutUrl: (import.meta.env?.VITE_MAYAR_CHECKOUT_URL || '').trim(),
  enableProStatistics: (import.meta.env?.VITE_ENABLE_PRO_STATISTICS || 'true') === 'true',
  enableProPaywall: (import.meta.env?.VITE_ENABLE_PRO_PAYWALL || 'false') === 'true',
};
