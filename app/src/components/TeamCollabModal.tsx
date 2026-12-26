import { useEffect, useState } from 'react';
import { Copy, RefreshCw, ShieldOff, Users, X } from 'lucide-react';
import type {
  ObservationEntry,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';
import {
  deactivateCollabRoom,
  fetchCollabRoomMembers,
  joinCollabRoom,
  publishCollabRoom,
  syncCollabRoom,
  type CollabMember,
  type CollabRoomSnapshot,
} from '../services/serverApi';
import { useToast } from './Toast';

function formatLastSeen(iso?: string): string {
  if (!iso) return 'Baru bergabung';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} menit lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  const days = Math.floor(hrs / 24);
  return `${days} hari lalu`;
}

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
  const [members, setMembers] = useState<CollabMember[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !activeProject?.collabCode || !serverUrl) {
      setMembers([]);
      return;
    }
    fetchCollabRoomMembers(serverUrl, activeProject.collabCode)
      .then((res) => setMembers(res.members || []))
      .catch(() => {});
  }, [open, activeProject?.id, activeProject?.collabCode, serverUrl]);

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
          memberName: defaultMemberName || activeProject.surveyors[0] || undefined,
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
                <div className="field-label" style={{ marginBottom: 8 }}>Riwayat Akses Anggota ({members.length})</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {members.map((m) => (
                    <div key={m.name} className="row-between" style={{ fontSize: 12.5, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
                      <span style={{ fontWeight: 700 }}>
                        {m.name} <span className="field-hint">({m.role === 'owner' ? 'Utama' : 'Rekan'})</span>
                      </span>
                      <span className="field-hint mono">{formatLastSeen(m.lastSeenAt || m.joinedAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn btn--primary btn--full" onClick={handlePublishOrSync} disabled={busy}>
                <RefreshCw size={15} />
                {busy
                  ? 'Menyinkronkan...'
                  : activeProject.collabCode
                    ? 'Sinkronkan Data Tim Sekarang'
                    : 'Buat Kode Undangan Tim'}
              </button>
              {activeProject.collabCode && (
                <button
                  type="button"
                  className="btn btn--rust btn--sm btn--full"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await deactivateCollabRoom(serverUrl, activeProject.collabCode!);
                      await onUpdateProjectCode('');
                      setMembers([]);
                      showToast('Kode kolaborasi dinonaktifkan. Rekan tidak bisa lagi akses kode lama.', 'info');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Gagal menonaktifkan kode.', 'error');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <ShieldOff size={14} /> Nonaktifkan Kode Tim
                </button>
              )}
            </div>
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
