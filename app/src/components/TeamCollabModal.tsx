import { useState } from 'react';
import { Copy, RefreshCw, Users, X } from 'lucide-react';
import type {
  ObservationEntry,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';
import { joinCollabRoom, publishCollabRoom, syncCollabRoom, type CollabRoomSnapshot } from '../services/serverApi';
import { useToast } from './Toast';

interface Props {
  open: boolean;
  serverUrl: string;
  activeProject: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  plantStatuses: PlantStatusRecord[];
  defaultMemberName: string;
  onClose: () => void;
  onApplySnapshot: (snapshot: CollabRoomSnapshot, memberName?: string) => Promise<void>;
  onUpdateProjectCode: (code: string) => Promise<void>;
}

export function TeamCollabModal({
  open,
  serverUrl,
  activeProject,
  parameters,
  entries,
  plantStatuses,
  defaultMemberName,
  onClose,
  onApplySnapshot,
  onUpdateProjectCode,
}: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'share' | 'join'>(activeProject ? 'share' : 'join');
  const [joinCode, setJoinCode] = useState('');
  const [memberName, setMemberName] = useState(defaultMemberName);
  const [members, setMembers] = useState<{ name: string; role: string; joinedAt: string }[]>([]);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handlePublishOrSync = async () => {
    if (!activeProject) return;
    setBusy(true);
    try {
      if (activeProject.collabCode) {
        const synced = await syncCollabRoom(serverUrl, activeProject.collabCode, {
          project: activeProject,
          parameters,
          entries,
          plantStatuses,
        });
        setMembers(synced.members);
        await onApplySnapshot(synced);
        showToast(`Sinkron tim selesai (${synced.entries.length} entri).`, 'success');
      } else {
        const res = await publishCollabRoom(serverUrl, {
          ownerName: defaultMemberName || activeProject.surveyors[0] || 'Peneliti',
          project: activeProject,
          parameters,
          entries,
          plantStatuses,
        });
        setMembers(res.members);
        await onUpdateProjectCode(res.code);
        showToast(`Kode tim dibuat: ${res.code}`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal terhubung ke server kolaborasi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || !memberName.trim()) return;
    setBusy(true);
    try {
      const snapshot = await joinCollabRoom(serverUrl, joinCode, memberName);
      await onApplySnapshot(snapshot, memberName.trim());
      showToast(`Berhasil bergabung ke "${snapshot.project.name}"!`, 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kode penelitian tidak valid.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={19} color="var(--leaf)" /> Kolaborasi Tim Peneliti
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div className="chip-row" style={{ marginBottom: 14 }}>
          {activeProject && (
            <button type="button" className={`chip ${tab === 'share' ? 'chip--active' : ''}`} onClick={() => setTab('share')}>
              Undang & Sinkron Tim
            </button>
          )}
          <button type="button" className={`chip ${tab === 'join' ? 'chip--active' : ''}`} onClick={() => setTab('join')}>
            Gabung Pakai Kode
          </button>
        </div>

        {tab === 'share' && activeProject ? (
          <div>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
              Bagikan kode penelitian ke rekan Anda agar mereka bisa masuk ke proyek <strong>{activeProject.name}</strong> dengan mengisi kode dan nama mereka.
            </p>

            {activeProject.collabCode ? (
              <div className="card" style={{ background: 'var(--leaf-light)', borderColor: 'var(--leaf)', marginBottom: 12 }}>
                <div className="field-hint">Kode Penelitian Aktif</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                  <span className="mono" style={{ fontSize: 24, fontWeight: 700, color: 'var(--leaf-dark)' }}>
                    {activeProject.collabCode}
                  </span>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(activeProject.collabCode || '');
                      showToast('Kode disalin!', 'info');
                    }}
                  >
                    <Copy size={14} /> Salin Kode
                  </button>
                </div>
              </div>
            ) : null}

            {members.length > 0 && (
              <div className="card" style={{ marginBottom: 12 }}>
                <div className="field-label" style={{ marginBottom: 6 }}>Anggota Terhubung</div>
                <div className="chip-row">
                  {members.map((m) => (
                    <span key={m.name} className="badge badge--leaf">
                      {m.name} ({m.role === 'owner' ? 'Utama' : 'Rekan'})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <button type="button" className="btn btn--primary btn--full" onClick={handlePublishOrSync} disabled={busy}>
              <RefreshCw size={15} />
              {busy
                ? 'Menyinkronkan...'
                : activeProject.collabCode
                  ? 'Sinkronkan Data Tim Sekarang'
                  : 'Buat Kode Undangan Tim'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleJoin}>
            <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
              Masukkan kode dari peneliti utama dan nama Anda untuk mengunduh rancangan, parameter, serta data penelitian.
            </p>
            <div className="field-group">
              <label className="field-label">Kode Penelitian *</label>
              <input
                className="input mono"
                required
                placeholder="Mis. AGRO-7K4M"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Nama Anda *</label>
              <input
                className="input"
                required
                placeholder="Mis. Budi"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
              {busy ? 'Menghubungkan...' : 'Gabung Penelitian'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
