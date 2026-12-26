import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  HeartCrack,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  ObservationEntry,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';
import {
  buildPlotCode,
  calculateHst,
  findExistingEntry,
  formatTreatmentDisplay,
  getParamSampleCount,
  getReplicationLabels,
  isPlantDeadForSchedule,
  isTwoFactorDesign,
  todayIso,
} from '../utils/designUtils';
import {
  applyPhotoWatermark,
  captureNativePhoto,
  readFileAsDataUrl,
  saveNativePhotoFile,
} from '../utils/photoUtils';
import { triggerSaveHaptic } from '../services/nativeFeedback';

interface Props {
  project: ResearchProject;
  parameter: ParameterDefinition;
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
  labelMode: 'lahan' | 'skripsi';
  surveyor: string;
  autoWatermark?: boolean;
  hapticEnabled?: boolean;
  initialTarget?: {
    replication?: string;
    treatmentCode?: string;
    sampleIndex?: number | null;
    scheduleSlot?: string;
  };
  onBack: () => void;
  onSaveEntry: (entry: ObservationEntry) => Promise<void>;
  onOpenPlantStatus: (target: { replication: string; treatmentCode: string; sampleIndex: number }) => void;
}

export function FieldObservationView({
  project,
  parameter,
  entries,
  plantStatuses,
  labelMode,
  surveyor,
  autoWatermark = false,
  hapticEnabled = true,
  initialTarget,
  onBack,
  onSaveEntry,
  onOpenPlantStatus,
}: Props) {
  const reps = getReplicationLabels(project.replications);

  const scheduleOptions = useMemo(() => {
    if (parameter.scheduleMode === 'hst' && parameter.hstSchedule.length > 0) {
      return parameter.hstSchedule.map((h) => ({ value: String(h), label: `${h} HST` }));
    }
    if (parameter.scheduleMode === 'daily_slot' && parameter.dailySlots?.length) {
      const today = todayIso();
      return parameter.dailySlots.map((slot) => ({ value: `${today}_${slot}`, label: slot }));
    }
    return [{ value: 'default', label: 'Sekali / Fleksibel' }];
  }, [parameter]);

  const [scheduleSlot, setScheduleSlot] = useState<string>(() => {
    if (initialTarget?.scheduleSlot) return initialTarget.scheduleSlot;
    if (parameter.scheduleMode === 'hst' && parameter.hstSchedule.length > 0) {
      const currHst = calculateHst(project.plantingDate, todayIso());
      if (currHst !== null) {
        const sorted = [...parameter.hstSchedule].sort(
          (a, b) => Math.abs(a - currHst) - Math.abs(b - currHst)
        );
        return String(sorted[0]);
      }
    }
    return scheduleOptions[0]?.value || 'default';
  });

  const [replication, setReplication] = useState<string>(
    parameter.scope === 'global' ? 'GLOBAL' : initialTarget?.replication || reps[0] || 'U1'
  );
  const [f1Code, setF1Code] = useState<string>(() => {
    if (initialTarget?.treatmentCode) {
      const match = project.factor1Levels.find((f) => initialTarget.treatmentCode?.startsWith(f.code));
      if (match) return match.code;
    }
    return project.factor1Levels[0]?.code || '';
  });
  const [f2Code, setF2Code] = useState<string>(() => {
    if (!isTwoFactorDesign(project.designType)) return '';
    if (initialTarget?.treatmentCode) {
      const match = project.factor2Levels.find((f) => initialTarget.treatmentCode?.endsWith(f.code));
      if (match) return match.code;
    }
    return project.factor2Levels[0]?.code || '';
  });
  const [sampleIndex, setSampleIndex] = useState<number>(
    parameter.scope === 'per_sampel' ? initialTarget?.sampleIndex || 1 : 1
  );
  const [dateObserved, setDateObserved] = useState<string>(todayIso());

  // Dynamic input states
  const subCount = parameter.inputType === 'number' ? Math.max(1, parameter.subSampleCount || 1) : 1;
  const [subValues, setSubValues] = useState<string[]>(() => Array(subCount).fill(''));
  const [metricsMap, setMetricsMap] = useState<Record<string, string>>({});
  const [countsMap, setCountsMap] = useState<Record<string, number>>({});
  const [checkPresent, setCheckPresent] = useState<boolean>(false);
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [severity, setSeverity] = useState<string>('Ringan');
  const [eventDate, setEventDate] = useState<string>(todayIso());
  const [textValue, setTextValue] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [overwriteConfirm, setOverwriteConfirm] = useState<ObservationEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const treatmentCode =
    parameter.scope === 'global'
      ? 'GLOBAL'
      : isTwoFactorDesign(project.designType)
        ? `${f1Code}${f2Code}`
        : f1Code;

  const plotCode =
    parameter.scope === 'global' ? 'GLOBAL' : buildPlotCode(replication, treatmentCode);

  const currentSampleOrNull = parameter.scope === 'per_sampel' ? sampleIndex : null;

  const existingEntry = useMemo(
    () => findExistingEntry(entries, parameter.id, plotCode, currentSampleOrNull, scheduleSlot),
    [entries, parameter.id, plotCode, currentSampleOrNull, scheduleSlot]
  );

  const deadStatus = useMemo(() => {
    if (parameter.scope !== 'per_sampel') return undefined;
    const rec = plantStatuses.find((s) => s.plotCode === plotCode && s.sampleIndex === sampleIndex);
    return isPlantDeadForSchedule(rec, scheduleSlot) ? rec : undefined;
  }, [plantStatuses, parameter.scope, plotCode, sampleIndex, scheduleSlot]);

  // Prefill when navigating to an existing entry
  useEffect(() => {
    if (existingEntry) {
      setDateObserved(existingEntry.dateObserved);
      setNote(existingEntry.note || '');
      setPhotoDataUrl(existingEntry.photoDataUrl);
      const v = existingEntry.values || {};
      if (parameter.inputType === 'number') {
        const arr = Array.isArray(v.subValues)
          ? (v.subValues as number[]).map((n) => String(n))
          : v.value !== undefined
            ? [String(v.value)]
            : Array(subCount).fill('');
        setSubValues(arr.length === subCount ? arr : Array(subCount).fill(arr[0] || ''));
      } else if (parameter.inputType === 'multi_metric') {
        const mObj = (v.metrics as Record<string, number>) || {};
        const next: Record<string, string> = {};
        (parameter.metrics || []).forEach((m) => {
          next[m.key] = mObj[m.key] !== undefined ? String(mObj[m.key]) : '';
        });
        setMetricsMap(next);
      } else if (parameter.inputType === 'category_counts') {
        setCountsMap(((v.counts as Record<string, number>) || {}));
      } else if (parameter.inputType === 'checklist_detail') {
        setCheckPresent(Boolean(v.present));
        setSelectedOptions((v.selectedOptions as string[]) || []);
        setSeverity(String(v.severity || 'Ringan'));
      } else if (parameter.inputType === 'date_hst') {
        setEventDate(String(v.eventDate || todayIso()));
      } else if (parameter.inputType === 'text') {
        setTextValue(String(v.text || ''));
      }
    } else {
      setNote('');
      setPhotoDataUrl(undefined);
      setSubValues(Array(subCount).fill(''));
      setMetricsMap({});
      setCountsMap({});
      setCheckPresent(false);
      setSelectedOptions([]);
      setSeverity('Ringan');
      setEventDate(todayIso());
      setTextValue('');
    }
  }, [existingEntry, parameter, subCount]);

  // Compute filled badges for cascade selector
  const filledSlotEntries = useMemo(
    () => entries.filter((e) => e.parameterId === parameter.id && e.scheduleSlot === scheduleSlot),
    [entries, parameter.id, scheduleSlot]
  );

  const rangeWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (parameter.inputType === 'number') {
      subValues.forEach((raw, idx) => {
        const num = parseFloat(raw);
        if (raw === '' || Number.isNaN(num)) return;
        if (parameter.minWarning !== undefined && num < parameter.minWarning) {
          warnings.push(`${subCount > 1 ? `${parameter.subSampleLabel || 'Ukur'} ${idx + 1}: ` : ''}${num} di bawah rentang wajar (${parameter.minWarning} ${parameter.unit})`);
        }
        if (parameter.maxWarning !== undefined && num > parameter.maxWarning) {
          warnings.push(`${subCount > 1 ? `${parameter.subSampleLabel || 'Ukur'} ${idx + 1}: ` : ''}${num} di atas rentang wajar (${parameter.maxWarning} ${parameter.unit})`);
        }
      });
    } else if (parameter.inputType === 'multi_metric') {
      (parameter.metrics || []).forEach((m) => {
        const num = parseFloat(metricsMap[m.key] || '');
        if (Number.isNaN(num)) return;
        if (m.minWarning !== undefined && num < m.minWarning) {
          warnings.push(`${m.label}: ${num} < ${m.minWarning} ${m.unit}`);
        }
        if (m.maxWarning !== undefined && num > m.maxWarning) {
          warnings.push(`${m.label}: ${num} > ${m.maxWarning} ${m.unit}`);
        }
      });
    }
    return warnings;
  }, [parameter, subValues, subCount, metricsMap]);

  const processSelectedPhoto = async (rawDataUrl: string) => {
    let processed = rawDataUrl;
    if (autoWatermark) {
      const hst = calculateHst(project.plantingDate, dateObserved);
      const plotTag = parameter.scope === 'global' ? 'GLOBAL' : `${treatmentCode}-${replication}`;
      const stamp = `${plotTag} | ${hst !== null ? `${hst} HST` : dateObserved}`;
      processed = await applyPhotoWatermark(rawDataUrl, stamp);
    }
    const finalRef = await saveNativePhotoFile(processed, `${project.id}_${parameter.key}_${Date.now()}`);
    setPhotoDataUrl(finalRef);
  };

  const handlePhotoClick = async () => {
    if (Capacitor.isNativePlatform()) {
      const dataUrl = await captureNativePhoto();
      if (dataUrl) await processSelectedPhoto(dataUrl);
    } else {
      fileInputRef.current?.click();
    }
  };

  const buildEntryPayload = (): ObservationEntry | null => {
    const now = new Date().toISOString();
    const hst = calculateHst(project.plantingDate, dateObserved);
    let values: Record<string, unknown> = {};
    let primaryValue: number | null = null;

    if (parameter.inputType === 'number') {
      const nums = subValues.map((s) => parseFloat(s)).filter((n) => !Number.isNaN(n));
      if (nums.length === 0) return null;
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      const rounded = Number(avg.toFixed(parameter.decimals ?? 2));
      values = subCount > 1 ? { subValues: nums, average: rounded } : { value: nums[0] };
      primaryValue = rounded;
    } else if (parameter.inputType === 'multi_metric') {
      const mOut: Record<string, number> = {};
      for (const m of parameter.metrics || []) {
        const val = parseFloat(metricsMap[m.key] || '');
        if (!Number.isNaN(val)) mOut[m.key] = val;
      }
      if (Object.keys(mOut).length === 0) return null;
      values = { metrics: mOut };
      const firstKey = parameter.metrics?.[0]?.key;
      primaryValue = firstKey && mOut[firstKey] !== undefined ? mOut[firstKey] : null;
    } else if (parameter.inputType === 'category_counts') {
      let totalCount = 0;
      let weightedSum = 0;
      for (const cat of parameter.categories || []) {
        const c = countsMap[cat.key] || 0;
        totalCount += c;
        weightedSum += c * cat.weight;
      }
      values = { counts: countsMap, totalCount, weightedSum };
      primaryValue = totalCount;
    } else if (parameter.inputType === 'checklist_detail') {
      values = {
        present: checkPresent,
        selectedOptions: checkPresent ? selectedOptions : [],
        severity: checkPresent ? severity : 'Tidak Ada',
      };
      primaryValue = checkPresent ? 1 : 0;
    } else if (parameter.inputType === 'date_hst') {
      const computedHst = calculateHst(project.plantingDate, eventDate);
      values = { eventDate, computedHst };
      primaryValue = computedHst;
    } else if (parameter.inputType === 'text') {
      if (!textValue.trim()) return null;
      values = { text: textValue.trim() };
      primaryValue = null;
    }

    return {
      id: existingEntry?.id || `obs-${crypto.randomUUID()}`,
      projectId: project.id,
      parameterId: parameter.id,
      parameterKey: parameter.key,
      scope: parameter.scope,
      replication,
      treatmentCode,
      plotCode,
      sampleIndex: currentSampleOrNull,
      scheduleSlot,
      dateObserved,
      hst,
      values,
      primaryValue,
      note: note.trim(),
      photoDataUrl,
      surveyor,
      createdAt: existingEntry?.createdAt || now,
      updatedAt: now,
    };
  };

  const advanceNext = () => {
    if (parameter.scope === 'per_sampel') {
      const paramSamples = getParamSampleCount(project, parameter);
      if (sampleIndex < paramSamples) {
        setSampleIndex(sampleIndex + 1);
      } else {
        setSampleIndex(1);
        const f2Idx = project.factor2Levels.findIndex((l) => l.code === f2Code);
        if (isTwoFactorDesign(project.designType) && f2Idx >= 0 && f2Idx < project.factor2Levels.length - 1) {
          setF2Code(project.factor2Levels[f2Idx + 1].code);
        } else {
          const f1Idx = project.factor1Levels.findIndex((l) => l.code === f1Code);
          if (f1Idx >= 0 && f1Idx < project.factor1Levels.length - 1) {
            setF1Code(project.factor1Levels[f1Idx + 1].code);
            if (isTwoFactorDesign(project.designType)) setF2Code(project.factor2Levels[0]?.code || '');
          }
        }
      }
    }
  };

  const performSave = async (payload: ObservationEntry) => {
    setSaving(true);
    try {
      await onSaveEntry(payload);
      void triggerSaveHaptic(hapticEnabled);
      setOverwriteConfirm(null);
      advanceNext();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildEntryPayload();
    if (!payload) return;
    if (existingEntry) {
      setOverwriteConfirm(payload);
      return;
    }
    await performSave(payload);
  };

  return (
    <div className="page-container">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <button type="button" className="btn btn--secondary btn--sm" onClick={onBack}>
          <ArrowLeft size={16} /> Kembali
        </button>
        <span className="badge badge--leaf">
          {parameter.scope === 'per_sampel'
            ? 'Per Sampel'
            : parameter.scope === 'per_petak'
              ? 'Per Petak'
              : 'Global'}
        </span>
      </div>

      <div className="card card--highlight">
        <h2 style={{ margin: '0 0 4px', fontSize: 19 }}>{parameter.name}</h2>
        <div className="field-hint">
          {parameter.unit ? `Satuan: ${parameter.unit}` : 'Input pengamatan'} • Pencatat: <strong>{surveyor}</strong>
        </div>

        {scheduleOptions.length > 1 && (
          <div style={{ marginTop: 12 }}>
            <div className="field-label" style={{ marginBottom: 6 }}>Jadwal / Slot</div>
            <div className="chip-row">
              {scheduleOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`chip ${scheduleSlot === opt.value ? 'chip--active' : ''}`}
                  onClick={() => setScheduleSlot(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {parameter.scope !== 'global' && (
        <div className="card">
          <div className="field-label" style={{ marginBottom: 6 }}>Ulangan (Blok)</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {reps.map((r) => (
              <button
                key={r}
                type="button"
                className={`chip ${replication === r ? 'chip--active' : ''}`}
                onClick={() => setReplication(r)}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="field-label" style={{ marginBottom: 6 }}>{project.factor1Name}</div>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {project.factor1Levels.map((lvl) => (
              <button
                key={lvl.code}
                type="button"
                className={`chip mono ${f1Code === lvl.code ? 'chip--active' : ''}`}
                onClick={() => setF1Code(lvl.code)}
              >
                {labelMode === 'skripsi' ? lvl.code : lvl.fieldCode}
              </button>
            ))}
          </div>

          {isTwoFactorDesign(project.designType) && (
            <>
              <div className="field-label" style={{ marginBottom: 6 }}>{project.factor2Name}</div>
              <div className="chip-row" style={{ marginBottom: 12 }}>
                {project.factor2Levels.map((lvl) => (
                  <button
                    key={lvl.code}
                    type="button"
                    className={`chip mono ${f2Code === lvl.code ? 'chip--active' : ''}`}
                    onClick={() => setF2Code(lvl.code)}
                  >
                    {labelMode === 'skripsi' ? lvl.code : lvl.fieldCode}
                  </button>
                ))}
              </div>
            </>
          )}

          {parameter.scope === 'per_sampel' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="field-label">Tanaman Sampel</span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  style={{ color: 'var(--rust)' }}
                  onClick={() => onOpenPlantStatus({ replication, treatmentCode, sampleIndex })}
                >
                  <HeartCrack size={14} /> Tandai Mati/Sulam
                </button>
              </div>
              <div className="chip-row">
                {Array.from({ length: getParamSampleCount(project, parameter) }, (_, i) => i + 1).map((n) => {
                  const isFilled = filledSlotEntries.some(
                    (e) => e.plotCode === plotCode && e.sampleIndex === n
                  );
                  const st = plantStatuses.find((s) => s.plotCode === plotCode && s.sampleIndex === n);
                  const dead = isPlantDeadForSchedule(st, scheduleSlot);
                  return (
                    <button
                      key={n}
                      type="button"
                      className={`chip mono ${sampleIndex === n
                        ? 'chip--active'
                        : dead
                          ? 'chip--dead'
                          : isFilled
                            ? 'chip--done'
                            : ''
                        }`}
                      onClick={() => setSampleIndex(n)}
                    >
                      S{n} {isFilled && <Check size={13} />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="field-hint" style={{ marginTop: 10 }}>
            <span className="badge badge--leaf">
              Target aktif: {replication}-{formatTreatmentDisplay(treatmentCode, project, labelMode)}
              {parameter.scope === 'per_sampel' ? ` • Sampel ${sampleIndex}` : ''}
            </span>
            {existingEntry ? ' (Sudah ada data — menyimpan akan memperbarui)' : ''}
          </div>
        </div>
      )}

      {deadStatus && (
        <div className="danger-banner">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Sampel {sampleIndex} tercatat MATI</strong>
            {deadStatus.hstOccurred !== null ? ` sejak ${deadStatus.hstOccurred} HST` : ''}.
            {deadStatus.note ? ` Catatan: ${deadStatus.note}` : ''} Anda bisa lanjut ke sampel berikutnya.
          </div>
        </div>
      )}

      <form className="card" onSubmit={handleSubmit}>
        <div className="field-group">
          <label className="field-label">Tanggal Pengamatan</label>
          <input
            type="date"
            className="input"
            value={dateObserved}
            onChange={(e) => setDateObserved(e.target.value)}
          />
        </div>

        {parameter.inputType === 'number' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 12 }}>
            {subValues.map((val, idx) => (
              <div key={idx} className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label">
                  {subCount > 1 ? `${parameter.subSampleLabel || 'Ulangan'} ${idx + 1}` : parameter.name}{' '}
                  {parameter.unit ? `(${parameter.unit})` : ''}
                </label>
                <div className="stepper">
                  <button
                    type="button"
                    className="stepper__btn"
                    disabled={Boolean(deadStatus)}
                    onClick={() => {
                      const curr = parseFloat(val) || 0;
                      const step = parameter.step || 0.5;
                      const next = Math.max(0, Number((curr - step).toFixed(parameter.decimals ?? 2)));
                      const copy = [...subValues];
                      copy[idx] = String(next);
                      setSubValues(copy);
                    }}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    required={idx === 0}
                    disabled={Boolean(deadStatus)}
                    className="stepper__input"
                    placeholder="0"
                    value={val}
                    onChange={(e) => {
                      const copy = [...subValues];
                      copy[idx] = e.target.value;
                      setSubValues(copy);
                    }}
                  />
                  <button
                    type="button"
                    className="stepper__btn"
                    disabled={Boolean(deadStatus)}
                    onClick={() => {
                      const curr = parseFloat(val) || 0;
                      const step = parameter.step || 0.5;
                      const next = Number((curr + step).toFixed(parameter.decimals ?? 2));
                      const copy = [...subValues];
                      copy[idx] = String(next);
                      setSubValues(copy);
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
            {subCount > 1 && (
              <div
                className="card"
                style={{
                  background: 'var(--leaf-soft)',
                  borderColor: 'rgba(63, 125, 74, 0.28)',
                  padding: '12px 14px',
                }}
              >
                <div className="row-between">
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Rata-rata otomatis</span>
                  <strong className="mono" style={{ fontSize: 16, fontWeight: 800, color: 'var(--leaf)' }}>
                    {(() => {
                      const nums = subValues.map((s) => parseFloat(s)).filter((n) => !Number.isNaN(n));
                      return nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(parameter.decimals ?? 2) : '—';
                    })()}{' '}
                    {parameter.unit}
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}

        {parameter.inputType === 'multi_metric' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            {(parameter.metrics || []).map((m) => (
              <div key={m.key} className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label">
                  {m.label} {m.unit ? `(${m.unit})` : ''}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  className="input mono"
                  value={metricsMap[m.key] || ''}
                  onChange={(e) => setMetricsMap({ ...metricsMap, [m.key]: e.target.value })}
                  placeholder="0"
                />
              </div>
            ))}
          </div>
        )}

        {parameter.inputType === 'category_counts' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            {(parameter.categories || []).map((cat) => (
              <div key={cat.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span className="field-label">{cat.label}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setCountsMap({ ...countsMap, [cat.key]: Math.max(0, (countsMap[cat.key] || 0) - 1) })}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    className="input mono"
                    style={{ width: 68, textAlign: 'center' }}
                    value={countsMap[cat.key] ?? 0}
                    onChange={(e) => setCountsMap({ ...countsMap, [cat.key]: Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setCountsMap({ ...countsMap, [cat.key]: (countsMap[cat.key] || 0) + 1 })}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {parameter.inputType === 'checklist_detail' && (
          <div style={{ marginBottom: 12 }}>
            <div className="field-group">
              <label className="field-label">Apakah ditemukan gejala / serangan?</label>
              <div className="chip-row">
                <button type="button" className={`chip ${!checkPresent ? 'chip--active' : ''}`} onClick={() => setCheckPresent(false)}>
                  Tidak Ada
                </button>
                <button type="button" className={`chip ${checkPresent ? 'chip--dead' : ''}`} onClick={() => setCheckPresent(true)}>
                  Ada Gejala
                </button>
              </div>
            </div>
            {checkPresent && (
              <>
                <div className="field-group">
                  <label className="field-label">Pilih Jenis</label>
                  <div className="chip-row">
                    {(parameter.options || []).map((opt) => {
                      const active = selectedOptions.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          className={`chip ${active ? 'chip--active' : ''}`}
                          onClick={() =>
                            setSelectedOptions(
                              active ? selectedOptions.filter((o) => o !== opt) : [...selectedOptions, opt]
                            )
                          }
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label">Tingkat Keparahan</label>
                  <div className="chip-row">
                    {(parameter.severityScale || ['Ringan', 'Sedang', 'Berat']).map((sev) => (
                      <button
                        key={sev}
                        type="button"
                        className={`chip ${severity === sev ? 'chip--active' : ''}`}
                        onClick={() => setSeverity(sev)}
                      >
                        {sev}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {parameter.inputType === 'date_hst' && (
          <div className="field-group">
            <label className="field-label">Tanggal Kejadian</label>
            <input
              type="date"
              className="input"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
            />
            <span className="field-hint">
              Otomatis dihitung:{' '}
              <strong className="mono">{calculateHst(project.plantingDate, eventDate) ?? '—'} HST</strong>
            </span>
          </div>
        )}

        {parameter.inputType === 'text' && (
          <div className="field-group">
            <label className="field-label">Hasil Pengamatan</label>
            <textarea
              className="textarea"
              required
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Catat hasil pengamatan..."
            />
          </div>
        )}

        {rangeWarnings.length > 0 && (
          <div className="warning-banner" style={{ marginBottom: 12 }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Peringatan Rentang Nilai:</strong>
              {rangeWarnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          </div>
        )}

        {parameter.allowPhoto && (
          <div className="field-group">
            <label className="field-label">Dokumentasi Foto</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const compressed = await readFileAsDataUrl(file);
                  await processSelectedPhoto(compressed);
                }
              }}
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn btn--secondary btn--sm" onClick={handlePhotoClick}>
                <Camera size={15} /> {photoDataUrl ? 'Ganti Foto' : 'Ambil / Pilih Foto'}
              </button>
              {photoDataUrl && (
                <button type="button" className="btn btn--danger btn--sm" onClick={() => setPhotoDataUrl(undefined)}>
                  <Trash2 size={14} /> Hapus
                </button>
              )}
            </div>
            {photoDataUrl && (
              <img
                src={photoDataUrl}
                alt="Preview"
                style={{ marginTop: 8, width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }}
              />
            )}
          </div>
        )}

        {parameter.allowNote && (
          <div className="field-group">
            <label className="field-label">Catatan Lapangan (opsional)</label>
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tambahkan catatan kondisi khusus..."
            />
          </div>
        )}

        <button type="submit" className="btn btn--primary btn--full" disabled={saving || Boolean(deadStatus)}>
          <Save size={16} />
          {saving ? 'Menyimpan...' : existingEntry ? 'Perbarui Data Pengamatan' : 'Simpan & Lanjut'}
        </button>
      </form>

      {overwriteConfirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet">
            <h3 style={{ marginTop: 0 }}>Timpa Data yang Sudah Ada?</h3>
            <p style={{ color: 'var(--ink-soft)', fontSize: 14 }}>
              Data untuk <strong>{plotCode}</strong>
              {currentSampleOrNull ? ` (Sampel ${currentSampleOrNull})` : ''} sudah pernah diisi sebelumnya
              (nilai lama: <strong className="mono">{existingEntry?.primaryValue ?? '-'}</strong>).
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn--secondary" style={{ flex: 1 }} onClick={() => setOverwriteConfirm(null)}>
                Batal
              </button>
              <button type="button" className="btn btn--primary" style={{ flex: 1 }} onClick={() => performSave(overwriteConfirm)}>
                Ya, Timpa Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
