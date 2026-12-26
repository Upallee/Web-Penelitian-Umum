import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, CheckCircle2, Download, LogIn, ShieldAlert, UserPlus, X } from 'lucide-react';
import { APP_VERSION } from '../services/appUpdater';
import { SYSTEM_CONFIG } from '../services/appConfig';
import { OAUTH_REDIRECT_STARTED } from '../services/googleDriveBackup';
import { forgotPassword, resetPasswordWithOtp } from '../services/serverApi';
import { BrandMark } from './BrandMark';

export interface RegisterFormPayload {
  name: string;
  username: string;
  email: string;
  institution: string;
  password: string;
}

interface Props {
  showSplashOnly: boolean;
  githubRepo: string;
  defaultGoogleClientId: string;
  onLoginAccount: (identifier: string, password: string) => Promise<void>;
  onRegisterAccount: (payload: RegisterFormPayload) => Promise<void>;
  onGoogleLogin: (clientId: string) => Promise<void>;
  onJoinResearch: (code: string, memberName: string) => Promise<void>;
}

function GoogleLogoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path
        fill="#EA4335"
        d="M12 5.04c1.94 0 3.51.68 4.6 1.72l3.43-3.43C17.95 1.39 15.24 0 12 0 7.31 0 3.25 2.69 1.28 6.61l4.02 3.12C6.24 6.86 8.88 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.88 3.01c2.26-2.09 3.54-5.17 3.54-8.83z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.27c-.24-.71-.38-1.48-.38-2.27s.14-1.56.38-2.27L1.28 6.61A11.97 11.97 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.02-3.12z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.95-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.12 0-5.76-1.82-6.7-4.69l-4.02 3.12C3.25 21.31 7.31 24 12 24z"
      />
    </svg>
  );
}

export function OpeningScreen({
  showSplashOnly,
  githubRepo,
  defaultGoogleClientId,
  onLoginAccount,
  onRegisterAccount,
  onGoogleLogin,
  onJoinResearch,
}: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'join'>('login');
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [joinCode, setJoinCode] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPw, setForgotNewPw] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotMsg, setForgotMsg] = useState('');
  const [joinName, setJoinName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const panelInnerRef = useRef<HTMLDivElement | null>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = panelInnerRef.current;
    if (!el) return;
    const measure = () => setPanelHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, [mode, forgotOpen, errorMsg]);
  const [consentModal, setConsentModal] = useState<'signup' | 'google' | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const effectiveClientId = (defaultGoogleClientId || SYSTEM_CONFIG.googleClientId).trim();
  void githubRepo;

  if (showSplashOnly) {
    return (
      <div className="splash-overlay" aria-label="Membuka AgroNote">
        <div className="splash-logo">
          <BrandMark size={56} iconSize={30} radius={16} />
        </div>
        <h1 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em' }}>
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

  const toFriendlyAuthError = (raw: unknown, fallback: string): string => {
    const msg = raw instanceof Error ? raw.message : String(raw || '');
    const low = msg.toLowerCase();
    if (!msg) return fallback;
    if (low.includes('failed to fetch') || low.includes('network') || low.includes('load failed')) {
      return 'Koneksi ke server terputus. Pastikan internet Anda aktif lalu coba lagi ya.';
    }
    if (low.includes('password') && (low.includes('salah') || low.includes('invalid') || low.includes('401'))) {
      return 'Ups, username/email atau password kurang tepat. Coba periksa kembali atau gunakan "Lupa Password?".';
    }
    if (low.includes('belum diatur') || low.includes('server')) {
      return 'Server belum terhubung. Coba periksa koneksi internet atau coba beberapa saat lagi.';
    }
    return msg;
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !loginPassword) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onLoginAccount(identifier.trim(), loginPassword);
    } catch (err) {
      setErrorMsg(toFriendlyAuthError(err, 'Ups, username/email atau password kurang tepat.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!fullName.trim() || !username.trim() || !email.trim() || !signupPassword) {
      setErrorMsg('Lengkapi seluruh kolom yang wajib diisi.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      setErrorMsg('Username harus 3–30 karakter (huruf, angka, titik, garis bawah, atau strip).');
      return;
    }
    if (signupPassword.length < 6) {
      setErrorMsg('Password minimal 6 karakter.');
      return;
    }
    if (signupPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi password tidak cocok.');
      return;
    }
    setConsentChecked(false);
    setConsentModal('signup');
  };

  const confirmProceedSignup = async () => {
    if (!consentChecked) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await onRegisterAccount({
        name: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        institution: institution.trim(),
        password: signupPassword,
      });
      setConsentModal(null);
    } catch (err) {
      setConsentModal(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mendaftarkan akun.');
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
      <div className="opening-card opening-card--glow">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <BrandMark size={46} iconSize={24} radius={14} />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>
              {mode === 'signup' ? 'Daftar Akun AgroNote' : mode === 'join' ? 'Gabung Penelitian Tim' : 'Masuk ke AgroNote'}
            </h1>
            <div className="field-hint">
              Catat data lahan lebih cepat, offline-first, &amp; siap ekspor Excel.
            </div>
          </div>
        </div>

        <div className="segmented segmented--3 segmented--morph" style={{ marginBottom: 16 }}>
          <span
            className="segmented__thumb"
            aria-hidden="true"
            style={{
              transform: `translateX(${mode === 'login' ? '0%' : mode === 'signup' ? '100%' : '200%'})`,
            }}
          />
          <button
            type="button"
            className={`segmented__btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={`segmented__btn ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
            }}
          >
            Daftar Akun
          </button>
          <button
            type="button"
            className={`segmented__btn ${mode === 'join' ? 'active' : ''}`}
            onClick={() => {
              setMode('join');
              setErrorMsg('');
            }}
          >
            Gabung Tim
          </button>
        </div>

        {errorMsg && (
          <div className="danger-banner" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
            {mode === 'login' && errorMsg.toLowerCase().includes('password') && !forgotOpen && (
              <button
                type="button"
                onClick={() => {
                  setForgotOpen(true);
                  setForgotMsg('');
                }}
                style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', fontWeight: 800, fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
              >
                Reset password via Email OTP →
              </button>
            )}
          </div>
        )}

        <div
          className="opening-panel-stage"
          style={{ height: panelHeight !== null ? `${panelHeight}px` : 'auto' }}
        >
          <div ref={panelInnerRef}>
        {mode === 'login' && (
          <div key="panel-login" className="opening-panel-morph">
            <form onSubmit={handleLoginSubmit}>
              <div className="field-group">
                <label className="field-label">Username atau Email *</label>
                <input
                  className="input"
                  required
                  autoComplete="username"
                  placeholder="Mis. hafiz_agro atau email@kampus.ac.id"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label">Password *</label>
                <input
                  type="password"
                  className="input"
                  required
                  autoComplete="current-password"
                  placeholder="Masukkan password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                <LogIn size={16} /> {busy ? 'Memproses...' : 'Login'}
              </button>
            </form>

            <div style={{ textAlign: 'right', marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setForgotOpen((v) => !v);
                  setForgotMsg('');
                }}
                style={{ background: 'none', border: 'none', color: 'var(--leaf)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
              >
                {forgotOpen ? 'Tutup Reset Password' : 'Lupa Password?'}
              </button>
            </div>

            {forgotOpen && (
              <div className="card" style={{ marginTop: 10, background: 'var(--surface-muted)', padding: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>Reset Password via Email OTP</div>
                <div className="field-group" style={{ marginBottom: 8 }}>
                  <input
                    type="email"
                    className="input"
                    placeholder="Email akun terdaftar"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                  />
                </div>
                {!forgotSent ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm btn--full"
                    disabled={busy || !forgotEmail.trim()}
                    onClick={async () => {
                      setBusy(true);
                      setErrorMsg('');
                      try {
                        const res = await forgotPassword(SYSTEM_CONFIG.serverUrl, forgotEmail.trim());
                        setForgotSent(true);
                        setForgotMsg(res.message);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim OTP.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Kirim Kode OTP
                  </button>
                ) : (
                  <>
                    <div className="grid-2" style={{ marginBottom: 8 }}>
                      <input
                        className="input mono"
                        placeholder="Kode OTP 6 digit"
                        value={forgotOtp}
                        onChange={(e) => setForgotOtp(e.target.value)}
                      />
                      <input
                        type="password"
                        className="input"
                        placeholder="Password baru (min 6)"
                        value={forgotNewPw}
                        onChange={(e) => setForgotNewPw(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary btn--sm btn--full"
                      disabled={busy || !forgotOtp.trim() || forgotNewPw.length < 6}
                      onClick={async () => {
                        setBusy(true);
                        setErrorMsg('');
                        try {
                          const res = await resetPasswordWithOtp(SYSTEM_CONFIG.serverUrl, {
                            email: forgotEmail.trim(),
                            otp: forgotOtp.trim(),
                            newPassword: forgotNewPw,
                          });
                          setForgotMsg(res.message);
                          setForgotSent(false);
                          setForgotOtp('');
                          setForgotNewPw('');
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Gagal reset password.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Simpan Password Baru
                    </button>
                  </>
                )}
                {forgotMsg && <div className="field-hint" style={{ color: 'var(--leaf)', marginTop: 6 }}>{forgotMsg}</div>}
              </div>
            )}

            <div style={{ textAlign: 'center', margin: '12px 0', fontSize: 13, color: 'var(--ink-soft)' }}>
              Belum punya akun?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMsg('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--leaf-dark)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: 13,
                }}
              >
                Daftar akun
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '10px 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              <span className="field-hint">atau</span>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
            </div>

            <button
              type="button"
              className="btn btn--secondary btn--full"
              onClick={handleGoogleClick}
              disabled={busy}
            >
              <GoogleLogoIcon />
              <span>{busy ? 'Menghubungkan Google...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        )}

        {mode === 'signup' && (
          <div key="panel-signup" className="opening-panel-morph">
            <form onSubmit={handleSignupSubmit}>
              <div className="field-group">
                <label className="field-label">Nama Lengkap *</label>
                <input
                  className="input"
                  required
                  placeholder="Mis. Hafiz Naufal"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label">Username *</label>
                  <input
                    className="input mono"
                    required
                    autoComplete="username"
                    placeholder="hafiz_agro"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Instansi</label>
                  <input
                    className="input"
                    placeholder="Kampus / Lembaga"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                  />
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">Email *</label>
                <input
                  type="email"
                  className="input"
                  required
                  autoComplete="email"
                  placeholder="email@contoh.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label">Password *</label>
                  <input
                    type="password"
                    className="input"
                    required
                    autoComplete="new-password"
                    placeholder="Min. 6 karakter"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Konfirmasi Password *</label>
                  <input
                    type="password"
                    className="input"
                    required
                    autoComplete="new-password"
                    placeholder="Ulangi password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                <UserPlus size={16} /> {busy ? 'Mendaftarkan...' : 'Daftar Akun'}
              </button>
            </form>

            <div style={{ textAlign: 'center', margin: '12px 0', fontSize: 13, color: 'var(--ink-soft)' }}>
              Sudah punya akun?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--leaf-dark)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: 13,
                }}
              >
                Login di sini
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '10px 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              <span className="field-hint">atau</span>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
            </div>

            <button
              type="button"
              className="btn btn--secondary btn--full"
              onClick={handleGoogleClick}
              disabled={busy}
            >
              <GoogleLogoIcon />
              <span>{busy ? 'Menghubungkan Google...' : 'Daftar dengan Google'}</span>
            </button>
          </div>
        )}

        {mode === 'join' && (
          <form key="panel-join" className="opening-panel-morph" onSubmit={handleJoinSubmit}>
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
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 16, gap: 10, textAlign: 'center' }}>
          {!Capacitor.isNativePlatform() ? (
            <a
              href="/download.html"
              className="btn btn--secondary btn--sm"
              style={{ textDecoration: 'none' }}
            >
              <Download size={14} /> Install App
            </a>
          ) : (
            <span className="field-hint mono">v{APP_VERSION}</span>
          )}
          <div className="field-hint" style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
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
                {consentModal === 'signup' ? (
                  <ShieldAlert size={20} color="var(--grain)" />
                ) : (
                  <CheckCircle2 size={20} color="var(--leaf)" />
                )}
                {consentModal === 'signup'
                  ? 'Informasi Penyimpanan Data Akun'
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

            {consentModal === 'signup' ? (
              <div className="card" style={{ background: 'var(--surface-muted)', marginBottom: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>
                  Bagaimana Data Penelitian Disimpan?
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6, color: 'var(--ink)' }}>
                  <li>
                    <strong>Identitas akun terdaftar aman:</strong> Akun Anda (username, email, password) terdaftar di server untuk verifikasi kepemilikan profil, sehingga tidak tertukar dengan peneliti lain.
                  </li>
                  <li>
                    <strong>Sinkronisasi antar perangkat:</strong> Data teks, angka pengamatan, dan denah petak disinkronkan sementara melalui jembatan server (maksimal 90 hari tidak aktif) agar Anda dapat melanjutkan pencatatan dari HP maupun laptop dengan akun yang sama. Foto resolusi penuh tidak disimpan permanen di server.
                  </li>
                  <li>
                    <strong>Bisa aktifkan Auto Backup Google Drive:</strong> Setelah masuk, Anda dapat menghubungkan Google Drive di menu <strong>Akun</strong> atau rutin mengekspor cadangan <code>.json</code> / <code>.xlsx</code>.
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
                    <strong>Offline di lahan + Auto Backup ke Google Drive Anda:</strong> Data tetap tersimpan di perangkat agar bisa dipakai tanpa sinyal di lapangan, lalu otomatis dicadangkan ke folder <code>AgroNote</code> di Google Drive pribadi Anda (file backup JSON, rekap Excel, dan foto dokumentasi per parameter).
                  </li>
                  <li>
                    <strong>Sinkronisasi otomatis antar HP &amp; Laptop:</strong> Saat Anda login dengan akun Google yang sama di perangkat lain, data pengamatan disinkronkan via jembatan sinkronisasi sementara (tanpa menyimpan foto resolusi penuh di server) dan foto asli tersimpan aman di Google Drive Anda.
                  </li>
                  <li>
                    <strong>Privasi terjaga:</strong> AgroNote hanya mengakses folder &amp; file yang dibuat oleh AgroNote di Google Drive Anda, tidak melihat file pribadi lainnya.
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
                  Karena penyimpanan utama berada di perangkat Anda, Google Drive pribadi Anda, dan jembatan sinkronisasi sementara (retensi 90 hari tidak aktif), <strong>kehilangan data akibat penghapusan cache/aplikasi sebelum sinkronisasi, kerusakan perangkat, lupa melakukan backup, atau kendala akun Google pengguna berada di luar tanggung jawab developer</strong>.
                </li>
                <li>
                  Pengguna tetap disarankan melakukan ekspor cadangan berkala (<strong>Ekspor Backup .json</strong> atau <strong>Export to Excel .xlsx</strong>) untuk keamanan ganda data penelitian penting.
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
                {consentModal === 'signup'
                  ? 'Saya telah membaca penjelasan penyimpanan data dan menyetujui pemberitahuan dari developer di atas.'
                  : 'Saya sudah membaca dan menyetujui ketentuan penyimpanan data serta pemberitahuan dari developer di atas.'}
              </span>
            </label>

            {consentModal === 'signup' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn--primary btn--full"
                  disabled={!consentChecked || busy}
                  onClick={confirmProceedSignup}
                >
                  {busy ? 'Mendaftarkan akun...' : 'Lanjut Daftar Akun'}
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--full"
                  disabled={!consentChecked || busy}
                  onClick={confirmProceedGoogle}
                >
                  <GoogleLogoIcon />
                  <span>{busy ? 'Menghubungkan Google...' : 'Daftar lewat Google'}</span>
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
