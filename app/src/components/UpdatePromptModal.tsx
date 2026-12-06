import { RefreshCw, Sparkles, X } from 'lucide-react';
import type { UpdateAvailableInfo } from '../services/appUpdater';

interface Props {
  updateInfo: UpdateAvailableInfo | null;
  updating: boolean;
  onUpdateNow: () => Promise<void>;
  onLater: () => void;
}

export function UpdatePromptModal({ updateInfo, updating, onUpdateNow, onLater }: Props) {
  if (!updateInfo) return null;

  const isApk = updateInfo.source === 'github_apk';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--leaf)" /> Pembaruan Tersedia
          </h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onLater} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)', marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
            {isApk
              ? `Versi baru Android (v${updateInfo.latestVersion}) tersedia`
              : `Versi terbaru Web/PWA (v${updateInfo.latestVersion}) siap dipasang`}
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-soft)' }}>
            {isApk
              ? updateInfo.notes || 'Unduh APK terbaru dari GitHub Releases untuk mendapatkan fitur dan perbaikan terbaru.'
              : 'Klik "Update Sekarang" untuk mereset cache browser secara otomatis dan memuat versi terbaru tanpa menghapus data penelitian Anda.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn--secondary" style={{ flex: 1 }} onClick={onLater} disabled={updating}>
            Nanti
          </button>
          <button type="button" className="btn btn--primary" style={{ flex: 1 }} onClick={onUpdateNow} disabled={updating}>
            <RefreshCw size={15} />
            {updating ? 'Memproses...' : isApk ? 'Unduh Update' : 'Update Sekarang'}
          </button>
        </div>
      </div>
    </div>
  );
}
