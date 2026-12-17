import { AlertTriangle, X } from 'lucide-react';

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Hapus',
  onConfirm,
  onCancel,
}: Props) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
      <div className="modal-sheet" style={{ maxWidth: 440 }}>
        <div className="section-header" style={{ marginBottom: 10 }}>
          <h2
            id="confirm-modal-title"
            style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--rust)' }}
          >
            <AlertTriangle size={19} /> {title}
          </h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.55, color: 'var(--ink)' }}>
          {message}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Batal
          </button>
          <button type="button" className="btn btn--danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
