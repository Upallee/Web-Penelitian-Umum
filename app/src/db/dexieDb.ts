import Dexie, { type Table } from 'dexie';
import { SYSTEM_CONFIG } from '../services/appConfig';
import type {
  AppSettings,
  ObservationEntry,
  ParameterDefinition,
  PlantStatusRecord,
  ResearchProject,
} from '../types/research';

export class AgroNoteDB extends Dexie {
  projects!: Table<ResearchProject, string>;
  parameters!: Table<ParameterDefinition, string>;
  entries!: Table<ObservationEntry, string>;
  plantStatuses!: Table<PlantStatusRecord, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('agronote_local_db');
    this.version(1).stores({
      projects: 'id, updatedAt, name',
      parameters: 'id, projectId, order, category, key',
      entries: 'id, projectId, parameterId, plotCode, [projectId+parameterId], [projectId+parameterId+plotCode+scheduleSlot], updatedAt',
      plantStatuses: 'id, projectId, plotCode, [projectId+plotCode]',
      settings: 'id',
    });
  }
}

export const db = new AgroNoteDB();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'global',
  serverUrl: SYSTEM_CONFIG.serverUrl,
  githubRepo: SYSTEM_CONFIG.githubRepo,
  activeProjectId: null,
  activeSurveyor: '',
  labelMode: 'lahan',
  googleClientId: SYSTEM_CONFIG.googleClientId,
  driveAutoBackup: false,
  lastDriveBackupAt: null,
  hasSeenOpening: false,
  localProfile: null,
  session: null,
};

export async function getAppSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('global');
  if (existing) return existing;
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getAppSettings();
  const next = { ...current, ...patch, id: 'global' as const };
  await db.settings.put(next);
  return next;
}
