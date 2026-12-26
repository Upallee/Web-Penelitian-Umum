import { useCallback, useEffect, useRef, useState } from 'react';
import { lazy, Suspense } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Clock,
  Home,
  Loader2,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { db, DEFAULT_SETTINGS, getAppSettings, updateAppSettings } from './db/dexieDb';
import type {
  AppSettings,
  ObservationEntry,
  ParameterDefinition,
  ParameterSchema,
  PlantStatusRecord,
  ResearchProject,
} from './types/research';
import {
  detectPlatform,
  fetchLicenseStatus,
  identifyUserTelemetry,
  isStandalonePwa,
  joinCollabRoom,
  loginAccount,
  publishParameterTemplate,
  registerAccount,
  type CollabRoomSnapshot,
} from './services/serverApi';
import type { BeforeInstallPromptEvent } from './components/InstallGuideModal';
import type { SettingCategory } from './pages/AkunBackupPage';
import { SYSTEM_CONFIG } from './services/appConfig';
import { scheduleHstReminders } from './services/nativeFeedback';
import { persistGoogleSessionAndTelemetry } from './services/authSessionHelper';
import { autoSyncService, type AutoSyncSnapshot } from './services/autoSyncService';
import {
  completeGoogleLoginWithToken,
  consumeGoogleOAuthRedirectFromUrl,
  downloadBackupFromGoogleDrive,
  exchangeGoogleAuthCode,
  requestGoogleDriveToken,
  restoreBackupBundle,
  uploadBackupToGoogleDrive,
} from './services/googleDriveBackup';
import {
  APP_VERSION,
  applyWebUpdateAndResetCache,
  checkForRemoteUpdate,
  type UpdateAvailableInfo,
} from './services/appUpdater';
import { ToastProvider, useToast } from './components/Toast';
import { BrandMark } from './components/BrandMark';
import { OpeningScreen } from './components/OpeningScreen';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { FieldObservationView } from './components/FieldObservationView';
import { BerandaPage } from './pages/BerandaPage';
import { InputPage } from './pages/InputPage';

const RekapPage = lazy(() => import('./pages/RekapPage').then((m) => ({ default: m.RekapPage })));
const RiwayatPage = lazy(() => import('./pages/RiwayatPage').then((m) => ({ default: m.RiwayatPage })));
const AkunBackupPage = lazy(() => import('./pages/AkunBackupPage').then((m) => ({ default: m.AkunBackupPage })));
const TeamCollabModal = lazy(() => import('./components/TeamCollabModal').then((m) => ({ default: m.TeamCollabModal })));
const ProjectWizardModal = lazy(() => import('./components/ProjectWizardModal').then((m) => ({ default: m.ProjectWizardModal })));
const ParameterBankModal = lazy(() => import('./components/ParameterBankModal').then((m) => ({ default: m.ParameterBankModal })));
const ParameterBuilderModal = lazy(() => import('./components/ParameterBuilderModal').then((m) => ({ default: m.ParameterBuilderModal })));
const PlantStatusModal = lazy(() => import('./components/PlantStatusModal').then((m) => ({ default: m.PlantStatusModal })));
const InstallGuideModal = lazy(() => import('./components/InstallGuideModal').then((m) => ({ default: m.InstallGuideModal })));

type TabKey = 'beranda' | 'input' | 'rekap' | 'riwayat' | 'akun';

function AppContent() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabKey>('beranda');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('agronote_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('agronote_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [parameters, setParameters] = useState<ParameterDefinition[]>([]);
  const [entries, setEntries] = useState<ObservationEntry[]>([]);
  const [plantStatuses, setPlantStatuses] = useState<PlantStatusRecord[]>([]);

  // Active modals & field form view
  const [projectWizardOpen, setProjectWizardOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ResearchProject | null>(null);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingParam, setEditingParam] = useState<ParameterDefinition | null>(null);
  const [clonedSchema, setClonedSchema] = useState<ParameterSchema | null>(null);
  const [clonedTemplateId, setClonedTemplateId] = useState<string | undefined>(undefined);
  const [teamCollabOpen, setTeamCollabOpen] = useState(false);

  const [updateInfo, setUpdateInfo] = useState<UpdateAvailableInfo | null>(null);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [akunCategory, setAkunCategory] = useState<SettingCategory | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitingWithBackup, setExitingWithBackup] = useState(false);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [syncSnapshot, setSyncSnapshot] = useState<AutoSyncSnapshot>(() => autoSyncService.getSnapshot());
  const swUpdateRef = useRef<((reloadPage?: boolean) => Promise<void>) | undefined>(undefined);

  const [activeParamId, setActiveParamId] = useState<string | null>(null);
  const [initialFormTarget, setInitialFormTarget] = useState<{
    replication?: string;
    treatmentCode?: string;
    sampleIndex?: number | null;
    scheduleSlot?: string;
  } | undefined>(undefined);

  const [plantStatusOpen, setPlantStatusOpen] = useState(false);
  const [plantStatusInitial, setPlantStatusInitial] = useState<
    { replication: string; treatmentCode: string; sampleIndex: number } | undefined
  >(undefined);

  const activeProject = projects.find((p) => p.id === settings.activeProjectId) || projects[0] || null;
  const activeParam = parameters.find((p) => p.id === activeParamId) || null;

  const loadAll = useCallback(async () => {
    const [cfg, allProjects] = await Promise.all([
      getAppSettings(),
      db.projects.orderBy('updatedAt').reverse().toArray(),
    ]);
    setSettings(cfg);
    setSettingsLoaded(true);
    setProjects(allProjects);

    const targetProjectId =
      cfg.activeProjectId && allProjects.some((p) => p.id === cfg.activeProjectId)
        ? cfg.activeProjectId
        : allProjects[0]?.id || null;

    if (targetProjectId !== cfg.activeProjectId) {
      const updated = await updateAppSettings({ activeProjectId: targetProjectId });
      setSettings(updated);
    }

    if (targetProjectId) {
      const [params, obs, statuses] = await Promise.all([
        db.parameters.where('projectId').equals(targetProjectId).sortBy('order'),
        db.entries.where('projectId').equals(targetProjectId).toArray(),
        db.plantStatuses.where('projectId').equals(targetProjectId).toArray(),
      ]);
      setParameters(params);
      setEntries(obs);
      setPlantStatuses(statuses);
    } else {
      setParameters([]);
      setEntries([]);
      setPlantStatuses([]);
    }
    return cfg;
  }, []);

  useEffect(() => {
    void scheduleHstReminders(activeProject, parameters, settings.localNotificationsEnabled ?? true);
  }, [activeProject?.id, activeProject?.plantingDate, parameters.length, settings.localNotificationsEnabled]);

  useEffect(() => {
    const timer = setTimeout(() => setSplashVisible(false), 850);
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => undefined);
    }
    const redirectResult = consumeGoogleOAuthRedirectFromUrl();

    void loadAll().then(async (cfg) => {
      const serverBase = cfg.serverUrl || SYSTEM_CONFIG.serverUrl;
      if (serverBase) {
        fetchLicenseStatus(serverBase, {
          email: cfg.localProfile?.email || cfg.session?.user?.email,
        })
          .then(async (licRes) => {
            await updateAppSettings({
              remotePaywallEnabled: licRes.paywallEnabled,
              remoteMayarUrl: licRes.mayarCheckoutUrl || '',
              remoteClaimAvailable: Boolean(licRes.claimAvailable),
              ...(licRes.license ? { proLicenseMeta: licRes.license, proLicenseToken: licRes.licenseToken || cfg.proLicenseToken } : {}),
            });
          })
          .catch(() => { });
      }
      if (redirectResult.error) {
        showToast(`Login Google gagal: ${redirectResult.error}`, 'error');
      } else if (redirectResult.code || redirectResult.accessToken) {
        setHandoffLoading(true);
        setAkunCategory(null);
        setTab('beranda');
        try {
          let token = redirectResult.accessToken;
          if (!token && redirectResult.code) {
            const exchanged = await exchangeGoogleAuthCode(redirectResult.code, serverBase);
            token = exchanged.accessToken;
          }
          if (token) {
            if (redirectResult.pendingAction === 'backup') {
              const up = await uploadBackupToGoogleDrive(token);
              autoSyncService.clearDriveReauth();
              await updateAppSettings({ lastDriveBackupAt: up.timestamp });
              await loadAll();
              showToast('Backup berhasil diunggah ke Google Drive Anda!', 'success');
            } else if (redirectResult.pendingAction === 'restore') {
              const bundle = await downloadBackupFromGoogleDrive(token);
              const stats = await restoreBackupBundle(bundle, 'merge');
              autoSyncService.clearDriveReauth();
              await loadAll();
              showToast(`Dipulihkan: ${stats.projects} Project, ${stats.entries} entri.`, 'success');
            } else {
              const res = await completeGoogleLoginWithToken(token);
              await persistGoogleSessionAndTelemetry(serverBase, res.profile, true);
              await autoSyncService.syncAllUserProjects(serverBase, { googleAccessToken: token }).catch(() => undefined);
              await loadAll();
              if (res.restored.found) {
                showToast(`Login Google berhasil! ${res.restored.projects} Project & ${res.restored.entries} entri dipulihkan.`, 'success');
              } else {
                showToast(`Masuk sebagai ${res.profile.name} berhasil!`, 'success');
              }
            }
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Gagal memproses data Google Drive.', 'error');
        } finally {
          setHandoffLoading(false);
        }
      } else if (cfg.session?.token || cfg.localProfile?.authProvider === 'google') {
        // Silent cross-device cloud sync on startup
        void autoSyncService
          .syncAllUserProjects(serverBase)
          .then(async (syncRes) => {
            if (syncRes && syncRes.mergedProjects > 0) {
              await loadAll();
            }
          })
          .catch(() => undefined);
      }

      void checkForRemoteUpdate(cfg.githubRepo).then((found) => {
        if (found) setUpdateInfo(found);
      });
    });

    if (!Capacitor.isNativePlatform()) {
      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
      };
      window.addEventListener('beforeinstallprompt', handleBeforeInstall);

      const updateSW = registerSW({
        onNeedRefresh() {
          setUpdateInfo({
            source: 'pwa_sw',
            latestVersion: APP_VERSION,
            notes: 'Versi baru aplikasi web sudah tersedia. Reset cache untuk memperbarui tampilan & fitur.',
          });
        },
      });
      swUpdateRef.current = updateSW;

      return () => {
        clearTimeout(timer);
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      };
    }

    return () => clearTimeout(timer);
  }, [loadAll, showToast]);

  useEffect(() => {
    if (!settingsLoaded || !settings.hasSeenOpening) return;
    if (Capacitor.isNativePlatform() || isStandalonePwa()) return;
    try {
      if (!localStorage.getItem('agronote_install_guide_seen')) {
        setInstallGuideOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [settingsLoaded, settings.hasSeenOpening]);

  useEffect(() => {
    const unsub = autoSyncService.subscribe(setSyncSnapshot);
    const stopSync = autoSyncService.start(async () => {
      await loadAll();
    });
    return () => {
      unsub();
      stopSync();
    };
  }, [loadAll]);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = await updateAppSettings(patch);
    setSettings(next);
  };

  const applyCollabSnapshot = async (snapshot: CollabRoomSnapshot, memberName?: string) => {
    const projWithCode: ResearchProject = {
      ...snapshot.project,
      collabCode: snapshot.code,
    };
    await db.transaction('rw', db.projects, db.parameters, db.entries, db.plantStatuses, async () => {
      await db.projects.put(projWithCode);
      if (snapshot.parameters?.length) await db.parameters.bulkPut(snapshot.parameters);
      if (snapshot.entries?.length) await db.entries.bulkPut(snapshot.entries);
      if (snapshot.plantStatuses?.length) await db.plantStatuses.bulkPut(snapshot.plantStatuses);
    });
    await updateAppSettings({
      activeProjectId: projWithCode.id,
      activeSurveyor: memberName || settings.activeSurveyor || projWithCode.surveyors[0] || 'Peneliti',
      hasSeenOpening: true,
    });
    await loadAll();
  };

  const handleSaveProject = async (
    project: ResearchProject,
    initialParameters?: ParameterDefinition[]
  ) => {
    await db.projects.put(project);
    if (initialParameters?.length) {
      await db.parameters.bulkPut(initialParameters);
    }
    await updateAppSettings({
      activeProjectId: project.id,
      activeSurveyor: settings.activeSurveyor || project.surveyors[0] || 'Peneliti',
    });
    await loadAll();
    void autoSyncService.queueChange(project.id);
    showToast(`Proyek "${project.name}" tersimpan.`, 'success');
  };

  const handleDeleteProject = async (projectId: string) => {
    await db.transaction('rw', db.projects, db.parameters, db.entries, db.plantStatuses, async () => {
      await db.projects.delete(projectId);
      await db.parameters.where('projectId').equals(projectId).delete();
      await db.entries.where('projectId').equals(projectId).delete();
      await db.plantStatuses.where('projectId').equals(projectId).delete();
    });
    await loadAll();
    showToast('Proyek dihapus.', 'info');
  };

  const handleDuplicateProject = async (projectId: string) => {
    const source = projects.find((p) => p.id === projectId);
    if (!source) return;
    const now = new Date().toISOString();
    const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const sourceParams = await db.parameters.where('projectId').equals(projectId).toArray();

    const clonedProject: ResearchProject = {
      ...source,
      id: newId,
      name: `${source.name} (Salinan)`,
      collabCode: undefined,
      createdAt: now,
      updatedAt: now,
    };
    const clonedParams: ParameterDefinition[] = sourceParams.map((param, idx) => ({
      ...param,
      id: `param_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      projectId: newId,
      createdAt: now,
      updatedAt: now,
    }));

    await db.transaction('rw', db.projects, db.parameters, async () => {
      await db.projects.put(clonedProject);
      if (clonedParams.length > 0) await db.parameters.bulkPut(clonedParams);
    });
    await db.settings.update('global', { activeProjectId: newId });
    await loadAll();
    showToast(`Struktur "${source.name}" berhasil diduplikat.`, 'success');
  };

  const handleAddParameterFromSchema = async (
    schema: ParameterSchema,
    templateId?: string,
    shareToServer = false,
    meta?: { commodity: string; description: string }
  ) => {
    if (!activeProject) return;
    const now = new Date().toISOString();
    const isEditingExisting = Boolean(editingParam);
    const isSameCoreAsCloned =
      Boolean(templateId) &&
      Boolean(clonedSchema) &&
      schema.name.trim().toLowerCase() === clonedSchema!.name.trim().toLowerCase() &&
      schema.inputType === clonedSchema!.inputType &&
      (schema.unit || '').trim().toLowerCase() === (clonedSchema!.unit || '').trim().toLowerCase();

    if (editingParam) {
      const updated: ParameterDefinition = {
        ...editingParam,
        ...schema,
        id: editingParam.id,
        projectId: activeProject.id,
      };
      await db.parameters.put(updated);
      setEditingParam(null);
      showToast(`Parameter "${updated.name}" diperbarui.`, 'success');
    } else {
      const created: ParameterDefinition = {
        ...schema,
        id: `param-${crypto.randomUUID().slice(0, 10)}`,
        projectId: activeProject.id,
        templateId,
        order: parameters.length,
        createdAt: now,
      };
      await db.parameters.put(created);
      showToast(`Parameter "${created.name}" ditambahkan.`, 'success');
    }

    const shouldPublishToBank = shareToServer && !isEditingExisting && !isSameCoreAsCloned;
    if (shouldPublishToBank) {
      const res = await publishParameterTemplate(
        settings.serverUrl,
        settings.session?.token || null,
        {
          name: schema.name,
          category: schema.category,
          commodity: meta?.commodity || activeProject.commodity || 'Umum',
          description: meta?.description || '',
          authorName:
            settings.session?.user.name ||
            settings.localProfile?.name ||
            settings.activeSurveyor ||
            'Peneliti',
          schema,
        }
      );
      if (res.ok) {
        showToast('Parameter baru tersimpan ke Bank Template!', 'info');
      }
    }

    await loadAll();
    void autoSyncService.queueChange(activeProject.id);
  };

  const handleDeleteParameter = async (paramId: string) => {
    await db.parameters.delete(paramId);
    await db.entries.where('parameterId').equals(paramId).delete();
    await loadAll();
    if (activeProject) void autoSyncService.queueChange(activeProject.id);
    showToast('Parameter dihapus dari proyek.', 'info');
  };

  const handleSaveEntry = async (entry: ObservationEntry) => {
    await db.entries.put(entry);
    await loadAll();
    void autoSyncService.queueChange(entry.projectId);
    showToast('Data pengamatan tersimpan!', 'success');
  };

  const handleDeleteEntry = async (entryId: string) => {
    await db.entries.delete(entryId);
    await loadAll();
    if (activeProject) void autoSyncService.queueChange(activeProject.id);
    showToast('Entri dihapus.', 'info');
  };

  const handleSavePlantStatus = async (record: PlantStatusRecord) => {
    await db.plantStatuses.put(record);
    await loadAll();
    void autoSyncService.queueChange(record.projectId);
    showToast('Status tanaman diperbarui.', 'success');
  };

  const handleUpdateNow = async () => {
    if (!updateInfo) return;
    setUpdatingApp(true);
    try {
      if (updateInfo.source === 'github_apk' && updateInfo.downloadUrl) {
        window.open(updateInfo.downloadUrl, '_blank', 'noopener,noreferrer');
        setUpdateInfo(null);
      } else {
        await applyWebUpdateAndResetCache(swUpdateRef.current);
      }
    } finally {
      setUpdatingApp(false);
    }
  };

  const backHandlerRef = useRef<() => void>(() => { });
  backHandlerRef.current = () => {
    if (exitingWithBackup) return;
    if (exitConfirmOpen) {
      setExitConfirmOpen(false);
      return;
    }
    if (updateInfo) {
      setUpdateInfo(null);
      return;
    }
    if (installGuideOpen) {
      setInstallGuideOpen(false);
      return;
    }
    if (plantStatusOpen) {
      setPlantStatusOpen(false);
      return;
    }
    if (teamCollabOpen) {
      setTeamCollabOpen(false);
      return;
    }
    if (builderOpen) {
      setBuilderOpen(false);
      return;
    }
    if (bankModalOpen) {
      setBankModalOpen(false);
      return;
    }
    if (projectWizardOpen) {
      setProjectWizardOpen(false);
      setEditingProject(null);
      return;
    }
    if (!settings.hasSeenOpening && !handoffLoading) {
      setExitConfirmOpen(true);
      return;
    }
    if (activeParamId) {
      setActiveParamId(null);
      setInitialFormTarget(undefined);
      return;
    }
    if (tab === 'akun' && akunCategory !== null) {
      setAkunCategory(null);
      return;
    }
    if (tab !== 'beranda') {
      setTab('beranda');
      return;
    }
    setExitConfirmOpen(true);
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handlePromise = CapApp.addListener('backButton', () => {
      backHandlerRef.current();
    });
    return () => {
      void handlePromise.then((h) => h.remove());
    };
  }, []);

  const handleConfirmExitWithBackup = async () => {
    setExitingWithBackup(true);
    try {
      await Promise.race([
        autoSyncService.flushNow().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    } finally {
      setExitingWithBackup(false);
      setExitConfirmOpen(false);
      if (Capacitor.isNativePlatform()) {
        await CapApp.exitApp();
      }
    }
  };

  const exitConfirmModal = exitConfirmOpen ? (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="exit-modal-title">
      <div className="modal-sheet" style={{ maxWidth: 420 }}>
        <div className="section-header" style={{ marginBottom: 10 }}>
          <h2 id="exit-modal-title" style={{ margin: 0, fontSize: 17, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={19} color="var(--gold)" /> Keluar dari AgroNote?
          </h2>
          <button
            type="button"
            className="icon-btn"
            disabled={exitingWithBackup}
            onClick={() => setExitConfirmOpen(false)}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>
        {exitingWithBackup ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0 6px', fontSize: 14, fontWeight: 600 }}>
            <Loader2 size={18} className="spin-anim" />
            <span>Menyimpan &amp; mencadangkan data terakhir...</span>
          </div>
        ) : (
          <>
            <p style={{ margin: '0 0 16px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-soft)' }}>
              Apakah Anda ingin keluar dari aplikasi? Jika ada antrean sinkronisasi/backup Google Drive aktif, aplikasi akan mencoba mencadangkan data terakhir sebelum menutup.
            </p>
            <div className="grid-2">
              <button type="button" className="btn btn--secondary" onClick={() => setExitConfirmOpen(false)}>
                Batal
              </button>
              <button type="button" className="btn btn--primary" onClick={() => void handleConfirmExitWithBackup()}>
                Ya, Keluar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  if (splashVisible || !settingsLoaded) {
    return (
      <OpeningScreen
        showSplashOnly
        githubRepo={settings.githubRepo || SYSTEM_CONFIG.githubRepo}
        defaultGoogleClientId={settings.googleClientId || SYSTEM_CONFIG.googleClientId}
        onLoginAccount={async () => { }}
        onRegisterAccount={async () => { }}
        onGoogleLogin={async () => { }}
        onJoinResearch={async () => { }}
      />
    );
  }

  if (!settings.hasSeenOpening && !handoffLoading) {
    return (
      <>
        <OpeningScreen
          showSplashOnly={false}
          githubRepo={settings.githubRepo || SYSTEM_CONFIG.githubRepo}
          defaultGoogleClientId={settings.googleClientId || SYSTEM_CONFIG.googleClientId}
          onLoginAccount={async (identifier, password) => {
            const session = await loginAccount(settings.serverUrl || SYSTEM_CONFIG.serverUrl, {
              identifier,
              password,
            });
            await handleUpdateSettings({
              session,
              localProfile: {
                name: session.user.name,
                username: session.user.username,
                email: session.user.email,
                institution: session.user.institution,
                authProvider: 'server',
                createdAt: new Date().toISOString(),
              },
              activeSurveyor: session.user.name,
              hasSeenOpening: true,
            });
            await autoSyncService
              .syncAllUserProjects(settings.serverUrl || SYSTEM_CONFIG.serverUrl, {
                bearerToken: session.token,
              })
              .catch(() => undefined);
            await loadAll();
            showToast(`Selamat datang kembali, ${session.user.name}!`, 'success');
          }}
          onRegisterAccount={async (payload) => {
            const session = await registerAccount(settings.serverUrl || SYSTEM_CONFIG.serverUrl, payload);
            await handleUpdateSettings({
              session,
              localProfile: {
                name: session.user.name,
                username: session.user.username,
                email: session.user.email,
                institution: session.user.institution,
                authProvider: 'server',
                createdAt: new Date().toISOString(),
              },
              activeSurveyor: session.user.name,
              hasSeenOpening: true,
            });
            await autoSyncService
              .syncAllUserProjects(settings.serverUrl || SYSTEM_CONFIG.serverUrl, {
                bearerToken: session.token,
              })
              .catch(() => undefined);
            await loadAll();
            showToast(`Akun terdaftar! Selamat datang, ${session.user.name}!`, 'success');
          }}
          onGoogleLogin={async (clientId) => {
            const serverBase = settings.serverUrl || SYSTEM_CONFIG.serverUrl;
            const accessToken = await requestGoogleDriveToken(clientId, {
              pendingAction: 'login',
              serverUrl: serverBase,
              forceFresh: true,
            });
            setHandoffLoading(true);
            setAkunCategory(null);
            setTab('beranda');
            try {
              const res = await completeGoogleLoginWithToken(accessToken);
              await persistGoogleSessionAndTelemetry(serverBase, res.profile, true);
              await autoSyncService
                .syncAllUserProjects(serverBase, { googleAccessToken: res.accessToken })
                .catch(() => undefined);
              await loadAll();
              if (res.restored.found) {
                showToast(`Login Google berhasil! ${res.restored.projects} Project & ${res.restored.entries} entri dipulihkan.`, 'success');
              } else {
                showToast(`Masuk sebagai ${res.profile.name} berhasil!`, 'success');
              }
            } finally {
              setHandoffLoading(false);
            }
          }}
          onJoinResearch={async (code, memberName) => {
            const snapshot = await joinCollabRoom(settings.serverUrl || SYSTEM_CONFIG.serverUrl, code, memberName);
            await handleUpdateSettings({
              localProfile: {
                name: memberName,
                authProvider: 'local',
                createdAt: new Date().toISOString(),
              },
            });
            void identifyUserTelemetry(settings.serverUrl || SYSTEM_CONFIG.serverUrl, {
              deviceUserId: `local-${memberName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
              name: memberName,
              authProvider: 'local',
            });
            await applyCollabSnapshot(snapshot, memberName);
            showToast(`Berhasil gabung ke "${snapshot.project.name}"!`, 'success');
          }}
        />
        <UpdatePromptModal
          updateInfo={updateInfo}
          updating={updatingApp}
          onUpdateNow={handleUpdateNow}
          onLater={() => setUpdateInfo(null)}
        />
        {exitConfirmModal}
      </>
    );
  }

  const tabTitles: Record<TabKey, string> = {
    beranda: 'Beranda',
    input: 'Parameter & Input',
    rekap: 'Rekap Data',
    riwayat: 'Riwayat',
    akun: 'Settings',
  };

  const activeUserDisplay =
    settings.session?.user.name ||
    settings.localProfile?.name ||
    settings.activeSurveyor ||
    'Lokal';

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div
          className="brand-cluster"
          onClick={() => {
            setActiveParamId(null);
            setTab('beranda');
          }}
        >
          <BrandMark />
          <div className="top-bar__brand">
            <span className="top-bar__eyebrow">AgroNote</span>
            <h1 className="top-bar__title">
              {activeParam ? activeParam.name : tabTitles[tab]}
            </h1>
          </div>
        </div>
        <div className="top-bar__actions">
          {syncSnapshot.status === 'syncing' ? (
            <span className="sync-pill">
              <span className="sync-dot" />
              <span className="sync-text">Sinkron...</span>
            </span>
          ) : syncSnapshot.status === 'queued' ? (
            <span className="sync-pill sync-pill--warn">
              <span className="sync-dot" />
              <span className="sync-text">Antre Offline</span>
            </span>
          ) : syncSnapshot.status === 'synced' ? (
            <span className="sync-pill">
              <span className="sync-dot" />
              <span className="sync-text">Tersinkron</span>
            </span>
          ) : null}
          <span className="badge badge--leaf">{activeUserDisplay.split(' ')[0]}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
            title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <main className="shared-handoff-enter">
        {handoffLoading ? (
          <div className="page-container">
            <div className="skeleton-card" style={{ height: 158 }} />
            <div className="skeleton-card" style={{ height: 96 }} />
            <div className="skeleton-card" style={{ height: 140 }} />
          </div>
        ) : (
        <Suspense fallback={<div className="page-container"><div className="card">Memuat...</div></div>}>
          {activeParam && activeProject ? (
            <FieldObservationView
              project={activeProject}
              parameter={activeParam}
              entries={entries}
              plantStatuses={plantStatuses}
              labelMode={settings.labelMode}
              surveyor={settings.activeSurveyor || activeUserDisplay || 'Peneliti'}
              autoWatermark={Boolean(settings.autoWatermark)}
              hapticEnabled={settings.hapticEnabled ?? true}
              initialTarget={initialFormTarget}
              onBack={() => {
                setActiveParamId(null);
                setInitialFormTarget(undefined);
              }}
              onSaveEntry={handleSaveEntry}
              onOpenPlantStatus={(target) => {
                setPlantStatusInitial(target);
                setPlantStatusOpen(true);
              }}
            />
          ) : tab === 'beranda' ? (
            <BerandaPage
              projects={projects}
              activeProject={activeProject}
              parameters={parameters}
              entries={entries}
              labelMode={settings.labelMode}
              activeSurveyor={settings.activeSurveyor || activeProject?.surveyors[0] || ''}
              onSelectProject={(id) => {
                void handleUpdateSettings({ activeProjectId: id }).then(async () => {
                  await loadAll();
                  void autoSyncService.pullProjectIfCollab(id);
                });
              }}
              onOpenNewProject={() => {
                setEditingProject(null);
                setProjectWizardOpen(true);
              }}
              onOpenTeamCollab={() => setTeamCollabOpen(true)}
              onChangeSurveyor={(name) => void handleUpdateSettings({ activeSurveyor: name })}
              onUpdatePlantingDate={async (date) => {
                if (!activeProject) return;
                await db.projects.put({ ...activeProject, plantingDate: date, updatedAt: new Date().toISOString() });
                await loadAll();
                void autoSyncService.queueChange(activeProject.id);
                showToast('Tanggal tanam diperbarui.', 'success');
              }}
              onNavigateInput={() => setTab('input')}
              onQuickPlotInput={(paramId, rep, treatmentCode) => {
                setInitialFormTarget({ replication: rep, treatmentCode, sampleIndex: 1 });
                setActiveParamId(paramId);
                setTab('input');
              }}
            />
          ) : tab === 'input' ? (
            <InputPage
              project={activeProject}
              parameters={parameters}
              entries={entries}
              plantStatuses={plantStatuses}
              onSelectParameter={(id) => {
                setInitialFormTarget(undefined);
                setActiveParamId(id);
              }}
              onOpenBank={() => setBankModalOpen(true)}
              onCreateScratch={() => {
                setEditingParam(null);
                setClonedSchema(null);
                setClonedTemplateId(undefined);
                setBuilderOpen(true);
              }}
              onEditParameter={(p) => {
                setEditingParam(p);
                setClonedSchema(p);
                setClonedTemplateId(p.templateId);
                setBuilderOpen(true);
              }}
              onDeleteParameter={handleDeleteParameter}
              onOpenPlantStatus={() => {
                setPlantStatusInitial(undefined);
                setPlantStatusOpen(true);
              }}
            />
          ) : tab === 'rekap' ? (
            <RekapPage
              project={activeProject}
              parameters={parameters}
              entries={entries}
              labelMode={settings.labelMode}
              settings={settings}
              onUpdateSettings={async (patch) => {
                await updateAppSettings(patch);
                await loadAll();
              }}
            />
          ) : tab === 'riwayat' ? (
            <RiwayatPage
              project={activeProject}
              parameters={parameters}
              entries={entries}
              labelMode={settings.labelMode}
              onEditEntry={(entry) => {
                setInitialFormTarget({
                  replication: entry.replication,
                  treatmentCode: entry.treatmentCode,
                  sampleIndex: entry.sampleIndex,
                  scheduleSlot: entry.scheduleSlot,
                });
                setActiveParamId(entry.parameterId);
                setTab('input');
              }}
              onDeleteEntry={handleDeleteEntry}
            />
          ) : (
            <AkunBackupPage
              settings={settings}
              projects={projects}
              syncSnapshot={syncSnapshot}
              activeCategory={akunCategory}
              onChangeCategory={setAkunCategory}
              onUpdateSettings={handleUpdateSettings}
              onEditProject={(proj) => {
                setEditingProject(proj);
                setProjectWizardOpen(true);
              }}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onRestoreDone={async () => {
                await loadAll();
              }}
              onOpenTeamCollab={() => setTeamCollabOpen(true)}
              onNotifyUpdateAvailable={(info) => setUpdateInfo(info)}
            />
          )}
        </Suspense>
        )}
      </main>

      <div className="dock-wrapper">
        <nav className="floating-dock" aria-label="Navigasi utama">
          <button
            type="button"
            className={`dock-btn ${tab === 'beranda' && !activeParam ? 'active' : ''}`}
            onClick={() => {
              setActiveParamId(null);
              setTab('beranda');
            }}
          >
            <Home size={18} />
            <span>Beranda</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${tab === 'input' || activeParam ? 'active' : ''}`}
            onClick={() => {
              setActiveParamId(null);
              setTab('input');
            }}
          >
            <ClipboardList size={18} />
            <span>Input</span>
          </button>
          <button
            type="button"
            className={`dock-btn dock-btn--center ${tab === 'rekap' && !activeParam ? 'active' : ''}`}
            onClick={() => {
              setActiveParamId(null);
              setTab('rekap');
            }}
          >
            <span className="dock-orb">
              <BarChart3 size={20} />
            </span>
            <span>Rekap</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${tab === 'riwayat' && !activeParam ? 'active' : ''}`}
            onClick={() => {
              setActiveParamId(null);
              setTab('riwayat');
            }}
          >
            <Clock size={18} />
            <span>Riwayat</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${tab === 'akun' && !activeParam ? 'active' : ''}`}
            onClick={() => {
              setActiveParamId(null);
              setAkunCategory(null);
              setTab('akun');
            }}
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>
        </nav>
      </div>

      <Suspense fallback={null}>
        <ProjectWizardModal
          open={projectWizardOpen}
          serverUrl={settings.serverUrl}
          initialProject={editingProject}
          onClose={() => {
            setProjectWizardOpen(false);
            setEditingProject(null);
          }}
          onSave={handleSaveProject}
        />

        <ParameterBankModal
          open={bankModalOpen}
          serverUrl={settings.serverUrl}
          onClose={() => setBankModalOpen(false)}
          onQuickAdd={async (schema, tplId) => {
            setBankModalOpen(false);
            await handleAddParameterFromSchema(schema, tplId, false);
          }}
          onCustomize={(schema, tplId) => {
            setBankModalOpen(false);
            setEditingParam(null);
            setClonedSchema(schema);
            setClonedTemplateId(tplId);
            setBuilderOpen(true);
          }}
          onCreateScratch={() => {
            setBankModalOpen(false);
            setEditingParam(null);
            setClonedSchema(null);
            setClonedTemplateId(undefined);
            setBuilderOpen(true);
          }}
        />

        <ParameterBuilderModal
          open={builderOpen}
          initialSchema={clonedSchema}
          defaultCommodity={activeProject?.commodity || 'Umum'}
          defaultSampleCount={activeProject?.samplesPerPlot || 4}
          onClose={() => {
            setBuilderOpen(false);
            setEditingParam(null);
            setClonedSchema(null);
          }}
          onSave={async (schema, shareToServer, meta) => {
            await handleAddParameterFromSchema(schema, clonedTemplateId, shareToServer, meta);
          }}
        />

        <TeamCollabModal
          open={teamCollabOpen}
          serverUrl={settings.serverUrl}
          activeProject={activeProject}
          parameters={parameters}
          entries={entries}
          plantStatuses={plantStatuses}
          defaultMemberName={settings.activeSurveyor || activeUserDisplay || ''}
          onClose={() => setTeamCollabOpen(false)}
          onApplySnapshot={applyCollabSnapshot}
          onUpdateProjectCode={async (code) => {
            if (!activeProject) return;
            await db.projects.put({
              ...activeProject,
              collabCode: code,
              updatedAt: new Date().toISOString(),
            });
            await loadAll();
          }}
        />

        {activeProject && (
          <PlantStatusModal
            open={plantStatusOpen}
            project={activeProject}
            labelMode={settings.labelMode}
            statuses={plantStatuses}
            initialPlot={plantStatusInitial}
            onClose={() => setPlantStatusOpen(false)}
            onSaveStatus={handleSavePlantStatus}
          />
        )}

        <InstallGuideModal
          open={installGuideOpen}
          platform={detectPlatform()}
          deferredPrompt={deferredInstallPrompt}
          githubRepo={settings.githubRepo || SYSTEM_CONFIG.githubRepo}
          onClose={() => {
            setInstallGuideOpen(false);
            try {
              localStorage.setItem('agronote_install_guide_seen', '1');
            } catch {
              // ignore
            }
          }}
          onInstalled={() => {
            setDeferredInstallPrompt(null);
            showToast('AgroNote berhasil dipasang di perangkat Anda!', 'success');
          }}
        />
      </Suspense>

      <UpdatePromptModal
        updateInfo={updateInfo}
        updating={updatingApp}
        onUpdateNow={handleUpdateNow}
        onLater={() => setUpdateInfo(null)}
      />

      {exitConfirmModal}
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
export default App;
