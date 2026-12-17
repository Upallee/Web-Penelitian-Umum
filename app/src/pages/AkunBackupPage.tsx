import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FolderCog,
  Globe,
  HardDriveDownload,
  LogOut,
  Pencil,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppSettings, ResearchProject } from '../types/research';
import { identifyUserTelemetry } from '../services/serverApi';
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

interface Props {
  settings: AppSettings;
  projects: ResearchProject[];
  syncSnapshot: AutoSyncSnapshot;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onEditProject: (project: ResearchProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRestoreDone: () => Promise<void>;
  onOpenTeamCollab: () => void;
  onNotifyUpdateAvailable: (info: UpdateAvailableInfo) => void;
}

export function AkunBackupPage({
  settings,
  projects,
  syncSnapshot,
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
    clearCachedGoogleToken();
    setLocalNameInput('');
    setLocalInstInput('');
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

  return (
    <div className="page-container">
      {/* Unified Profile Card — Cleanly reflects login state */}
      <div className="card">
        <div className="section-header">
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserCheck size={18} color="var(--leaf)" /> Profil Peneliti
          </h2>
          {settings.localProfile && (
            <span className="badge badge--leaf">
              <CheckCircle2 size={12} /> {isGoogleLoggedIn ? 'Google Aktif' : 'Lokal Aktif'}
            </span>
          )}
        </div>

        {isGoogleLoggedIn && settings.localProfile ? (
          <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{settings.localProfile.name}</div>
                {settings.localProfile.email && (
                  <div className="field-hint">{settings.localProfile.email}</div>
                )}
                <div className="field-hint" style={{ color: 'var(--leaf-dark)', marginTop: 2 }}>
                  Sudah masuk dengan Google & sinkronisasi Drive aktif
                </div>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleLogoutProfile}
              >
                <LogOut size={14} /> Keluar
              </button>
            </div>
          </div>
        ) : isAccountLoggedIn && settings.localProfile ? (
          <>
            <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{settings.localProfile.name}</div>
                  {settings.localProfile.username && (
                    <div className="field-hint mono">@{settings.localProfile.username}</div>
                  )}
                  {settings.localProfile.email && (
                    <div className="field-hint">{settings.localProfile.email}</div>
                  )}
                  {settings.localProfile.institution && (
                    <div className="field-hint">{settings.localProfile.institution}</div>
                  )}
                  <div className="field-hint" style={{ color: 'var(--leaf-dark)', marginTop: 2 }}>
                    {settings.localProfile.authProvider === 'server' ? 'Akun Terdaftar' : 'Akun Lokal Perangkat'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={handleLogoutProfile}
                >
                  <LogOut size={14} /> Ganti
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
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
              <Globe size={16} /> Masuk dengan Google & Pulihkan Data
            </button>
          </>
        )}
      </div>

      {/* Team Collaboration */}
      <div className="card">
        <div className="section-header" style={{ marginBottom: 6 }}>
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={18} color="var(--leaf)" /> Kolaborasi Tim Peneliti
          </h2>
          {syncSnapshot.pendingCollabCount > 0 && (
            <span className="badge badge--grain">Menunggu koneksi</span>
          )}
        </div>
        <p className="field-hint" style={{ marginTop: 0, marginBottom: 10 }}>
          Saat bergabung dalam tim, perubahan data otomatis disinkronkan ketika sinyal internet tersedia (jika offline, data tetap aman tersimpan di perangkat dan dikirim otomatis saat online).
        </p>
        <button type="button" className="btn btn--primary btn--full" onClick={onOpenTeamCollab}>
          <Users size={16} /> Buka Menu Kode Tim
        </button>
      </div>

      {/* Data Ownership: Local File Backup & Google Drive */}
      <div className="card">
        <div className="section-header">
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <HardDriveDownload size={18} color="var(--sky)" /> Backup & Pemulihan Data
          </h2>
        </div>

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

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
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

        <div className="card" style={{ background: 'var(--surface-muted)' }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>Backup Google Drive Pribadi</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 10 }}>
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
            <div className="field-hint" style={{ marginBottom: 8 }}>
              Backup terakhir: {new Date(settings.lastDriveBackupAt).toLocaleString('id-ID')}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn--primary btn--sm" style={{ flex: 1 }} onClick={handleDriveBackup} disabled={busy}>
              <CloudUpload size={15} /> Backup ke Drive
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={handleDriveRestore} disabled={busy}>
              Pulihkan Drive
            </button>
          </div>
        </div>
      </div>

      {/* App Version, Updates, Cache Reset & APK Download */}
      <div className="card">
        <div className="section-header">
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Smartphone size={18} color="var(--grain)" /> Versi Aplikasi & Pembaruan
          </h2>
          <span className="badge badge--leaf">v{APP_VERSION}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleCheckUpdate} disabled={busy}>
            <RefreshCw size={14} /> Cek Update
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={handleDownloadApk} disabled={busy}>
            <Download size={14} /> Download APK
          </button>
        </div>

        {!Capacitor.isNativePlatform() && (
          <button
            type="button"
            className="btn btn--secondary btn--sm btn--full"
            onClick={() => {
              showToast('Mereset cache web tanpa menghapus data penelitian...', 'info');
              void applyWebUpdateAndResetCache();
            }}
          >
            <RefreshCw size={14} /> Reset Cache Browser & Muat Versi Baru
          </button>
        )}
      </div>

      {/* Manage Projects */}
      <div className="card">
        <div className="section-header">
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FolderCog size={18} color="var(--grain)" /> Kelola Daftar Proyek ({projects.length})
          </h2>
        </div>
        {projects.length === 0 ? (
          <div className="field-hint">Belum ada proyek tersimpan.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {projects.map((p) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
                  <div className="field-hint">
                    {p.commodity} • {p.designType} • {p.replications} ulangan
                    {p.collabCode ? ` • Kode: ${p.collabCode}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEditProject(p)}>
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    style={{ color: 'var(--rust)' }}
                    onClick={() => setConfirmProject({ id: p.id, name: p.name })}
                    title="Hapus proyek"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsed Developer Override (only shown in local dev mode) */}
      {import.meta.env.DEV && (
        <details className="card" style={{ fontSize: 13 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--ink-soft)' }}>
            Konfigurasi Developer (Mode Dev Lokal)
          </summary>
          <div style={{ marginTop: 12 }}>
            <div className="field-group">
              <label className="field-label">URL Server Template & Tim</label>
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
