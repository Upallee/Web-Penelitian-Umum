import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  CategoryWeightField,
  MetricField,
  ParameterCategory,
  ParameterInputType,
  ParameterSchema,
  ParameterScope,
  ScheduleMode,
} from '../types/research';

interface Props {
  open: boolean;
  initialSchema?: ParameterSchema | null;
  defaultCommodity?: string;
  onClose: () => void;
  onSave: (schema: ParameterSchema, shareToServer: boolean, meta: { commodity: string; description: string }) => Promise<void>;
}

export function ParameterBuilderModal({
  open,
  initialSchema,
  defaultCommodity = 'Umum',
  onClose,
  onSave,
}: Props) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ParameterCategory>('pertumbuhan');
  const [commodity, setCommodity] = useState(defaultCommodity);
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<ParameterScope>('per_sampel');
  const [inputType, setInputType] = useState<ParameterInputType>('number');
  const [unit, setUnit] = useState('cm');
  const [step, setStep] = useState(0.5);
  const [decimals, setDecimals] = useState(1);
  const [minWarning, setMinWarning] = useState('');
  const [maxWarning, setMaxWarning] = useState('');
  const [subSampleCount, setSubSampleCount] = useState(1);
  const [subSampleLabel, setSubSampleLabel] = useState('Helai');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('hst');
  const [hstInput, setHstInput] = useState('14, 21, 28');
  const [dailySlotsInput, setDailySlotsInput] = useState('Pagi, Siang, Sore');
  const [allowPhoto, setAllowPhoto] = useState(false);
  const [allowNote, setAllowNote] = useState(true);
  const [shareToServer, setShareToServer] = useState(true);

  const [metrics, setMetrics] = useState<MetricField[]>([
    { key: 'nilai_1', label: 'Metrik 1', unit: '', step: 0.1, decimals: 1 },
  ]);
  const [categories, setCategories] = useState<CategoryWeightField[]>([
    { key: 'k0', label: 'Grade A / 0', weight: 0 },
    { key: 'k1', label: 'Grade B / 1', weight: 1 },
  ]);
  const [optionsText, setOptionsText] = useState('Opsi 1, Opsi 2, Opsi 3');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialSchema) {
      setName(initialSchema.name);
      setCategory(initialSchema.category);
      setScope(initialSchema.scope);
      setInputType(initialSchema.inputType);
      setUnit(initialSchema.unit || '');
      setStep(initialSchema.step ?? 0.5);
      setDecimals(initialSchema.decimals ?? 1);
      setMinWarning(initialSchema.minWarning !== undefined ? String(initialSchema.minWarning) : '');
      setMaxWarning(initialSchema.maxWarning !== undefined ? String(initialSchema.maxWarning) : '');
      setSubSampleCount(initialSchema.subSampleCount ?? 1);
      setSubSampleLabel(initialSchema.subSampleLabel || 'Helai');
      setScheduleMode(initialSchema.scheduleMode);
      setHstInput((initialSchema.hstSchedule || []).join(', '));
      setDailySlotsInput((initialSchema.dailySlots || ['Pagi', 'Siang', 'Sore']).join(', '));
      setAllowPhoto(initialSchema.allowPhoto);
      setAllowNote(initialSchema.allowNote);
      if (initialSchema.metrics?.length) setMetrics(initialSchema.metrics);
      if (initialSchema.categories?.length) setCategories(initialSchema.categories);
      if (initialSchema.options?.length) setOptionsText(initialSchema.options.join(', '));
    } else {
      setName('');
      setCategory('pertumbuhan');
      setCommodity(defaultCommodity);
      setDescription('');
      setScope('per_sampel');
      setInputType('number');
      setUnit('cm');
      setStep(0.5);
      setDecimals(1);
      setMinWarning('');
      setMaxWarning('');
      setSubSampleCount(1);
      setSubSampleLabel('Helai');
      setScheduleMode('hst');
      setHstInput('14, 21, 28');
      setDailySlotsInput('Pagi, Siang, Sore');
      setAllowPhoto(false);
      setAllowNote(true);
      setShareToServer(true);
    }
  }, [open, initialSchema, defaultCommodity]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const cleanKey =
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `param_${Date.now()}`;

      const hstSchedule =
        scheduleMode === 'hst'
          ? hstInput
              .split(',')
              .map((v) => parseInt(v.trim(), 10))
              .filter((n) => !Number.isNaN(n) && n >= 0)
          : [];

      const dailySlots =
        scheduleMode === 'daily_slot'
          ? dailySlotsInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;

      const schema: ParameterSchema = {
        key: initialSchema?.key || cleanKey,
        name: name.trim(),
        category,
        scope,
        inputType,
        unit: unit.trim(),
        step: Number(step) || 0.1,
        decimals: Number(decimals) || 0,
        minWarning: minWarning !== '' ? Number(minWarning) : undefined,
        maxWarning: maxWarning !== '' ? Number(maxWarning) : undefined,
        subSampleCount: inputType === 'number' ? Math.max(1, Number(subSampleCount) || 1) : 1,
        subSampleLabel: subSampleLabel.trim() || 'Ulangan',
        metrics: inputType === 'multi_metric' ? metrics : undefined,
        categories: inputType === 'category_counts' ? categories : undefined,
        options:
          inputType === 'checklist_detail'
            ? optionsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        severityScale: inputType === 'checklist_detail' ? ['Ringan', 'Sedang', 'Berat'] : undefined,
        scheduleMode,
        hstSchedule,
        dailySlots,
        allowPhoto,
        allowNote,
      };

      await onSave(schema, shareToServer, {
        commodity: commodity.trim() || 'Umum',
        description: description.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {initialSchema ? 'Kustomisasi Parameter' : 'Buat Parameter Baru'}
          </h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label">Nama Parameter *</label>
            <input
              className="input"
              required
              placeholder="Mis. Diameter Batang, Kadar N-Total, Tinggi Tanaman"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-group">
              <label className="field-label">Kategori</label>
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as ParameterCategory)}
              >
                <option value="pertumbuhan">Pertumbuhan</option>
                <option value="fisiologi">Fisiologi</option>
                <option value="tanah">Tanah & Media</option>
                <option value="penunjang">Penunjang / OPT</option>
                <option value="panen">Panen & Pasca Panen</option>
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Komoditas</label>
              <input
                className="input"
                value={commodity}
                onChange={(e) => setCommodity(e.target.value)}
                placeholder="Umum / Cabai / Padi"
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Cakupan Pengamatan</label>
            <div className="chip-row">
              <button type="button" className={`chip ${scope === 'per_sampel' ? 'chip--active' : ''}`} onClick={() => setScope('per_sampel')}>
                Per Tanaman Sampel
              </button>
              <button type="button" className={`chip ${scope === 'per_petak' ? 'chip--active' : ''}`} onClick={() => setScope('per_petak')}>
                Per Petak
              </button>
              <button type="button" className={`chip ${scope === 'global' ? 'chip--active' : ''}`} onClick={() => setScope('global')}>
                Global / Harian
              </button>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Tipe Input</label>
            <select
              className="select"
              value={inputType}
              onChange={(e) => setInputType(e.target.value as ParameterInputType)}
            >
              <option value="number">Angka Tunggal / Rata-rata Ulangan Ukur</option>
              <option value="multi_metric">Multi-Metrik (mis. Suhu & Kelembapan)</option>
              <option value="category_counts">Hitung Kategori Berbobot (mis. Polong 0–4 biji)</option>
              <option value="checklist_detail">Status Ya/Tidak + Checklist (mis. OPT)</option>
              <option value="date_hst">Tanggal Kejadian → Otomatis HST (mis. Berbunga)</option>
              <option value="text">Catatan Teks Bebas</option>
            </select>
          </div>

          {inputType === 'number' && (
            <div className="card" style={{ marginBottom: 12, background: 'var(--surface-muted)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label">Satuan</label>
                  <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="cm / g / mm" />
                </div>
                <div className="field-group">
                  <label className="field-label">Step</label>
                  <input type="number" step="any" className="input mono" value={step} onChange={(e) => setStep(Number(e.target.value))} />
                </div>
                <div className="field-group">
                  <label className="field-label">Desimal</label>
                  <input type="number" min={0} max={4} className="input mono" value={decimals} onChange={(e) => setDecimals(Number(e.target.value))} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label">Peringatan Min</label>
                  <input type="number" step="any" className="input mono" value={minWarning} onChange={(e) => setMinWarning(e.target.value)} placeholder="Opsional" />
                </div>
                <div className="field-group">
                  <label className="field-label">Peringatan Max</label>
                  <input type="number" step="any" className="input mono" value={maxWarning} onChange={(e) => setMaxWarning(e.target.value)} placeholder="Opsional" />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Ulangan Ukur / Entri</label>
                  <input type="number" min={1} max={10} className="input mono" value={subSampleCount} onChange={(e) => setSubSampleCount(Number(e.target.value))} />
                  <span className="field-hint">Mis. 3 untuk 3 helai daun (otomatis rata-rata)</span>
                </div>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">Label Sub-ukur</label>
                  <input className="input" value={subSampleLabel} onChange={(e) => setSubSampleLabel(e.target.value)} />
                </div>
              </div>
            </div>
          )}

          {inputType === 'multi_metric' && (
            <div className="card" style={{ marginBottom: 12, background: 'var(--surface-muted)' }}>
              <div className="field-label" style={{ marginBottom: 8 }}>Daftar Metrik</div>
              {metrics.map((m, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 70px 70px auto', gap: 6, marginBottom: 6 }}>
                  <input
                    className="input"
                    placeholder="Nama metrik"
                    value={m.label}
                    onChange={(e) => {
                      const next = [...metrics];
                      next[idx] = { ...m, label: e.target.value, key: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_') || `m${idx}` };
                      setMetrics(next);
                    }}
                  />
                  <input
                    className="input"
                    placeholder="Unit"
                    value={m.unit}
                    onChange={(e) => {
                      const next = [...metrics];
                      next[idx] = { ...m, unit: e.target.value };
                      setMetrics(next);
                    }}
                  />
                  <input
                    type="number"
                    step="any"
                    className="input mono"
                    value={m.step}
                    onChange={(e) => {
                      const next = [...metrics];
                      next[idx] = { ...m, step: Number(e.target.value) || 0.1 };
                      setMetrics(next);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={metrics.length <= 1}
                    onClick={() => setMetrics(metrics.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setMetrics([...metrics, { key: `m${metrics.length + 1}`, label: `Metrik ${metrics.length + 1}`, unit: '', step: 0.1, decimals: 1 }])}
              >
                <Plus size={14} /> Tambah Metrik
              </button>
            </div>
          )}

          {inputType === 'category_counts' && (
            <div className="card" style={{ marginBottom: 12, background: 'var(--surface-muted)' }}>
              <div className="field-label" style={{ marginBottom: 8 }}>Kategori Hitungan</div>
              {categories.map((c, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 80px auto', gap: 6, marginBottom: 6 }}>
                  <input
                    className="input"
                    value={c.label}
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...c, label: e.target.value };
                      setCategories(next);
                    }}
                  />
                  <input
                    type="number"
                    className="input mono"
                    value={c.weight}
                    title="Bobot"
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...c, weight: Number(e.target.value) || 0 };
                      setCategories(next);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={categories.length <= 1}
                    onClick={() => setCategories(categories.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setCategories([...categories, { key: `k${categories.length}`, label: `Kategori ${categories.length + 1}`, weight: categories.length }])}
              >
                <Plus size={14} /> Tambah Kategori
              </button>
            </div>
          )}

          {inputType === 'checklist_detail' && (
            <div className="field-group">
              <label className="field-label">Daftar Pilihan (pisahkan koma)</label>
              <textarea className="textarea" value={optionsText} onChange={(e) => setOptionsText(e.target.value)} />
            </div>
          )}

          <div className="field-group">
            <label className="field-label">Jadwal Pengamatan</label>
            <div className="chip-row" style={{ marginBottom: 8 }}>
              <button type="button" className={`chip ${scheduleMode === 'once' ? 'chip--active' : ''}`} onClick={() => setScheduleMode('once')}>
                Sekali / Fleksibel
              </button>
              <button type="button" className={`chip ${scheduleMode === 'hst' ? 'chip--active' : ''}`} onClick={() => setScheduleMode('hst')}>
                Berkala (HST)
              </button>
              <button type="button" className={`chip ${scheduleMode === 'daily_slot' ? 'chip--active' : ''}`} onClick={() => setScheduleMode('daily_slot')}>
                Slot Harian
              </button>
            </div>
            {scheduleMode === 'hst' && (
              <input
                className="input mono"
                value={hstInput}
                onChange={(e) => setHstInput(e.target.value)}
                placeholder="14, 21, 28, 35"
              />
            )}
            {scheduleMode === 'daily_slot' && (
              <input
                className="input"
                value={dailySlotsInput}
                onChange={(e) => setDailySlotsInput(e.target.value)}
                placeholder="Pagi, Siang, Sore"
              />
            )}
          </div>

          <div className="field-group">
            <label className="field-label">Keterangan Cara Pengukuran (opsional)</label>
            <input
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bantu peneliti lain memahami cara ukur parameter ini"
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={allowPhoto} onChange={(e) => setAllowPhoto(e.target.checked)} />
              Sertakan tombol ambil foto di form
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={allowNote} onChange={(e) => setAllowNote(e.target.checked)} />
              Sertakan kolom catatan lapangan
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, color: 'var(--leaf-dark)' }}>
              <input type="checkbox" checked={shareToServer} onChange={(e) => setShareToServer(e.target.checked)} />
              Simpan definisi parameter ini ke Bank Template Server (agar bisa dipakai peneliti lain)
            </label>
          </div>

          <button type="submit" className="btn btn--primary btn--full" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan Parameter ke Proyek'}
          </button>
        </form>
      </div>
    </div>
  );
}
