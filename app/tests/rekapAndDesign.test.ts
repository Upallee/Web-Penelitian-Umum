import { describe, expect, it } from 'vitest';
import {
  generateRandomizedLayout,
  getTreatmentCombinations,
  isPlantDeadForSchedule,
} from '../src/utils/designUtils';
import { buildRawPlotTable, buildRekapForParameter } from '../src/services/rekapEngine';
import { compareSemver, normalizeGithubRepo } from '../src/services/appUpdater';
import type { ObservationEntry, ParameterDefinition, ResearchProject } from '../src/types/research';

const SAMPLE_PROJECT: ResearchProject = {
  id: 'proj-1',
  name: 'Uji Cabai',
  commodity: 'Cabai',
  designType: 'RAKL_2F',
  factor1Name: 'Varietas',
  factor1Levels: [
    { code: 'V0', fieldCode: 'V1', description: 'Lokal' },
    { code: 'V1', fieldCode: 'V2', description: 'Unggul' },
  ],
  factor2Name: 'Pupuk',
  factor2Levels: [
    { code: 'M0', fieldCode: 'M1', description: 'Kontrol' },
    { code: 'M1', fieldCode: 'M2', description: 'Organik' },
  ],
  replications: 2,
  samplesPerPlot: 2,
  plantingDate: '2026-11-01',
  surveyors: ['Hafiz'],
  plotLayout: {
    U1: ['V0M0', 'V0M1', 'V1M0', 'V1M1'],
    U2: ['V1M1', 'V0M0', 'V1M0', 'V0M1'],
  },
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

const SAMPLE_PARAM: ParameterDefinition = {
  id: 'param-1',
  projectId: 'proj-1',
  key: 'tinggi',
  name: 'Tinggi Tanaman',
  category: 'pertumbuhan',
  scope: 'per_sampel',
  inputType: 'number',
  unit: 'cm',
  scheduleMode: 'hst',
  hstSchedule: [14, 28],
  allowPhoto: false,
  allowNote: true,
  order: 0,
  createdAt: '2026-11-01T00:00:00Z',
};

describe('Design & Rekap Engine', () => {
  it('generates randomized RAKL layout with all treatment combinations per replication', () => {
    const layout = generateRandomizedLayout(SAMPLE_PROJECT);
    expect(Object.keys(layout)).toEqual(['U1', 'U2']);
    expect(layout.U1.sort()).toEqual(['V0M0', 'V0M1', 'V1M0', 'V1M1']);
    expect(layout.U2.sort()).toEqual(['V0M0', 'V0M1', 'V1M0', 'V1M1']);
    expect(getTreatmentCombinations(SAMPLE_PROJECT)).toHaveLength(4);
  });

  it('computes plot means, all-reps summary, matrix, and raw table', () => {
    const entries: ObservationEntry[] = [
      {
        id: 'e1',
        projectId: 'proj-1',
        parameterId: 'param-1',
        parameterKey: 'tinggi',
        scope: 'per_sampel',
        replication: 'U1',
        treatmentCode: 'V0M0',
        plotCode: 'U1-V0M0',
        sampleIndex: 1,
        scheduleSlot: '14',
        dateObserved: '2026-11-15',
        hst: 14,
        values: { value: 10 },
        primaryValue: 10,
        note: '',
        surveyor: 'Hafiz',
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      },
      {
        id: 'e2',
        projectId: 'proj-1',
        parameterId: 'param-1',
        parameterKey: 'tinggi',
        scope: 'per_sampel',
        replication: 'U1',
        treatmentCode: 'V0M0',
        plotCode: 'U1-V0M0',
        sampleIndex: 2,
        scheduleSlot: '14',
        dateObserved: '2026-11-15',
        hst: 14,
        values: { value: 14 },
        primaryValue: 14,
        note: '',
        surveyor: 'Hafiz',
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      },
    ];

    const rekap = buildRekapForParameter(SAMPLE_PROJECT, SAMPLE_PARAM, entries, '14', 'skripsi');
    const u1V0M0 = rekap.byRep.U1.find((r) => r.treatmentCode === 'V0M0');
    expect(u1V0M0?.plotSum).toBe(24);
    expect(u1V0M0?.plotMean).toBe(12);
    expect(rekap.matrix?.cells[0][0]).toBe(12);

    const raw = buildRawPlotTable(SAMPLE_PROJECT, [SAMPLE_PARAM], entries, 'lahan');
    expect(raw.rows).toHaveLength(8);
    expect(raw.rows[0].plot).toBe('U1-V1M1');
  });

  it('marks dead plants as disabled from hstOccurred onward', () => {
    const status = {
      id: 's1',
      projectId: 'proj-1',
      plotCode: 'U1-V0M0',
      replication: 'U1',
      treatmentCode: 'V0M0',
      sampleIndex: 1,
      status: 'mati' as const,
      hstOccurred: 21,
      note: 'Layu',
      updatedAt: '2026-11-22T00:00:00Z',
    };
    expect(isPlantDeadForSchedule(status, '14')).toBe(false);
    expect(isPlantDeadForSchedule(status, '21')).toBe(true);
    expect(isPlantDeadForSchedule(status, '28')).toBe(true);
  });

  it('compares semver versions and normalizes github repo strings', () => {
    expect(compareSemver('v1.0.2', '1.0.1')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.1.0')).toBe(-1);
    expect(normalizeGithubRepo('https://github.com/hafiz/agronote.git')).toBe('hafiz/agronote');
  });

  it('generates globally randomized RAL layout and computes 2F combinations', () => {
    const ralLayout = generateRandomizedLayout({
      designType: 'RAL_2F',
      factor1Levels: SAMPLE_PROJECT.factor1Levels,
      factor2Levels: SAMPLE_PROJECT.factor2Levels,
      replications: 2,
    });
    expect(Object.keys(ralLayout)).toEqual(['RAL']);
    expect(ralLayout.RAL).toHaveLength(8);
    expect(ralLayout.RAL.every((code) => /^U[12]-V[01]M[01]$/.test(code))).toBe(true);
  });
});
