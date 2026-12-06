import { useMemo, useState } from 'react';
import { BookOpen, Calendar, Map as MapIcon, Plus, Sprout, UserCircle2, Users, X } from 'lucide-react';
import type {
  ObservationEntry,
  ParameterCategory,
  ParameterDefinition,
  ResearchProject,
} from '../types/research';
import {
  buildPlotCode,
  calculateHst,
  formatTreatmentDisplay,
  getTreatmentCombinations,
  todayIso,
} from '../utils/designUtils';

interface Props {
  projects: ResearchProject[];
  activeProject: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  labelMode: 'lahan' | 'skripsi';
  activeSurveyor: string;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onOpenTeamCollab: () => void;
  onSelectLabelMode: (mode: 'lahan' | 'skripsi') => void;
  onChangeSurveyor: (name: string) => void;
  onUpdatePlantingDate: (date: string) => Promise<void>;
  onNavigateInput: () => void;
  onQuickPlotInput: (paramId: string, replication: string, treatmentCode: string) => void;
}

const CATEGORY_META: { key: ParameterCategory; label: string; colorVar: string }[] = [
  { key: 'pertumbuhan', label: 'Pertumbuhan', colorVar: 'var(--leaf)' },
  { key: 'fisiologi', label: 'Fisiologi', colorVar: 'var(--sky)' },
  { key: 'tanah', label: 'Tanah & Media', colorVar: 'var(--soil)' },
  { key: 'penunjang', label: 'Penunjang / OPT', colorVar: 'var(--rust)' },
  { key: 'panen', label: 'Pasca Panen', colorVar: 'var(--grain)' },
];

export function BerandaPage({
  projects,
  activeProject,
  parameters,
  entries,
  labelMode,
  activeSurveyor,
  onSelectProject,
  onOpenNewProject,
  onOpenTeamCollab,
  onSelectLabelMode,
  onChangeSurveyor,
  onUpdatePlantingDate,
  onNavigateInput,
  onQuickPlotInput,
}: Props) {
  const [kamusOpen, setKamusOpen] = useState(false);
  const [surveyorModalOpen, setSurveyorModalOpen] = useState(false);
  const [selectedPlotModal, setSelectedPlotModal] = useState<{ rep: string; treatmentCode: string } | null>(null);
  const [customSurveyor, setCustomSurveyor] = useState('');

  const totalPlots = useMemo(() => {
    if (!activeProject) return 0;
    const combos = getTreatmentCombinations(activeProject).length;
    return combos * activeProject.replications;
  }, [activeProject]);

  const categoryProgress = useMemo(() => {
    if (!activeProject) return [];
    return CATEGORY_META.map((cat) => {
      const catParams = parameters.filter((p) => p.category === cat.key);
      if (catParams.length === 0) return null;
      let expected = 0;
      let filled = 0;
      for (const p of catParams) {
        const slotsCount = p.scheduleMode === 'hst' && p.hstSchedule.length > 0 ? p.hstSchedule.length : 1;
        const unitCount =
          p.scope === 'per_sampel'
            ? totalPlots * activeProject.samplesPerPlot
            : p.scope === 'per_petak'
              ? totalPlots
              : 1;
        expected += unitCount * slotsCount;
        filled += entries.filter((e) => e.parameterId === p.id).length;
      }
      const pct = expected > 0 ? Math.min(100, Math.round((filled / expected) * 100)) : 0;
      return { ...cat, pct, filled, expected };
    }).filter((x): x is NonNullable<typeof x> => x !== null);
  }, [activeProject, parameters, entries, totalPlots]);

  const plotCompletionMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeProject) return map;
    const plotParams = parameters.filter((p) => p.scope !== 'global');
    if (plotParams.length === 0) return map;
    for (const e of entries) {
      if (e.plotCode === 'GLOBAL') continue;
      map.set(e.plotCode, (map.get(e.plotCode) || 0) + 1);
    }
    return map;
  }, [activeProject, parameters, entries]);

  if (!activeProject) {
    return (
      <div className="page-container">
        <div className="card card--highlight" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <Sprout size={42} color="var(--leaf)" style={{ marginBottom: 10 }} />
          <h2 style={{ margin: '0 0 8px' }}>Selamat Datang di AgroNote</h2>
          <p style={{ color: 'var(--ink-soft)', margin: '0 0 18px', fontSize: 14 }}>
            Aplikasi pencatatan penelitian agroteknologi untuk semua komoditas & rancangan percobaan (RAKL).
            Data tersimpan di HP Anda (bisa offline penuh) dan siap ekspor ke Excel.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button type="button" className="btn btn--primary btn--full" onClick={onOpenNewProject}>
              <Plus size={18} /> Buat Penelitian Pertama
            </button>
            <button type="button" className="btn btn--secondary btn--full" onClick={onOpenTeamCollab}>
              <Users size={18} /> Gabung ke Penelitian Rekan (Kode)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentHst = calculateHst(activeProject.plantingDate, todayIso());

  return (
    <div className="page-container">
      {/* Project switcher & quick toggles */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="field-hint">Penelitian Aktif • {activeProject.commodity}</div>
            <select
              className="select"
              style={{ marginTop: 4, fontWeight: 700 }}
              value={activeProject.id}
              onChange={(e) => onSelectProject(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onOpenNewProject} style={{ marginTop: 20 }}>
            <Plus size={15} /> Baru
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className={`chip ${labelMode === 'lahan' ? 'chip--active' : ''}`}
              style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
              onClick={() => onSelectLabelMode('lahan')}
            >
              Lahan
            </button>
            <button
              type="button"
              className={`chip ${labelMode === 'skripsi' ? 'chip--active' : ''}`}
              style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
              onClick={() => onSelectLabelMode('skripsi')}
            >
              Skripsi
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              style={{ minHeight: 30, padding: '3px 9px', fontSize: 12 }}
              onClick={() => setKamusOpen(true)}
            >
              <BookOpen size={13} /> Kamus
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="chip"
              style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
              onClick={onOpenTeamCollab}
            >
              <Users size={14} /> {activeProject.collabCode || 'Tim / Kode'}
            </button>
            <button
              type="button"
              className="chip"
              style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
              onClick={() => setSurveyorModalOpen(true)}
            >
              <UserCircle2 size={14} /> {activeSurveyor || 'Pilih Pencatat'}
            </button>
          </div>
        </div>
      </div>

      {/* HST & Quick CTA */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Calendar size={20} color="var(--leaf)" />
          <div>
            <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Umur Tanaman Saat Ini</div>
            <div style={{ fontWeight: 700, fontSize: 17 }} className="mono">
              {currentHst !== null ? `${currentHst} HST` : 'Tanggal tanam belum diisi'}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="date"
            className="input"
            style={{ width: 'auto', minHeight: 36, fontSize: 13 }}
            value={activeProject.plantingDate}
            onChange={(e) => onUpdatePlantingDate(e.target.value)}
            title="Tanggal Tanam"
          />
          <button type="button" className="btn btn--primary btn--sm" onClick={onNavigateInput}>
            <Sprout size={15} /> Mulai Input
          </button>
        </div>
      </div>

      {/* Progress cards */}
      <div className="card">
        <div className="section-header">
          <h3 className="section-title">Progres Pengamatan ({parameters.length} Parameter)</h3>
          <span className="badge badge--leaf">{entries.length} entri</span>
        </div>
        {categoryProgress.length === 0 ? (
          <div className="field-hint">Belum ada parameter di penelitian ini. Buka tab Input untuk menambah parameter.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {categoryProgress.map((c) => (
              <div key={c.key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>{c.label}</span>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                    {c.filled}/{c.expected} ({c.pct}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${c.pct}%`, background: c.colorVar }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Randomized Plot Layout (Denah Petak) */}
      <div className="card">
        <div className="section-header">
          <h3 className="section-title"><MapIcon size={15} /> Denah Petak Lapangan ({totalPlots} Petak)</h3>
          <span className="field-hint">Ketuk petak untuk input cepat</span>
        </div>
        <div className="denah-scroll">
          <div className="denah-grid">
            {Object.entries(activeProject.plotLayout).map(([rep, codes]) => (
              <div key={rep} className="denah-rep">
                <div className="denah-rep__title">{rep}</div>
                <div className="denah-plots">
                  {codes.map((tCode, idx) => {
                    const pCode = buildPlotCode(rep, tCode);
                    const count = plotCompletionMap.get(pCode) || 0;
                    const cls = count > 3 ? 'denah-plot-btn--done' : count > 0 ? 'denah-plot-btn--partial' : '';
                    return (
                      <button
                        key={`${rep}-${tCode}-${idx}`}
                        type="button"
                        className={`denah-plot-btn ${cls}`}
                        onClick={() => setSelectedPlotModal({ rep, treatmentCode: tCode })}
                      >
                        <span>{formatTreatmentDisplay(tCode, activeProject, labelMode)}</span>
                        <span style={{ fontSize: 10, opacity: 0.75 }}>{count} data</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Kamus Notasi Modal */}
      {kamusOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet">
            <div className="section-header" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Kamus Kode Perlakuan</h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setKamusOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <h4 style={{ margin: '0 0 8px' }}>{activeProject.factor1Name}</h4>
            {activeProject.factor1Levels.map((l) => (
              <div key={l.code} style={{ display: 'flex', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                <span className="badge badge--leaf">{l.code} / {l.fieldCode}</span>
                <span style={{ fontSize: 14 }}>{l.description}</span>
              </div>
            ))}
            {activeProject.designType === 'RAKL_2F' && (
              <>
                <h4 style={{ margin: '14px 0 8px' }}>{activeProject.factor2Name}</h4>
                {activeProject.factor2Levels.map((l) => (
                  <div key={l.code} style={{ display: 'flex', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                    <span className="badge badge--sky">{l.code} / {l.fieldCode}</span>
                    <span style={{ fontSize: 14 }}>{l.description}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Surveyor Selector Modal */}
      {surveyorModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet">
            <div className="section-header" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Pilih Nama Pencatat</h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSurveyorModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="chip-row" style={{ marginBottom: 14 }}>
              {activeProject.surveyors.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip ${activeSurveyor === name ? 'chip--active' : ''}`}
                  onClick={() => {
                    onChangeSurveyor(name);
                    setSurveyorModalOpen(false);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                placeholder="Atau ketik nama baru..."
                value={customSurveyor}
                onChange={(e) => setCustomSurveyor(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  if (customSurveyor.trim()) {
                    onChangeSurveyor(customSurveyor.trim());
                    setCustomSurveyor('');
                    setSurveyorModalOpen(false);
                  }
                }}
              >
                Pakai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Plot Action Modal */}
      {selectedPlotModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet">
            <div className="section-header" style={{ marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 18 }} className="mono">
                Petak {selectedPlotModal.rep}-{formatTreatmentDisplay(selectedPlotModal.treatmentCode, activeProject, labelMode)}
              </h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedPlotModal(null)}>
                <X size={18} />
              </button>
            </div>
            <p className="field-hint" style={{ marginBottom: 12 }}>
              Pilih parameter untuk langsung mencatat data di petak ini:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {parameters.filter((p) => p.scope !== 'global').map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn btn--secondary"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => {
                    const target = selectedPlotModal;
                    setSelectedPlotModal(null);
                    onQuickPlotInput(p.id, target.rep, target.treatmentCode);
                  }}
                >
                  <span>{p.name}</span>
                  <span className="badge badge--leaf">{p.unit || p.inputType}</span>
                </button>
              ))}
              {parameters.filter((p) => p.scope !== 'global').length === 0 && (
                <div className="field-hint">Belum ada parameter pengamatan. Tambahkan di tab Input.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
