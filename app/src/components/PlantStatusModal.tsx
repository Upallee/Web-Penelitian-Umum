import { useState } from 'react';
import { Sprout, X } from 'lucide-react';
import type { PlantStatusRecord, ResearchProject } from '../types/research';
import {
  buildPlotCode,
  formatTreatmentDisplay,
  getReplicationLabels,
  getTreatmentCombinations,
} from '../utils/designUtils';

interface Props {
  open: boolean;
  project: ResearchProject;
  labelMode: 'lahan' | 'skripsi';
  statuses: PlantStatusRecord[];
  initialPlot?: { replication: string; treatmentCode: string; sampleIndex: number };
  onClose: () => void;
  onSaveStatus: (record: PlantStatusRecord) => Promise<void>;
}

export function PlantStatusModal({
  open,
  project,
  labelMode,
  statuses,
  initialPlot,
  onClose,
  onSaveStatus,
}: Props) {
  const reps = getReplicationLabels(project.replications);
  const combos = getTreatmentCombinations(project);

  const [replication, setReplication] = useState(initialPlot?.replication || reps[0] || 'U1');
  const [treatmentCode, setTreatmentCode] = useState(initialPlot?.treatmentCode || combos[0]?.treatmentCode || '');
  const [sampleIndex, setSampleIndex] = useState(initialPlot?.sampleIndex || 1);
  const [status, setStatus] = useState<'normal' | 'mati' | 'sulam'>('mati');
  const [hstOccurred, setHstOccurred] = useState<string>('14');
  const [note, setNote] = useState('');

  if (!open) return null;

  const plotCode = buildPlotCode(replication, treatmentCode);
  const existing = statuses.find((s) => s.plotCode === plotCode && s.sampleIndex === sampleIndex);

  const historyList = statuses
    .filter((s) => s.status !== 'normal')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const handleQuickSulam = async (rec: PlantStatusRecord) => {
    await onSaveStatus({
      ...rec,
      status: 'sulam',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveStatus({
      id: `${project.id}:${plotCode}:${sampleIndex}`,
      projectId: project.id,
      plotCode,
      replication,
      treatmentCode,
      sampleIndex,
      status,
      hstOccurred: hstOccurred !== '' ? Number(hstOccurred) : null,
      note: note.trim(),
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Status Tanaman (Mati / Sulam)</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: 8 }}>
            <div className="field-group">
              <label className="field-label">Ulangan</label>
              <select className="select" value={replication} onChange={(e) => setReplication(e.target.value)}>
                {reps.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Perlakuan</label>
              <select className="select" value={treatmentCode} onChange={(e) => setTreatmentCode(e.target.value)}>
                {combos.map((c) => (
                  <option key={c.treatmentCode} value={c.treatmentCode}>
                    {formatTreatmentDisplay(c.treatmentCode, project, labelMode)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Sampel</label>
              <select className="select" value={sampleIndex} onChange={(e) => setSampleIndex(Number(e.target.value))}>
                {Array.from({ length: project.samplesPerPlot }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>S{n}</option>
                ))}
              </select>
            </div>
          </div>

          {existing && (
            <div className="warning-banner" style={{ marginBottom: 10 }}>
              Status tersimpan saat ini: <strong>{existing.status.toUpperCase()}</strong>
              {existing.hstOccurred !== null ? ` (mulai ${existing.hstOccurred} HST)` : ''}.
            </div>
          )}

          <div className="field-group">
            <label className="field-label">Kondisi Tanaman</label>
            <div className="chip-row">
              <button type="button" className={`chip ${status === 'normal' ? 'chip--active' : ''}`} onClick={() => setStatus('normal')}>
                Normal / Sehat
              </button>
              <button type="button" className={`chip ${status === 'sulam' ? 'chip--active' : ''}`} onClick={() => setStatus('sulam')}>
                Disulam
              </button>
              <button type="button" className={`chip ${status === 'mati' ? 'chip--dead' : ''}`} onClick={() => setStatus('mati')}>
                Mati (Skip Input)
              </button>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Terjadi pada HST (opsional)</label>
            <input
              type="number"
              className="input mono"
              value={hstOccurred}
              onChange={(e) => setHstOccurred(e.target.value)}
              placeholder="Mis. 14"
            />
          </div>

          <div className="field-group">
            <label className="field-label">Catatan</label>
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mis. Patah batang / terserang ulat"
            />
          </div>

          <button type="submit" className="btn btn--primary btn--full">
            Simpan Status Tanaman
          </button>
        </form>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <h3 className="section-title" style={{ marginBottom: 8 }}>
            Riwayat Tanaman Mati &amp; Sulam ({historyList.length})
          </h3>
          {historyList.length === 0 ? (
            <div className="field-hint">Belum ada tanaman yang ditandai mati atau sulam.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {historyList.map((rec) => (
                <div
                  key={rec.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-muted)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }} className="mono">
                      {rec.replication}-{formatTreatmentDisplay(rec.treatmentCode, project, labelMode)} • Sampel S{rec.sampleIndex}
                    </div>
                    <div className="field-hint">
                      <span className={`badge ${rec.status === 'mati' ? 'badge--rust' : 'badge--leaf'}`} style={{ marginRight: 6 }}>
                        {rec.status === 'mati' ? 'Mati' : 'Disulam'}
                      </span>
                      {rec.hstOccurred !== null ? `${rec.hstOccurred} HST` : ''}
                      {rec.note ? ` • ${rec.note}` : ''}
                    </div>
                  </div>
                  {rec.status === 'mati' && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      style={{ flexShrink: 0 }}
                      onClick={() => void handleQuickSulam(rec)}
                    >
                      <Sprout size={14} /> Sulam
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
