import type { ObservationEntry, ParameterDefinition, ResearchProject } from '../types/research';
import { getReplicationLabels, getTreatmentCombinations, isTwoFactorDesign } from '../utils/designUtils';

export interface AnovaRowExplain {
  db: string;
  jk: string;
  kt: string;
  fHit: string;
  fTab: string;
}

export interface AnovaTableRow {
  key: string;
  sk: string;
  db: number;
  jk: number;
  kt: number | null;
  fHitung: number | null;
  fTabel: number | null;
  isSignificant: boolean;
  notasi: '*' | 'tn' | '';
  explain: AnovaRowExplain;
}

export interface DuncanItemResult {
  id: string;
  label: string;
  mean: number;
  notasi: string;
  rank: number;
}

export interface DuncanBlockResult {
  title: string;
  mode: 'KOMBINASI' | 'FAKTOR_1' | 'FAKTOR_2' | 'NONE';
  sx: number;
  divisorN: number;
  lsrTable: Record<number, number>;
  rows: DuncanItemResult[];
  meansOrigin: string;
  syaratNote: string;
}

export interface AnovaAnalysisResult {
  parameterName: string;
  designType: ResearchProject['designType'];
  totalPlots: number;
  filledPlots: number;
  missingPlots: string[];
  grandSum: number;
  grandMean: number;
  fk: number;
  ktGalat: number;
  kkPercent: number;
  tableRows: AnovaTableRow[];
  duncan: DuncanBlockResult;
  conclusions: string[];
}

// F-Table (alpha = 0.05) for db1 = 1..8 and common db2
const F_TABLE_005: Record<number, Record<number, number>> = {
  1: { 4: 7.71, 6: 5.99, 8: 5.32, 10: 4.96, 12: 4.75, 14: 4.60, 16: 4.49, 18: 4.41, 20: 4.35, 24: 4.26, 30: 4.17 },
  2: { 4: 6.94, 6: 5.14, 8: 4.46, 10: 4.10, 12: 3.89, 14: 3.74, 16: 3.63, 18: 3.55, 20: 3.49, 24: 3.40, 30: 3.32 },
  3: { 4: 6.59, 6: 4.76, 8: 4.07, 10: 3.71, 12: 3.49, 14: 3.34, 16: 3.24, 18: 3.16, 20: 3.10, 24: 3.01, 30: 2.92 },
  4: { 4: 6.39, 6: 4.53, 8: 3.84, 10: 3.48, 12: 3.26, 14: 3.11, 16: 3.01, 18: 2.93, 20: 2.87, 24: 2.78, 30: 2.69 },
  5: { 4: 6.26, 6: 4.39, 8: 3.69, 10: 3.33, 12: 3.11, 14: 2.96, 16: 2.85, 18: 2.77, 20: 2.71, 24: 2.62, 30: 2.53 },
  6: { 4: 6.16, 6: 4.28, 8: 3.58, 10: 3.22, 12: 3.00, 14: 2.85, 16: 2.74, 18: 2.66, 20: 2.60, 24: 2.51, 30: 2.42 },
  8: { 4: 6.04, 6: 4.15, 8: 3.44, 10: 3.07, 12: 2.85, 14: 2.70, 16: 2.59, 18: 2.51, 20: 2.45, 24: 2.36, 30: 2.27 },
};

const DEFAULT_SSR_005: Record<number, number> = {
  2: 3.00, 3: 3.15, 4: 3.23, 5: 3.30, 6: 3.34, 7: 3.37, 8: 3.39, 9: 3.41, 10: 3.43, 11: 3.44, 12: 3.45,
};

export function lookupFTabel05(db1: number, db2: number): number {
  const col = F_TABLE_005[Math.min(8, Math.max(1, db1))] || F_TABLE_005[8];
  if (col[db2]) return col[db2];
  const keys = Object.keys(col).map(Number).sort((a, b) => a - b);
  let nearest = keys[0];
  let bestDiff = Math.abs(db2 - nearest);
  for (const k of keys) {
    const d = Math.abs(db2 - k);
    if (d < bestDiff) {
      bestDiff = d;
      nearest = k;
    }
  }
  return col[nearest];
}

function runDuncanCLD(
  items: Array<{ id: string; label: string; mean: number }>,
  sx: number
): { rows: DuncanItemResult[]; lsrTable: Record<number, number> } {
  const sorted = [...items].sort((a, b) => b.mean - a.mean);
  const k = sorted.length;
  const lsrTable: Record<number, number> = {};
  for (let p = 2; p <= k; p++) {
    lsrTable[p] = (DEFAULT_SSR_005[p] || 3.45) * sx;
  }

  const intervals: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < k; i++) {
    for (let j = i; j < k; j++) {
      if (i === j) {
        intervals.push({ start: i, end: j });
        continue;
      }
      const span = j - i + 1;
      if (sorted[i].mean - sorted[j].mean <= (lsrTable[span] || 0) + 1e-9) {
        intervals.push({ start: i, end: j });
      }
    }
  }

  const maximal = intervals.filter(
    (cand) =>
      !intervals.some(
        (other) =>
          (other.start !== cand.start || other.end !== cand.end) &&
          other.start <= cand.start &&
          other.end >= cand.end
      )
  );
  maximal.sort((a, b) => a.start - b.start || b.end - a.end);

  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const itemLetters: string[][] = Array.from({ length: k }, () => []);
  maximal.forEach((inv, idx) => {
    const ch = letters[idx % letters.length];
    for (let pos = inv.start; pos <= inv.end; pos++) {
      if (!itemLetters[pos].includes(ch)) itemLetters[pos].push(ch);
    }
  });

  const rows = sorted.map((item, idx) => ({
    id: item.id,
    label: item.label,
    mean: item.mean,
    rank: idx + 1,
    notasi: itemLetters[idx].sort().join('') || 'a',
  }));
  return { rows, lsrTable };
}

export function calculateAnovaForParameter(
  project: ResearchProject,
  param: ParameterDefinition,
  entries: ObservationEntry[],
  scheduleSlot: string,
  labelMode: 'lahan' | 'skripsi'
): AnovaAnalysisResult {
  const reps = getReplicationLabels(project.replications);
  const combos = getTreatmentCombinations(project);
  const is2F = isTwoFactorDesign(project.designType);
  const isRAKL = project.designType.startsWith('RAKL');

  const plotValues = new Map<string, number[]>();
  for (const e of entries) {
    if (e.parameterId !== param.id) continue;
    if ((e.scheduleSlot || 'default') !== scheduleSlot) continue;
    if (e.primaryValue === null || Number.isNaN(e.primaryValue)) continue;
    const key = `${e.treatmentCode}__${e.replication}`;
    const list = plotValues.get(key) || [];
    list.push(e.primaryValue);
    plotValues.set(key, list);
  }

  const plotMeanMap = new Map<string, number>();
  const missingPlots: string[] = [];
  let grandSum = 0;
  let sumSqTotal = 0;

  for (const c of combos) {
    const fieldLabel = `${c.f1.fieldCode}${c.f2 ? c.f2.fieldCode : ''}`;
    for (const r of reps) {
      const vals = plotValues.get(`${c.treatmentCode}__${r}`) || [];
      if (vals.length === 0) {
        missingPlots.push(`${labelMode === 'lahan' ? fieldLabel : c.treatmentCode}-${r}`);
      } else {
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        plotMeanMap.set(`${c.treatmentCode}__${r}`, mean);
        grandSum += mean;
        sumSqTotal += mean * mean;
      }
    }
  }

  const totalPlots = combos.length * reps.length;
  const filledPlots = plotMeanMap.size;
  if (missingPlots.length > 0 || totalPlots === 0) {
    throw new Error(
      `Data belum lengkap (${filledPlots}/${totalPlots} petak). Lengkapi petak kosong: ${missingPlots.slice(0, 6).join(', ')}${missingPlots.length > 6 ? '...' : ''}`
    );
  }

  const rCount = reps.length;
  const f1Count = project.factor1Levels.length;
  const f2Count = is2F ? project.factor2Levels.length : 1;
  const tCount = combos.length;
  const grandMean = grandSum / totalPlots;
  const fk = (grandSum * grandSum) / totalPlots;
  const jkTotal = sumSqTotal - fk;

  let jkUlangan = 0;
  if (isRAKL) {
    let sumSqRep = 0;
    for (const r of reps) {
      let repSum = 0;
      for (const c of combos) repSum += plotMeanMap.get(`${c.treatmentCode}__${r}`) || 0;
      sumSqRep += repSum * repSum;
    }
    jkUlangan = sumSqRep / tCount - fk;
  }

  let sumSqPerlakuan = 0;
  const comboMeans = new Map<string, number>();
  for (const c of combos) {
    let cSum = 0;
    for (const r of reps) cSum += plotMeanMap.get(`${c.treatmentCode}__${r}`) || 0;
    comboMeans.set(c.treatmentCode, cSum / rCount);
    sumSqPerlakuan += cSum * cSum;
  }
  const jkPerlakuan = sumSqPerlakuan / rCount - fk;

  let jkF1 = jkPerlakuan;
  let jkF2 = 0;
  let jkInt = 0;
  const f1Means = new Map<string, number>();
  const f2Means = new Map<string, number>();

  if (is2F) {
    let sumSqF1 = 0;
    for (const l1 of project.factor1Levels) {
      let s = 0;
      for (const l2 of project.factor2Levels) {
        for (const r of reps) s += plotMeanMap.get(`${l1.code}${l2.code}__${r}`) || 0;
      }
      f1Means.set(l1.code, s / (f2Count * rCount));
      sumSqF1 += s * s;
    }
    jkF1 = sumSqF1 / (f2Count * rCount) - fk;

    let sumSqF2 = 0;
    for (const l2 of project.factor2Levels) {
      let s = 0;
      for (const l1 of project.factor1Levels) {
        for (const r of reps) s += plotMeanMap.get(`${l1.code}${l2.code}__${r}`) || 0;
      }
      f2Means.set(l2.code, s / (f1Count * rCount));
      sumSqF2 += s * s;
    }
    jkF2 = sumSqF2 / (f1Count * rCount) - fk;
    jkInt = jkPerlakuan - jkF1 - jkF2;
  }

  const jkGalat = Math.max(0, jkTotal - jkUlangan - jkPerlakuan);
  const dbUlangan = rCount - 1;
  const dbPerlakuan = tCount - 1;
  const dbF1 = f1Count - 1;
  const dbF2 = is2F ? f2Count - 1 : 0;
  const dbInt = is2F ? dbF1 * dbF2 : 0;
  const dbGalat = isRAKL ? (tCount - 1) * (rCount - 1) : tCount * (rCount - 1);
  const dbTotal = totalPlots - 1;

  const ktGalat = dbGalat > 0 ? jkGalat / dbGalat : 0;
  const kkPercent = grandMean > 0 ? (Math.sqrt(ktGalat) / grandMean) * 100 : 0;

  const makeRow = (
    key: string,
    sk: string,
    db: number,
    jk: number,
    dbFormula: string,
    jkFormula: string
  ): AnovaTableRow => {
    const kt = db > 0 ? jk / db : 0;
    const fHitung = ktGalat > 0 ? kt / ktGalat : 0;
    const fTabel = lookupFTabel05(db, dbGalat);
    const sig = fHitung > fTabel;
    return {
      key,
      sk,
      db,
      jk,
      kt,
      fHitung,
      fTabel,
      isSignificant: sig,
      notasi: sig ? '*' : 'tn',
      explain: {
        db: dbFormula,
        jk: `${jkFormula} = ${jk.toFixed(2)}`,
        kt: `JK ÷ db = ${jk.toFixed(2)} ÷ ${db} = ${kt.toFixed(2)}`,
        fHit: `KT ÷ KT_Galat = ${kt.toFixed(2)} ÷ ${ktGalat.toFixed(2)} = ${fHitung.toFixed(2)}`,
        fTab: `Tabel F (α=5%, db1=${db}, db2=${dbGalat}) = ${fTabel.toFixed(2)} → ${fHitung.toFixed(2)} ${sig ? '>' : '≤'} ${fTabel.toFixed(2)} (${sig ? '*' : 'tn'})`,
      },
    };
  };

  const tableRows: AnovaTableRow[] = [];
  if (isRAKL) {
    tableRows.push(makeRow('ulangan', 'Ulangan', dbUlangan, jkUlangan, `r − 1 = ${rCount} − 1 = ${dbUlangan}`, `(ΣU²) ÷ ${tCount} − FK`));
  }
  const f1Row = makeRow('f1', is2F ? `Faktor ${project.factor1Name}` : 'Perlakuan', dbF1, jkF1, `k1 − 1 = ${f1Count} − 1 = ${dbF1}`, `(ΣF1²) ÷ ${f2Count * rCount} − FK`);
  if (is2F) {
    tableRows.push(makeRow('perlakuan', 'Perlakuan (Kombinasi)', dbPerlakuan, jkPerlakuan, `t − 1 = ${tCount} − 1 = ${dbPerlakuan}`, `(ΣKombinasi²) ÷ ${rCount} − FK`));
  }
  tableRows.push(f1Row);

  let f2Row: AnovaTableRow | null = null;
  let intRow: AnovaTableRow | null = null;
  if (is2F) {
    f2Row = makeRow('f2', `Faktor ${project.factor2Name}`, dbF2, jkF2, `k2 − 1 = ${f2Count} − 1 = ${dbF2}`, `(ΣF2²) ÷ ${f1Count * rCount} − FK`);
    intRow = makeRow('int', 'Interaksi (F1 × F2)', dbInt, jkInt, `(k1−1)(k2−1) = ${dbF1}×${dbF2} = ${dbInt}`, 'JK_Perlakuan − JK_F1 − JK_F2');
    tableRows.push(f2Row, intRow);
  }

  tableRows.push({
    key: 'galat',
    sk: 'Galat',
    db: dbGalat,
    jk: jkGalat,
    kt: ktGalat,
    fHitung: null,
    fTabel: null,
    isSignificant: false,
    notasi: '',
    explain: {
      db: isRAKL ? `(t−1)(r−1) = ${tCount - 1}×${rCount - 1} = ${dbGalat}` : `t(r−1) = ${tCount}×${rCount - 1} = ${dbGalat}`,
      jk: `JK_Total − ${isRAKL ? 'JK_Ulangan − ' : ''}JK_Perlakuan = ${jkGalat.toFixed(2)}`,
      kt: `${jkGalat.toFixed(2)} ÷ ${dbGalat} = ${ktGalat.toFixed(2)}`,
      fHit: '—',
      fTab: `KT_Galat (${ktGalat.toFixed(2)}) dipakai sebagai pembagi F-Hitung & dasar Sx Duncan.`,
    },
  });
  tableRows.push({
    key: 'total',
    sk: 'Total',
    db: dbTotal,
    jk: jkTotal,
    kt: null,
    fHitung: null,
    fTabel: null,
    isSignificant: false,
    notasi: '',
    explain: {
      db: `N − 1 = ${totalPlots} − 1 = ${dbTotal}`,
      jk: `ΣX² − FK (${fk.toFixed(2)}) = ${jkTotal.toFixed(2)}`,
      kt: '—',
      fHit: '—',
      fTab: `KK = (√${ktGalat.toFixed(2)} ÷ ${grandMean.toFixed(2)}) × 100% = ${kkPercent.toFixed(2)}%`,
    },
  });

  // Duncan DMRT selection
  let duncan: DuncanBlockResult;
  const conclusions: string[] = [];

  if (is2F && intRow?.isSignificant) {
    const sx = Math.sqrt(ktGalat / rCount);
    const items = combos.map((c) => {
      const fieldCode = `${c.f1.fieldCode}${c.f2 ? c.f2.fieldCode : ''}`;
      const desc = `${c.f1.description}${c.f2 ? ` + ${c.f2.description}` : ''}`;
      return {
        id: c.treatmentCode,
        label: labelMode === 'lahan' ? `${fieldCode} (${desc})` : `${c.treatmentCode} (${desc})`,
        mean: comboMeans.get(c.treatmentCode) || 0,
      };
    });
    const cld = runDuncanCLD(items, sx);
    duncan = {
      title: 'Uji Lanjut Duncan (Kombinasi F1 × F2)',
      mode: 'KOMBINASI',
      sx,
      divisorN: rCount,
      lsrTable: cld.lsrTable,
      rows: cld.rows,
      meansOrigin: `Rata-rata dari ${rCount} ulangan per kombinasi perlakuan.`,
      syaratNote: 'Interaksi F1 × F2 berpengaruh nyata (*) → dilakukan uji lanjut pada seluruh kombinasi.',
    };
    const top = cld.rows[0];
    const bottom = cld.rows[cld.rows.length - 1];
    conclusions.push(`${top.label} menghasilkan rata-rata tertinggi (${top.mean.toFixed(2)}, notasi ${top.notasi}).`);
    if (bottom && top.notasi !== bottom.notasi) {
      conclusions.push(`${top.label} berbeda nyata dengan ${bottom.label} (${bottom.mean.toFixed(2)}, notasi ${bottom.notasi}).`);
    }
  } else if (f1Row.isSignificant) {
    const divN = f2Count * rCount;
    const sx = Math.sqrt(ktGalat / divN);
    const items = project.factor1Levels.map((l) => ({
      id: l.code,
      label: `${labelMode === 'lahan' ? l.fieldCode : l.code} (${l.description})`,
      mean: is2F ? (f1Means.get(l.code) || 0) : (comboMeans.get(l.code) || 0),
    }));
    const cld = runDuncanCLD(items, sx);
    duncan = {
      title: `Uji Lanjut Duncan (${project.factor1Name})`,
      mode: 'FAKTOR_1',
      sx,
      divisorN: divN,
      lsrTable: cld.lsrTable,
      rows: cld.rows,
      meansOrigin: `Rata-rata dari ${divN} petak pada masing-masing taraf ${project.factor1Name}.`,
      syaratNote: is2F
        ? `Interaksi tidak nyata (tn), hanya ${project.factor1Name} yang berpengaruh nyata (*).`
        : `${project.factor1Name} berpengaruh nyata (*).`,
    };
    const top = cld.rows[0];
    const bottom = cld.rows[cld.rows.length - 1];
    conclusions.push(`${top.label} tertinggi (${top.mean.toFixed(2)}, notasi ${top.notasi}).`);
    if (bottom && top.notasi !== bottom.notasi) {
      conclusions.push(`Berbeda nyata dengan ${bottom.label} (${bottom.mean.toFixed(2)}, notasi ${bottom.notasi}).`);
    }
  } else if (is2F && f2Row?.isSignificant) {
    const divN = f1Count * rCount;
    const sx = Math.sqrt(ktGalat / divN);
    const items = project.factor2Levels.map((l) => ({
      id: l.code,
      label: `${labelMode === 'lahan' ? l.fieldCode : l.code} (${l.description})`,
      mean: f2Means.get(l.code) || 0,
    }));
    const cld = runDuncanCLD(items, sx);
    duncan = {
      title: `Uji Lanjut Duncan (${project.factor2Name})`,
      mode: 'FAKTOR_2',
      sx,
      divisorN: divN,
      lsrTable: cld.lsrTable,
      rows: cld.rows,
      meansOrigin: `Rata-rata dari ${divN} petak pada masing-masing taraf ${project.factor2Name}.`,
      syaratNote: `Interaksi tidak nyata (tn), hanya ${project.factor2Name} yang berpengaruh nyata (*).`,
    };
    const top = cld.rows[0];
    conclusions.push(`${top.label} tertinggi (${top.mean.toFixed(2)}, notasi ${top.notasi}).`);
  } else {
    duncan = {
      title: 'Uji Lanjut Duncan',
      mode: 'NONE',
      sx: 0,
      divisorN: rCount,
      lsrTable: {},
      rows: [],
      meansOrigin: '',
      syaratNote: 'Tidak ada perlakuan maupun interaksi yang berpengaruh nyata (tn), sehingga uji lanjut tidak diperlukan.',
    };
    conclusions.push('Semua perlakuan tidak berbeda nyata pada taraf α = 5% (tn).');
  }

  return {
    parameterName: param.name,
    designType: project.designType,
    totalPlots,
    filledPlots,
    missingPlots,
    grandSum,
    grandMean,
    fk,
    ktGalat,
    kkPercent,
    tableRows,
    duncan,
    conclusions,
  };
}
