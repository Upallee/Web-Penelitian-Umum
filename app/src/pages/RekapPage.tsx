import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Download, FileSpreadsheet, Image as ImageIcon, X } from 'lucide-react';
import type {
  AppSettings,
  ObservationEntry,
  ParameterDefinition,
  ResearchProject,
} from '../types/research';
import {
  buildRawPlotTable,
  buildRekapForParameter,
  exportProjectToExcel,
  formatScheduleLabel,
  getScheduleSlotsForParam,
} from '../services/rekapEngine';
import { formatPlotDisplay, getParamSampleCount, getReplicationLabels, isTwoFactorDesign } from '../utils/designUtils';
import { PhotoPreviewModal } from '../components/PhotoPreviewModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatistikSection } from '../components/StatistikSection';
import { useToast } from '../components/Toast';

interface Props {
  project: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  labelMode: 'lahan' | 'skripsi';
  settings?: AppSettings | null;
  onUpdateSettings?: (patch: Partial<AppSettings>) => Promise<void>;
}

export function RekapPage({ project, parameters, entries, labelMode, settings, onUpdateSettings }: Props) {
  const { showToast } = useToast();
  const rekapableParams = useMemo(() => parameters.filter((p) => p.scope !== 'global'), [parameters]);
  const [selectedParamId, setSelectedParamId] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('default');
  const [mode, setMode] = useState<'kombinasi' | 'mentah'>('kombinasi');
  const [photoFinderOpen, setPhotoFinderOpen] = useState(false);
  const [photoRep, setPhotoRep] = useState<string>('all');
  const [photoTreatmentQuery, setPhotoTreatmentQuery] = useState<string>('');
  const [emptyWarnOpen, setEmptyWarnOpen] = useState(false);
  const [emptySummary, setEmptySummary] = useState('');
  const [photoSample, setPhotoSample] = useState<string>('all');
  const [previewPhoto, setPreviewPhoto] = useState<{
    entry: ObservationEntry;
    title: string;
    fileName: string;
  } | null>(null);

  const selectedParam = useMemo(
    () => rekapableParams.find((p) => p.id === selectedParamId) || rekapableParams[0] || null,
    [rekapableParams, selectedParamId]
  );

  const slots = useMemo(
    () => (selectedParam ? getScheduleSlotsForParam(selectedParam, entries) : ['default']),
    [selectedParam, entries]
  );

  useEffect(() => {
    if (!slots.includes(selectedSlot)) {
      setSelectedSlot(slots[0] || 'default');
    }
  }, [slots, selectedSlot]);

  if (!project) {
    return (
      <div className="page-container">
        <div className="card">Pilih atau buat penelitian terlebih dahulu di tab Beranda.</div>
      </div>
    );
  }

  const paramPhotoEntries = useMemo(() => {
    if (!selectedParam) return [];
    return entries
      .filter((e) => e.parameterId === selectedParam.id && (e.photoDataUrl || e.driveFileId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [entries, selectedParam]);

  const filteredPhotoEntries = useMemo(() => {
    const q = photoTreatmentQuery.trim().toLowerCase();
    return paramPhotoEntries.filter((e) => {
      if (photoRep !== 'all' && String(e.replication) !== photoRep) return false;
      if (photoSample !== 'all' && String(e.sampleIndex || '') !== photoSample) return false;
      if (q) {
        const plotText = project
          ? formatPlotDisplay(e.replication, e.treatmentCode, project, labelMode).toLowerCase()
          : '';
        if (
          !e.treatmentCode.toLowerCase().includes(q) &&
          !plotText.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [paramPhotoEntries, photoRep, photoSample, photoTreatmentQuery, project, labelMode]);

  const reps = getReplicationLabels(project.replications);
  const rekapData = selectedParam
    ? buildRekapForParameter(project, selectedParam, entries, selectedSlot, labelMode)
    : null;
  const rawTable = buildRawPlotTable(project, parameters, entries, labelMode);

  const copyTsvLines = async (lines: string[], label: string) => {
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast(`${label} disalin! Langsung tempel (Paste) di Excel atau Google Sheets.`, 'success');
  };

  const handleCopyAllReps = async () => {
    if (!rekapData) return;
    const header = [
      project.factor1Name,
      ...(isTwoFactorDesign(project.designType) ? [project.factor2Name] : []),
      ...reps,
      'Jumlah',
      'Rata-rata',
    ].join('\t');
    const lines = rekapData.allReps.map((r) =>
      [
        r.f1Label,
        ...(isTwoFactorDesign(project.designType) ? [r.f2Label] : []),
        ...r.repMeans.map((v) => v ?? ''),
        r.totalSum ?? '',
        r.grandMean ?? '',
      ].join('\t')
    );
    await copyTsvLines([header, ...lines], 'Tabel Rekap Semua Ulangan');
  };

  const handleCopyRep = async (rep: string) => {
    if (!rekapData) return;
    const sampleHeaders =
      selectedParam?.scope === 'per_sampel'
        ? Array.from({ length: getParamSampleCount(project, selectedParam) }, (_, i) => `S${i + 1}`)
        : ['Nilai'];
    const header = ['Perlakuan', ...sampleHeaders, 'Jumlah', 'Rata-rata'].join('\t');
    const lines = (rekapData.byRep[rep] || []).map((row) =>
      [
        row.treatmentLabel,
        ...row.samples.map((s) => s ?? ''),
        row.plotSum ?? '',
        row.plotMean ?? '',
      ].join('\t')
    );
    await copyTsvLines([header, ...lines], `Tabel Detail ${rep}`);
  };

  const handleCopyRaw = async () => {
    const header = rawTable.columns.map((c) => c.label).join('\t');
    const lines = rawTable.rows.map((r) => rawTable.columns.map((c) => r[c.key] ?? '').join('\t'));
    await copyTsvLines([header, ...lines], 'Tabel Data Mentah');
  };

  const runExcelExport = async () => {
    try {
      await exportProjectToExcel(project, parameters, entries, selectedParam, selectedSlot, labelMode);
      showToast('File Excel (.xlsx) berhasil dibuat.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal ekspor Excel.', 'error');
    }
  };

  const handleExportExcel = async () => {
    if (rekapData) {
      const missingReps = rekapData.allReps.filter((r) => r.grandMean === null).length;
      if (missingReps > 0) {
        setEmptySummary(
          `Masih ada ${missingReps} dari ${rekapData.allReps.length} kombinasi perlakuan pada "${selectedParam?.name || 'parameter ini'}" yang belum memiliki data lengkap. Tetap lanjutkan ekspor Excel?`
        );
        setEmptyWarnOpen(true);
        return;
      }
    }
    await runExcelExport();
  };

  return (
    <div className="page-container">
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 17.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileSpreadsheet size={18} color="var(--leaf)" /> Rekap &amp; Tabulasi
          </h2>
          <button type="button" className="btn btn--primary btn--sm" onClick={handleExportExcel} style={{ flexShrink: 0 }}>
            <Download size={14} /> Export to Excel
          </button>
        </div>

        <div className="segmented segmented--2" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`segmented__btn ${mode === 'kombinasi' ? 'active' : ''}`}
            onClick={() => setMode('kombinasi')}
          >
            Per Ulangan &amp; Rekap
          </button>
          <button
            type="button"
            className={`segmented__btn ${mode === 'mentah' ? 'active' : ''}`}
            onClick={() => setMode('mentah')}
          >
            Data Mentah
          </button>
        </div>

        {mode !== 'mentah' && (
          <>
            <div className="field-group" style={{ marginBottom: 8 }}>
              <label className="field-label">Parameter</label>
              <select
                className="select"
                value={selectedParam?.id || ''}
                onChange={(e) => setSelectedParamId(e.target.value)}
              >
                {rekapableParams.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.unit ? `(${p.unit})` : ''}
                  </option>
                ))}
              </select>
            </div>
            {selectedParam && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {slots.length > 1 ? (
                  <div className="chip-row" style={{ margin: 0 }}>
                    {slots.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={`chip ${selectedSlot === s ? 'chip--active' : ''}`}
                        style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setSelectedSlot(s)}
                      >
                        {formatScheduleLabel(selectedParam, s)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setPhotoFinderOpen(true)}
                >
                  <ImageIcon size={14} /> Cari &amp; Download Foto ({paramPhotoEntries.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Analisis Statistik Otomatis (ANOVA + Uji Duncan + Mode Belajar) */}
      {mode !== 'mentah' && selectedParam && (
        <StatistikSection
          project={project}
          parameter={selectedParam}
          entries={entries}
          scheduleSlot={selectedSlot}
          labelMode={labelMode}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      )}

      {!selectedParam && mode !== 'mentah' ? (
        <div className="card">Belum ada parameter pengamatan per petak/sampel.</div>
      ) : mode === 'kombinasi' && rekapData ? (
        <>
          <div className="card">
            <div className="section-header" style={{ marginBottom: 8 }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                Rekap Semua Ulangan — {selectedParam?.name}
              </h3>
              <button type="button" className="btn btn--secondary btn--sm" onClick={handleCopyAllReps}>
                <Copy size={13} /> Salin
              </button>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{project.factor1Name}</th>
                    {isTwoFactorDesign(project.designType) && <th>{project.factor2Name}</th>}
                    {reps.map((r) => (
                      <th key={r} className="num">{r}</th>
                    ))}
                    <th className="num">Jumlah</th>
                    <th className="num">Rata-rata</th>
                  </tr>
                </thead>
                <tbody>
                  {rekapData.allReps.map((r) => (
                    <tr key={r.treatmentCode}>
                      <td className="mono">{r.f1Label}</td>
                      {isTwoFactorDesign(project.designType) && <td className="mono">{r.f2Label}</td>}
                      {r.repMeans.map((v, idx) => (
                        <td key={idx} className="mono num">{v ?? '—'}</td>
                      ))}
                      <td className="mono num col-hi">{r.totalSum ?? '—'}</td>
                      <td className="mono num col-hi">{r.grandMean ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {reps.map((rep) => (
            <div key={rep} className="card">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h3 className="section-title" style={{ margin: 0 }}>Detail {rep}</h3>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => void handleCopyRep(rep)}>
                  <Copy size={13} /> Salin
                </button>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Perlakuan</th>
                      {(selectedParam?.scope === 'per_sampel'
                        ? Array.from({ length: getParamSampleCount(project, selectedParam) }, (_, i) => `S${i + 1}`)
                        : ['Nilai']
                      ).map((lbl) => (
                        <th key={lbl} className="num">{lbl}</th>
                      ))}
                      <th className="num">Jumlah</th>
                      <th className="num">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(rekapData.byRep[rep] || []).map((row) => (
                      <tr key={row.treatmentCode}>
                        <td className="mono"><strong>{row.treatmentLabel}</strong></td>
                        {row.samples.map((s, idx) => (
                          <td key={idx} className="mono num">{s ?? '—'}</td>
                        ))}
                        <td className="mono num col-hi">{row.plotSum ?? '—'}</td>
                        <td className="mono num col-hi">{row.plotMean ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      ) : (
        <div className="card">
          <div className="section-header" style={{ marginBottom: 8 }}>
            <h3 className="section-title" style={{ margin: 0 }}>Data Mentah per Petak ({rawTable.rows.length} Baris)</h3>
            <button type="button" className="btn btn--secondary btn--sm" onClick={handleCopyRaw}>
              <Copy size={13} /> Salin
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {rawTable.columns.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rawTable.rows.map((r, i) => (
                  <tr key={i}>
                    {rawTable.columns.map((c) => (
                      <td key={c.key} className="mono">{r[c.key] ?? '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {photoFinderOpen &&
        selectedParam &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPhotoFinderOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 20, 15, 0.72)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              zIndex: 9998,
            }}
          >
            <div
              className="card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 560,
                maxHeight: '88dvh',
                overflow: 'auto',
                padding: 16,
                margin: 0,
              }}
            >
              <div className="row-between" style={{ marginBottom: 12 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>
                  Foto Dokumentasi — {selectedParam.name}
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setPhotoFinderOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Kode Perlakuan</label>
                  <input
                    className="input"
                    placeholder="cth: P0B0"
                    value={photoTreatmentQuery}
                    onChange={(e) => setPhotoTreatmentQuery(e.target.value)}
                  />
                </div>
                <div className="field-group" style={{ margin: 0 }}>
                  <label className="field-label">Ulangan</label>
                  <select
                    className="select"
                    value={photoRep}
                    onChange={(e) => setPhotoRep(e.target.value)}
                  >
                    <option value="all">Semua Ulangan</option>
                    {Array.from({ length: project.replications }, (_, i) => (
                      <option key={i + 1} value={String(i + 1)}>
                        U{i + 1}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedParam.scope === 'per_sampel' && (
                  <div className="field-group" style={{ margin: 0 }}>
                    <label className="field-label">Sampel</label>
                    <select
                      className="select"
                      value={photoSample}
                      onChange={(e) => setPhotoSample(e.target.value)}
                    >
                      <option value="all">Semua Sampel</option>
                      {Array.from({ length: selectedParam ? getParamSampleCount(project, selectedParam) : project.samplesPerPlot }, (_, i) => (
                        <option key={i + 1} value={String(i + 1)}>
                          Sampel {i + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {filteredPhotoEntries.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', color: 'var(--ink-soft)', margin: 0 }}>
                  Tidak ada foto yang cocok untuk filter ini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredPhotoEntries.map((entry) => {
                    const plotText = formatPlotDisplay(
                      entry.replication,
                      entry.treatmentCode,
                      project,
                      labelMode
                    );
                    const fileName =
                      entry.driveFileName ||
                      `${plotText}${entry.sampleIndex ? `_S${entry.sampleIndex}` : ''}_${entry.dateObserved}.jpg`.replace(/[^\w.-]+/g, '_');
                    const title = `${selectedParam.name} • ${plotText}${entry.sampleIndex ? ` • Sampel ${entry.sampleIndex}` : ''}`;

                    return (
                      <div
                        key={entry.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: 10,
                          borderRadius: 10,
                          border: '1px solid var(--line)',
                          background: 'var(--surface-muted)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          {entry.photoDataUrl ? (
                            <img
                              src={entry.photoDataUrl}
                              alt={title}
                              style={{
                                width: 56,
                                height: 44,
                                objectFit: 'cover',
                                borderRadius: 6,
                                border: '1px solid var(--line)',
                                flexShrink: 0,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 56,
                                height: 44,
                                borderRadius: 6,
                                border: '1px solid var(--line)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <ImageIcon size={18} color="var(--leaf)" />
                            </div>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 13.5 }} className="mono">
                              {plotText}
                              {entry.sampleIndex ? ` • S${entry.sampleIndex}` : ''}
                            </div>
                            <div className="field-hint" style={{ fontSize: 12 }}>
                              {entry.dateObserved}
                              {entry.scheduleSlot !== 'default'
                                ? ` • ${formatScheduleLabel(selectedParam, entry.scheduleSlot)}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          style={{ flexShrink: 0 }}
                          onClick={() => setPreviewPhoto({ entry, title, fileName })}
                        >
                          <Download size={14} /> Buka / Unduh
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      <PhotoPreviewModal
        entry={previewPhoto?.entry || null}
        title={previewPhoto?.title || ''}
        fileName={previewPhoto?.fileName || ''}
        onClose={() => setPreviewPhoto(null)}
      />

      <ConfirmModal
        open={emptyWarnOpen}
        title="Data Belum Lengkap"
        message={emptySummary}
        confirmLabel="Tetap Ekspor Excel"
        onCancel={() => setEmptyWarnOpen(false)}
        onConfirm={async () => {
          setEmptyWarnOpen(false);
          await runExcelExport();
        }}
      />
    </div>
  );
}
