import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Download, X } from 'lucide-react';
import {
  downloadDriveFileBlobUrl,
  getValidGoogleAccessToken,
} from '../services/googleDriveBackup';
import type { ObservationEntry } from '../types/research';

interface Props {
  entry: ObservationEntry | null;
  title: string;
  fileName: string;
  onClose: () => void;
}

export function PhotoPreviewModal({ entry, title, fileName, onClose }: Props) {
  const [fullImageUrl, setFullImageUrl] = useState<string | null>(null);
  const [loadingFullImage, setLoadingFullImage] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrlToRevoke: string | null = null;

    if (!entry) {
      setFullImageUrl(null);
      setLoadingFullImage(false);
      setPhotoError(null);
      return;
    }

    setFullImageUrl(entry.photoDataUrl || null);
    setPhotoError(null);

    if (entry.driveFileId) {
      setLoadingFullImage(true);
      void (async () => {
        try {
          const token = await getValidGoogleAccessToken();
          if (!token) {
            if (active && !entry.photoDataUrl) {
              setPhotoError('Sesi Google tidak aktif. Silakan masuk ulang di menu Akun untuk membuka foto penuh.');
            }
            return;
          }
          const blobUrl = await downloadDriveFileBlobUrl(token, entry.driveFileId!);
          if (!active) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          objectUrlToRevoke = blobUrl;
          setFullImageUrl(blobUrl);
        } catch (err) {
          if (active && !entry.photoDataUrl) {
            setPhotoError(err instanceof Error ? err.message : 'Gagal memuat foto dari Google Drive.');
          }
        } finally {
          if (active) setLoadingFullImage(false);
        }
      })();
    }

    return () => {
      active = false;
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };
  }, [entry]);

  if (!entry || typeof document === 'undefined') return null;

  const handleDownload = async () => {
    if (!fullImageUrl) return;
    const safeName = fileName || `AgroNote_Foto_${Date.now()}.jpg`;
    try {
      const res = await fetch(fullImageUrl);
      const blob = await res.blob();
      if (Capacitor.isNativePlatform()) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result || '');
            resolve(raw.includes(',') ? raw.split(',')[1] : raw);
          };
          reader.onerror = () => reject(new Error('Gagal membaca data foto.'));
          reader.readAsDataURL(blob);
        });
        const written = await Filesystem.writeFile({
          path: safeName,
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({
          title: safeName,
          url: written.uri,
        });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal mengunduh foto.');
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 20, 15, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        zIndex: 9999,
      }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '90dvh',
          overflow: 'auto',
          padding: 16,
          margin: 0,
          boxShadow: '0 24px 48px rgba(0,0,0,0.28)',
        }}
      >
        <div className="row-between" style={{ marginBottom: 10, gap: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 15, minWidth: 0, wordBreak: 'break-word' }}>
            {title}
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={onClose}
            aria-label="Tutup preview foto"
            style={{ flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </div>

        {loadingFullImage && (
          <div className="field-hint" style={{ marginBottom: 8 }}>
            Mengambil resolusi penuh dari Google Drive...
          </div>
        )}

        {photoError && (
          <div
            style={{
              marginBottom: 10,
              padding: 10,
              borderRadius: 8,
              background: 'rgba(220,38,38,0.1)',
              color: '#b91c1c',
              fontSize: 13,
            }}
          >
            {photoError}
          </div>
        )}

        {fullImageUrl && (
          <img
            src={fullImageUrl}
            alt={title}
            style={{
              width: '100%',
              maxHeight: '62dvh',
              objectFit: 'contain',
              borderRadius: 8,
              border: '1px solid var(--line)',
              background: '#111',
              display: 'block',
            }}
          />
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 12,
          }}
        >
          <span className="field-hint" style={{ fontSize: 12, wordBreak: 'break-all' }}>
            {fileName}
          </span>
          {fullImageUrl && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => void handleDownload()}
            >
              <Download size={14} /> Download Foto
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
