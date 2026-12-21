import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  ChevronRight,
  CloudUpload,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Info,
  LogOut,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppSettings, ResearchProject } from '../types/research';
import { identifyUserTelemetry, logoutAccount } from '../services/serverApi';
import { SYSTEM_CONFIG } from '../services/appConfig';
import { persistGoogleSessionAndTelemetry } from '../services/authSessionHelper';
import { autoSyncService, type AutoSyncSnapshot } from '../services/autoSyncService';
import {
  clearCachedGoogleToken,
  downloadBackupFromGoogleDrive,
  exportLocalBackupFile,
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

export type SettingCategory = 'akun_data' | 'tim' | 'tentang';

interface Props {
  settings: AppSettings;
  projects: ResearchProject[];
  syncSnapshot: AutoSyncSnapshot;
  activeCategory: SettingCategory | null;
  onChangeCategory: (cat: SettingCategory | null) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onEditProject: (project: ResearchProject) => void;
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
  onDeleteProject,
  onRestoreDone,
  onOpenTeamCollab,
  onNotifyUpdateAvailable,
}: Props) {
  const { showToast } = useToast();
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
    akun_data: 'Akun, Backup & Proyek',
    tim: 'Kolaborasi Tim',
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
            <div className="avatar-lg">{getInitials(displayName)}</div>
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
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Akun, Backup &amp; Proyek</div>
                <div className="field-hint">Profil peneliti, Google Drive, backup JSON, &amp; kelola {projects.length} proyek</div>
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
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Kolaborasi Tim</div>
                <div className="field-hint">Kode tim &amp; sinkronisasi offline/online</div>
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

              {/* Kelola Daftar Proyek */}
              <div className="card">
                <div className="section-header">
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Kelola Daftar Proyek ({projects.length})</h2>
                </div>
                {projects.length === 0 ? (
                  <div className="field-hint">Belum ada proyek tersimpan.</div>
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
                              {p.collabCode ? ` • ${p.collabCode}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button type="button" className="icon-btn" onClick={() => onEditProject(p)} title="Edit proyek">
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ color: 'var(--rust)' }}
                              onClick={() => setConfirmProject({ id: p.id, name: p.name })}
                              title="Hapus proyek"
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

          {activeCategory === 'tim' && (
            <div className="card">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Kolaborasi Tim Peneliti</h2>
                {syncSnapshot.pendingCollabCount > 0 && (
                  <span className="badge badge--gold">Menunggu koneksi</span>
                )}
              </div>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
                Saat bergabung dalam tim, perubahan data otomatis disinkronkan ketika sinyal internet tersedia (jika offline, data tetap aman tersimpan di perangkat dan dikirim otomatis saat online).
              </p>
              <button type="button" className="btn btn--primary btn--full" onClick={onOpenTeamCollab}>
                <Users size={16} /> Buka Menu Kode Tim
              </button>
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
