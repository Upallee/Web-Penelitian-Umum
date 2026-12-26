import { updateAppSettings } from '../db/dexieDb';
import { SYSTEM_CONFIG } from './appConfig';
import { autoSyncService } from './autoSyncService';
import { getCachedGoogleToken, getRefreshSessionToken } from './googleDriveBackup';
import { identifyUserTelemetry } from './serverApi';

export async function persistGoogleSessionAndTelemetry(
  serverUrl: string,
  profile: { name: string; email: string; avatarUrl?: string },
  markOpeningSeen = true
): Promise<void> {
  autoSyncService.clearDriveReauth();
  await updateAppSettings({
    localProfile: {
      name: profile.name,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
      authProvider: 'google',
      createdAt: new Date().toISOString(),
    },
    activeSurveyor: profile.name,
    driveAutoBackup: true,
    ...(markOpeningSeen ? { hasSeenOpening: true } : {}),
  });
  void identifyUserTelemetry(serverUrl || SYSTEM_CONFIG.serverUrl, {
    deviceUserId: profile.email || profile.name,
    name: profile.name,
    email: profile.email,
    authProvider: 'google',
    googleAccessToken: getCachedGoogleToken(),
    refreshSessionToken: getRefreshSessionToken(),
  });
}
