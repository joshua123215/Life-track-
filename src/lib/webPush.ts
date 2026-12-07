import {
  CustomReminderRecord,
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  NotificationHistoryRecord,
  NotificationPermissionState,
  NotificationSettingsRecord,
  TransactionRecord,
  UserProfile,
} from '../types/lifetrack';
import { getStartOfWeekIso, getTodayIso } from './validation';

export interface PushSupportStatus {
  supported: boolean;
  permission: NotificationPermissionState;
  reason?: string;
}

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof window === 'undefined') {
    return { supported: false, permission: 'unsupported', reason: 'Window unavailable.' };
  }
  const hasSW = 'serviceWorker' in navigator;
  const hasPush = 'PushManager' in window;
  const hasNotif = 'Notification' in window;
  if (!hasSW || !hasPush || !hasNotif) {
    return {
      supported: false,
      permission: 'unsupported',
      reason: 'This browser or context does not support the Web Push API. On iOS, install the app to your Home Screen first.',
    };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      permission: 'unsupported',
      reason: 'Push notifications require HTTPS or localhost.',
    };
  }
  return {
    supported: true,
    permission: Notification.permission as NotificationPermissionState,
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export async function fetchVapidPublicKey(): Promise<string> {
  const res = await fetch('/api/push/vapid-public-key');
  const data = await res.json();
  if (!res.ok || !data?.publicKey) {
    throw new Error(data?.error || 'Could not retrieve server VAPID public key.');
  }
  return String(data.publicKey);
}

export interface BrowserPushKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function getExistingBrowserPushKeys(): Promise<BrowserPushKeys | null> {
  const support = getPushSupportStatus();
  if (!support.supported) return null;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return null;
  return {
    endpoint: sub.endpoint,
    p256dh: arrayBufferToBase64(sub.getKey('p256dh')),
    auth: arrayBufferToBase64(sub.getKey('auth')),
  };
}

export async function subscribeBrowserPush(): Promise<{
  permission: NotificationPermissionState;
  keys: BrowserPushKeys;
}> {
  const support = getPushSupportStatus();
  if (!support.supported) {
    throw new Error(support.reason || 'Push notifications are not supported in this browser.');
  }

  let permission = Notification.permission as NotificationPermissionState;
  if (permission === 'default') {
    permission = (await Notification.requestPermission()) as NotificationPermissionState;
  }

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications are blocked in your browser site settings. Allow notifications for this site and try again.'
        : 'Notification permission was dismissed. Grant permission to receive daily push alerts.'
    );
  }

  const publicKey = await fetchVapidPublicKey();
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const p256dh = arrayBufferToBase64(sub.getKey('p256dh'));
  const auth = arrayBufferToBase64(sub.getKey('auth'));
  if (!p256dh || !auth) {
    throw new Error('Browser generated an incomplete push subscription. Please try re-subscribing.');
  }

  return {
    permission,
    keys: {
      endpoint: sub.endpoint,
      p256dh,
      auth,
    },
  };
}

export async function unsubscribeBrowserPush(): Promise<string | null> {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

export interface SummarySnapshotPayload {
  displayName: string;
  currency: string;
  balance: number;
  todayExpense: number;
  weekExpense: number;
  weekSavings: number;
  weeklySavingsTarget: number;
  weeklySpendingLimit: number;
  dailySpendingLimit: number;
  weeklyIncome: number;
  paymentDay: string;
  todayFoodCount: number;
  todayWaterMl: number;
  activeGoalsCount: number;
  activeGoalsTopTitle?: string;
}

export function buildSummarySnapshot(params: {
  profile: UserProfile;
  transactions: TransactionRecord[];
  foodLogs: FoodLogRecord[];
  healthLogs: HealthLogRecord[];
  goals: GoalRecord[];
}): SummarySnapshotPayload {
  const { profile, transactions, foodLogs, healthLogs, goals } = params;
  const today = getTodayIso();
  const weekStart = getStartOfWeekIso();

  let totalIncome = 0;
  let totalExpense = 0;
  let todayExpense = 0;
  let weekExpense = 0;
  let weekSavings = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') totalIncome += tx.amount;
    if (tx.type === 'expense') {
      totalExpense += tx.amount;
      if (tx.date === today) todayExpense += tx.amount;
      if (tx.date >= weekStart) weekExpense += tx.amount;
    }
    if (tx.type === 'savings') {
      if (tx.date >= weekStart) weekSavings += tx.amount;
    }
  }

  const todayFoodCount = foodLogs.filter((f) => f.date === today).length;
  const todayHealth = healthLogs.find((h) => h.date === today);
  const activeGoals = goals.filter((g) => g.status === 'active');

  return {
    displayName: profile.displayName,
    currency: profile.currency,
    balance: profile.startingBalance + totalIncome - totalExpense,
    todayExpense,
    weekExpense,
    weekSavings,
    weeklySavingsTarget: profile.weeklySavingsTarget,
    weeklySpendingLimit: profile.weeklySpendingLimit ?? 120,
    dailySpendingLimit: profile.dailySpendingLimit ?? 30,
    weeklyIncome: profile.weeklyIncome,
    paymentDay: profile.paymentDay,
    todayFoodCount,
    todayWaterMl: todayHealth?.waterMl ?? 0,
    activeGoalsCount: activeGoals.length,
    activeGoalsTopTitle: activeGoals[0]?.title,
  };
}

export async function syncPushStateToBackend(params: {
  idToken: string;
  subscription?: {
    id?: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    timezone: string;
    userAgent?: string;
    active: boolean;
    expired: boolean;
  };
  settings?: NotificationSettingsRecord;
  customReminders?: CustomReminderRecord[];
  summarySnapshot?: SummarySnapshotPayload;
}): Promise<{
  ok: boolean;
  activeSubscriptions: number;
  expiredSubscriptions: { endpoint: string }[];
}> {
  const res = await fetch('/api/push/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      subscription: params.subscription,
      settings: params.settings,
      customReminders: params.customReminders,
      summarySnapshot: params.summarySnapshot,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to sync push settings with server.');
  }
  return data;
}

export async function deactivatePushOnBackend(idToken: string, endpoint?: string): Promise<void> {
  await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ endpoint }),
  });
}

export async function sendServerTestNotification(idToken: string): Promise<{
  ok: boolean;
  sentCount: number;
  expiredEndpoints: string[];
  logEntry: Omit<NotificationHistoryRecord, 'userId' | 'createdAt'>;
  error?: string;
}> {
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await res.json();
  if (!res.ok) {
    return {
      ok: false,
      sentCount: data?.sentCount ?? 0,
      expiredEndpoints: data?.expiredEndpoints ?? [],
      logEntry: data?.logEntry,
      error: data?.error || 'Unable to send test notification.',
    };
  }
  return data;
}

export async function fetchServerPushHistory(idToken: string): Promise<{
  activeSubscriptions: number;
  expiredSubscriptions: { endpoint: string }[];
  history: Omit<NotificationHistoryRecord, 'userId' | 'createdAt'>[];
}> {
  const res = await fetch('/api/push/history', {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to fetch notification history.');
  }
  return data;
}
