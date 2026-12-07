import { useEffect, useState } from 'react';
import { Cloud, HardDrive, Plus, Search, Sliders, X } from 'lucide-react';
import type { ParameterCategory, ParameterSchema, ParameterTemplateItem } from '../types/research';
import { fetchParameterTemplates, markParameterTemplateUsed } from '../services/serverApi';

interface Props {
  open: boolean;
  serverUrl: string;
  onClose: () => void;
  onQuickAdd: (schema: ParameterSchema, templateId: string) => Promise<void>;
  onCustomize: (schema: ParameterSchema, templateId: string) => void;
  onCreateScratch: () => void;
}

const CATEGORIES: { value: 'all' | ParameterCategory; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'pertumbuhan', label: 'Pertumbuhan' },
  { value: 'fisiologi', label: 'Fisiologi' },
  { value: 'tanah', label: 'Tanah' },
  { value: 'penunjang', label: 'Penunjang' },
  { value: 'panen', label: 'Pasca Panen' },
];

export function ParameterBankModal({
  open,
  serverUrl,
  onClose,
  onQuickAdd,
  onCustomize,
  onCreateScratch,
}: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ParameterCategory>('all');
  const [items, setItems] = useState<ParameterTemplateItem[]>([]);
  const [fromServer, setFromServer] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetchParameterTemplates(serverUrl, query, category).then((res) => {
      if (!active) return;
      setItems(res.items);
      setFromServer(res.fromServer);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [open, serverUrl, query, category]);

  if (!open) return null;

  const handleUse = async (item: ParameterTemplateItem, customize: boolean) => {
    void markParameterTemplateUsed(serverUrl, item.id);
    if (customize) {
      onCustomize(item.schema, item.id);
    } else {
      await onQuickAdd(item.schema, item.id);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Bank Template Parameter</h2>
            <div className="field-hint" style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
              {fromServer ? <Cloud size={13} /> : <HardDrive size={13} />}
              {fromServer ? 'Terhubung ke Bank Template Server' : 'Mode Katalog Lokal (Offline)'}
            </div>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <button
          type="button"
          className="btn btn--primary btn--full"
          style={{ marginBottom: 12 }}
          onClick={onCreateScratch}
        >
          <Plus size={16} /> Buat Parameter Baru dari Nol
        </button>

        <div className="field-group" style={{ marginBottom: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-soft)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Cari parameter (tinggi, pH tanah, cabai, SPAD...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="chip-row" style={{ marginBottom: 12 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`chip ${category === c.value ? 'chip--active' : ''}`}
              style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
              onClick={() => setCategory(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--ink-soft)' }}>
            Memuat template parameter...
          </div>
        ) : items.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--ink-soft)' }}>
            Belum ada template yang cocok. Buat parameter baru dari nol agar otomatis tersimpan ke bank template!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {items.map((item) => (
              <div key={item.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{item.name}</div>
                    <div className="field-hint">
                      {item.commodity} • {item.schema.scope === 'per_sampel' ? 'Per Sampel' : item.schema.scope === 'per_petak' ? 'Per Petak' : 'Global'} • {item.schema.unit || '-'}
                    </div>
                  </div>
                  <span className={`badge ${item.isOfficial ? 'badge--leaf' : 'badge--sky'}`}>
                    {item.isOfficial ? 'Resmi' : item.authorName} • {item.usageCount}×
                  </span>
                </div>
                {item.description && (
                  <p style={{ margin: '6px 0 10px', fontSize: 13, color: 'var(--ink-soft)' }}>
                    {item.description}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    style={{ flex: 1 }}
                    onClick={() => handleUse(item, false)}
                  >
                    <Plus size={14} /> Pakai Langsung
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => handleUse(item, true)}
                  >
                    <Sliders size={14} /> Custom
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
