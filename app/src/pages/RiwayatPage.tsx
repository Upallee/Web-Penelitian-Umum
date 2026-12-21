import { useMemo, useState } from 'react';
import { Clock, Image as ImageIcon, Pencil, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { PhotoPreviewModal } from '../components/PhotoPreviewModal';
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

      <PhotoPreviewModal
        entry={previewEntry?.entry || null}
        title={previewEntry?.title || ''}
        fileName={previewEntry?.fileName || ''}
        onClose={() => setPreviewEntry(null)}
      />
    </div>
  );
}
