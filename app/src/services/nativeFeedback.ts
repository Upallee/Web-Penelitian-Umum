import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { ParameterDefinition, ResearchProject } from '../types/research';

export async function triggerSaveHaptic(enabled = true): Promise<void> {
  if (!enabled || !Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore on unsupported devices
  }
}

export async function scheduleHstReminders(
  project: ResearchProject | null,
  parameters: ParameterDefinition[],
  enabled = true
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (!enabled) {
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({ notifications: pending.notifications });
      }
      return;
    }
    if (!project?.plantingDate) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }

    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications });
    }

    const plantMs = new Date(`${project.plantingDate}T07:00:00`).getTime();
    if (Number.isNaN(plantMs)) return;

    const nowMs = Date.now();
    const hstTargets = new Map<number, string[]>();
    for (const p of parameters) {
      if (p.scheduleMode !== 'hst') continue;
      for (const hst of p.hstSchedule || []) {
        const list = hstTargets.get(hst) || [];
        list.push(p.name);
        hstTargets.set(hst, list);
      }
    }

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: { at: Date };
    }> = [];

    let notifId = 100;
    for (const [hst, names] of hstTargets.entries()) {
      const targetAt = plantMs + hst * 24 * 60 * 60 * 1000;
      if (targetAt <= nowMs) continue;
      notifications.push({
        id: notifId++,
        title: `Jadwal Pengamatan ${hst} HST`,
        body: `${project.name}: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` (+${names.length - 3})` : ''}`,
        schedule: { at: new Date(targetAt) },
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications: notifications.slice(0, 20) });
    }
  } catch {
    // Non-fatal on devices without notification support
  }
}
