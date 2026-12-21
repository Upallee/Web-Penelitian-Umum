import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { WorkBook, WorkSheet } from 'xlsx';
import type {
  ObservationEntry,
  ParameterDefinition,
  ResearchProject,
} from '../types/research';
import {
  formatTreatmentDisplay,
  getReplicationLabels,
  getTreatmentCombinations,
  isTwoFactorDesign,
} from '../utils/designUtils';

export interface RekapPlotRow {
  replication: string;
  treatmentCode: string;
  treatmentLabel: string;
  f1Code: string;
  f2Code: string;
  samples: (number | null)[];
  plotMean: number | null;
  plotSum: number | null;
}

export interface RekapAllRepsRow {
  treatmentCode: string;
  treatmentLabel: string;
  f1Label: string;
  f2Label: string;
  repMeans: (number | null)[];
  totalSum: number | null;
  grandMean: number | null;
}

export interface MatrixTable {
  rowLabels: string[];
  colLabels: string[];
  cells: (number | null)[][];
  rowMeans: (number | null)[];
  colMeans: (number | null)[];
  grandMean: number | null;
}

export function roundNum(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function meanOf(nums: (number | null | undefined)[]): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && !Number.isNaN(n));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function sumOf(nums: (number | null | undefined)[]): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && !Number.isNaN(n));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0);
}

export function getScheduleSlotsForParam(param: ParameterDefinition, entries: ObservationEntry[]): string[] {
  if (param.scheduleMode === 'hst' && param.hstSchedule.length > 0) {
    return param.hstSchedule.map((h) => String(h));
  }
  if (param.scheduleMode === 'daily_slot' && param.dailySlots?.length) {
    const dates = Array.from(
      new Set(entries.filter((e) => e.parameterId === param.id).map((e) => e.scheduleSlot))
    ).sort();
    return dates.length > 0 ? dates : param.dailySlots;
  }
  return ['default'];
}

export function formatScheduleLabel(param: ParameterDefinition, slot: string): string {
  if (slot === 'default') return 'Tunggal';
  if (param.scheduleMode === 'hst') return `${slot} HST`;
  return slot;
}

export function buildRekapForParameter(
  project: ResearchProject,
  param: ParameterDefinition,
  entries: ObservationEntry[],
  scheduleSlot: string,
  labelMode: 'lahan' | 'skripsi'
): {
  byRep: Record<string, RekapPlotRow[]>;
  allReps: RekapAllRepsRow[];
  matrix: MatrixTable | null;
} {
  const paramEntries = entries.filter(
    (e) => e.parameterId === param.id && e.scheduleSlot === scheduleSlot
  );

  const combos = getTreatmentCombinations(project);
  const reps = getReplicationLabels(project.replications);
  const sampleCount = param.scope === 'per_sampel' ? project.samplesPerPlot : 1;

  const entryMap = new Map<string, number>();
  for (const e of paramEntries) {
    if (e.primaryValue === null || Number.isNaN(e.primaryValue)) continue;
    const sampleKey = param.scope === 'per_sampel' ? (e.sampleIndex ?? 1) : 1;
    entryMap.set(`${e.replication}|${e.treatmentCode}|${sampleKey}`, e.primaryValue);
  }

  const byRep: Record<string, RekapPlotRow[]> = {};
  for (const rep of reps) {
    byRep[rep] = combos.map((combo) => {
      const samples: (number | null)[] = [];
      for (let s = 1; s <= sampleCount; s++) {
        const val = entryMap.get(`${rep}|${combo.treatmentCode}|${s}`);
        samples.push(val !== undefined ? val : null);
      }
      const pSum = sumOf(samples);
      const pMean = meanOf(samples);
      return {
        replication: rep,
        treatmentCode: combo.treatmentCode,
        treatmentLabel: formatTreatmentDisplay(combo.treatmentCode, project, labelMode),
        f1Code: labelMode === 'skripsi' ? combo.f1.code : combo.f1.fieldCode,
        f2Code: combo.f2 ? (labelMode === 'skripsi' ? combo.f2.code : combo.f2.fieldCode) : '',
        samples,
        plotSum: pSum !== null ? roundNum(pSum, 2) : null,
        plotMean: pMean !== null ? roundNum(pMean, 2) : null,
      };
    });
  }

  const allReps: RekapAllRepsRow[] = combos.map((combo) => {
    const repMeans = reps.map((rep) => {
      const row = byRep[rep].find((r) => r.treatmentCode === combo.treatmentCode);
      return row?.plotMean ?? null;
    });
    const tSum = sumOf(repMeans);
    const gMean = meanOf(repMeans);
    return {
      treatmentCode: combo.treatmentCode,
      treatmentLabel: formatTreatmentDisplay(combo.treatmentCode, project, labelMode),
      f1Label: labelMode === 'skripsi' ? combo.f1.code : combo.f1.fieldCode,
      f2Label: combo.f2 ? (labelMode === 'skripsi' ? combo.f2.code : combo.f2.fieldCode) : '',
      repMeans,
      totalSum: tSum !== null ? roundNum(tSum, 2) : null,
      grandMean: gMean !== null ? roundNum(gMean, 2) : null,
    };
  });

  let matrix: MatrixTable | null = null;
  if (isTwoFactorDesign(project.designType) && project.factor2Levels.length > 0) {
    const rowLabels = project.factor1Levels.map((f) => (labelMode === 'skripsi' ? f.code : f.fieldCode));
    const colLabels = project.factor2Levels.map((f) => (labelMode === 'skripsi' ? f.code : f.fieldCode));
    const cells = project.factor1Levels.map((f1) =>
      project.factor2Levels.map((f2) => {
        const found = allReps.find((r) => r.treatmentCode === `${f1.code}${f2.code}`);
        return found?.grandMean ?? null;
      })
    );
    const rowMeans = cells.map((row) => {
      const m = meanOf(row);
      return m !== null ? roundNum(m, 2) : null;
    });
    const colMeans = colLabels.map((_, cIdx) => {
      const m = meanOf(cells.map((row) => row[cIdx]));
      return m !== null ? roundNum(m, 2) : null;
    });
    const gm = meanOf(cells.flat());
    matrix = {
      rowLabels,
      colLabels,
      cells,
      rowMeans,
      colMeans,
      grandMean: gm !== null ? roundNum(gm, 2) : null,
    };
  }

  return { byRep, allReps, matrix };
}

export interface RawPlotTableData {
  columns: { key: string; label: string }[];
  rows: Record<string, string | number | null>[];
}

export function buildRawPlotTable(
  project: ResearchProject,
  parameters: ParameterDefinition[],
  entries: ObservationEntry[],
  labelMode: 'lahan' | 'skripsi'
): RawPlotTableData {
  const combos = getTreatmentCombinations(project);
  const reps = getReplicationLabels(project.replications);

  const paramCols: { key: string; label: string; paramId: string; slot: string }[] = [];
  for (const param of parameters) {
    if (param.scope === 'global') continue;
    const slots = getScheduleSlotsForParam(param, entries);
    for (const slot of slots) {
      const slotSuffix = slot === 'default' ? '' : ` (${formatScheduleLabel(param, slot)})`;
      const unitSuffix = param.unit ? ` [${param.unit}]` : '';
      paramCols.push({
        key: `${param.id}__${slot}`,
        label: `${param.name}${slotSuffix}${unitSuffix}`,
        paramId: param.id,
        slot,
      });
    }
  }

  const groupedValues = new Map<string, number[]>();
  for (const e of entries) {
    if (e.primaryValue === null || Number.isNaN(e.primaryValue)) continue;
    const k = `${e.replication}|${e.treatmentCode}|${e.parameterId}|${e.scheduleSlot}`;
    const list = groupedValues.get(k) || [];
    list.push(e.primaryValue);
    groupedValues.set(k, list);
  }

  const rows: Record<string, string | number | null>[] = [];
  for (const rep of reps) {
    for (const combo of combos) {
      const tLabel = formatTreatmentDisplay(combo.treatmentCode, project, labelMode);
      const row: Record<string, string | number | null> = {
        plot: `${rep}-${tLabel}`,
        ulangan: rep,
        perlakuan: tLabel,
      };
      for (const col of paramCols) {
        const vals = groupedValues.get(`${rep}|${combo.treatmentCode}|${col.paramId}|${col.slot}`);
        const m = vals ? meanOf(vals) : null;
        row[col.key] = m !== null ? roundNum(m, 2) : null;
      }
      rows.push(row);
    }
  }

  const columns = [
    { key: 'plot', label: 'Kode Petak' },
    { key: 'ulangan', label: 'Ulangan' },
    { key: 'perlakuan', label: 'Perlakuan' },
    ...paramCols.map((c) => ({ key: c.key, label: c.label })),
  ];

  return { columns, rows };
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = (raw || 'Parameter').replace(/[:\\/?*[\]]/g, '_').trim() || 'Parameter';
  let candidate = cleaned.slice(0, 31);
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${idx}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    idx += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function buildProjectWorkbook(
  project: ResearchProject,
  parameters: ParameterDefinition[],
  entries: ObservationEntry[],
  labelMode: 'lahan' | 'skripsi'
): Promise<{ wb: WorkBook; filename: string }> {
  const XLSX = await import('xlsx');
  const wb: WorkBook = XLSX.utils.book_new();
  const reps = getReplicationLabels(project.replications);
  const usedSheetNames = new Set<string>();
  const rekapableParams = parameters.filter((p) => p.scope !== 'global');

  const setCell = (ws: WorkSheet, r: number, c: number, cell: Record<string, unknown>) => {
    const addr = XLSX.utils.encode_cell({ r, c });
    ws[addr] = cell;
  };

  for (const param of rekapableParams) {
    const ws: WorkSheet = {};
    let maxRow = 0;
    let maxCol = 0;
    let blockStartRow = 0;
    const slots = getScheduleSlotsForParam(param, entries);

    for (const slot of slots) {
      const rekap = buildRekapForParameter(project, param, entries, slot, labelMode);
      const slotTitle = `${param.name} (${formatScheduleLabel(param, slot)}) — ${project.name}`;
      setCell(ws, blockStartRow, 0, { t: 's', v: slotTitle });

      const headerRow = blockStartRow + 2;
      let colCursor = 0;

      // Table 1: Rekap Semua Ulangan
      const fCols = isTwoFactorDesign(project.designType) ? 2 : 1;
      const allHeader = [
        project.factor1Name || 'Faktor 1',
        ...(isTwoFactorDesign(project.designType) ? [project.factor2Name || 'Faktor 2'] : []),
        ...reps,
        'Jumlah',
        'Rata-rata',
      ];
      setCell(ws, headerRow - 1, colCursor, { t: 's', v: 'Rekap Semua Ulangan' });
      allHeader.forEach((h, i) => setCell(ws, headerRow, colCursor + i, { t: 's', v: h }));

      const repStartCol = colCursor + fCols;
      const repEndCol = repStartCol + reps.length - 1;
      const sumCol = repEndCol + 1;
      const avgCol = repEndCol + 2;

      rekap.allReps.forEach((r, idx) => {
        const rr = headerRow + 1 + idx;
        setCell(ws, rr, colCursor, { t: 's', v: r.f1Label });
        if (isTwoFactorDesign(project.designType)) {
          setCell(ws, rr, colCursor + 1, { t: 's', v: r.f2Label });
        }
        r.repMeans.forEach((val, rIdx) => {
          if (val !== null) {
            setCell(ws, rr, repStartCol + rIdx, { t: 'n', v: val });
          }
        });
        const rangeStart = XLSX.utils.encode_cell({ r: rr, c: repStartCol });
        const rangeEnd = XLSX.utils.encode_cell({ r: rr, c: repEndCol });
        setCell(ws, rr, sumCol, { t: 'n', f: `SUM(${rangeStart}:${rangeEnd})`, v: r.totalSum ?? 0 });
        setCell(ws, rr, avgCol, { t: 'n', f: `AVERAGE(${rangeStart}:${rangeEnd})`, v: r.grandMean ?? 0 });
        maxRow = Math.max(maxRow, rr);
      });

      colCursor = avgCol + 3; // 2 empty columns spacing

      // Detail per Replication tables side-by-side
      const sampleCount = param.scope === 'per_sampel' ? project.samplesPerPlot : 1;
      const sampleLabels =
        param.scope === 'per_sampel'
          ? Array.from({ length: sampleCount }, (_, i) => `S${i + 1}`)
          : ['Nilai'];

      for (const rep of reps) {
        const repRows = rekap.byRep[rep] || [];
        const detHeader = ['Perlakuan', ...sampleLabels, 'Jumlah', 'Rata-rata'];
        setCell(ws, headerRow - 1, colCursor, { t: 's', v: `Detail ${rep}` });
        detHeader.forEach((h, i) => setCell(ws, headerRow, colCursor + i, { t: 's', v: h }));

        const sStartCol = colCursor + 1;
        const sEndCol = sStartCol + sampleLabels.length - 1;
        const dSumCol = sEndCol + 1;
        const dAvgCol = sEndCol + 2;

        repRows.forEach((row, idx) => {
          const rr = headerRow + 1 + idx;
          setCell(ws, rr, colCursor, { t: 's', v: row.treatmentLabel });
          row.samples.forEach((val, sIdx) => {
            if (val !== null) {
              setCell(ws, rr, sStartCol + sIdx, { t: 'n', v: val });
            }
          });
          const rStart = XLSX.utils.encode_cell({ r: rr, c: sStartCol });
          const rEnd = XLSX.utils.encode_cell({ r: rr, c: sEndCol });
          setCell(ws, rr, dSumCol, { t: 'n', f: `SUM(${rStart}:${rEnd})`, v: row.plotSum ?? 0 });
          setCell(ws, rr, dAvgCol, { t: 'n', f: `AVERAGE(${rStart}:${rEnd})`, v: row.plotMean ?? 0 });
          maxRow = Math.max(maxRow, rr);
        });

        maxCol = Math.max(maxCol, dAvgCol);
        colCursor = dAvgCol + 3; // 2 empty columns spacing
      }

      blockStartRow = maxRow + 3;
    }

    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(param.name, usedSheetNames));
  }

  const raw = buildRawPlotTable(project, parameters, entries, labelMode);
  const rawAoa = [
    raw.columns.map((c) => c.label),
    ...raw.rows.map((r) => raw.columns.map((c) => r[c.key] ?? '')),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rawAoa), sanitizeSheetName('Data_Mentah_Petak', usedSheetNames));

  const logRows = entries.map((e) => ({
    Tanggal: e.dateObserved,
    HST: e.hst ?? '',
    Parameter: parameters.find((p) => p.id === e.parameterId)?.name || e.parameterKey,
    Slot: e.scheduleSlot,
    Ulangan: e.replication,
    Perlakuan: e.treatmentCode,
    Sampel: e.sampleIndex ?? '-',
    Nilai_Utama: e.primaryValue ?? '',
    Detail: JSON.stringify(e.values),
    Pencatat: e.surveyor,
    Catatan: e.note,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), sanitizeSheetName('Log_Detail_Sampel', usedSheetNames));

  const safeTitle = (project.name || 'AgroNote').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
  const filename = `${safeTitle}_Rekap_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return { wb, filename };
}

export async function buildProjectExcelBytes(
  project: ResearchProject,
  parameters: ParameterDefinition[],
  entries: ObservationEntry[],
  labelMode: 'lahan' | 'skripsi'
): Promise<{ bytes: Uint8Array; filename: string }> {
  const XLSX = await import('xlsx');
  const { wb, filename } = await buildProjectWorkbook(project, parameters, entries, labelMode);
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return { bytes: new Uint8Array(raw), filename };
}

export async function exportProjectToExcel(
  project: ResearchProject,
  parameters: ParameterDefinition[],
  entries: ObservationEntry[],
  _selectedParam: ParameterDefinition | null,
  _selectedSlot: string,
  labelMode: 'lahan' | 'skripsi'
): Promise<void> {
  const XLSX = await import('xlsx');
  const { wb, filename } = await buildProjectWorkbook(project, parameters, entries, labelMode);

  if (Capacitor.isNativePlatform()) {
    const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    const res = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
    });
    await Share.share({
      title: `Rekap Excel — ${project.name}`,
      url: res.uri,
    });
    return;
  }

  XLSX.writeFile(wb, filename);
}
