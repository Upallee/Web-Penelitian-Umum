export type DesignType = 'RAKL_1F' | 'RAKL_2F' | 'RAL_1F' | 'RAL_2F';

export type ParameterCategory =
  | 'pertumbuhan'
  | 'fisiologi'
  | 'tanah'
  | 'penunjang'
  | 'panen';

export type ParameterScope = 'per_sampel' | 'per_petak' | 'global';

export type ParameterInputType =
  | 'number'
  | 'multi_metric'
  | 'category_counts'
  | 'checklist_detail'
  | 'date_hst'
  | 'text';

export type ScheduleMode = 'once' | 'hst' | 'daily_slot';

export interface FactorLevel {
  code: string;
  fieldCode: string;
  description: string;
}

export interface ResearchProject {
  id: string;
  name: string;
  commodity: string;
  designType: DesignType;
  factor1Name: string;
  factor1Levels: FactorLevel[];
  factor2Name: string;
  factor2Levels: FactorLevel[];
  replications: number;
  samplesPerPlot: number;
  plantingDate: string;
  surveyors: string[];
  plotLayout: Record<string, string[]>;
  collabCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MetricField {
  key: string;
  label: string;
  unit: string;
  step: number;
  decimals: number;
  minWarning?: number;
  maxWarning?: number;
}

export interface CategoryWeightField {
  key: string;
  label: string;
  weight: number;
}

export interface ParameterSchema {
  key: string;
  name: string;
  category: ParameterCategory;
  scope: ParameterScope;
  sampleCount?: number;
  inputType: ParameterInputType;
  unit: string;
  step?: number;
  decimals?: number;
  minWarning?: number;
  maxWarning?: number;
  subSampleCount?: number;
  subSampleLabel?: string;
  metrics?: MetricField[];
  categories?: CategoryWeightField[];
  options?: string[];
  severityScale?: string[];
  scheduleMode: ScheduleMode;
  hstSchedule: number[];
  dailySlots?: string[];
  allowPhoto: boolean;
  allowNote: boolean;
  icon?: string;
}

export interface ParameterDefinition extends ParameterSchema {
  id: string;
  projectId: string;
  templateId?: string;
  order: number;
  createdAt: string;
  updatedAt?: string;
}

export interface ParameterTemplateItem {
  id: string;
  name: string;
  category: ParameterCategory;
  commodity: string;
  description: string;
  schema: ParameterSchema;
  authorName: string;
  isOfficial: boolean;
  usageCount: number;
  createdAt: string;
}

export interface ResearchTemplateItem {
  id: string;
  name: string;
  commodity: string;
  designType: DesignType;
  description: string;
  config: {
    designType: DesignType;
    factor1Name: string;
    factor1Levels: FactorLevel[];
    factor2Name: string;
    factor2Levels: FactorLevel[];
    replications: number;
    samplesPerPlot: number;
  };
  parameters: ParameterSchema[];
  authorName: string;
  isOfficial: boolean;
  usageCount: number;
}

export interface PlantStatusRecord {
  id: string;
  projectId: string;
  plotCode: string;
  replication: string;
  treatmentCode: string;
  sampleIndex: number;
  status: 'normal' | 'mati' | 'sulam';
  hstOccurred: number | null;
  note: string;
  updatedAt: string;
}

export interface ObservationEntry {
  id: string;
  projectId: string;
  parameterId: string;
  parameterKey: string;
  scope: ParameterScope;
  replication: string;
  treatmentCode: string;
  plotCode: string;
  sampleIndex: number | null;
  scheduleSlot: string;
  dateObserved: string;
  hst: number | null;
  values: Record<string, unknown>;
  primaryValue: number | null;
  note: string;
  photoDataUrl?: string;
  driveFileId?: string;
  driveFileName?: string;
  surveyor: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSession {
  token: string;
  user: {
    id: string;
    email: string;
    username?: string;
    name: string;
    institution?: string;
    role: string;
  };
}

export interface LocalProfile {
  name: string;
  username?: string;
  institution?: string;
  email?: string;
  avatarUrl?: string;
  hideAvatar?: boolean;
  authProvider: 'local' | 'google' | 'server';
  createdAt: string;
}

export interface ProLicenseMeta {
  isPro: boolean;
  code: string;
  source: string;
  plan: 'pro_per_project' | 'pro_6m' | 'pro_12m' | string;
  projectQuota: number;
  unlockedProjectIds: string[];
  expiresAt: string | null;
  email: string | null;
}

export interface AppSettings {
  id: 'global';
  serverUrl: string;
  githubRepo: string;
  activeProjectId: string | null;
  activeSurveyor: string;
  labelMode: 'lahan' | 'skripsi';
  googleClientId: string;
  driveAutoBackup: boolean;
  lastDriveBackupAt: string | null;
  hasSeenOpening: boolean;
  localProfile: LocalProfile | null;
  session: UserSession | null;
  theme?: 'light' | 'dark';
  autoWatermark?: boolean;
  localNotificationsEnabled?: boolean;
  hapticEnabled?: boolean;
  proLicenseToken?: string | null;
  proLicenseMeta?: ProLicenseMeta | null;
  remotePaywallEnabled?: boolean;
  remoteMayarUrl?: string;
  remoteClaimAvailable?: boolean;
}
