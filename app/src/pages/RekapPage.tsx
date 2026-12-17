import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, FileSpreadsheet } from 'lucide-react';
import type {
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
import { getReplicationLabels } from '../utils/designUtils';
import { useToast } from '../components/Toast';

interface Props {
  project: ResearchProject | null;
  parameters: ParameterDefinition[];
  entries: ObservationEntry[];
  labelMode: 'lahan' | 'skripsi';
}

export function RekapPage({ project, parameters, entries, labelMode }: Props) {
  const { showToast } = useToast();
  const rekapableParams = useMemo(() => parameters.filter((p) => p.scope !== 'global'), [parameters]);
  const [selectedParamId, setSelectedParamId] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('default');
  const [mode, setMode] = useState<'kombinasi' | 'mentah'>('kombinasi');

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
      ...(project.designType === 'RAKL_2F' ? [project.factor2Name] : []),
      ...reps,
      'Jumlah',
      'Rata-rata',
    ].join('\t');
    const lines = rekapData.allReps.map((r) =>
      [
        r.f1Label,
        ...(project.designType === 'RAKL_2F' ? [r.f2Label] : []),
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
        ? Array.from({ length: project.samplesPerPlot }, (_, i) => `S${i + 1}`)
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

  const handleExportExcel = async () => {
    try {
      await exportProjectToExcel(project, parameters, entries, selectedParam, selectedSlot, labelMode);
      showToast('File Excel (.xlsx) berhasil dibuat.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal ekspor Excel.', 'error');
    }
  };

  return (
    <div className="page-container">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileSpreadsheet size={18} color="var(--leaf)" /> Rekap &amp; Tabulasi Data
          </h2>
          <button type="button" className="btn btn--primary btn--sm" onClick={handleExportExcel} style={{ flexShrink: 0 }}>
            <Download size={14} /> Export to Excel
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            className={`chip ${mode === 'kombinasi' ? 'chip--active' : ''}`}
            style={{ justifyContent: 'center', whiteSpace: 'nowrap' }}
            onClick={() => setMode('kombinasi')}
          >
            Per Ulangan &amp; Rekap
          </button>
          <button
            type="button"
            className={`chip ${mode === 'mentah' ? 'chip--active' : ''}`}
            style={{ justifyContent: 'center', whiteSpace: 'nowrap' }}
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
            {selectedParam && slots.length > 1 && (
              <div className="chip-row">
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
            )}
          </>
        )}
      </div>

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
                    {project.designType === 'RAKL_2F' && <th>{project.factor2Name}</th>}
                    {reps.map((r) => (
                      <th key={r}>{r}</th>
                    ))}
                    <th>Jumlah</th>
                    <th>Rata-rata</th>
                  </tr>
                </thead>
                <tbody>
                  {rekapData.allReps.map((r) => (
                    <tr key={r.treatmentCode}>
                      <td className="mono">{r.f1Label}</td>
                      {project.designType === 'RAKL_2F' && <td className="mono">{r.f2Label}</td>}
                      {r.repMeans.map((v, idx) => (
                        <td key={idx} className="mono">{v ?? '—'}</td>
                      ))}
                      <td className="mono"><strong>{r.totalSum ?? '—'}</strong></td>
                      <td className="mono"><strong>{r.grandMean ?? '—'}</strong></td>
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
                        ? Array.from({ length: project.samplesPerPlot }, (_, i) => `S${i + 1}`)
                        : ['Nilai']
                      ).map((lbl) => (
                        <th key={lbl}>{lbl}</th>
                      ))}
                      <th>Jumlah</th>
                      <th>Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(rekapData.byRep[rep] || []).map((row) => (
                      <tr key={row.treatmentCode}>
                        <td className="mono"><strong>{row.treatmentLabel}</strong></td>
                        {row.samples.map((s, idx) => (
                          <td key={idx} className="mono">{s ?? '—'}</td>
                        ))}
                        <td className="mono">{row.plotSum ?? '—'}</td>
                        <td className="mono"><strong>{row.plotMean ?? '—'}</strong></td>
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
    </div>
  );
}
