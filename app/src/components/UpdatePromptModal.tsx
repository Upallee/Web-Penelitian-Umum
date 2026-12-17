import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Download, ExternalLink, PackageCheck, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  downloadApkInApp,
  installDownloadedApk,
  type ApkDownloadProgress,
  type UpdateAvailableInfo,
} from '../services/appUpdater';

interface Props {
  updateInfo: UpdateAvailableInfo | null;
  updating: boolean;
  onUpdateNow: () => Promise<void>;
  onLater: () => void;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdatePromptModal({ updateInfo, updating, onUpdateNow, onLater }: Props) {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<ApkDownloadProgress>({ percent: 0, receivedBytes: 0, totalBytes: 0 });
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);
  const [needsPermHint, setNeedsPermHint] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setDownloading(false);
    setProgress({ percent: 0, receivedBytes: 0, totalBytes: 0 });
    setDownloadedPath(null);
    setNeedsPermHint(false);
    setErrorMsg('');
  }, [updateInfo]);

  if (!updateInfo) return null;

  const isApk = updateInfo.source === 'github_apk';
  const canInAppDownload = isApk && Capacitor.isNativePlatform() && Boolean(updateInfo.isDirectApk && updateInfo.downloadUrl);

  const handleStartInAppDownload = async () => {
    if (!updateInfo.downloadUrl) return;
    setErrorMsg('');
    setNeedsPermHint(false);
    setDownloading(true);
    try {
      const res = await downloadApkInApp(updateInfo.downloadUrl, (p) => {
        setProgress(p);
      });
      setDownloadedPath(res.filePath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh APK pembaruan.');
    } finally {
      setDownloading(false);
    }
  };

  const handleInstallApk = async () => {
    if (!downloadedPath) return;
    setErrorMsg('');
    try {
      const res = await installDownloadedApk(downloadedPath);
      if (res.needsPermission) {
        setNeedsPermHint(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka installer Android.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--leaf)" /> Pembaruan Tersedia
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onLater}
            disabled={downloading}
            aria-label="Tutup"
          >
            <X size={16} />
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
              ? updateInfo.notes || 'Unduh pembaruan langsung di dalam aplikasi lalu pasang tanpa membuka browser.'
              : 'Klik "Update Sekarang" untuk mereset cache browser secara otomatis dan memuat versi terbaru tanpa menghapus data penelitian Anda.'}
          </p>
        </div>

        {downloading && (
          <div className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span>Mengunduh APK pembaruan...</span>
              <strong className="mono">
                {progress.percent}%
                {progress.totalBytes > 0
                  ? ` (${formatMb(progress.receivedBytes)} / ${formatMb(progress.totalBytes)})`
                  : ` (${formatMb(progress.receivedBytes)})`}
              </strong>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
        )}

        {downloadedPath && !downloading && (
          <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={18} color="var(--leaf-dark)" />
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              File APK selesai diunduh! Ketuk <strong>Install Sekarang</strong> untuk memperbarui aplikasi.
            </span>
          </div>
        )}

        {needsPermHint && (
          <div className="warning-banner" style={{ marginBottom: 14 }}>
            <span>
              Aktifkan izin <strong>&ldquo;Izinkan dari sumber ini&rdquo;</strong> pada Pengaturan Android yang terbuka, lalu kembali ke sini dan ketuk <strong>Install Sekarang</strong>.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="danger-banner" style={{ marginBottom: 14, flexDirection: 'column', gap: 8 }}>
            <span>{errorMsg}</span>
            {updateInfo.downloadUrl && (
              <a
                href={updateInfo.downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn--secondary btn--sm"
                style={{ textDecoration: 'none', alignSelf: 'flex-start' }}
              >
                <ExternalLink size={14} /> Buka Link Download di Browser
              </a>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn--secondary"
            style={{ flex: 1 }}
            onClick={onLater}
            disabled={updating || downloading}
          >
            Nanti
          </button>

          {canInAppDownload ? (
            downloadedPath ? (
              <button
                type="button"
                className="btn btn--primary"
                style={{ flex: 1 }}
                onClick={handleInstallApk}
              >
                <PackageCheck size={16} /> Install Sekarang
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                style={{ flex: 1 }}
                onClick={handleStartInAppDownload}
                disabled={downloading}
              >
                <Download size={16} /> {downloading ? `${progress.percent}%...` : 'Download Update'}
              </button>
            )
          ) : (
            <button
              type="button"
              className="btn btn--primary"
              style={{ flex: 1 }}
              onClick={onUpdateNow}
              disabled={updating}
            >
              <RefreshCw size={15} />
              {updating ? 'Memproses...' : isApk ? 'Unduh Update' : 'Update Sekarang'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
