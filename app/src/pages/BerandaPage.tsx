import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BookOpen, Calendar, Plus, Sprout, UserCircle2, Users, X } from 'lucide-react';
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
  getParamSampleCount,
  getTreatmentCombinations,
  isRalDesign,
  isTwoFactorDesign,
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
            ? totalPlots * getParamSampleCount(activeProject, p)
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

  const totalExpected = categoryProgress.reduce((acc, c) => acc + c.expected, 0);
  const totalFilled = categoryProgress.reduce((acc, c) => acc + c.filled, 0);
  const overallPct = totalExpected > 0 ? Math.min(100, Math.round((totalFilled / totalExpected) * 100)) : 0;
  const ringCircumference = 226.19;
  const ringOffset = ringCircumference * (1 - overallPct / 100);

  return (
    <div className="page-container">
      {/* Hero Bento Card */}
      <div className="hero-bento">
        <div className="hero-top-row">
          <select
            className="hero-select"
            value={activeProject.id}
            onChange={(e) => onSelectProject(e.target.value)}
            aria-label="Pilih Penelitian Aktif"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.commodity}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn--glass btn--sm"
            style={{ height: 40, flexShrink: 0 }}
            onClick={onOpenNewProject}
          >
            <Plus size={15} /> Baru
          </button>
        </div>

        <div className="hero-middle">
          <div style={{ minWidth: 0 }}>
            <div className="hero-hst-label">Umur Tanaman</div>
            <div className="hero-hst-val mono">
              {currentHst !== null ? (
                <>
                  {currentHst}
                  <span className="hero-hst-unit">HST</span>
                </>
              ) : (
                <span style={{ fontSize: 18 }}>Belum diatur</span>
              )}
            </div>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 8,
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.82)',
                cursor: 'pointer',
              }}
            >
              <Calendar size={13} />
              <span>Tanam:</span>
              <input
                type="date"
                value={activeProject.plantingDate}
                onChange={(e) => onUpdatePlantingDate(e.target.value)}
                title="Tanggal Tanam"
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  borderRadius: 8,
                  color: '#fff',
                  padding: '2px 7px',
                  fontSize: 11.5,
                  fontFamily: 'var(--font-mono)',
                }}
              />
            </label>
          </div>

          <div className="ring-wrap">
            <svg className="ring-svg" viewBox="0 0 84 84" aria-hidden="true">
              <circle className="ring-track" cx="42" cy="42" r="36" />
              <circle
                className="ring-fill"
                cx="42"
                cy="42"
                r="36"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="ring-label">
              <span className="ring-pct mono">{overallPct}%</span>
              <span className="ring-sub mono">
                {totalExpected > 0 ? `${totalFilled}/${totalExpected}` : `${entries.length} entri`}
              </span>
            </div>
          </div>
        </div>

        <div className="hero-actions">
          <button type="button" className="btn btn--white" onClick={onNavigateInput}>
            Mulai Input <ArrowRight size={15} />
          </button>
          <button type="button" className="btn btn--glass" onClick={onOpenTeamCollab}>
            <Users size={15} /> {activeProject.collabCode || 'Tim / Kode'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn--glass btn--sm"
            style={{ height: 32, fontSize: 12 }}
            onClick={() => setKamusOpen(true)}
          >
            <BookOpen size={13} /> Kamus
          </button>
          <button
            type="button"
            className="btn btn--glass btn--sm"
            style={{ height: 32, fontSize: 12 }}
            onClick={() => setSurveyorModalOpen(true)}
          >
            <UserCircle2 size={13} /> {activeSurveyor || 'Pilih Pencatat'}
          </button>
        </div>
      </div>

      {/* Tugas Pengamatan Hari Ini (Checklist HST) */}
      {(() => {
        const todayTasks = parameters
          .map((p) => {
            const isDueHst = currentHst !== null && p.scheduleMode === 'hst' && (p.hstSchedule || []).includes(currentHst);
            const isDaily = p.scheduleMode === 'daily_slot';
            if (!isDueHst && !isDaily) return null;
            const unitCount =
              p.scope === 'per_sampel'
                ? totalPlots * getParamSampleCount(activeProject, p)
                : p.scope === 'per_petak'
                  ? totalPlots
                  : (p.dailySlots?.length || 1);
            const filledCount = entries.filter((e) => {
              if (e.parameterId !== p.id) return false;
              if (isDueHst) return e.scheduleSlot === `HST_${currentHst}` || e.hst === currentHst;
              return e.dateObserved === todayIso();
            }).length;
            const remaining = Math.max(0, unitCount - filledCount);
            return { id: p.id, name: p.name, remaining, unitCount, isDueHst };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (todayTasks.length === 0) return null;
        return (
          <div className="card">
            <div className="section-header" style={{ marginBottom: 8 }}>
              <h3 className="section-title">Tugas Hari Ini ({currentHst} HST)</h3>
              <span className="badge badge--gold">{todayTasks.length} parameter</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {todayTasks.map((t) => (
                <div key={t.id} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{t.name}</div>
                    <div className="field-hint">{t.isDueHst ? `Jadwal ${currentHst} HST` : 'Pengamatan harian'}</div>
                  </div>
                  <button type="button" className="btn btn--soft btn--sm" onClick={onNavigateInput}>
                    {t.remaining === 0 ? 'Lengkap ✓' : `Sisa ${t.remaining}`}
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Category Progress */}
      {categoryProgress.length > 0 && (
        <div className="card">
          <div className="section-header">
            <h3 className="section-title">Progres Pengamatan ({parameters.length} Parameter)</h3>
            <span className="badge badge--leaf">{entries.length} entri</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {categoryProgress.map((c) => (
              <div key={c.key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ fontWeight: 700 }}>{c.label}</span>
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
        </div>
      )}

      {/* Heatmap Denah Petak */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 4 }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: 2 }}>
              DENAH PETAK LAPANGAN
            </h3>
            <div className="field-hint">Ketuk petak untuk input cepat</div>
          </div>
          <span className="badge badge--leaf">{entries.length} entri</span>
        </div>
        {isRalDesign(activeProject.designType) ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(78px, 1fr))',
              gap: 6,
              marginTop: 10,
            }}
          >
            {Object.entries(activeProject.plotLayout).flatMap(([rep, codes]) =>
              codes.map((rawCode, idx) => {
                const dashIdx = rawCode.indexOf('-');
                const unitRep = dashIdx > 0 ? rawCode.slice(0, dashIdx) : rep;
                const tCode = dashIdx > 0 ? rawCode.slice(dashIdx + 1) : rawCode;
                const pCode = buildPlotCode(unitRep, tCode);
                const count = plotCompletionMap.get(pCode) || 0;
                const cls = count > 3 ? 'plot-pill--done' : count > 0 ? 'plot-pill--partial' : '';
                return (
                  <button
                    key={`${unitRep}-${tCode}-${idx}`}
                    type="button"
                    className={`plot-pill ${cls}`}
                    onClick={() => setSelectedPlotModal({ rep: unitRep, treatmentCode: tCode })}
                  >
                    <span>
                      {unitRep}-{formatTreatmentDisplay(tCode, activeProject, labelMode)}
                    </span>
                    <span style={{ fontSize: 9.5, opacity: 0.72 }}>{count} data</span>
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div className="heatmap-grid">
            {Object.entries(activeProject.plotLayout).map(([rep, codes]) => (
              <div key={rep} className="rep-col">
                <div className="rep-col__title">{rep}</div>
                {codes.map((tCode, idx) => {
                  const pCode = buildPlotCode(rep, tCode);
                  const count = plotCompletionMap.get(pCode) || 0;
                  const cls = count > 3 ? 'plot-pill--done' : count > 0 ? 'plot-pill--partial' : '';
                  return (
                    <button
                      key={`${rep}-${tCode}-${idx}`}
                      type="button"
                      className={`plot-pill ${cls}`}
                      onClick={() => setSelectedPlotModal({ rep, treatmentCode: tCode })}
                    >
                      <span>{formatTreatmentDisplay(tCode, activeProject, labelMode)}</span>
                      <span style={{ fontSize: 9.5, opacity: 0.72 }}>{count} data</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Kamus Notasi Modal */}
      {kamusOpen && createPortal(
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
            {isTwoFactorDesign(activeProject.designType) && (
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
        </div>,
        document.body
      )}

      {/* Surveyor Selector Modal */}
      {surveyorModalOpen && createPortal(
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
        </div>,
        document.body
      )}

      {/* Quick Plot Action Modal */}
      {selectedPlotModal && createPortal(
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
        </div>,
        document.body
      )}
    </div>
  );
}
