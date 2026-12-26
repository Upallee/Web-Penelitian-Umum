import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Dices, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type {
  DesignType,
  FactorLevel,
  ParameterDefinition,
  ParameterSchema,
  ResearchProject,
  ResearchTemplateItem,
} from '../types/research';
import { generateRandomizedLayout, isTwoFactorDesign, todayIso } from '../utils/designUtils';
import { fetchResearchTemplates } from '../services/serverApi';

interface Props {
  open: boolean;
  serverUrl: string;
  initialProject?: ResearchProject | null;
  onClose: () => void;
  onSave: (project: ResearchProject, initialParameters?: ParameterDefinition[]) => Promise<void>;
}

const DEFAULT_F1: FactorLevel[] = [
  { code: 'P0', fieldCode: 'P0', description: 'Kontrol' },
  { code: 'P1', fieldCode: 'P1', description: 'Perlakuan 1' },
  { code: 'P2', fieldCode: 'P2', description: 'Perlakuan 2' },
];

const DEFAULT_F2: FactorLevel[] = [
  { code: 'B0', fieldCode: 'B0', description: 'Tanpa Tambahan' },
  { code: 'B1', fieldCode: 'B1', description: 'Dosis 1' },
  { code: 'B2', fieldCode: 'B2', description: 'Dosis 2' },
];

export function ProjectWizardModal({ open, serverUrl, initialProject, onClose, onSave }: Props) {
  const [templates, setTemplates] = useState<ResearchTemplateItem[]>([]);
  const [name, setName] = useState('');
  const [commodity, setCommodity] = useState('');
  const [designType, setDesignType] = useState<DesignType>('RAKL_2F');
  const [factor1Name, setFactor1Name] = useState('Faktor 1');
  const [factor1Levels, setFactor1Levels] = useState<FactorLevel[]>(DEFAULT_F1);
  const [factor2Name, setFactor2Name] = useState('Faktor 2');
  const [factor2Levels, setFactor2Levels] = useState<FactorLevel[]>(DEFAULT_F2);
  const [replications, setReplications] = useState(3);
  const [replicationsDraft, setReplicationsDraft] = useState('3');
  const [samplesPerPlot, setSamplesPerPlot] = useState(4);
  const [samplesDraft, setSamplesDraft] = useState('4');
  const [plantingDate, setPlantingDate] = useState(todayIso());
  const [surveyorsText, setSurveyorsText] = useState('Peneliti 1');
  const [plotLayout, setPlotLayout] = useState<Record<string, string[]>>({});
  const [layoutMode, setLayoutMode] = useState<'auto' | 'manual'>('manual');
  const [pendingParams, setPendingParams] = useState<ParameterSchema[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [countdown, setCountdown] = useState(4);

  useEffect(() => {
    if (!confirmCreateOpen) return;
    setCountdown(4);
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [confirmCreateOpen]);

  useEffect(() => {
    if (!open) return;
    fetchResearchTemplates(serverUrl).then((res) => setTemplates(res.items));

    if (initialProject) {
      setName(initialProject.name);
      setCommodity(initialProject.commodity);
      setDesignType(initialProject.designType);
      setFactor1Name(initialProject.factor1Name);
      setFactor1Levels(initialProject.factor1Levels);
      setFactor2Name(initialProject.factor2Name);
      setFactor2Levels(initialProject.factor2Levels);
      setReplications(initialProject.replications);
      setReplicationsDraft(String(initialProject.replications));
      setSamplesPerPlot(initialProject.samplesPerPlot);
      setSamplesDraft(String(initialProject.samplesPerPlot));
      setPlantingDate(initialProject.plantingDate);
      setSurveyorsText(initialProject.surveyors.join(', '));
      setPlotLayout(initialProject.plotLayout);
      setLayoutMode('manual');
      setPendingParams(null);
    } else {
      setName('');
      setCommodity('Kedelai / Umum');
      setDesignType('RAKL_2F');
      setFactor1Name('Varietas / Faktor A');
      setFactor1Levels(DEFAULT_F1);
      setFactor2Name('Perlakuan / Faktor B');
      setFactor2Levels(DEFAULT_F2);
      setReplications(3);
      setReplicationsDraft('3');
      setSamplesPerPlot(4);
      setSamplesDraft('4');
      setPlantingDate(todayIso());
      setSurveyorsText('Peneliti Utama');
      setPlotLayout(
        generateRandomizedLayout({
          designType: 'RAKL_2F',
          factor1Levels: DEFAULT_F1,
          factor2Levels: DEFAULT_F2,
          replications: 3,
        })
      );
      setLayoutMode('manual');
      setPendingParams(null);
    }
  }, [open, initialProject, serverUrl]);

  if (!open) return null;

  const regenerateLayout = (
    nextDesign = designType,
    nextF1 = factor1Levels,
    nextF2 = factor2Levels,
    nextRep = replications
  ) => {
    setPlotLayout(
      generateRandomizedLayout({
        designType: nextDesign,
        factor1Levels: nextF1,
        factor2Levels: nextF2,
        replications: nextRep,
      })
    );
  };

  const applyReplications = (nextVal: number) => {
    const clamped = Math.min(12, Math.max(1, nextVal));
    setReplications(clamped);
    setReplicationsDraft(String(clamped));
    if (layoutMode === 'manual') {
      const fresh = generateRandomizedLayout({
        designType,
        factor1Levels,
        factor2Levels,
        replications: clamped,
      });
      const merged: Record<string, string[]> = {};
      for (const rep of Object.keys(fresh)) {
        merged[rep] = plotLayout[rep] && plotLayout[rep].length === fresh[rep].length ? plotLayout[rep] : fresh[rep];
      }
      setPlotLayout(merged);
    } else {
      regenerateLayout(designType, factor1Levels, factor2Levels, clamped);
    }
  };

  const applySamples = (nextVal: number) => {
    const clamped = Math.min(30, Math.max(1, nextVal));
    setSamplesPerPlot(clamped);
    setSamplesDraft(String(clamped));
  };

  const movePlotInRep = (rep: string, index: number, delta: -1 | 1) => {
    const list = [...(plotLayout[rep] || [])];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    [list[index], list[targetIdx]] = [list[targetIdx], list[index]];
    setPlotLayout({ ...plotLayout, [rep]: list });
  };

  const swapPlotInRep = (rep: string, index: number, nextCode: string) => {
    const list = [...(plotLayout[rep] || [])];
    const currentCode = list[index];
    if (currentCode === nextCode) return;
    const otherIndex = list.indexOf(nextCode);
    if (otherIndex >= 0) {
      list[otherIndex] = currentCode;
    }
    list[index] = nextCode;
    setPlotLayout({ ...plotLayout, [rep]: list });
  };

  const applyTemplate = (tpl: ResearchTemplateItem) => {
    setName(tpl.name);
    setCommodity(tpl.commodity);
    setDesignType(tpl.config.designType);
    setFactor1Name(tpl.config.factor1Name);
    setFactor1Levels(tpl.config.factor1Levels);
    setFactor2Name(tpl.config.factor2Name);
    setFactor2Levels(tpl.config.factor2Levels);
    setReplications(tpl.config.replications);
    setReplicationsDraft(String(tpl.config.replications));
    setSamplesPerPlot(tpl.config.samplesPerPlot);
    setSamplesDraft(String(tpl.config.samplesPerPlot));
    setPendingParams(tpl.parameters);
    regenerateLayout(
      tpl.config.designType,
      tpl.config.factor1Levels,
      tpl.config.factor2Levels,
      tpl.config.replications
    );
  };

  const updateFactorLevel = (
    which: 1 | 2,
    idx: number,
    patch: Partial<FactorLevel>
  ) => {
    const list = which === 1 ? [...factor1Levels] : [...factor2Levels];
    const nextPatch = patch.code !== undefined ? { ...patch, fieldCode: patch.code } : patch;
    list[idx] = { ...list[idx], ...nextPatch };
    if (which === 1) {
      setFactor1Levels(list);
      if (!initialProject && layoutMode === 'auto') {
        regenerateLayout(designType, list, factor2Levels, replications);
      }
    } else {
      setFactor2Levels(list);
      if (!initialProject && layoutMode === 'auto') {
        regenerateLayout(designType, factor1Levels, list, replications);
      }
    }
  };

  const addFactorLevel = (which: 1 | 2) => {
    if (which === 1) {
      const nextIdx = factor1Levels.length;
      const next = [...factor1Levels, { code: `A${nextIdx}`, fieldCode: `A${nextIdx}`, description: `Taraf ${nextIdx}` }];
      setFactor1Levels(next);
      regenerateLayout(designType, next, factor2Levels, replications);
    } else {
      const nextIdx = factor2Levels.length;
      const next = [...factor2Levels, { code: `B${nextIdx}`, fieldCode: `B${nextIdx}`, description: `Taraf ${nextIdx}` }];
      setFactor2Levels(next);
      regenerateLayout(designType, factor1Levels, next, replications);
    }
  };

  const removeFactorLevel = (which: 1 | 2, idx: number) => {
    if (which === 1 && factor1Levels.length > 2) {
      const next = factor1Levels.filter((_, i) => i !== idx);
      setFactor1Levels(next);
      regenerateLayout(designType, next, factor2Levels, replications);
    }
    if (which === 2 && factor2Levels.length > 2) {
      const next = factor2Levels.filter((_, i) => i !== idx);
      setFactor2Levels(next);
      regenerateLayout(designType, factor1Levels, next, replications);
    }
  };

  const executeSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const projectId = initialProject?.id || `proj-${crypto.randomUUID().slice(0, 10)}`;
      const surveyors = surveyorsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const project: ResearchProject = {
        id: projectId,
        name: name.trim(),
        commodity: commodity.trim() || 'Umum',
        designType,
        factor1Name: factor1Name.trim() || 'Faktor 1',
        factor1Levels,
        factor2Name: isTwoFactorDesign(designType) ? factor2Name.trim() || 'Faktor 2' : '',
        factor2Levels: isTwoFactorDesign(designType) ? factor2Levels : [],
        replications: Math.max(1, Number(replications) || 3),
        samplesPerPlot: Math.max(1, Number(samplesPerPlot) || 1),
        plantingDate,
        surveyors: surveyors.length > 0 ? surveyors : ['Peneliti'],
        plotLayout:
          Object.keys(plotLayout).length > 0
            ? plotLayout
            : generateRandomizedLayout({ designType, factor1Levels, factor2Levels, replications }),
        collabCode: initialProject?.collabCode,
        createdAt: initialProject?.createdAt || now,
        updatedAt: now,
      };

      const mappedParams: ParameterDefinition[] | undefined =
        !initialProject && pendingParams
          ? pendingParams.map((schema, index) => ({
              ...schema,
              id: `param-${crypto.randomUUID().slice(0, 10)}`,
              projectId,
              order: index,
              createdAt: now,
            }))
          : undefined;

      await onSave(project, mappedParams);
      setConfirmCreateOpen(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!initialProject) {
      setConfirmCreateOpen(true);
      return;
    }
    await executeSave();
  };

  const totalPlots =
    (isTwoFactorDesign(designType) ? factor1Levels.length * factor2Levels.length : factor1Levels.length) *
    replications;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            {initialProject ? 'Edit Rancangan Penelitian' : 'Buat Penelitian Baru'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {!initialProject && templates.length > 0 && (
          <div className="card" style={{ marginBottom: 14, background: 'var(--surface-muted)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--leaf-dark)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={14} /> Mulai Cepat dari Template Penelitian
            </div>
            <div className="chip-row">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="chip"
                  onClick={() => applyTemplate(tpl)}
                  style={{ fontSize: 12 }}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label">Judul / Nama Penelitian *</label>
            <input
              className="input"
              required
              placeholder="Mis. Pengaruh Pupuk Organik Cair pada Pertumbuhan Cabai"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-group">
              <label className="field-label">Komoditas</label>
              <input
                className="input"
                placeholder="Cabai / Kedelai / Padi"
                value={commodity}
                onChange={(e) => setCommodity(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Tanggal Tanam (HST)</label>
              <input
                type="date"
                className="input"
                value={plantingDate}
                onChange={(e) => setPlantingDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Rancangan Percobaan</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {(
                [
                  { id: 'RAKL', label: 'RAK (Acak Kelompok)' },
                  { id: 'RAL', label: 'RAL (Acak Lengkap)' },
                ] as const
              ).map((opt) => {
                const isSelected = opt.id === 'RAL' ? designType.startsWith('RAL') : designType.startsWith('RAKL');
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`chip ${isSelected ? 'chip--active' : ''}`}
                    style={{ justifyContent: 'center', fontSize: 12.5 }}
                    onClick={() => {
                      const nextDesign: DesignType = isTwoFactorDesign(designType)
                        ? (`${opt.id}_2F` as DesignType)
                        : (`${opt.id}_1F` as DesignType);
                      setDesignType(nextDesign);
                      regenerateLayout(nextDesign, factor1Levels, factor2Levels, replications);
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 12, background: 'var(--surface-muted)' }}>
            <div className="field-group" style={{ marginBottom: 8 }}>
              <label className="field-label">Nama Faktor 1</label>
              <input className="input" value={factor1Name} onChange={(e) => setFactor1Name(e.target.value)} />
            </div>
            {factor1Levels.map((lvl, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '84px 1fr auto', gap: 6, marginBottom: 6 }}>
                <input
                  className="input mono"
                  placeholder="Kode"
                  value={lvl.code}
                  onChange={(e) => updateFactorLevel(1, idx, { code: e.target.value })}
                  title="Kode taraf"
                />
                <input
                  className="input"
                  placeholder="Keterangan taraf"
                  value={lvl.description}
                  onChange={(e) => updateFactorLevel(1, idx, { description: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={factor1Levels.length <= 2}
                  onClick={() => removeFactorLevel(1, idx)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => addFactorLevel(1)}>
              <Plus size={14} /> Tambah Taraf Faktor 1
            </button>
          </div>

          {!isTwoFactorDesign(designType) ? (
            <div style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn--soft btn--sm btn--full"
                onClick={() => {
                  const nextDesign: DesignType = designType.startsWith('RAL') ? 'RAL_2F' : 'RAKL_2F';
                  setDesignType(nextDesign);
                  regenerateLayout(nextDesign, factor1Levels, factor2Levels, replications);
                }}
              >
                <Plus size={14} /> Tambah Faktor ke-2 (Faktorial)
              </button>
            </div>
          ) : (
            <div className="card" style={{ marginBottom: 12, background: 'var(--surface-muted)' }}>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <label className="field-label" style={{ margin: 0 }}>Nama Faktor 2</label>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  style={{ color: 'var(--rust)' }}
                  onClick={() => {
                    const nextDesign: DesignType = designType.startsWith('RAL') ? 'RAL_1F' : 'RAKL_1F';
                    setDesignType(nextDesign);
                    regenerateLayout(nextDesign, factor1Levels, factor2Levels, replications);
                  }}
                >
                  <Trash2 size={13} /> Hapus Faktor 2
                </button>
              </div>
              <div className="field-group" style={{ marginBottom: 8 }}>
                <input className="input" value={factor2Name} onChange={(e) => setFactor2Name(e.target.value)} />
              </div>
              {factor2Levels.map((lvl, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '84px 1fr auto', gap: 6, marginBottom: 6 }}>
                  <input
                    className="input mono"
                    placeholder="Kode"
                    value={lvl.code}
                    onChange={(e) => updateFactorLevel(2, idx, { code: e.target.value })}
                    title="Kode taraf"
                  />
                  <input
                    className="input"
                    placeholder="Keterangan taraf"
                    value={lvl.description}
                    onChange={(e) => updateFactorLevel(2, idx, { description: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={factor2Levels.length <= 2}
                    onClick={() => removeFactorLevel(2, idx)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => addFactorLevel(2)}>
                <Plus size={14} /> Tambah Taraf Faktor 2
              </button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-group">
              <label className="field-label">Jumlah Ulangan (Blok)</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={12}
                className="input mono"
                style={{ textAlign: 'center', marginBottom: 6 }}
                value={replicationsDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setReplicationsDraft(raw);
                  const parsed = parseInt(raw, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 12) {
                    setReplications(parsed);
                    regenerateLayout(designType, factor1Levels, factor2Levels, parsed);
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(replicationsDraft, 10);
                  applyReplications(Number.isNaN(parsed) ? 1 : parsed);
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => applyReplications(replications - 1)}
                  disabled={replications <= 1}
                  aria-label="Kurangi ulangan"
                >
                  −
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => applyReplications(replications + 1)}
                  disabled={replications >= 12}
                  aria-label="Tambah ulangan"
                >
                  +
                </button>
              </div>
            </div>
            <div className="field-group">
              <label className="field-label">Sampel / Petak</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={30}
                className="input mono"
                style={{ textAlign: 'center', marginBottom: 6 }}
                value={samplesDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setSamplesDraft(raw);
                  const parsed = parseInt(raw, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 30) {
                    setSamplesPerPlot(parsed);
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(samplesDraft, 10);
                  applySamples(Number.isNaN(parsed) ? 1 : parsed);
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => applySamples(samplesPerPlot - 1)}
                  disabled={samplesPerPlot <= 1}
                  aria-label="Kurangi sampel"
                >
                  −
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => applySamples(samplesPerPlot + 1)}
                  disabled={samplesPerPlot >= 30}
                  aria-label="Tambah sampel"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Daftar Pencatat / Tim (pisahkan koma)</label>
            <input
              className="input"
              value={surveyorsText}
              onChange={(e) => setSurveyorsText(e.target.value)}
              placeholder="Mis. Hafiz, Budi, Sari"
            />
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="section-header" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
              <span className="field-label">Denah Petak ({totalPlots} Petak)</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`chip ${layoutMode === 'manual' ? 'chip--active' : ''}`}
                  style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                  onClick={() => setLayoutMode('manual')}
                >
                  Atur Manual
                </button>
                <button
                  type="button"
                  className={`chip ${layoutMode === 'auto' ? 'chip--active' : ''}`}
                  style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                  onClick={() => setLayoutMode('auto')}
                >
                  Acak Otomatis
                </button>
                {layoutMode === 'auto' && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                    onClick={() => regenerateLayout()}
                  >
                    <Dices size={14} /> Acak Ulang
                  </button>
                )}
              </div>
            </div>

            {layoutMode === 'manual' ? (
              <div>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                  Sesuaikan urutan petak dari atas ke bawah per ulangan sesuai denah lahan Anda (pilih kode untuk menukar posisi atau geser panah).
                </p>
                <div className="denah-scroll">
                  <div className="denah-grid" style={{ gridAutoColumns: 'minmax(168px, 1fr)' }}>
                    {Object.entries(plotLayout).map(([rep, codes]) => (
                      <div key={rep} className="denah-rep">
                        <div className="denah-rep__title">{rep}</div>
                        <div className="denah-plots">
                          {codes.map((c, i) => (
                            <div
                              key={`${rep}-slot-${i}`}
                              style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                            >
                              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)', width: 18 }}>
                                {i + 1}.
                              </span>
                              <select
                                className="select mono"
                                style={{ minHeight: 34, padding: '4px 6px', fontSize: 12, flex: 1 }}
                                value={c}
                                onChange={(e) => swapPlotInRep(rep, i, e.target.value)}
                              >
                                {codes.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                style={{ minHeight: 32, padding: '2px 4px' }}
                                disabled={i === 0}
                                onClick={() => movePlotInRep(rep, i, -1)}
                                title="Naikkan"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                style={{ minHeight: 32, padding: '2px 4px' }}
                                disabled={i === codes.length - 1}
                                onClick={() => movePlotInRep(rep, i, 1)}
                                title="Turunkan"
                              >
                                <ArrowDown size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="denah-scroll">
                <div className="denah-grid">
                  {Object.entries(plotLayout).map(([rep, codes]) => (
                    <div key={rep} className="denah-rep">
                      <div className="denah-rep__title">{rep}</div>
                      <div className="denah-plots">
                        {codes.map((c, i) => (
                          <span key={`${rep}-${i}`} className="badge badge--leaf" style={{ justifyContent: 'center' }}>
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button type="submit" className="btn btn--primary btn--full" disabled={saving}>
            {saving ? 'Menyimpan...' : initialProject ? 'Simpan Perubahan Project' : 'Buat Project'}
          </button>
        </form>
      </div>

      {confirmCreateOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" style={{ zIndex: 80 }}>
          <div className="modal-sheet" style={{ maxWidth: 430 }}>
            <div className="section-header" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Periksa Ulang Rancangan Project</h3>
              <button type="button" className="icon-btn" onClick={() => setConfirmCreateOpen(false)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>
            <div className="card" style={{ background: 'var(--surface-muted)', padding: 12, marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{name.trim()}</div>
              <div className="field-hint mono" style={{ marginTop: 3 }}>
                {commodity || 'Umum'} • {designType} • {replications} ulangan • {samplesPerPlot} sampel/petak
              </div>
            </div>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 14, lineHeight: 1.55 }}>
              Pastikan rancangan, faktor, jumlah ulangan, jumlah sampel, dan denah sudah benar. <strong>Setelah disimpan, rancangan Project tidak dapat diubah kembali</strong> untuk menjaga konsistensi data tim.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                  <circle cx="22" cy="22" r="18" fill="none" stroke="var(--border)" strokeWidth="3.5" />
                  <circle
                    cx="22"
                    cy="22"
                    r="18"
                    fill="none"
                    stroke="var(--leaf)"
                    strokeWidth="3.5"
                    strokeDasharray={2 * Math.PI * 18}
                    strokeDashoffset={2 * Math.PI * 18 * (countdown / 4)}
                    strokeLinecap="round"
                    transform="rotate(-90 22 22)"
                    style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                  />
                  <text x="22" y="26" textAnchor="middle" fontSize="13" fontWeight="800" fill="var(--ink)">
                    {countdown > 0 ? countdown : '✓'}
                  </text>
                </svg>
                <span className="field-hint">
                  {countdown > 0 ? `Cek ulang (${countdown} dtk)...` : 'Siap disimpan'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirmCreateOpen(false)}>
                  Cek Lagi
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={countdown > 0 || saving}
                  onClick={() => void executeSave()}
                >
                  {saving ? 'Menyimpan...' : countdown > 0 ? `OK (${countdown})` : 'OK, Simpan Project'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
