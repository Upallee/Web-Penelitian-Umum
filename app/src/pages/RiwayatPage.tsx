import { useMemo, useState } from 'react';
import { Clock, Pencil, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import type { ObservationEntry, ParameterDefinition, ResearchProject } from '../types/research';
import { formatPlotDisplay } from '../utils/designUtils';
import { formatScheduleLabel } from '../services/rekapEngine';

interface Props {
  project: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  labelMode: 'lahan' | 'skripsi';
  onEditEntry: (entry: ObservationEntry) => void;
  onDeleteEntry: (entryId: string) => Promise<void>;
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

  const sortedEntries = useMemo(() => {
    const filtered =
      filterParamId === 'all'
        ? entries
        : entries.filter((e) => e.parameterId === filterParamId);
    return [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 150);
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

      {sortedEntries.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--ink-soft)', padding: 24 }}>
          Belum ada riwayat pengamatan pada filter ini.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sortedEntries.map((entry) => {
            const param = parameters.find((p) => p.id === entry.parameterId);
            const plotText = formatPlotDisplay(entry.replication, entry.treatmentCode, project, labelMode);
            return (
              <div key={entry.id} className="card">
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

                {entry.photoDataUrl && (
                  <img
                    src={entry.photoDataUrl}
                    alt="Foto lapangan"
                    style={{ marginTop: 8, width: 120, height: 80, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }}
                  />
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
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
            );
          })}
        </div>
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
    </div>
  );
}
