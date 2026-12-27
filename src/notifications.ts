import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Session, WarnetState } from './types';
import { billBreakdown, rupiah } from './logic';
import type { StorageLike } from './auth';

export type NotificationKind = 'reminder' | 'finished';
export type NotificationPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface BillingNotificationPlan {
  id: number;
  key: string;
  sessionId: string;
  kind: NotificationKind;
  at: number;
  title: string;
  body: string;
}

const REGISTRY_PREFIX = 'warnetku-notification-ids-v1:';
const FIRED_PREFIX = 'warnetku-notification-fired-v1:';

export function notificationId(accountSub: string, sessionId: string, kind: NotificationKind): number {
  const input = `${accountSub}:${sessionId}:${kind}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2_000_000_000 + 1;
}

export function sessionEndsAt(session: Session): number | null {
  if (session.status !== 'aktif' || session.endedAt) return null;
  return new Date(session.startedAt).getTime()
    + session.plannedMinutes * 60_000
    + session.pausedTotalMs;
}

export function buildBillingNotificationPlans(
  state: WarnetState,
  accountSub: string,
  now = Date.now(),
): BillingNotificationPlan[] {
  if (state.settings.notificationsEnabled === false) return [];
  const plans: BillingNotificationPlan[] = [];
  for (const session of state.sessions) {
    const endsAt = sessionEndsAt(session);
    if (!endsAt || endsAt <= now) continue;
    const pc = state.pcs.find((item) => item.id === session.pcId);
    const pkg = session.packageId ? state.packages.find((item) => item.id === session.packageId) : undefined;
    const total = billBreakdown(session, pkg, state.settings, endsAt).total;
    const pcName = pc?.name ?? 'PC';
    const packageLabel = pkg ? pkg.name : `tarif reguler ${session.plannedMinutes} menit`;

    if (state.settings.notificationReminder5Min !== false) {
      const reminderAt = endsAt - 5 * 60_000;
      if (reminderAt > now) {
        plans.push({
          id: notificationId(accountSub, session.id, 'reminder'),
          key: `${session.id}:reminder:${endsAt}`,
          sessionId: session.id,
          kind: 'reminder',
          at: reminderAt,
          title: `Billing ${pcName} selesai 5 menit lagi`,
          body: `${session.customerName}, ${packageLabel} hampir berakhir. Total sementara ${rupiah(total)}.`,
        });
      }
    }

    plans.push({
      id: notificationId(accountSub, session.id, 'finished'),
      key: `${session.id}:finished:${endsAt}`,
      sessionId: session.id,
      kind: 'finished',
      at: endsAt,
      title: `Billing ${pcName} selesai`,
      body: `${session.customerName}, ${packageLabel} berakhir. Total sementara ${rupiah(total)}.`,
    });
  }
  return plans.sort((a, b) => a.at - b.at);
}

function registryKey(accountSub: string) {
  return `${REGISTRY_PREFIX}${encodeURIComponent(accountSub)}`;
}

function firedKey(accountSub: string) {
  return `${FIRED_PREFIX}${encodeURIComponent(accountSub)}`;
}

function readIds(storage: StorageLike, accountSub: string): number[] {
  try {
    const parsed = JSON.parse(storage.getItem(registryKey(accountSub)) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

function channelId(state: WarnetState): string {
  const sound = state.settings.notificationSound !== false;
  const vibration = state.settings.notificationVibration !== false;
  return `billing-${sound ? 'sound' : 'silent'}-${vibration ? 'vibrate' : 'still'}`;
}

async function ensureNativeChannels(): Promise<void> {
  const variants = [
    { id: 'billing-sound-vibrate', sound: 'warnetku_chime.wav', vibration: true },
    { id: 'billing-sound-still', sound: 'warnetku_chime.wav', vibration: false },
    { id: 'billing-silent-vibrate', sound: undefined, vibration: true },
    { id: 'billing-silent-still', sound: undefined, vibration: false },
  ];
  for (const variant of variants) {
    await LocalNotifications.createChannel({
      id: variant.id,
      name: 'Billing selesai',
      description: 'Notifikasi saat waktu billing pelanggan selesai',
      importance: 5,
      visibility: 1,
      vibration: variant.vibration,
      ...(variant.sound ? { sound: variant.sound } : {}),
    });
  }
}

export async function getNotificationPermission(): Promise<NotificationPermission> {
  if (isNativeApp()) {
    const status = await LocalNotifications.checkPermissions();
    return status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'prompt';
  }
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission === 'granted' ? 'granted'
    : Notification.permission === 'denied' ? 'denied' : 'prompt';
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (isNativeApp()) {
    const status = await LocalNotifications.requestPermissions();
    return status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'prompt';
  }
  if (!('Notification' in window)) return 'unsupported';
  const result = await Notification.requestPermission();
  return result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt';
}

export async function cancelAccountNotifications(
  storage: StorageLike,
  accountSub: string,
): Promise<void> {
  const ids = readIds(storage, accountSub);
  if (isNativeApp() && ids.length > 0) {
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
  }
  storage.removeItem(registryKey(accountSub));
}

export async function syncNativeBillingNotifications(
  storage: StorageLike,
  accountSub: string,
  state: WarnetState,
  plans: BillingNotificationPlan[],
): Promise<void> {
  if (!isNativeApp()) return;
  await cancelAccountNotifications(storage, accountSub);
  if (plans.length === 0) return;

  let permission = await getNotificationPermission();
  if (permission === 'prompt') permission = await requestNotificationPermission();
  if (permission !== 'granted') return;

  await ensureNativeChannels();
  await LocalNotifications.schedule({
    notifications: plans.map((plan) => ({
      id: plan.id,
      title: plan.title,
      body: plan.body,
      largeBody: plan.body,
      channelId: channelId(state),
      schedule: { at: new Date(plan.at), allowWhileIdle: true },
      extra: { accountSub, sessionId: plan.sessionId, kind: plan.kind },
    })),
  });
  storage.setItem(registryKey(accountSub), JSON.stringify(plans.map((plan) => plan.id)));
}

export function hasFiredWebNotification(storage: StorageLike, accountSub: string, key: string): boolean {
  try {
    const fired = JSON.parse(storage.getItem(firedKey(accountSub)) ?? '[]') as unknown;
    return Array.isArray(fired) && fired.includes(key);
  } catch {
    return false;
  }
}

export function markWebNotificationFired(storage: StorageLike, accountSub: string, key: string): void {
  let fired: string[] = [];
  try {
    const parsed = JSON.parse(storage.getItem(firedKey(accountSub)) ?? '[]') as unknown;
    if (Array.isArray(parsed)) fired = parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    fired = [];
  }
  storage.setItem(firedKey(accountSub), JSON.stringify([...fired.slice(-99), key]));
}

export function playNotificationSound(enabled: boolean): void {
  if (!enabled) return;
  try {
    const AudioContextClass = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.45);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.45);
    oscillator.onended = () => void context.close();
  } catch {
    // Browser dapat memblokir audio sebelum interaksi pengguna.
  }
}

export async function showWebNotification(
  plan: Pick<BillingNotificationPlan, 'title' | 'body' | 'key'>,
  state: WarnetState,
): Promise<void> {
  if (state.settings.notificationVibration !== false && 'vibrate' in navigator) {
    navigator.vibrate([180, 80, 180]);
  }
  playNotificationSound(state.settings.notificationSound !== false);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body: plan.body,
    icon: './icon.svg',
    badge: './icon.svg',
    tag: `warnetku-${plan.key}`,
    silent: state.settings.notificationSound === false,
  };
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
    if (registration) {
      try {
        await registration.showNotification(plan.title, options);
        return;
      } catch {
        // Lanjut ke Notification constructor sebagai fallback.
      }
    }
  }
  new Notification(plan.title, options);
}

export async function sendTestNotification(state: WarnetState, accountSub: string): Promise<void> {
  const permission = await requestNotificationPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'unsupported'
      ? 'Browser ini tidak mendukung notifikasi.'
      : 'Izin notifikasi belum diberikan.');
  }
  const plan: BillingNotificationPlan = {
    id: notificationId(accountSub, 'test', 'finished'),
    key: `test:${Date.now()}`,
    sessionId: 'test',
    kind: 'finished',
    at: Date.now() + 1000,
    title: 'Notifikasi WarnetKu aktif',
    body: 'Billing yang selesai akan diberitahukan ke HP operator.',
  };
  if (isNativeApp()) {
    await ensureNativeChannels();
    await LocalNotifications.schedule({
      notifications: [{
        id: plan.id,
        title: plan.title,
        body: plan.body,
        channelId: channelId(state),
        schedule: { at: new Date(plan.at), allowWhileIdle: true },
        extra: { accountSub, test: true },
      }],
    });
    return;
  }
  await showWebNotification(plan, state);
}
