import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  ChevronRight,
  CloudUpload,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Info,
  KeyRound,
  LogOut,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppSettings, ResearchProject } from '../types/research';
import {
  claimFreePro,
  identifyUserTelemetry,
  logoutAccount,
  redeemLicenseCode,
  setupGoogleCredentials,
  updateServerProfile,
} from '../services/serverApi';
import { SYSTEM_CONFIG } from '../services/appConfig';
import { persistGoogleSessionAndTelemetry } from '../services/authSessionHelper';
import { autoSyncService, type AutoSyncSnapshot } from '../services/autoSyncService';
import {
  clearCachedGoogleToken,
  downloadBackupFromGoogleDrive,
  exportLocalBackupFile,
  getCachedGoogleToken,
  getRefreshSessionToken,
  OAUTH_REDIRECT_STARTED,
  requestGoogleDriveToken,
  restoreBackupBundle,
  signInWithGoogleAndCollectSave,
  uploadBackupToGoogleDrive,
  type AgroNoteBackupBundle,
} from '../services/googleDriveBackup';
import {
  APP_VERSION,
  applyWebUpdateAndResetCache,
  checkForRemoteUpdate,
  fetchLatestGithubRelease,
  normalizeGithubRepo,
  type UpdateAvailableInfo,
} from '../services/appUpdater';
import { useToast } from '../components/Toast';
import { ConfirmModal } from '../components/ConfirmModal';

export type SettingCategory = 'akun_data' | 'tim' | 'preferensi' | 'tentang';

interface Props {
  settings: AppSettings;
  projects: ResearchProject[];
  syncSnapshot: AutoSyncSnapshot;
  activeCategory: SettingCategory | null;
  onChangeCategory: (cat: SettingCategory | null) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onEditProject: (project: ResearchProject) => void;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRestoreDone: () => Promise<void>;
  onOpenTeamCollab: () => void;
  onNotifyUpdateAvailable: (info: UpdateAvailableInfo) => void;
}

function getInitials(name: string): string {
  const parts = (name || 'AN').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'AN').slice(0, 2).toUpperCase();
}

export function AkunBackupPage({
  settings,
  projects,
  syncSnapshot,
  activeCategory,
  onChangeCategory,
  onUpdateSettings,
  onEditProject,
  onDuplicateProject,
  onDeleteProject,
  onRestoreDone,
  onOpenTeamCollab,
  onNotifyUpdateAvailable,
}: Props) {
  const { showToast } = useToast();
  const [redeemInput, setRedeemInput] = useState('');
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [credOpen, setCredOpen] = useState(false);
  const [credName, setCredName] = useState(settings.localProfile?.name || '');
  const [credUsername, setCredUsername] = useState(settings.localProfile?.username || '');
  const [credPassword, setCredPassword] = useState('');
  const [localNameInput, setLocalNameInput] = useState(settings.localProfile?.name || '');
  const [localInstInput, setLocalInstInput] = useState(settings.localProfile?.institution || '');

  // Optional developer overrides (only visible in dev mode)
  const [serverUrlInput, setServerUrlInput] = useState(settings.serverUrl || SYSTEM_CONFIG.serverUrl);
  const [githubRepoInput, setGithubRepoInput] = useState(settings.githubRepo || SYSTEM_CONFIG.githubRepo);
  const [clientIdInput, setClientIdInput] = useState(settings.googleClientId || SYSTEM_CONFIG.googleClientId);
  const [busy, setBusy] = useState(false);
  const [confirmProject, setConfirmProject] = useState<{ id: string; name: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveServerUrl = (settings.serverUrl || SYSTEM_CONFIG.serverUrl).trim();
  const effectiveClientId = (settings.googleClientId || SYSTEM_CONFIG.googleClientId).trim();
  const effectiveRepo = normalizeGithubRepo(settings.githubRepo || SYSTEM_CONFIG.githubRepo);

  const isGoogleLoggedIn = settings.localProfile?.authProvider === 'google';
  const isAccountLoggedIn =
    settings.localProfile?.authProvider === 'local' || settings.localProfile?.authProvider === 'server';

  const displayName = settings.localProfile?.name || settings.activeSurveyor || 'Peneliti';

  const handleSaveLocalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localNameInput.trim()) return;
    const cleanName = localNameInput.trim();
    const cleanInst = localInstInput.trim();
    await onUpdateSettings({
      localProfile: {
        name: cleanName,
        institution: cleanInst,
        authProvider: 'local',
        createdAt: settings.localProfile?.createdAt || new Date().toISOString(),
      },
      activeSurveyor: cleanName,
    });
    void identifyUserTelemetry(effectiveServerUrl, {
      deviceUserId: `local-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      name: cleanName,
      institution: cleanInst,
      authProvider: 'local',
    });
    showToast('Profil peneliti disimpan di perangkat.', 'success');
  };

  const handleGoogleSignInAndCollect = async () => {
    if (!effectiveClientId) {
      showToast('Login Google belum dikonfigurasi pada build ini (VITE_GOOGLE_CLIENT_ID kosong).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await signInWithGoogleAndCollectSave(effectiveClientId, effectiveServerUrl);
      await persistGoogleSessionAndTelemetry(effectiveServerUrl, res.profile, false);
      await onRestoreDone();
      if (res.restored.found) {
        showToast(
          `Masuk sebagai ${res.profile.name}. Save data dipulihkan: ${res.restored.projects} proyek, ${res.restored.entries} entri!`,
          'success'
        );
      } else {
        showToast(`Masuk sebagai ${res.profile.name}. Belum ada save data di Drive akun ini.`, 'info');
      }
    } catch (err) {
      if (err instanceof Error && err.message === OAUTH_REDIRECT_STARTED) return;
      showToast(err instanceof Error ? err.message : 'Gagal masuk via Google.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutProfile = async () => {
    if (settings.session?.token) {
      await logoutAccount(effectiveServerUrl, settings.session.token);
    }
    clearCachedGoogleToken();
    setLocalNameInput('');
    setLocalInstInput('');
    onChangeCategory(null);
    await onUpdateSettings({
      localProfile: null,
      session: null,
      driveAutoBackup: false,
      hasSeenOpening: false,
    });
    showToast('Silakan masuk kembali dengan akun atau Google.', 'info');
  };

  const handleDriveBackup = async () => {
    if (!effectiveClientId) {
      showToast('Login Google belum dikonfigurasi pada build ini.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const token = await requestGoogleDriveToken(effectiveClientId, {
        pendingAction: 'backup',
        serverUrl: effectiveServerUrl,
      });
      const res = await uploadBackupToGoogleDrive(token);
      autoSyncService.clearDriveReauth();
      await onUpdateSettings({ lastDriveBackupAt: res.timestamp });
      showToast('Backup berhasil diunggah ke Google Drive Anda!', 'success');
    } catch (err) {
      if (err instanceof Error && err.message === OAUTH_REDIRECT_STARTED) return;
      showToast(err instanceof Error ? err.message : 'Backup Google Drive gagal.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDriveRestore = async () => {
    if (!effectiveClientId) {
      showToast('Login Google belum dikonfigurasi pada build ini.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const token = await requestGoogleDriveToken(effectiveClientId, {
        pendingAction: 'restore',
        serverUrl: effectiveServerUrl,
      });
      const bundle = await downloadBackupFromGoogleDrive(token);
      const stats = await restoreBackupBundle(bundle, 'merge');
      await onRestoreDone();
      showToast(`Dipulihkan: ${stats.projects} proyek, ${stats.entries} entri.`, 'success');
    } catch (err) {
      if (err instanceof Error && err.message === OAUTH_REDIRECT_STARTED) return;
      showToast(err instanceof Error ? err.message : 'Restore Google Drive gagal.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLocalImport = async (file: File) => {
    try {
      const text = await file.text();
      const bundle = JSON.parse(text) as AgroNoteBackupBundle;
      const stats = await restoreBackupBundle(bundle, 'merge');
      await onRestoreDone();
      showToast(`Impor berhasil: ${stats.projects} proyek, ${stats.entries} entri.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File backup tidak valid.', 'error');
    }
  };

  const handleCheckUpdate = async () => {
    setBusy(true);
    try {
      const found = await checkForRemoteUpdate(effectiveRepo);
      if (found) {
        onNotifyUpdateAvailable(found);
      } else {
        showToast(`Aplikasi sudah versi terbaru (v${APP_VERSION}).`, 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadApk = async () => {
    if (!effectiveRepo) {
      showToast('Link GitHub Releases belum dikonfigurasi di sistem build (VITE_GITHUB_REPO).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const release = await fetchLatestGithubRelease(effectiveRepo);
      if (Capacitor.isNativePlatform() && release?.apkUrl) {
        onNotifyUpdateAvailable({
          source: 'github_apk',
          latestVersion: release.version,
          notes: release.notes || 'Unduh & pasang APK langsung dari dalam aplikasi.',
          downloadUrl: release.apkUrl,
          isDirectApk: true,
        });
        return;
      }
      const url = release?.apkUrl || release?.releaseUrl || `https://github.com/${effectiveRepo}/releases/latest`;
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setBusy(false);
    }
  };

  const categoryTitles: Record<SettingCategory, string> = {
    akun_data: 'Profile & Backup',
    tim: 'Penelitian & Kolaborasi Tim',
    preferensi: 'Preferensi',
    tentang: 'Tentang Aplikasi',
  };

  return (
    <div className="page-container">
      {activeCategory === null ? (
        <>
          {/* Profile Hero Summary */}
          <div
            className="card"
            style={{
              background: 'var(--leaf-soft)',
              borderColor: 'rgba(63, 125, 74, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 13,
            }}
          >
            {settings.localProfile?.avatarUrl && !settings.localProfile?.hideAvatar ? (
              <img
                src={settings.localProfile.avatarUrl}
                alt={displayName}
                className="avatar-lg"
                style={{ objectFit: 'cover' }}
              />
            ) : (
              <div className="avatar-lg">{getInitials(displayName)}</div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {displayName}
              </div>
              <div className="field-hint mono" style={{ color: 'var(--leaf)' }}>
                {isGoogleLoggedIn
                  ? 'Google Aktif • Drive Sinkron'
                  : settings.localProfile?.authProvider === 'server'
                    ? `@${settings.localProfile.username || 'terdaftar'}`
                    : 'Akun Lokal Perangkat'}
              </div>
            </div>
            <span className="badge badge--leaf">v{APP_VERSION}</span>
          </div>

          <span className="eyebrow" style={{ paddingLeft: 4, marginTop: 2 }}>Kategori Pengaturan</span>

          <button type="button" className="cat-row" onClick={() => onChangeCategory('akun_data')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="cat-icon" style={{ background: 'var(--leaf-soft)', color: 'var(--leaf)' }}>
                <UserCheck size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Profile &amp; Backup</div>
                <div className="field-hint">Profil peneliti, Google Drive, backup JSON, &amp; lisensi Pro</div>
              </div>
            </div>
            <ChevronRight size={17} color="var(--ink-soft)" />
          </button>

          <button type="button" className="cat-row" onClick={() => onChangeCategory('tim')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="cat-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}>
                <Users size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Penelitian &amp; Kolaborasi Tim</div>
                <div className="field-hint">Kelola {projects.length} Project penelitian, kode tim per Project &amp; sinkronisasi</div>
              </div>
            </div>
            <ChevronRight size={17} color="var(--ink-soft)" />
          </button>

          <button type="button" className="cat-row" onClick={() => onChangeCategory('preferensi')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="cat-icon" style={{ background: 'var(--leaf-soft)', color: 'var(--leaf)' }}>
                <SlidersHorizontal size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Preferensi</div>
                <div className="field-hint">Auto-watermark foto, notifikasi HST &amp; haptic feedback</div>
              </div>
            </div>
            <ChevronRight size={17} color="var(--ink-soft)" />
          </button>

          <button type="button" className="cat-row" onClick={() => onChangeCategory('tentang')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="cat-icon" style={{ background: 'var(--surface-muted)', color: 'var(--ink)' }}>
                <Info size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Tentang Aplikasi</div>
                <div className="field-hint">Versi v{APP_VERSION}, pembuat, saran masukan, &amp; dukungan</div>
              </div>
            </div>
            <ChevronRight size={17} color="var(--ink-soft)" />
          </button>
        </>
      ) : (
        <>
          <div className="row-between">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => onChangeCategory(null)}>
              <ArrowLeft size={15} /> Kembali ke Kategori
            </button>
            <span className="badge badge--leaf">{categoryTitles[activeCategory]}</span>
          </div>

          {activeCategory === 'akun_data' && (
            <>
              {/* Profil Peneliti */}
              <div className="card">
                <div className="section-header">
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Akun &amp; Profil Peneliti</h2>
                  {settings.localProfile && (
                    <span className="badge badge--leaf">
                      {isGoogleLoggedIn ? 'Google Aktif' : settings.localProfile.authProvider === 'server' ? 'Terdaftar' : 'Lokal'}
                    </span>
                  )}
                </div>

                {isGoogleLoggedIn && settings.localProfile ? (
                  <div className="card" style={{ background: 'var(--leaf-soft)', borderColor: 'rgba(63,125,74,0.28)' }}>
                    <div className="row-between">
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 16 }}>{settings.localProfile.name}</div>
                        {settings.localProfile.email && <div className="field-hint">{settings.localProfile.email}</div>}
                        <div className="field-hint" style={{ color: 'var(--leaf)', marginTop: 2 }}>
                          Sudah masuk dengan Google &amp; sinkronisasi Drive aktif
                        </div>
                      </div>
                      <button type="button" className="btn btn--rust btn--sm" onClick={handleLogoutProfile}>
                        <LogOut size={14} /> Keluar
                      </button>
                    </div>
                    {settings.localProfile.avatarUrl && !settings.localProfile.hideAvatar && (
                      <button
                        type="button"
                        className="btn btn--soft btn--sm"
                        style={{ marginTop: 10 }}
                        onClick={async () => {
                          const nextProfile = { ...settings.localProfile!, hideAvatar: true };
                          await onUpdateSettings({ localProfile: nextProfile });
                          if (settings.session?.token) {
                            updateServerProfile(effectiveServerUrl, settings.session.token, { hideAvatar: true }).catch(() => { });
                          }
                          showToast('Foto profil dihapus, diganti avatar inisial.', 'info');
                        }}
                      >
                        <Trash2 size={13} /> Hapus Foto Profil (Pakai Inisial)
                      </button>
                    )}
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setCredOpen((v) => !v)}
                      >
                        <KeyRound size={13} /> {credOpen ? 'Tutup Pengaturan Login Manual' : 'Atur Username & Password Login'}
                      </button>
                    </div>
                    {credOpen && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                        <div className="field-hint" style={{ marginBottom: 8 }}>
                          Tambahkan username &amp; password agar Anda juga bisa login manual tanpa Google.
                        </div>
                        <div className="grid-2" style={{ marginBottom: 8 }}>
                          <input
                            className="input"
                            placeholder="Nama Lengkap"
                            value={credName}
                            onChange={(e) => setCredName(e.target.value)}
                          />
                          <input
                            className="input mono"
                            placeholder="Username (cth. hafiz_agro)"
                            value={credUsername}
                            onChange={(e) => setCredUsername(e.target.value.replace(/\s+/g, ''))}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input
                            type="password"
                            className="input"
                            placeholder="Password baru (min. 6 karakter)"
                            value={credPassword}
                            onChange={(e) => setCredPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            disabled={busy || !credUsername.trim() || credPassword.length < 6}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                let googleToken = getCachedGoogleToken();
                                const refreshTok = getRefreshSessionToken();
                                if (!googleToken && !refreshTok && !settings.session?.token && effectiveClientId) {
                                  googleToken = await requestGoogleDriveToken(effectiveClientId, {
                                    serverUrl: effectiveServerUrl,
                                  });
                                }
                                const res = await setupGoogleCredentials(effectiveServerUrl, {
                                  email: settings.localProfile?.email,
                                  name: credName.trim() || settings.localProfile?.name,
                                  username: credUsername.trim(),
                                  password: credPassword,
                                  googleAccessToken: googleToken,
                                  refreshSessionToken: refreshTok,
                                  bearerToken: settings.session?.token,
                                });
                                await onUpdateSettings({
                                  session: { token: res.token, user: res.user },
                                  localProfile: {
                                    ...settings.localProfile!,
                                    name: res.user.name,
                                    username: res.user.username,
                                  },
                                });
                                setCredPassword('');
                                setCredOpen(false);
                                showToast('Username & password berhasil disimpan! Anda kini bisa login manual.', 'success');
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Gagal menyimpan kredensial.', 'error');
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Simpan
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : isAccountLoggedIn && settings.localProfile ? (
                  <>
                    <div className="card" style={{ background: 'var(--leaf-soft)', borderColor: 'rgba(63,125,74,0.28)', marginBottom: 12 }}>
                      <div className="row-between">
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 16 }}>{settings.localProfile.name}</div>
                          {settings.localProfile.username && (
                            <div className="field-hint mono">@{settings.localProfile.username}</div>
                          )}
                          {settings.localProfile.email && <div className="field-hint">{settings.localProfile.email}</div>}
                          {settings.localProfile.institution && (
                            <div className="field-hint">{settings.localProfile.institution}</div>
                          )}
                        </div>
                        <button type="button" className="btn btn--rust btn--sm" onClick={handleLogoutProfile}>
                          <LogOut size={14} /> Keluar
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary btn--full"
                      onClick={handleGoogleSignInAndCollect}
                      disabled={busy}
                    >
                      <Globe size={16} /> Hubungkan ke Google Drive
                    </button>
                  </>
                ) : (
                  <>
                    <form onSubmit={handleSaveLocalProfile} style={{ marginBottom: 12 }}>
                      <div className="grid-2">
                        <div className="field-group" style={{ marginBottom: 8 }}>
                          <label className="field-label">Nama Peneliti</label>
                          <input
                            className="input"
                            required
                            placeholder="Mis. Hafiz"
                            value={localNameInput}
                            onChange={(e) => setLocalNameInput(e.target.value)}
                          />
                        </div>
                        <div className="field-group" style={{ marginBottom: 8 }}>
                          <label className="field-label">Kampus / Instansi</label>
                          <input
                            className="input"
                            placeholder="Agroteknologi"
                            value={localInstInput}
                            onChange={(e) => setLocalInstInput(e.target.value)}
                          />
                        </div>
                      </div>
                      <button type="submit" className="btn btn--secondary btn--sm btn--full">
                        Simpan Profil Lokal
                      </button>
                    </form>
                    <button
                      type="button"
                      className="btn btn--primary btn--full"
                      onClick={handleGoogleSignInAndCollect}
                      disabled={busy}
                    >
                      <Globe size={16} /> Masuk dengan Google &amp; Pulihkan Data
                    </button>
                  </>
                )}
              </div>

              {/* Backup & Pemulihan Data */}
              <div className="card">
                <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 800 }}>Backup &amp; Pemulihan Data</h2>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleLocalImport(f);
                  }}
                />

                <div className="grid-2" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={async () => {
                      await exportLocalBackupFile();
                      showToast('File backup .json siap disimpan.', 'success');
                    }}
                  >
                    <Download size={15} /> Ekspor Backup
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} /> Impor Backup
                  </button>
                </div>

                <div className="card" style={{ background: 'var(--surface-elevated)' }}>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Backup Google Drive Pribadi</div>
                  <label className="check-row" style={{ marginBottom: 10 }}>
                    <input
                      type="checkbox"
                      checked={settings.driveAutoBackup}
                      onChange={(e) => onUpdateSettings({ driveAutoBackup: e.target.checked })}
                    />
                    Otomatis backup ke Google Drive saat data berubah (selama sesi aktif)
                  </label>
                  {syncSnapshot.needsDriveReauth && settings.driveAutoBackup && (
                    <div className="warning-banner" style={{ marginBottom: 10 }}>
                      <div>
                        Sesi Google Drive sudah kedaluwarsa. Ketuk <strong>Backup ke Drive</strong> untuk memperbarui izin otomatis.
                      </div>
                    </div>
                  )}
                  {settings.lastDriveBackupAt && (
                    <div className="field-hint mono" style={{ marginBottom: 10 }}>
                      Backup terakhir: {new Date(settings.lastDriveBackupAt).toLocaleString('id-ID')}
                    </div>
                  )}
                  <div className="grid-2">
                    <button type="button" className="btn btn--primary btn--sm" onClick={handleDriveBackup} disabled={busy}>
                      <CloudUpload size={15} /> Backup ke Drive
                    </button>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={handleDriveRestore} disabled={busy}>
                      Pulihkan Drive
                    </button>
                  </div>
                </div>
              </div>

              {/* Status Pro */}
              <div className="card">
                <div className="section-header" style={{ marginBottom: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Lisensi Pro</h2>
                  <span className={`badge ${settings.proLicenseMeta?.isPro ? 'badge--leaf' : 'badge--gold'}`}>
                    {settings.proLicenseMeta?.isPro ? 'PRO AKTIF' : 'GRATIS'}
                  </span>
                </div>

                <div>
                  {settings.remoteClaimAvailable && !settings.proLicenseMeta?.isPro ? (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm btn--full"
                      disabled={busy}
                      onClick={async () => {
                        const userEmail = settings.localProfile?.email || settings.session?.user?.email || '';
                        if (!userEmail) {
                          showToast('Silakan masuk dengan Google atau akun terdaftar terlebih dahulu.', 'warning');
                          return;
                        }
                        setBusy(true);
                        try {
                          const res = await claimFreePro(effectiveServerUrl, {
                            email: userEmail,
                          });
                          await onUpdateSettings({
                            proLicenseToken: res.licenseToken,
                            proLicenseMeta: res.license,
                            remoteClaimAvailable: false,
                          });
                          showToast('Claim Pro berhasil! Buka Rekap di Project yang ingin Anda aktifkan.', 'success');
                        } catch (err) {
                          const msg = err instanceof Error ? err.message : 'Gagal klaim Pro.';
                          if (msg.toLowerCase().includes('habis')) {
                            await onUpdateSettings({ remoteClaimAvailable: false });
                          }
                          showToast(msg, 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Crown size={14} /> Claim Pro
                    </button>
                  ) : (settings.remoteMayarUrl || SYSTEM_CONFIG.mayarCheckoutUrl) ? (
                    <a
                      href={settings.remoteMayarUrl || SYSTEM_CONFIG.mayarCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--primary btn--sm btn--full"
                      style={{ textDecoration: 'none' }}
                    >
                      <Crown size={14} /> Buy Pro <ExternalLink size={13} />
                    </a>
                  ) : null}

                  <div style={{ textAlign: 'center', marginTop: 10 }}>
                    <button
                      type="button"
                      onClick={() => setShowCodeInput((v) => !v)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontSize: 12.5,
                        color: 'var(--leaf)',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      {showCodeInput ? 'Tutup input kode lisensi' : 'Belum aktif otomatis atau punya kode lisensi? Klik di sini'}
                    </button>
                  </div>

                  {showCodeInput && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                      <div className="field-hint" style={{ marginBottom: 8 }}>
                        Jika email pembelian sama dengan akun Anda, Pro aktif otomatis saat online. Gunakan kolom ini hanya untuk kode cadangan / promo.
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="input mono"
                          placeholder="Masukkan kode AGRO-XXXX"
                          value={redeemInput}
                          onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                        />
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={busy || !redeemInput.trim()}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const res = await redeemLicenseCode(effectiveServerUrl, {
                                code: redeemInput.trim(),
                                email: settings.localProfile?.email || settings.session?.user?.email,
                              });
                              await onUpdateSettings({
                                proLicenseToken: res.licenseToken,
                                proLicenseMeta: res.license,
                              });
                              setRedeemInput('');
                              setShowCodeInput(false);
                              showToast('Lisensi AgroNote Pro berhasil diaktifkan!', 'success');
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Gagal aktivasi kode.', 'error');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <KeyRound size={14} /> Aktifkan
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeCategory === 'tim' && (
            <>
              <div className="card">
                <div className="section-header" style={{ marginBottom: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Penelitian &amp; Kolaborasi Tim</h2>
                  {syncSnapshot.pendingCollabCount > 0 && (
                    <span className="badge badge--gold">Menunggu koneksi</span>
                  )}
                </div>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
                  Setiap Project penelitian memiliki kode tim tersendiri (misal dosen dapat membuat beberapa Project dan membagikan kode masing-masing ke tim mahasiswanya). Perubahan data disinkronkan otomatis saat online.
                </p>
                <button type="button" className="btn btn--primary btn--full" onClick={onOpenTeamCollab}>
                  <Users size={16} /> Buka Menu Kode Tim
                </button>
              </div>

              {/* Kelola Daftar Project */}
              <div className="card">
                <div className="section-header">
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Kelola Daftar Project ({projects.length})</h2>
                </div>
                {projects.length === 0 ? (
                  <div className="field-hint">Belum ada Project tersimpan.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {projects.map((p) => (
                      <div
                        key={p.id}
                        className="card"
                        style={{ background: 'var(--surface-elevated)', padding: 12 }}
                      >
                        <div className="row-between">
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 800, fontSize: 14.5 }}>{p.name}</div>
                            <div className="field-hint mono">
                              {p.commodity} • {p.designType} • {p.replications} ulangan
                            </div>
                            {p.collabCode && (
                              <div className="field-hint mono" style={{ color: 'var(--leaf)', marginTop: 2 }}>
                                Kode Tim: <strong>{p.collabCode}</strong>
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={async () => {
                                await onUpdateSettings({ activeProjectId: p.id });
                                onOpenTeamCollab();
                              }}
                              title="Bagikan / kelola kode tim Project ini"
                            >
                              <Users size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => void onDuplicateProject(p.id)}
                              title="Duplikat struktur Project"
                            >
                              <Copy size={14} />
                            </button>
                            <button type="button" className="icon-btn" onClick={() => onEditProject(p)} title="Edit Project">
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ color: 'var(--rust)' }}
                              onClick={() => setConfirmProject({ id: p.id, name: p.name })}
                              title="Hapus Project"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeCategory === 'preferensi' && (
            <div className="card">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Preferensi Aplikasi</h2>
              </div>

              <div className="row-between" style={{ padding: '10px 0', gap: 12, borderBottom: '1px solid var(--line)' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>Auto-Watermark Foto Lapangan</div>
                  <div className="field-hint">Menambahkan stempel Kode Petak dan HST otomatis di sudut bawah foto saat dokumentasi.</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.autoWatermark)}
                  className={`switch-pill ${settings.autoWatermark ? 'is-on' : 'is-off'}`}
                  onClick={() => void onUpdateSettings({ autoWatermark: !settings.autoWatermark })}
                >
                  <span className="switch-pill__label">{settings.autoWatermark ? 'ON' : 'OFF'}</span>
                  <span className="switch-pill__knob" />
                </button>
              </div>

              <div
                className="row-between"
                style={{
                  padding: '10px 0',
                  gap: 12,
                  borderBottom: '1px solid var(--line)',
                  opacity: Capacitor.isNativePlatform() ? 1 : 0.48,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    Local Notification <span className="badge badge--gold">APK Only</span>
                  </div>
                  <div className="field-hint">Mengirim pengingat otomatis di HP setiap jam 07.00 pada hari jadwal pengamatan HST.</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={!Capacitor.isNativePlatform()}
                  aria-checked={Capacitor.isNativePlatform() ? (settings.localNotificationsEnabled ?? true) : false}
                  className={`switch-pill ${Capacitor.isNativePlatform() && (settings.localNotificationsEnabled ?? true) ? 'is-on' : 'is-off'}`}
                  onClick={() => void onUpdateSettings({ localNotificationsEnabled: !(settings.localNotificationsEnabled ?? true) })}
                >
                  <span className="switch-pill__label">
                    {Capacitor.isNativePlatform() && (settings.localNotificationsEnabled ?? true) ? 'ON' : 'OFF'}
                  </span>
                  <span className="switch-pill__knob" />
                </button>
              </div>

              <div
                className="row-between"
                style={{
                  padding: '10px 0',
                  gap: 12,
                  opacity: Capacitor.isNativePlatform() ? 1 : 0.48,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    Haptic Feedback <span className="badge badge--gold">APK Only</span>
                  </div>
                  <div className="field-hint">Memberikan getaran halus saat data berhasil disimpan agar input di bawah terik matahari lebih meyakinkan.</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={!Capacitor.isNativePlatform()}
                  aria-checked={Capacitor.isNativePlatform() ? (settings.hapticEnabled ?? true) : false}
                  className={`switch-pill ${Capacitor.isNativePlatform() && (settings.hapticEnabled ?? true) ? 'is-on' : 'is-off'}`}
                  onClick={() => void onUpdateSettings({ hapticEnabled: !(settings.hapticEnabled ?? true) })}
                >
                  <span className="switch-pill__label">
                    {Capacitor.isNativePlatform() && (settings.hapticEnabled ?? true) ? 'ON' : 'OFF'}
                  </span>
                  <span className="switch-pill__knob" />
                </button>
              </div>
            </div>
          )}

          {activeCategory === 'tentang' && (
            <>
              {/* Identitas Pembuat, Saran & Masukan, Donasi */}
              <div className="card">
                <div className="section-header">
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Tentang AgroNote</h2>
                  <span className="badge badge--leaf">v{APP_VERSION}</span>
                </div>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: 12, lineHeight: 1.55 }}>
                  Aplikasi pencatatan penelitian lapangan agroteknologi (RAKL 1F &amp; 2F) — <em>offline-first</em>, kolaborasi tim, backup Google Drive, dan ekspor Excel berumus otomatis.
                </p>

                <div className="card" style={{ background: 'var(--surface-elevated)', marginBottom: 12, padding: 12 }}>
                  <div className="field-hint">Pengembang / Pembuat</div>
                  <div style={{ fontWeight: 800, fontSize: 14.5, marginTop: 2 }}>Naufal Fadhil Hafizh (Upallee)</div>
                  <div className="field-hint" style={{ marginTop: 4, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--leaf)', fontWeight: 600 }}>
                      Privacy Policy
                    </a>
                    <a href="/terms.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--leaf)', fontWeight: 600 }}>
                      Terms of Service
                    </a>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <a
                    href={SYSTEM_CONFIG.feedbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--secondary btn--full"
                    style={{ textDecoration: 'none' }}
                  >
                    <MessageSquarePlus size={16} /> Saran &amp; Masukan (Google Form)
                    <ExternalLink size={14} style={{ opacity: 0.65 }} />
                  </a>
                  <a
                    href={SYSTEM_CONFIG.donationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--primary btn--full"
                    style={{ textDecoration: 'none' }}
                  >
                    <Heart size={16} /> Dukung Pengembang (Trakteer)
                    <ExternalLink size={14} style={{ opacity: 0.8 }} />
                  </a>
                </div>
              </div>

              {/* Pembaruan Aplikasi */}
              <div className="card">
                <h2 style={{ margin: '0 0 10px', fontSize: 16.5, fontWeight: 800 }}>Pembaruan Aplikasi</h2>
                <div className="grid-2" style={{ marginBottom: 10 }}>
                  <button type="button" className="btn btn--secondary" onClick={handleCheckUpdate} disabled={busy}>
                    <RefreshCw size={14} /> Cek Update
                  </button>
                  <button type="button" className="btn btn--primary" onClick={handleDownloadApk} disabled={busy}>
                    <Download size={14} /> Download APK
                  </button>
                </div>

                {!Capacitor.isNativePlatform() && (
                  <button
                    type="button"
                    className="btn btn--soft btn--full"
                    onClick={() => {
                      showToast('Mereset cache web tanpa menghapus data penelitian...', 'info');
                      void applyWebUpdateAndResetCache();
                    }}
                  >
                    <RefreshCw size={14} /> Reset Cache Browser &amp; Muat Versi Baru
                  </button>
                )}

                {import.meta.env.DEV && (
                  <details style={{ marginTop: 14, fontSize: 13 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--ink-soft)' }}>
                      Konfigurasi Developer (Mode Dev Lokal)
                    </summary>
                    <div style={{ marginTop: 12 }}>
                      <div className="field-group">
                        <label className="field-label">URL Server Template &amp; Tim</label>
                        <input className="input mono" value={serverUrlInput} onChange={(e) => setServerUrlInput(e.target.value)} />
                      </div>
                      <div className="field-group">
                        <label className="field-label">Google OAuth Client ID</label>
                        <input className="input mono" value={clientIdInput} onChange={(e) => setClientIdInput(e.target.value)} />
                      </div>
                      <div className="field-group">
                        <label className="field-label">GitHub Repository (owner/repo)</label>
                        <input className="input mono" value={githubRepoInput} onChange={(e) => setGithubRepoInput(e.target.value)} />
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm btn--full"
                        onClick={async () => {
                          await onUpdateSettings({
                            serverUrl: serverUrlInput.trim(),
                            googleClientId: clientIdInput.trim(),
                            githubRepo: githubRepoInput.trim(),
                          });
                          showToast('Konfigurasi developer disimpan.', 'info');
                        }}
                      >
                        Simpan Override
                      </button>
                    </div>
                  </details>
                )}
              </div>
            </>
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmProject)}
        title="Hapus Penelitian?"
        message={
          confirmProject
            ? `Hapus penelitian "${confirmProject.name}"? Semua parameter, data pengamatan, dan catatan status tanaman di proyek ini akan terhapus permanen dari perangkat.`
            : ''
        }
        onCancel={() => setConfirmProject(null)}
        onConfirm={() => {
          if (confirmProject) {
            void onDeleteProject(confirmProject.id);
            setConfirmProject(null);
          }
        }}
      />
    </div>
  );
}
