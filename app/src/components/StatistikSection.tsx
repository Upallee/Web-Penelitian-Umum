import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown, GraduationCap, Lock, Printer, TrendingUp, X } from 'lucide-react';
import type { AppSettings, ObservationEntry, ParameterDefinition, ResearchProject } from '../types/research';
import { calculateAnovaForParameter } from '../services/anovaEngine';
import { SYSTEM_CONFIG } from '../services/appConfig';
import { claimFreePro, unlockProProject } from '../services/serverApi';

interface Props {
  project: ResearchProject;
  parameter: ParameterDefinition;
  entries: ObservationEntry[];
  scheduleSlot: string;
  labelMode: 'lahan' | 'skripsi';
  settings?: AppSettings | null;
  onUpdateSettings?: (patch: Partial<AppSettings>) => Promise<void>;
}

export function StatistikSection({
  project,
  parameter,
  entries,
  scheduleSlot,
  labelMode,
  settings,
  onUpdateSettings,
}: Props) {
  const [learnMode, setLearnMode] = useState(false);
  const [selectedRowKey, setSelectedRowKey] = useState<string>('galat');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [confirmAction, setConfirmAction] = useState<'activate' | 'claim' | 'buy' | null>(null);
  const [countdown, setCountdown] = useState(4);

  useEffect(() => {
    if (!confirmAction) return;
    setCountdown(4);
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [confirmAction]);

  if (!SYSTEM_CONFIG.enableProStatistics) return null;

  const meta = settings?.proLicenseMeta;
  const hasActivePro = Boolean(meta?.isPro);
  const hasUnusedProjectSlot = Boolean(
    hasActivePro &&
    meta?.plan === 'pro_per_project' &&
    !meta.unlockedProjectIds.includes(project.id) &&
    meta.unlockedProjectIds.length < (meta.projectQuota || 1)
  );

  const isUnlocked = (() => {
    const paywallActive = settings?.remotePaywallEnabled ?? SYSTEM_CONFIG.enableProPaywall;
    if (!paywallActive) return true;
    if (!meta?.isPro) return false;
    if (meta.plan === 'pro_per_project') {
      return meta.unlockedProjectIds.includes(project.id);
    }
    return true;
  })();

  const analysis = useMemo(() => {
    try {
      return { data: calculateAnovaForParameter(project, parameter, entries, scheduleSlot, labelMode), error: null };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : 'Gagal menghitung ANOVA.' };
    }
  }, [project, parameter, entries, scheduleSlot, labelMode]);

  if (!isUnlocked) {
    const mayarUrl = settings?.remoteMayarUrl || SYSTEM_CONFIG.mayarCheckoutUrl;

    const executeConfirmedAction = async () => {
      const action = confirmAction;
      setConfirmAction(null);
      if (action === 'buy') {
        if (mayarUrl) window.open(mayarUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      if (action === 'activate' && meta) {
        setUnlocking(true);
        setUnlockError('');
        try {
          const serverBase = settings?.serverUrl || SYSTEM_CONFIG.serverUrl;
          const res = await unlockProProject(serverBase, { code: meta.code, projectId: project.id });
          if (onUpdateSettings) {
            await onUpdateSettings({ proLicenseMeta: res.license, proLicenseToken: res.licenseToken });
          }
        } catch (err) {
          setUnlockError(err instanceof Error ? err.message : 'Gagal mengaktifkan Pro untuk Project ini.');
        } finally {
          setUnlocking(false);
        }
        return;
      }
      if (action === 'claim') {
        const userEmail = settings?.localProfile?.email || settings?.session?.user?.email || '';
        if (!userEmail) {
          setUnlockError('Silakan login / isi email di menu Profile & Backup untuk Claim Pro.');
          return;
        }
        setUnlocking(true);
        setUnlockError('');
        try {
          const serverBase = settings?.serverUrl || SYSTEM_CONFIG.serverUrl;
          const res = await claimFreePro(serverBase, { email: userEmail, projectId: project.id });
          if (onUpdateSettings) {
            await onUpdateSettings({
              proLicenseMeta: res.license,
              proLicenseToken: res.licenseToken,
              remoteClaimAvailable: false,
            });
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal Claim Pro.';
          if (msg.toLowerCase().includes('habis') && onUpdateSettings) {
            await onUpdateSettings({ remoteClaimAvailable: false });
          }
          setUnlockError(msg);
        } finally {
          setUnlocking(false);
        }
      }
    };

    const ringRadius = 18;
    const ringCirc = 2 * Math.PI * ringRadius;
    const ringOffset = ringCirc * (countdown / 4);

    return (
      <>
        <div className="card" style={{ borderColor: 'rgba(184, 134, 47, 0.35)', background: 'var(--gold-soft)' }}>
          <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flex: 1, minWidth: 220 }}>
              <Lock size={18} color="var(--gold)" />
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>Analisis Statistik &amp; Mode Belajar (Pro)</div>
                <div className="field-hint">
                  {hasUnusedProjectSlot
                    ? `Anda memiliki kuota Pro untuk 1 Project. Klik tombol di bawah untuk mengaktifkan Pro pada "${project.name}".`
                    : hasActivePro && meta?.plan === 'pro_per_project'
                      ? 'Kuota Pro Anda sudah digunakan pada Project lain. Beli lisensi tambahan untuk membuka Project ini.'
                      : 'Aktifkan kode lisensi atau Claim/Buy Pro di menu Profile & Backup untuk membuka ANOVA, Uji Duncan, & Mode Belajar.'}
                </div>
                {unlockError && <div className="field-hint" style={{ color: 'var(--rust)', marginTop: 4 }}>{unlockError}</div>}
              </div>
            </div>
            {hasUnusedProjectSlot && meta ? (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={unlocking}
                onClick={() => setConfirmAction('activate')}
              >
                <Crown size={14} /> {unlocking ? 'Mengaktifkan...' : 'Aktifkan Pro di Project Ini'}
              </button>
            ) : settings?.remoteClaimAvailable && !hasActivePro ? (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={unlocking}
                onClick={() => setConfirmAction('claim')}
              >
                <Crown size={14} /> {unlocking ? 'Memproses...' : 'Claim Pro'}
              </button>
            ) : mayarUrl ? (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => setConfirmAction('buy')}
              >
                <Crown size={14} /> Buy Pro
              </button>
            ) : (
              <span className="badge badge--gold">
                <Crown size={12} /> PRO
              </span>
            )}
          </div>
        </div>

        {confirmAction && createPortal(
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-sheet" style={{ maxWidth: 420 }}>
              <div className="section-header" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Apakah Project-nya sudah benar?</h3>
                <button type="button" className="icon-btn" onClick={() => setConfirmAction(null)} aria-label="Tutup">
                  <X size={16} />
                </button>
              </div>
              <div className="card" style={{ background: 'var(--surface-muted)', padding: 12, marginBottom: 12 }}>
                <div className="field-hint">Project yang dipilih:</div>
                <div style={{ fontWeight: 800, fontSize: 15.5, marginTop: 2 }}>{project.name}</div>
                <div className="field-hint mono" style={{ marginTop: 2 }}>
                  {project.commodity} • {project.designType} • {project.replications} ulangan
                </div>
              </div>
              <p className="field-hint" style={{ marginTop: 0, marginBottom: 14, lineHeight: 1.5 }}>
                {confirmAction === 'buy'
                  ? 'Pastikan ini adalah Project yang ingin Anda analisis sebelum melanjutkan ke halaman pembayaran Mayar.'
                  : 'Aktivasi kuota Pro 1 Project hanya berlaku untuk Project ini dan tidak dapat dipindahkan ke Project lain.'}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                    <circle cx="22" cy="22" r={ringRadius} fill="none" stroke="var(--border)" strokeWidth="3.5" />
                    <circle
                      cx="22"
                      cy="22"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--leaf)"
                      strokeWidth="3.5"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={ringOffset}
                      strokeLinecap="round"
                      transform="rotate(-90 22 22)"
                      style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                    />
                    <text x="22" y="26" textAnchor="middle" fontSize="13" fontWeight="800" fill="var(--ink)">
                      {countdown > 0 ? countdown : '✓'}
                    </text>
                  </svg>
                  <span className="field-hint">
                    {countdown > 0 ? `Tunggu ${countdown} detik...` : 'Siap dilanjutkan'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirmAction(null)}>
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={countdown > 0}
                    onClick={() => void executeConfirmedAction()}
                  >
                    {countdown > 0 ? `OK (${countdown})` : 'OK, Lanjutkan'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  const activeRow =
    analysis.data?.tableRows.find((r) => r.key === selectedRowKey) ||
    analysis.data?.tableRows.find((r) => r.isSignificant) ||
    analysis.data?.tableRows[0];

  return (
    <div className="card">
      <div className="row-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
          <TrendingUp size={17} color="var(--leaf)" /> Analisis Statistik (ANOVA &amp; Duncan)
        </h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn--sm ${learnMode ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setLearnMode((v) => !v)}
          >
            <GraduationCap size={14} /> Mode Belajar: {learnMode ? 'ON' : 'OFF'}
          </button>
          {analysis.data && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => window.print()}>
              <Printer size={14} /> Cetak / PDF
            </button>
          )}
        </div>
      </div>

      {analysis.error ? (
        <div className="field-hint" style={{ padding: '8px 0' }}>{analysis.error}</div>
      ) : analysis.data ? (
        <>
          <div className="field-hint mono" style={{ marginBottom: 8 }}>
            FK = {analysis.data.fk.toFixed(2)} • Rata-rata Umum = {analysis.data.grandMean.toFixed(2)} • KK = {analysis.data.kkPercent.toFixed(2)}%
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sumber Keragaman</th>
                  <th className="num">db</th>
                  <th className="num">JK</th>
                  <th className="num">KT</th>
                  <th className="num">F Hit</th>
                  <th className="num">F 5%</th>
                  <th>Ket</th>
                </tr>
              </thead>
              <tbody>
                {analysis.data.tableRows.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => setSelectedRowKey(row.key)}
                    style={{
                      cursor: learnMode ? 'pointer' : 'default',
                      background: learnMode && activeRow?.key === row.key ? 'var(--leaf-soft)' : undefined,
                    }}
                  >
                    <td style={{ fontWeight: 600 }}>{row.sk}</td>
                    <td className="mono num">{row.db}</td>
                    <td className="mono num">{row.jk.toFixed(2)}</td>
                    <td className="mono num">{row.kt !== null ? row.kt.toFixed(2) : '—'}</td>
                    <td className="mono num">{row.fHitung !== null ? row.fHitung.toFixed(2) : '—'}</td>
                    <td className="mono num">{row.fTabel !== null ? row.fTabel.toFixed(2) : '—'}</td>
                    <td style={{ fontWeight: 800, color: row.isSignificant ? 'var(--leaf)' : 'var(--ink-soft)' }}>
                      {row.notasi || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {learnMode && activeRow && (
            <div
              className="card"
              style={{
                marginTop: 10,
                background: 'var(--surface-muted)',
                borderLeft: '3px solid var(--leaf)',
                padding: 12,
                fontSize: 12.5,
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: 6 }}>
                Asal Angka: {activeRow.sk} <span className="field-hint">(klik baris tabel di atas)</span>
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                <div><strong>db:</strong> <span className="mono">{activeRow.explain.db}</span></div>
                <div><strong>JK:</strong> <span className="mono">{activeRow.explain.jk}</span></div>
                <div><strong>KT:</strong> <span className="mono">{activeRow.explain.kt}</span></div>
                <div><strong>F Hit:</strong> <span className="mono">{activeRow.explain.fHit}</span></div>
                <div><strong>F Tab:</strong> {activeRow.explain.fTab}</div>
              </div>
            </div>
          )}

          {/* Uji Lanjut Duncan */}
          <div style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>{analysis.data.duncan.title}</div>
            <div className="field-hint" style={{ marginBottom: 8 }}>{analysis.data.duncan.syaratNote}</div>

            {analysis.data.duncan.rows.length > 0 && (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Peringkat</th>
                      <th>Perlakuan</th>
                      <th className="num">Rata-rata</th>
                      <th>Notasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.data.duncan.rows.map((item) => (
                      <tr key={item.id}>
                        <td className="mono">{item.rank}</td>
                        <td>{item.label}</td>
                        <td className="mono num">{item.mean.toFixed(2)}</td>
                        <td style={{ fontWeight: 800, color: 'var(--leaf)' }}>{item.notasi}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {learnMode && analysis.data.duncan.rows.length > 0 && (
              <div
                className="card"
                style={{
                  marginTop: 10,
                  background: 'var(--surface-muted)',
                  borderLeft: '3px solid var(--leaf)',
                  padding: 12,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'grid', gap: 4 }}>
                  <div><strong>Rata²:</strong> {analysis.data.duncan.meansOrigin}</div>
                  <div>
                    <strong>Sx &amp; LSR:</strong>{' '}
                    <span className="mono">
                      Sx = √(KT_Galat ÷ {analysis.data.duncan.divisorN}) = {analysis.data.duncan.sx.toFixed(4)} | LSR(2) ={' '}
                      {(analysis.data.duncan.lsrTable[2] || 0).toFixed(3)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Kesimpulan (Selalu tampil di bawah Uji Lanjut) */}
          <div
            className="card"
            style={{
              marginTop: 12,
              background: 'var(--leaf-soft)',
              borderColor: 'rgba(63, 125, 74, 0.3)',
              padding: 12,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 6 }}>Kesimpulan</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.5 }}>
              {analysis.data.conclusions.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
