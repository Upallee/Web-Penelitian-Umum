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
import { getParamSampleCount, getTreatmentCombinations } from '../utils/designUtils';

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
      <div className="grid-2">
        <button type="button" className="btn btn--primary" onClick={onOpenBank}>
          <BookMarked size={16} /> Bank Template
        </button>
        <button type="button" className="btn btn--secondary" onClick={onCreateScratch}>
          <Plus size={16} /> Parameter Baru
        </button>
      </div>

      <div
        className="card card--tap"
        style={{ background: 'var(--rust-soft)', borderColor: 'rgba(194, 78, 54, 0.28)' }}
        onClick={onOpenPlantStatus}
      >
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            <HeartCrack size={20} color="var(--rust)" style={{ flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 14.5 }}>Status Tanaman (Mati / Sulam)</div>
              <div className="field-hint">Tandai sampel mati &amp; kelola sulam dari riwayat</div>
            </div>
          </div>
          <span className="badge badge--rust">{deadCount} tercatat</span>
        </div>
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
                      ? totalPlots * getParamSampleCount(project, param) * slots
                      : param.scope === 'per_petak'
                        ? totalPlots * slots
                        : null;

                  const pct = total ? Math.min(100, Math.round((filled / total) * 100)) : 0;

                  return (
                    <div key={param.id} className="card card--tap">
                      <div className="row-between" style={{ marginBottom: total ? 10 : 0 }}>
                        <div
                          style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                          onClick={() => onSelectParameter(param.id)}
                        >
                          <div style={{ fontWeight: 800, fontSize: 15 }}>{param.name}</div>
                          <div className="field-hint mono">
                            {param.scope === 'per_sampel' ? 'Per sampel' : param.scope === 'per_petak' ? 'Per petak' : 'Global'}
                            {param.unit ? ` • ${param.unit}` : ''}
                            {param.scheduleMode === 'hst' && param.hstSchedule.length > 0
                              ? ` • ${param.hstSchedule.join('/')} HST`
                              : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                          <span className={`badge ${grp.badgeClass}`}>
                            {total ? `${filled}/${total}` : `${filled}`}
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => onEditParameter(param)}
                            title="Edit parameter"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: 'var(--rust)' }}
                            onClick={() => setConfirmParam({ id: param.id, name: param.name, filled })}
                            title="Hapus parameter"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      {total !== null && (
                        <div className="progress-track" onClick={() => onSelectParameter(param.id)}>
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      )}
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
