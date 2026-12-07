import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, Globe, UserPlus, Users } from 'lucide-react';
import { APP_VERSION, fetchLatestGithubRelease, normalizeGithubRepo } from '../services/appUpdater';
import { SYSTEM_CONFIG } from '../services/appConfig';
import { OAUTH_REDIRECT_STARTED } from '../services/googleDriveBackup';

interface Props {
  showSplashOnly: boolean;
  githubRepo: string;
  defaultGoogleClientId: string;
  onCreateLocalAccount: (name: string, institution: string) => Promise<void>;
  onGoogleLogin: (clientId: string) => Promise<void>;
  onJoinResearch: (code: string, memberName: string) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function OpeningScreen({
  showSplashOnly,
  githubRepo,
  defaultGoogleClientId,
  onCreateLocalAccount,
  onGoogleLogin,
  onJoinResearch,
  onSkip,
}: Props) {
  const [mode, setMode] = useState<'local' | 'google' | 'join'>('local');
  const [localName, setLocalName] = useState('');
  const [institution, setInstitution] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [apkUrl, setApkUrl] = useState<string | null>(null);

  const effectiveClientId = (defaultGoogleClientId || SYSTEM_CONFIG.googleClientId).trim();
  const effectiveRepo = normalizeGithubRepo(githubRepo || SYSTEM_CONFIG.githubRepo);

  useEffect(() => {
    if (!effectiveRepo || Capacitor.isNativePlatform()) return;
    fetchLatestGithubRelease(effectiveRepo).then((rel) => {
      if (rel) setApkUrl(rel.apkUrl || rel.releaseUrl);
    });
  }, [effectiveRepo]);

  if (showSplashOnly) {
    return (
      <div className="splash-overlay" aria-label="Membuka AgroNote">
        <div
          className="splash-logo"
          style={{ background: '#F3F4EE', border: '2px solid rgba(255,255,255,0.45)', padding: 8 }}
        >
          <img src="/logo.png" alt="Logo AgroNote" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>
        <h1 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 700, letterSpacing: '-0.01em' }}>
          AgroNote
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: '#CDE0CF' }}>
          Catatan Lapangan & Rekap Penelitian Agroteknologi
        </p>
        <div style={{ marginTop: 24, fontSize: 12, opacity: 0.75 }} className="mono">
          v{APP_VERSION} • Memuat data penelitian...
        </div>
      </div>
    );
  }

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localName.trim()) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onCreateLocalAccount(localName.trim(), institution.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun lokal.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    if (!effectiveClientId) {
      setErrorMsg('Login Google belum dikonfigurasi pada build ini (VITE_GOOGLE_CLIENT_ID belum diisi oleh developer).');
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      await onGoogleLogin(effectiveClientId);
    } catch (err) {
      if (err instanceof Error && err.message === OAUTH_REDIRECT_STARTED) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal login via Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || !joinName.trim()) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onJoinResearch(joinCode.trim().toUpperCase(), joinName.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kode penelitian tidak ditemukan atau server tidak terjangkau.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="opening-screen">
      <div className="opening-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              background: '#F3F4EE',
              border: '1px solid var(--line)',
              padding: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <img src="/logo.png" alt="Logo AgroNote" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>Selamat Datang di AgroNote</h1>
            <div className="field-hint">
              Catat data lahan lebih cepat, offline-first, & siap ekspor Excel.
            </div>
          </div>
        </div>

        <div className="chip-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`chip ${mode === 'local' ? 'chip--active' : ''}`}
            onClick={() => {
              setMode('local');
              setErrorMsg('');
            }}
          >
            <UserPlus size={14} /> Akun Lokal
          </button>
          <button
            type="button"
            className={`chip ${mode === 'google' ? 'chip--active' : ''}`}
            onClick={() => {
              setMode('google');
              setErrorMsg('');
            }}
          >
            <Globe size={14} /> Login Google
          </button>
          <button
            type="button"
            className={`chip ${mode === 'join' ? 'chip--active' : ''}`}
            onClick={() => {
              setMode('join');
              setErrorMsg('');
            }}
          >
            <Users size={14} /> Gabung Tim
          </button>
        </div>

        {errorMsg && (
          <div className="danger-banner" style={{ marginBottom: 12 }}>
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'local' && (
          <form onSubmit={handleLocalSubmit}>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
              Buat profil peneliti langsung di HP Anda. Data penelitian tersimpan aman di perangkat.
            </p>
            <div className="field-group">
              <label className="field-label">Nama Peneliti *</label>
              <input
                className="input"
                required
                placeholder="Mis. Hafiz"
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Kampus / Instansi (opsional)</label>
              <input
                className="input"
                placeholder="Mis. Agroteknologi"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
              {busy ? 'Menyiapkan...' : 'Mulai dengan Akun Lokal'}
            </button>
          </form>
        )}

        {mode === 'google' && (
          <div>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 14 }}>
              Klik tombol di bawah untuk memilih akun Google Anda dan mengizinkan akses Google Drive. Jika akun tersebut sudah memiliki backup penelitian, datanya otomatis dipulihkan.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={handleGoogleClick}
              disabled={busy}
            >
              <Globe size={17} />
              {busy ? 'Menghubungkan Google...' : 'Masuk dengan Google'}
            </button>
          </div>
        )}

        {mode === 'join' && (
          <form onSubmit={handleJoinSubmit}>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
              Diminta rekan membantu pengamatan? Masukkan kode penelitian dari rekan Anda lalu isi nama Anda.
            </p>
            <div className="field-group">
              <label className="field-label">Kode Penelitian *</label>
              <input
                className="input mono"
                required
                placeholder="Mis. AGRO-7K4M"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Nama Anda *</label>
              <input
                className="input"
                required
                placeholder="Mis. Budi"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
              {busy ? 'Menghubungkan...' : 'Gabung ke Penelitian'}
            </button>
          </form>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, gap: 8, flexWrap: 'wrap' }}>
          {apkUrl && !Capacitor.isNativePlatform() ? (
            <a
              href={apkUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn--secondary btn--sm"
              style={{ textDecoration: 'none' }}
            >
              <Download size={14} /> Download APK Android
            </a>
          ) : (
            <span className="field-hint mono">v{APP_VERSION}</span>
          )}
          <button type="button" className="btn btn--ghost btn--sm" onClick={onSkip}>
            Lewati dulu →
          </button>
        </div>
      </div>
    </div>
  );
}
