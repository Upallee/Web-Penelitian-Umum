import type {
  DesignType,
  FactorLevel,
  ObservationEntry,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';

export function isTwoFactorDesign(designType: DesignType): boolean {
  return designType === 'RAKL_2F' || designType === 'RAL_2F';
}

export function isRalDesign(designType: DesignType): boolean {
  return designType === 'RAL_1F' || designType === 'RAL_2F';
}

export function getTreatmentCombinations(project: ResearchProject): {
  treatmentCode: string;
  f1: FactorLevel;
  f2: FactorLevel | null;
}[] {
  if (!isTwoFactorDesign(project.designType) || project.factor2Levels.length === 0) {
    return project.factor1Levels.map((f1) => ({
      treatmentCode: f1.code,
      f1,
      f2: null,
    }));
  }
  const combos: { treatmentCode: string; f1: FactorLevel; f2: FactorLevel | null }[] = [];
  for (const f1 of project.factor1Levels) {
    for (const f2 of project.factor2Levels) {
      combos.push({
        treatmentCode: `${f1.code}${f2.code}`,
        f1,
        f2,
      });
    }
  }
  return combos;
}

export function getReplicationLabels(replications: number): string[] {
  return Array.from({ length: Math.max(1, replications) }, (_, i) => `U${i + 1}`);
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateRandomizedLayout(
  project: Pick<ResearchProject, 'designType' | 'factor1Levels' | 'factor2Levels' | 'replications'>,
  rng: () => number = Math.random
): Record<string, string[]> {
  const combos = getTreatmentCombinations(project as ResearchProject).map((c) => c.treatmentCode);
  const reps = getReplicationLabels(project.replications);
  if (isRalDesign(project.designType)) {
    const allUnits: string[] = [];
    for (const rep of reps) {
      for (const code of combos) {
        allUnits.push(`${rep}-${code}`);
      }
    }
    return { RAL: shuffleArray(allUnits, rng) };
  }
  const layout: Record<string, string[]> = {};
  for (const rep of reps) {
    layout[rep] = shuffleArray(combos, rng);
  }
  return layout;
}

export function formatTreatmentDisplay(
  treatmentCode: string,
  project: ResearchProject,
  labelMode: 'lahan' | 'skripsi'
): string {
  if (treatmentCode === 'GLOBAL') return 'Global';
  const combos = getTreatmentCombinations(project);
  const found = combos.find((c) => c.treatmentCode === treatmentCode);
  if (!found) return treatmentCode;
  if (labelMode === 'skripsi') return found.treatmentCode;
  return found.f2 ? `${found.f1.fieldCode}${found.f2.fieldCode}` : found.f1.fieldCode;
}

export function formatPlotDisplay(
  replication: string,
  treatmentCode: string,
  project: ResearchProject,
  labelMode: 'lahan' | 'skripsi'
): string {
  if (replication === 'GLOBAL' || treatmentCode === 'GLOBAL') return 'Lingkungan / Global';
  return `${replication}-${formatTreatmentDisplay(treatmentCode, project, labelMode)}`;
}

export function calculateHst(plantingDate?: string, referenceDate?: string): number | null {
  if (!plantingDate) return null;
  const start = new Date(`${plantingDate}T00:00:00`);
  const ref = referenceDate ? new Date(`${referenceDate}T00:00:00`) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(ref.getTime())) return null;
  const diffDays = Math.floor((ref.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildPlotCode(replication: string, treatmentCode: string): string {
  return `${replication}-${treatmentCode}`;
}

export function isPlantDeadForSchedule(
  statusRecord: PlantStatusRecord | undefined,
  scheduleSlot: string
): boolean {
  if (!statusRecord || statusRecord.status !== 'mati') return false;
  const hst = Number(scheduleSlot);
  if (!Number.isNaN(hst) && statusRecord.hstOccurred !== null) {
    return hst >= statusRecord.hstOccurred;
  }
  return true;
}

export function getParamSampleCount(
  project: Pick<ResearchProject, 'samplesPerPlot'>,
  param: { scope: string; sampleCount?: number }
): number {
  if (param.scope !== 'per_sampel') return 1;
  if (param.sampleCount && param.sampleCount > 0) return param.sampleCount;
  return Math.max(1, project.samplesPerPlot || 1);
}

export function findExistingEntry(
  entries: ObservationEntry[],
  parameterId: string,
  plotCode: string,
  sampleIndex: number | null,
  scheduleSlot: string
): ObservationEntry | undefined {
  return entries.find(
    (e) =>
      e.parameterId === parameterId &&
      e.plotCode === plotCode &&
      e.sampleIndex === sampleIndex &&
      e.scheduleSlot === scheduleSlot
  );
}
