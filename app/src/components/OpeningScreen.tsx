import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, CheckCircle2, Download, Globe, ShieldAlert, UserPlus, Users, X } from 'lucide-react';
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
}

export function OpeningScreen({
  showSplashOnly,
  githubRepo,
  defaultGoogleClientId,
  onCreateLocalAccount,
  onGoogleLogin,
  onJoinResearch,
}: Props) {
  const [mode, setMode] = useState<'local' | 'google' | 'join'>('local');
  const [localName, setLocalName] = useState('');
  const [institution, setInstitution] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [apkUrl, setApkUrl] = useState<string | null>(null);
  const [consentModal, setConsentModal] = useState<'local' | 'google' | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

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

  const handleLocalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!localName.trim()) return;
    setErrorMsg('');
    setConsentChecked(false);
    setConsentModal('local');
  };

  const confirmProceedLocal = async () => {
    if (!consentChecked || !localName.trim()) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onCreateLocalAccount(localName.trim(), institution.trim());
      setConsentModal(null);
    } catch (err) {
      setConsentModal(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun lokal.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = () => {
    if (!effectiveClientId) {
      setErrorMsg('Login Google belum dikonfigurasi pada build ini (VITE_GOOGLE_CLIENT_ID belum diisi oleh developer).');
      return;
    }
    setErrorMsg('');
    setConsentChecked(false);
    setConsentModal('google');
  };

  const confirmProceedGoogle = async () => {
    if (!consentChecked) return;
    if (!effectiveClientId) {
      setConsentModal(null);
      setErrorMsg('Login Google belum dikonfigurasi pada build ini (VITE_GOOGLE_CLIENT_ID belum diisi oleh developer).');
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      await onGoogleLogin(effectiveClientId);
      setConsentModal(null);
    } catch (err) {
      if (err instanceof Error && err.message === OAUTH_REDIRECT_STARTED) {
        return;
      }
      setConsentModal(null);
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
          <div className="field-hint" style={{ display: 'flex', gap: 10 }}>
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--leaf-dark)' }}>
              Privacy Policy
            </a>
            <a href="/terms.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--leaf-dark)' }}>
              Terms of Service
            </a>
          </div>
        </div>
      </div>

      {consentModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="consent-modal-title">
          <div className="modal-sheet">
            <div className="section-header" style={{ marginBottom: 12 }}>
              <h2
                id="consent-modal-title"
                style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}
              >
                {consentModal === 'local' ? (
                  <ShieldAlert size={20} color="var(--grain)" />
                ) : (
                  <CheckCircle2 size={20} color="var(--leaf)" />
                )}
                {consentModal === 'local'
                  ? 'Informasi Akun Lokal & Penyimpanan'
                  : 'Informasi Akun Google & Backup'}
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => !busy && setConsentModal(null)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            {consentModal === 'local' ? (
              <div className="card" style={{ background: 'var(--surface-muted)', marginBottom: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>
                  Bagaimana Akun Lokal Bekerja?
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6, color: 'var(--ink)' }}>
                  <li>
                    <strong>Data disimpan di perangkat ini saja:</strong> Proyek, denah petak, catatan pengamatan, dan foto tersimpan secara lokal di HP/browser ini dan <strong>tidak disimpan di server developer</strong>.
                  </li>
                  <li>
                    <strong>Risiko hilang jika cache/aplikasi dihapus:</strong> Jika Anda membersihkan data browser, meng-<em>uninstall</em> aplikasi, atau berganti perangkat tanpa backup, data lokal tidak dapat dipulihkan dari server.
                  </li>
                  <li>
                    <strong>Bisa aktifkan Auto Backup Google Drive nanti:</strong> Setelah masuk, Anda tetap dapat menghubungkan akun Google dan mengaktifkan <strong>Auto Backup ke Google Drive</strong> kapan saja di menu <strong>Akun</strong>, atau rutin memakai fitur <strong>Ekspor Backup (.json)</strong>.
                  </li>
                </ul>
              </div>
            ) : (
              <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)', marginBottom: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, color: 'var(--leaf-dark)' }}>
                  Penyimpanan Lebih Aman dengan Akun Google
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6, color: 'var(--ink)' }}>
                  <li>
                    <strong>Offline di lahan + Auto Backup ke Google Drive Anda:</strong> Data tetap tersimpan di perangkat agar bisa dipakai tanpa sinyal di lapangan, lalu otomatis dicadangkan ke Google Drive pribadi Anda (<code>AgroNote_AutoBackup.json</code>).
                  </li>
                  <li>
                    <strong>Mudah dipulihkan saat ganti HP:</strong> Cukup masuk kembali dengan akun Google yang sama untuk memulihkan proyek dan catatan pengamatan Anda.
                  </li>
                  <li>
                    <strong>Privasi terjaga:</strong> AgroNote hanya mengakses file backup AgroNote sendiri (tidak melihat file lain di Google Drive Anda) dan tidak menyimpan data hasil ukur Anda di server developer.
                  </li>
                </ul>
              </div>
            )}

            <div className="warning-banner" style={{ marginBottom: 14, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                Pemberitahuan dari Developer
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.55 }}>
                <li>
                  Karena seluruh data penelitian disimpan di perangkat Anda atau di akun Google Drive pribadi Anda sendiri, <strong>kehilangan data akibat penghapusan cache/aplikasi, kerusakan perangkat, lupa melakukan backup, atau kendala akun Google pengguna berada di luar tanggung jawab developer</strong>.
                </li>
                <li>
                  Pengguna tetap disarankan melakukan ekspor cadangan berkala (<strong>Ekspor Backup .json</strong> atau <strong>Ekspor Excel .xlsx</strong>) untuk keamanan ganda data penelitian penting.
                </li>
                <li>
                  Dengan melanjutkan, Anda memahami{' '}
                  <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 700 }}>
                    Kebijakan Privasi
                  </a>{' '}
                  &amp;{' '}
                  <a href="/terms.html" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 700 }}>
                    Ketentuan Layanan
                  </a>{' '}
                  AgroNote.
                </li>
              </ul>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 13.5,
                fontWeight: 600,
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--line-strong)',
                background: consentChecked ? 'var(--leaf-light)' : 'var(--surface)',
                marginBottom: 14,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                style={{ marginTop: 2, width: 18, height: 18, flexShrink: 0 }}
              />
              <span>
                {consentModal === 'local'
                  ? 'Saya telah membaca penjelasan akun lokal dan menyetujui pemberitahuan dari developer di atas.'
                  : 'Saya sudah membaca dan menyetujui ketentuan penyimpanan data serta pemberitahuan dari developer di atas.'}
              </span>
            </label>

            {consentModal === 'local' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn--primary btn--full"
                  disabled={!consentChecked || busy}
                  onClick={confirmProceedGoogle}
                >
                  <Globe size={16} />
                  {busy ? 'Menghubungkan Google...' : 'Masuk lewat Google (Disarankan)'}
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--full"
                  disabled={!consentChecked || busy}
                  onClick={confirmProceedLocal}
                >
                  {busy ? 'Menyiapkan akun lokal...' : 'Tetap Lanjut Akun Lokal'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--primary btn--full"
                disabled={!consentChecked || busy}
                onClick={confirmProceedGoogle}
              >
                {busy ? 'Menghubungkan Google...' : 'Lanjut / Oke'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
