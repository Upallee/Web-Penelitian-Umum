import { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Clock, Download, Image as ImageIcon, Pencil, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  downloadDriveFileBlobUrl,
  getValidGoogleAccessToken,
} from '../services/googleDriveBackup';
import type { ObservationEntry, ParameterDefinition, ResearchProject } from '../types/research';
import { formatPlotDisplay, todayIso } from '../utils/designUtils';
import { formatScheduleLabel } from '../services/rekapEngine';

interface Props {
  project: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  labelMode: 'lahan' | 'skripsi';
  onEditEntry: (entry: ObservationEntry) => void;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

function formatDayHeading(dateIso: string): string {
  if (!dateIso) return 'Tanggal Tidak Diketahui';
  const today = todayIso();
  const parsed = new Date(`${dateIso}T00:00:00`);
  const formatted = Number.isNaN(parsed.getTime())
    ? dateIso
    : parsed.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  return dateIso === today ? `Hari Ini • ${formatted}` : formatted;
}

export function RiwayatPage({
  project,
  parameters,
  entries,
  labelMode,
  onEditEntry,
  onDeleteEntry,
}: Props) {
  const [filterParamId, setFilterParamId] = useState<string>('all');
  const [confirmEntry, setConfirmEntry] = useState<{ id: string; label: string } | null>(null);
  const [previewEntry, setPreviewEntry] = useState<{
    entry: ObservationEntry;
    title: string;
    fileName: string;
  } | null>(null);
  const [fullImageUrl, setFullImageUrl] = useState<string | null>(null);
  const [loadingFullImage, setLoadingFullImage] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrlToRevoke: string | null = null;

    if (!previewEntry) {
      setFullImageUrl(null);
      setLoadingFullImage(false);
      setPhotoError(null);
      return;
    }

    const { entry } = previewEntry;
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
  }, [previewEntry]);

  const handleDownloadPreviewPhoto = async () => {
    if (!fullImageUrl || !previewEntry) return;
    const fileName = previewEntry.fileName || `AgroNote_Foto_${Date.now()}.jpg`;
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
          path: fileName,
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({
          title: fileName,
          url: written.uri,
        });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal mengunduh foto.');
    }
  };

  const groupedByDay = useMemo(() => {
    const filtered =
      filterParamId === 'all'
        ? entries
        : entries.filter((e) => e.parameterId === filterParamId);
    const sorted = [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 150);

    const groups = new Map<string, ObservationEntry[]>();
    for (const entry of sorted) {
      const dayKey = entry.dateObserved || entry.updatedAt.slice(0, 10);
      const list = groups.get(dayKey) || [];
      list.push(entry);
      groups.set(dayKey, list);
    }

    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [entries, filterParamId]);

  if (!project) {
    return (
      <div className="page-container">
        <div className="card">Pilih atau buat penelitian terlebih dahulu di tab Beranda.</div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="card">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 17.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={18} color="var(--leaf)" /> Riwayat ({entries.length})
          </h2>
          <span className="badge badge--leaf">Tersimpan</span>
        </div>
        <select
          className="select"
          value={filterParamId}
          onChange={(e) => setFilterParamId(e.target.value)}
        >
          <option value="all">Semua Parameter</option>
          {parameters.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {groupedByDay.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--ink-soft)', padding: 24 }}>
          Belum ada riwayat pengamatan pada filter ini.
        </div>
      ) : (
        groupedByDay.map(([dayKey, dayEntries]) => (
          <div key={dayKey} className="timeline-group">
            <div className="timeline-date">
              {formatDayHeading(dayKey)} ({dayEntries.length})
            </div>
            <div className="timeline-list">
              {dayEntries.map((entry) => {
                const param = parameters.find((p) => p.id === entry.parameterId);
                const plotText = formatPlotDisplay(entry.replication, entry.treatmentCode, project, labelMode);
                return (
                  <div key={entry.id} className="timeline-item">
                    <span className="timeline-dot" aria-hidden="true" />
                    <div className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>
                            {param?.name || entry.parameterKey}
                            {entry.scheduleSlot !== 'default' && param
                              ? ` (${formatScheduleLabel(param, entry.scheduleSlot)})`
                              : ''}
                          </div>
                          <div className="field-hint">
                            <span className="mono">{plotText}</span>
                            {entry.sampleIndex ? ` • Sampel ${entry.sampleIndex}` : ''}
                            {` • ${entry.dateObserved}`}
                            {entry.surveyor ? ` • ${entry.surveyor}` : ''}
                          </div>
                        </div>
                        <span className="badge badge--leaf" style={{ fontSize: 13 }}>
                          {entry.primaryValue !== null ? `${entry.primaryValue} ${param?.unit || ''}` : 'Tersimpan'}
                        </span>
                      </div>

                      {entry.note && (
                        <div style={{ marginTop: 6, fontSize: 13, color: 'var(--ink-soft)' }}>
                          Catatan: {entry.note}
                        </div>
                      )}

                      {(entry.photoDataUrl || entry.driveFileId) && (
                        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                          {entry.photoDataUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewEntry({
                                  entry,
                                  title: `${param?.name || entry.parameterKey} • ${plotText}`,
                                  fileName:
                                    entry.driveFileName ||
                                    `${plotText}_${entry.dateObserved}.jpg`.replace(/[^\w.-]+/g, '_'),
                                })
                              }
                              style={{
                                padding: 0,
                                border: '1px solid var(--line)',
                                borderRadius: 6,
                                overflow: 'hidden',
                                background: 'transparent',
                                cursor: 'pointer',
                                position: 'relative',
                              }}
                              title="Ketuk untuk lihat & download foto penuh"
                            >
                              <img
                                src={entry.photoDataUrl}
                                alt="Foto lapangan"
                                style={{ width: 120, height: 80, objectFit: 'cover', display: 'block' }}
                              />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() =>
                                setPreviewEntry({
                                  entry,
                                  title: `${param?.name || entry.parameterKey} • ${plotText}`,
                                  fileName:
                                    entry.driveFileName ||
                                    `${plotText}_${entry.dateObserved}.jpg`.replace(/[^\w.-]+/g, '_'),
                                })
                              }
                            >
                              <ImageIcon size={14} /> Lihat Foto di Drive
                            </button>
                          )}
                          {entry.driveFileId && (
                            <span className="field-hint" style={{ fontSize: 11.5 }}>
                              Tersimpan di Drive
                            </span>
                          )}
                        </div>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => onEditEntry(entry)}>
                          <Pencil size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() =>
                            setConfirmEntry({
                              id: entry.id,
                              label: `${param?.name || entry.parameterKey} pada ${plotText}`,
                            })
                          }
                        >
                          <Trash2 size={14} /> Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      <ConfirmModal
        open={Boolean(confirmEntry)}
        title="Hapus Catatan?"
        message={confirmEntry ? `Hapus catatan pengamatan ${confirmEntry.label}?` : ''}
        onCancel={() => setConfirmEntry(null)}
        onConfirm={() => {
          if (confirmEntry) {
            void onDeleteEntry(confirmEntry.id);
            setConfirmEntry(null);
          }
        }}
      />

      {previewEntry && (
        <div
          className="modal-overlay"
          onClick={() => setPreviewEntry(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1200,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '90vh',
              overflow: 'auto',
              padding: 16,
            }}
          >
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{previewEntry.title}</div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setPreviewEntry(null)}
                aria-label="Tutup preview foto"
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
                alt={previewEntry.title}
                style={{
                  width: '100%',
                  maxHeight: '62vh',
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  background: '#000',
                }}
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 12 }}>
              <span className="field-hint" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                {previewEntry.fileName}
              </span>
              {fullImageUrl && (
                <button type="button" className="btn btn--primary btn--sm" onClick={() => void handleDownloadPreviewPhoto()}>
                  <Download size={14} /> Download Foto
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
