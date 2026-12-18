import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Laptop, Share2, Smartphone, Sparkles, X } from 'lucide-react';
import type { ClientPlatform } from '../services/serverApi';
import { fetchLatestGithubRelease } from '../services/appUpdater';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Props {
  open: boolean;
  platform: ClientPlatform;
  deferredPrompt: BeforeInstallPromptEvent | null;
  githubRepo: string;
  onClose: () => void;
  onInstalled: () => void;
}

export function InstallGuideModal({
  open,
  platform,
  deferredPrompt,
  githubRepo,
  onClose,
  onInstalled,
}: Props) {
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [busyApk, setBusyApk] = useState(false);

  if (!open) return null;

  const isApple = platform === 'ios' || platform === 'mac';
  const isAndroidWeb = platform === 'android_web';

  const handleInstallPwa = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        onInstalled();
        onClose();
        return;
      }
    }
    setShowManualSteps(true);
  };

  const handleOpenAndroidApk = async () => {
    setBusyApk(true);
    try {
      const release = githubRepo ? await fetchLatestGithubRelease(githubRepo) : null;
      const targetUrl = release?.apkUrl || '/download.html';
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      onClose();
    } finally {
      setBusyApk(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="install-guide-title">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h2
            id="install-guide-title"
            style={{ margin: 0, fontSize: 17.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {isAndroidWeb ? (
              <Smartphone size={19} color="var(--leaf)" />
            ) : isApple ? (
              <Share2 size={19} color="var(--gold)" />
            ) : (
              <Laptop size={19} color="var(--leaf)" />
            )}
            {isApple
              ? 'Amankan Data di Perangkat Apple'
              : isAndroidWeb
                ? 'Rekomendasi Penggunaan di Android'
                : 'Pasang AgroNote Web App'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {isApple && (
          <>
            <div className="warning-banner" style={{ marginBottom: 12, flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                Kebijakan Penyimpanan Safari / Apple
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
                Sistem Apple (iOS/macOS Safari) dapat menghapus otomatis data penyimpanan web jika situs tidak dibuka lebih dari <strong>7 hari</strong>. Demi keamanan data penelitian Anda agar permanen dan tetap bisa dipakai offline di lahan, <strong>tambahkan AgroNote ke Layar Utama / Dock (PWA)</strong>.
              </p>
            </div>

            {showManualSteps && (
              <div className="card" style={{ background: 'var(--leaf-soft)', borderColor: 'rgba(63,125,74,0.3)', marginBottom: 12 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 6, color: 'var(--leaf)' }}>
                  {platform === 'ios' ? 'Cara Tambah ke Layar Utama (iPhone/iPad):' : 'Cara Pasang di Mac:'}
                </div>
                {platform === 'ios' ? (
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                    <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bar bawah/atas Safari.</li>
                    <li>Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk <strong>Tambah</strong>.</li>
                  </ol>
                ) : (
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                    <li>Di Safari Mac: klik menu <strong>File → Tambah ke Dock (Add to Dock)</strong>.</li>
                    <li>Atau di Chrome/Edge: klik ikon <strong>Install</strong> di sisi kanan kolom alamat URL.</li>
                  </ol>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn btn--primary btn--full" onClick={handleInstallPwa}>
                <Download size={16} />
                {deferredPrompt ? 'Tambahkan ke Layar Utama Sekarang' : 'Lihat Cara Tambah ke Layar Utama'}
              </button>
              <button type="button" className="btn btn--secondary btn--full" onClick={onClose}>
                Lanjut ke Aplikasi
              </button>
            </div>
          </>
        )}

        {isAndroidWeb && (
          <>
            <div className="warning-banner" style={{ marginBottom: 12, flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                Info Keamanan Data Browser Android
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
                Data yang dicatat lewat browser dapat ikut terhapus jika Anda membersihkan cache/data browser. Untuk perlindungan terbaik, gunakan <strong>Aplikasi Android (APK)</strong>.
              </p>
            </div>

            <div className="card" style={{ background: 'var(--leaf-soft)', borderColor: 'rgba(63,125,74,0.28)', marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 6, color: 'var(--leaf)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} /> Kelebihan Memakai Aplikasi APK:
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                <li>Penyimpanan terpisah penuh dari browser (tidak ikut terhapus saat clear cache Chrome).</li>
                <li>Cek &amp; pasang pembaruan aplikasi langsung dari dalam aplikasi.</li>
                <li>Akses kamera dokumentasi &amp; bagikan file Excel (<code>.xlsx</code>) langsung ke WhatsApp lebih cepat.</li>
              </ul>
            </div>

            {showManualSteps && (
              <div className="card" style={{ background: 'var(--surface-elevated)', marginBottom: 12, fontSize: 13 }}>
                Untuk pasang Web App (PWA): ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan atas Chrome → pilih <strong>Tambahkan ke layar utama / Install app</strong>.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn btn--primary btn--full" onClick={handleOpenAndroidApk} disabled={busyApk}>
                <Download size={16} /> {busyApk ? 'Menyiapkan APK...' : 'Install APK Android (Disarankan)'}
              </button>
              <button type="button" className="btn btn--secondary btn--full" onClick={handleInstallPwa}>
                <CheckCircle2 size={16} /> Install Web App (PWA)
              </button>
              <button type="button" className="btn btn--soft btn--full" onClick={onClose}>
                Lanjut di Browser
              </button>
            </div>
          </>
        )}

        {!isApple && !isAndroidWeb && (
          <>
            <div className="card" style={{ background: 'var(--surface-elevated)', marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 6 }}>
                Tips Keamanan Data di Browser Desktop ({platform === 'windows' ? 'Windows' : 'Desktop'})
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--ink-soft)' }}>
                Data penelitian tersimpan di IndexedDB browser dan berisiko terhapus jika Anda membersihkan <em>Site Data</em> atau memakai mode Incognito. Memasang <strong>AgroNote Web App (PWA)</strong> membuat aplikasi bisa dibuka langsung dari Desktop/Start Menu dan siap offline.
              </p>
            </div>

            {showManualSteps && (
              <div className="card" style={{ background: 'var(--leaf-soft)', borderColor: 'rgba(63,125,74,0.28)', marginBottom: 12, fontSize: 13 }}>
                Klik ikon <strong>Install (⊕ / komputer)</strong> di pojok kanan kolom alamat URL Chrome/Edge, lalu pilih <strong>Install</strong>.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn btn--primary btn--full" onClick={handleInstallPwa}>
                <Download size={16} /> Install Web App (PWA)
              </button>
              <button type="button" className="btn btn--secondary btn--full" onClick={onClose}>
                Lanjut di Browser
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
