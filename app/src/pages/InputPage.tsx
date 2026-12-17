import { useState } from 'react';
import { BookMarked, HeartCrack, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import type {
  ObservationEntry,
  ParameterCategory,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';
import { getTreatmentCombinations } from '../utils/designUtils';

interface Props {
  project: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
  onSelectParameter: (paramId: string) => void;
  onOpenBank: () => void;
  onCreateScratch: () => void;
  onEditParameter: (param: ParameterDefinition) => void;
  onDeleteParameter: (paramId: string) => void;
  onOpenPlantStatus: () => void;
}

const GROUPS: { key: ParameterCategory; label: string; badgeClass: string }[] = [
  { key: 'pertumbuhan', label: 'Pertumbuhan', badgeClass: 'badge--leaf' },
  { key: 'fisiologi', label: 'Fisiologi', badgeClass: 'badge--sky' },
  { key: 'tanah', label: 'Tanah & Media', badgeClass: 'badge--soil' },
  { key: 'penunjang', label: 'Penunjang & Lingkungan', badgeClass: 'badge--rust' },
  { key: 'panen', label: 'Panen & Pasca Panen', badgeClass: 'badge--grain' },
];

export function InputPage({
  project,
  parameters,
  entries,
  plantStatuses,
  onSelectParameter,
  onOpenBank,
  onCreateScratch,
  onEditParameter,
  onDeleteParameter,
  onOpenPlantStatus,
}: Props) {
  const [confirmParam, setConfirmParam] = useState<{ id: string; name: string; filled: number } | null>(null);

  if (!project) {
    return (
      <div className="page-container">
        <div className="card">Pilih atau buat penelitian terlebih dahulu di tab Beranda.</div>
      </div>
    );
  }

  const totalPlots = getTreatmentCombinations(project).length * project.replications;
  const deadCount = plantStatuses.filter((s) => s.status !== 'normal').length;

  return (
    <div className="page-container">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="btn btn--primary" onClick={onOpenBank}>
          <BookMarked size={16} /> Bank Template
        </button>
        <button type="button" className="btn btn--secondary" onClick={onCreateScratch}>
          <Plus size={16} /> Parameter Baru
        </button>
      </div>

      <div
        className="card"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}
        onClick={onOpenPlantStatus}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
          <HeartCrack size={20} color="var(--rust)" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Status Tanaman (Mati / Sulam)</div>
            <div className="field-hint">Tandai sampel mati agar dilewati saat input</div>
          </div>
        </div>
        <span className="badge badge--rust">{deadCount} tercatat</span>
      </div>

      {parameters.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '24px 16px' }}>
          <p style={{ margin: '0 0 12px', color: 'var(--ink-soft)' }}>
            Penelitian ini belum memiliki parameter pengamatan. Ambil dari Bank Template atau buat dari nol!
          </p>
        </div>
      ) : (
        GROUPS.map((grp) => {
          const list = parameters.filter((p) => p.category === grp.key);
          if (list.length === 0) return null;
          return (
            <div key={grp.key}>
              <h3 className="section-title" style={{ marginBottom: 8 }}>{grp.label}</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {list.map((param) => {
                  const filled = entries.filter((e) => e.parameterId === param.id).length;
                  const slots = param.scheduleMode === 'hst' && param.hstSchedule.length > 0 ? param.hstSchedule.length : 1;
                  const total =
                    param.scope === 'per_sampel'
                      ? totalPlots * project.samplesPerPlot * slots
                      : param.scope === 'per_petak'
                        ? totalPlots * slots
                        : null;

                  return (
                    <div key={param.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div
                        style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                        onClick={() => onSelectParameter(param.id)}
                      >
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{param.name}</div>
                        <div className="field-hint">
                          {param.scope === 'per_sampel' ? 'Per sampel' : param.scope === 'per_petak' ? 'Per petak' : 'Global'}
                          {param.unit ? ` • ${param.unit}` : ''}
                          {param.scheduleMode === 'hst' && param.hstSchedule.length > 0
                            ? ` • ${param.hstSchedule.join('/')} HST`
                            : ''}
                        </div>
                      </div>

                      <span className={`badge ${grp.badgeClass}`}>
                        {total ? `${filled}/${total}` : `${filled}`}
                      </span>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => onEditParameter(param)}
                        title="Edit parameter"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        style={{ color: 'var(--rust)' }}
                        onClick={() => setConfirmParam({ id: param.id, name: param.name, filled })}
                        title="Hapus parameter"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      <ConfirmModal
        open={Boolean(confirmParam)}
        title="Hapus Parameter?"
        message={
          confirmParam
            ? `Hapus parameter "${confirmParam.name}"? Seluruh ${confirmParam.filled > 0 ? `${confirmParam.filled} data pengamatan` : 'pengaturan parameter'} ini akan terhapus permanen.`
            : ''
        }
        onCancel={() => setConfirmParam(null)}
        onConfirm={() => {
          if (confirmParam) {
            onDeleteParameter(confirmParam.id);
            setConfirmParam(null);
          }
        }}
      />
    </div>
  );
}
