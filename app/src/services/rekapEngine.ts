import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as XLSX from 'xlsx';
import type {
  ObservationEntry,
  ParameterDefinition,
  ResearchProject,
} from '../types/research';
import {
  formatTreatmentDisplay,
  getReplicationLabels,
  getTreatmentCombinations,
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
  if (project.designType === 'RAKL_2F' && project.factor2Levels.length > 0) {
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

export async function exportProjectToExcel(
  project: ResearchProject,
  parameters: ParameterDefinition[],
  entries: ObservationEntry[],
  selectedParam: ParameterDefinition | null,
  selectedSlot: string,
  labelMode: 'lahan' | 'skripsi'
): Promise<void> {
  const wb = XLSX.utils.book_new();
  const reps = getReplicationLabels(project.replications);

  if (selectedParam && selectedParam.scope !== 'global') {
    const rekap = buildRekapForParameter(project, selectedParam, entries, selectedSlot, labelMode);
    const allHeader = [
      project.factor1Name || 'Faktor 1',
      ...(project.designType === 'RAKL_2F' ? [project.factor2Name || 'Faktor 2'] : []),
      ...reps,
      'Jumlah',
      'Rata-rata',
    ];
    const allRows = rekap.allReps.map((r) => [
      r.f1Label,
      ...(project.designType === 'RAKL_2F' ? [r.f2Label] : []),
      ...r.repMeans.map((v) => v ?? ''),
      r.totalSum ?? '',
      r.grandMean ?? '',
    ]);
    const wsRekap = XLSX.utils.aoa_to_sheet([
      [`${selectedParam.name} (${formatScheduleLabel(selectedParam, selectedSlot)}) — ${project.name}`],
      [],
      allHeader,
      ...allRows,
    ]);
    XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap_Ulangan');

    if (rekap.matrix) {
      const mat = rekap.matrix;
      const mRows = [
        [project.factor1Name + ' \\ ' + project.factor2Name, ...mat.colLabels, 'Rata-rata'],
        ...mat.rowLabels.map((rl, idx) => [
          rl,
          ...mat.cells[idx].map((v) => v ?? ''),
          mat.rowMeans[idx] ?? '',
        ]),
        ['Rata-rata', ...mat.colMeans.map((v) => v ?? ''), mat.grandMean ?? ''],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mRows), 'Matrix_Interaksi');
    }
  }

  const raw = buildRawPlotTable(project, parameters, entries, labelMode);
  const rawAoa = [
    raw.columns.map((c) => c.label),
    ...raw.rows.map((r) => raw.columns.map((c) => r[c.key] ?? '')),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rawAoa), 'Data_Mentah_Petak');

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
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), 'Log_Detail_Sampel');

  const safeTitle = (project.name || 'AgroNote').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
  const filename = `${safeTitle}_Rekap_${new Date().toISOString().slice(0, 10)}.xlsx`;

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
