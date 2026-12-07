import fs from 'fs';
import path from 'path';
import * as webPush from 'web-push';

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
  userAgent?: string;
  active: boolean;
  expired: boolean;
  updatedAtIso: string;
}

export interface StoredNotificationCategories {
  morningSummary: boolean;
  meal: boolean;
  water: boolean;
  expense: boolean;
  savings: boolean;
  goal: boolean;
}

export interface StoredNotificationTimes {
  mealBreakfast: string;
  mealLunch: string;
  mealDinner: string;
  waterMorning: string;
  waterAfternoon: string;
  expenseTime: string;
  savingsTime: string;
  goalTime: string;
}

export interface StoredNotificationSettings {
  enabled: boolean;
  timezone: string;
  dailySummaryTime: string;
  permissionStatus: 'default' | 'granted' | 'denied' | 'unsupported';
  categories: StoredNotificationCategories;
  categoryTimes: StoredNotificationTimes;
}

export interface StoredCustomReminder {
  id: string;
  title: string;
  message: string;
  time: string;
  daysOfWeek: string[];
  category: string;
  active: boolean;
}

export interface StoredSummarySnapshot {
  displayName: string;
  currency: string;
  balance: number;
  todayExpense?: number;
  weekExpense: number;
  weekSavings: number;
  weeklySavingsTarget: number;
  weeklySpendingLimit?: number;
  dailySpendingLimit?: number;
  weeklyIncome: number;
  paymentDay: string;
  todayFoodCount: number;
  todayWaterMl: number;
  activeGoalsCount: number;
  activeGoalsTopTitle?: string;
  updatedAtIso: string;
}

export interface StoredNotificationLog {
  id: string;
  title: string;
  body: string;
  category: string;
  channel: 'scheduled' | 'test' | 'custom';
  status: 'sent' | 'failed' | 'expired';
  dedupKey: string;
  localDate: string;
  sentAtIso: string;
}

export interface StoredUserPushState {
  uid: string;
  subscriptions: StoredPushSubscription[];
  settings: StoredNotificationSettings | null;
  customReminders: StoredCustomReminder[];
  summarySnapshot: StoredSummarySnapshot | null;
  history: StoredNotificationLog[];
}

interface PushStoreFile {
  users: Record<string, StoredUserPushState>;
  sentDedupKeys: Record<string, string>;
}

interface VapidKeysFile {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'push-store.json');
const VAPID_PATH = path.join(DATA_DIR, 'vapid-keys.json');
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

let cachedVapid: VapidKeysFile | null = null;
const DEFAULT_VAPID_SUBJECT = 'mailto:notifications@lifetrack.app';

function stripOuterQuotes(value?: string | null): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeVapidSubject(raw?: string | null): string {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned) return DEFAULT_VAPID_SUBJECT;

  // Allow users to enter a plain email (e.g. name@gmail.com) in hosting env vars
  const candidate =
    /^[^\s@:]+@[^\s@]+\.[^\s@]+$/.test(cleaned) ? `mailto:${cleaned}` : cleaned;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'mailto:' || parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return candidate;
    }
  } catch {
    // Fall through to default below
  }

  console.warn(
    `[pushScheduler] Invalid VAPID_SUBJECT "${cleaned}"; falling back to ${DEFAULT_VAPID_SUBJECT}`
  );
  return DEFAULT_VAPID_SUBJECT;
}

export function getVapidConfig(): VapidKeysFile {
  if (cachedVapid) return cachedVapid;

  const envPub = stripOuterQuotes(process.env.VAPID_PUBLIC_KEY);
  const envPriv = stripOuterQuotes(process.env.VAPID_PRIVATE_KEY);
  const envSubj = normalizeVapidSubject(process.env.VAPID_SUBJECT);

  if (envPub && envPriv) {
    try {
      webPush.setVapidDetails(envSubj, envPub, envPriv);
      cachedVapid = { publicKey: envPub, privateKey: envPriv, subject: envSubj };
      return cachedVapid;
    } catch (err) {
      console.warn(
        '[pushScheduler] Invalid VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY env values; falling back to local keys:',
        err instanceof Error ? err.message : err
      );
    }
  }

  ensureDataDir();
  if (fs.existsSync(VAPID_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(VAPID_PATH, 'utf8')) as Partial<VapidKeysFile>;
      if (raw.publicKey && raw.privateKey) {
        const subject = normalizeVapidSubject(process.env.VAPID_SUBJECT ? envSubj : raw.subject || envSubj);
        webPush.setVapidDetails(subject, raw.publicKey, raw.privateKey);
        cachedVapid = {
          publicKey: raw.publicKey,
          privateKey: raw.privateKey,
          subject,
        };
        return cachedVapid;
      }
    } catch {
      // Regenerate below if corrupted
    }
  }

  const generated = webPush.generateVAPIDKeys();
  cachedVapid = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubj,
  };
  fs.writeFileSync(VAPID_PATH, JSON.stringify(cachedVapid, null, 2), { mode: 0o600 });
  webPush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
  return cachedVapid;
}

let storeCache: PushStoreFile | null = null;

function loadStore(): PushStoreFile {
  if (storeCache) return storeCache;
  ensureDataDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<PushStoreFile>;
      storeCache = {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        sentDedupKeys:
          parsed.sentDedupKeys && typeof parsed.sentDedupKeys === 'object' ? parsed.sentDedupKeys : {},
      };
      return storeCache;
    } catch {
      // Fall through to empty store
    }
  }
  storeCache = { users: {}, sentDedupKeys: {} };
  return storeCache;
}

function saveStore(store: PushStoreFile): void {
  ensureDataDir();
  storeCache = store;
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function isValidHHMM(val: unknown): val is string {
  return typeof val === 'string' && HHMM_REGEX.test(val.trim());
}

export function normalizeTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz.trim()) return 'Africa/Accra';
  const candidate = tz.trim().slice(0, 80);
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'Africa/Accra';
  }
}

export function getZonedClock(timezone: string, now = new Date()): {
  localDate: string;
  hhmm: string;
  weekday: string;
} {
  const safeTz = normalizeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }
  const hour = map.hour === '24' ? '00' : (map.hour || '00').padStart(2, '0');
  const minute = (map.minute || '00').padStart(2, '0');
  const localDate = `${map.year || '1970'}-${map.month || '01'}-${map.day || '01'}`;
  const weekday = (map.weekday || 'Mon').slice(0, 3);
  return { localDate, hhmm: `${hour}:${minute}`, weekday };
}

function getOrCreateUserState(store: PushStoreFile, uid: string): StoredUserPushState {
  if (!store.users[uid]) {
    store.users[uid] = {
      uid,
      subscriptions: [],
      settings: null,
      customReminders: [],
      summarySnapshot: null,
      history: [],
    };
  }
  return store.users[uid];
}

export function syncUserPushState(
  uid: string,
  payload: {
    subscription?: {
      id?: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      timezone?: string;
      userAgent?: string;
      active?: boolean;
      expired?: boolean;
    };
    settings?: StoredNotificationSettings;
    customReminders?: StoredCustomReminder[];
    summarySnapshot?: StoredSummarySnapshot;
  }
): StoredUserPushState {
  const store = loadStore();
  const userState = getOrCreateUserState(store, uid);

  if (payload.subscription) {
    const sub = payload.subscription;
    if (
      typeof sub.endpoint === 'string' &&
      sub.endpoint.startsWith('https://') &&
      typeof sub.p256dh === 'string' &&
      sub.p256dh.length >= 10 &&
      typeof sub.auth === 'string' &&
      sub.auth.length >= 6
    ) {
      const nowIso = new Date().toISOString();
      const idx = userState.subscriptions.findIndex((s) => s.endpoint === sub.endpoint);
      const record: StoredPushSubscription = {
        id: sub.id || (idx >= 0 ? userState.subscriptions[idx].id : `sub_${Date.now()}`),
        endpoint: sub.endpoint.slice(0, 2048),
        p256dh: sub.p256dh.slice(0, 512),
        auth: sub.auth.slice(0, 256),
        timezone: normalizeTimezone(sub.timezone || payload.settings?.timezone),
        userAgent: typeof sub.userAgent === 'string' ? sub.userAgent.slice(0, 300) : undefined,
        active: sub.active !== false,
        expired: Boolean(sub.expired),
        updatedAtIso: nowIso,
      };
      if (idx >= 0) {
        userState.subscriptions[idx] = record;
      } else {
        userState.subscriptions.push(record);
        if (userState.subscriptions.length > 10) {
          userState.subscriptions = userState.subscriptions.slice(-10);
        }
      }
    }
  }

  if (payload.settings) {
    const s = payload.settings;
    userState.settings = {
      enabled: Boolean(s.enabled),
      timezone: normalizeTimezone(s.timezone),
      dailySummaryTime: isValidHHMM(s.dailySummaryTime) ? s.dailySummaryTime : '07:00',
      permissionStatus: s.permissionStatus || 'default',
      categories: {
        morningSummary: s.categories?.morningSummary !== false,
        meal: s.categories?.meal !== false,
        water: s.categories?.water !== false,
        expense: s.categories?.expense !== false,
        savings: s.categories?.savings !== false,
        goal: s.categories?.goal !== false,
      },
      categoryTimes: {
        mealBreakfast: isValidHHMM(s.categoryTimes?.mealBreakfast) ? s.categoryTimes.mealBreakfast : '08:30',
        mealLunch: isValidHHMM(s.categoryTimes?.mealLunch) ? s.categoryTimes.mealLunch : '13:00',
        mealDinner: isValidHHMM(s.categoryTimes?.mealDinner) ? s.categoryTimes.mealDinner : '19:00',
        waterMorning: isValidHHMM(s.categoryTimes?.waterMorning) ? s.categoryTimes.waterMorning : '10:30',
        waterAfternoon: isValidHHMM(s.categoryTimes?.waterAfternoon) ? s.categoryTimes.waterAfternoon : '15:30',
        expenseTime: isValidHHMM(s.categoryTimes?.expenseTime) ? s.categoryTimes.expenseTime : '20:30',
        savingsTime: isValidHHMM(s.categoryTimes?.savingsTime) ? s.categoryTimes.savingsTime : '18:00',
        goalTime: isValidHHMM(s.categoryTimes?.goalTime) ? s.categoryTimes.goalTime : '19:30',
      },
    };
  }

  if (Array.isArray(payload.customReminders)) {
    userState.customReminders = payload.customReminders
      .slice(0, 50)
      .filter(
        (r) =>
          r &&
          typeof r.id === 'string' &&
          typeof r.title === 'string' &&
          typeof r.message === 'string' &&
          isValidHHMM(r.time)
      )
      .map((r) => ({
        id: r.id.slice(0, 128),
        title: r.title.trim().slice(0, 120),
        message: r.message.trim().slice(0, 240),
        time: r.time.trim(),
        daysOfWeek: Array.isArray(r.daysOfWeek)
          ? r.daysOfWeek.map((d) => String(d).slice(0, 16)).slice(0, 7)
          : [],
        category: typeof r.category === 'string' && r.category.trim() ? r.category.trim().slice(0, 60) : 'Custom',
        active: Boolean(r.active),
      }));
  }

  if (payload.summarySnapshot && typeof payload.summarySnapshot === 'object') {
    const snap = payload.summarySnapshot;
    userState.summarySnapshot = {
      displayName: String(snap.displayName || '').slice(0, 80),
      currency: String(snap.currency || 'GH₵').slice(0, 12),
      balance: Number(snap.balance) || 0,
      todayExpense: Math.max(0, Number(snap.todayExpense) || 0),
      weekExpense: Number(snap.weekExpense) || 0,
      weekSavings: Number(snap.weekSavings) || 0,
      weeklySavingsTarget: Number(snap.weeklySavingsTarget) || 0,
      weeklySpendingLimit:
        snap.weeklySpendingLimit !== undefined ? Math.max(0, Number(snap.weeklySpendingLimit) || 0) : 120,
      dailySpendingLimit:
        snap.dailySpendingLimit !== undefined ? Math.max(0, Number(snap.dailySpendingLimit) || 0) : 30,
      weeklyIncome: Number(snap.weeklyIncome) || 0,
      paymentDay: String(snap.paymentDay || 'Saturday').slice(0, 20),
      todayFoodCount: Math.max(0, Math.round(Number(snap.todayFoodCount) || 0)),
      todayWaterMl: Math.max(0, Math.round(Number(snap.todayWaterMl) || 0)),
      activeGoalsCount: Math.max(0, Math.round(Number(snap.activeGoalsCount) || 0)),
      activeGoalsTopTitle: snap.activeGoalsTopTitle ? String(snap.activeGoalsTopTitle).slice(0, 100) : undefined,
      updatedAtIso: new Date().toISOString(),
    };
  }

  saveStore(store);
  return userState;
}

export function deactivateUserSubscription(uid: string, endpoint?: string): void {
  const store = loadStore();
  const userState = getOrCreateUserState(store, uid);
  for (const sub of userState.subscriptions) {
    if (!endpoint || sub.endpoint === endpoint) {
      sub.active = false;
      sub.updatedAtIso = new Date().toISOString();
    }
  }
  saveStore(store);
}

export function deleteUserPushData(uid: string): void {
  const store = loadStore();
  delete store.users[uid];
  for (const key of Object.keys(store.sentDedupKeys)) {
    if (key.startsWith(`${uid}:`)) {
      delete store.sentDedupKeys[key];
    }
  }
  saveStore(store);
}

export function getUserPushStatusAndHistory(uid: string): {
  activeSubscriptions: number;
  expiredSubscriptions: StoredPushSubscription[];
  history: StoredNotificationLog[];
} {
  const store = loadStore();
  const userState = store.users[uid];
  if (!userState) {
    return { activeSubscriptions: 0, expiredSubscriptions: [], history: [] };
  }
  return {
    activeSubscriptions: userState.subscriptions.filter((s) => s.active && !s.expired).length,
    expiredSubscriptions: userState.subscriptions.filter((s) => s.expired),
    history: [...userState.history].reverse(),
  };
}

function appendHistory(userState: StoredUserPushState, entry: StoredNotificationLog): void {
  userState.history.push(entry);
  if (userState.history.length > 150) {
    userState.history = userState.history.slice(-150);
  }
}

export interface DispatchPayload {
  title: string;
  body: string;
  category: string;
  channel: 'scheduled' | 'test' | 'custom';
  dedupKey: string;
  localDate: string;
  url: string;
}

async function dispatchToUserSubscriptions(
  store: PushStoreFile,
  userState: StoredUserPushState,
  payload: DispatchPayload
): Promise<{
  sentCount: number;
  expiredEndpoints: string[];
  logEntry: StoredNotificationLog;
}> {
  getVapidConfig();

  const activeSubs = userState.subscriptions.filter((s) => s.active && !s.expired);
  let sentCount = 0;
  let lastErrorStatus: 'sent' | 'failed' | 'expired' = 'failed';
  const expiredEndpoints: string[] = [];

  if (activeSubs.length === 0) {
    const logEntry: StoredNotificationLog = {
      id: `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: payload.title,
      body: payload.body,
      category: payload.category,
      channel: payload.channel,
      status: 'failed',
      dedupKey: payload.dedupKey,
      localDate: payload.localDate,
      sentAtIso: new Date().toISOString(),
    };
    appendHistory(userState, logEntry);
    saveStore(store);
    return { sentCount: 0, expiredEndpoints, logEntry };
  }

  const notificationJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.dedupKey,
    url: payload.url,
    category: payload.category,
  });

  for (const sub of activeSubs) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        notificationJson,
        {
          TTL: 60 * 60 * 12, // 12 hours
        }
      );
      sentCount += 1;
      lastErrorStatus = 'sent';
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      if (statusCode === 410 || statusCode === 404) {
        sub.active = false;
        sub.expired = true;
        sub.updatedAtIso = new Date().toISOString();
        expiredEndpoints.push(sub.endpoint);
        if (sentCount === 0) lastErrorStatus = 'expired';
      } else {
        console.error('Web Push delivery error:', err);
        if (sentCount === 0 && lastErrorStatus !== 'expired') {
          lastErrorStatus = 'failed';
        }
      }
    }
  }

  const logEntry: StoredNotificationLog = {
    id: `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: payload.title,
    body: payload.body,
    category: payload.category,
    channel: payload.channel,
    status: sentCount > 0 ? 'sent' : lastErrorStatus,
    dedupKey: payload.dedupKey,
    localDate: payload.localDate,
    sentAtIso: new Date().toISOString(),
  };
  appendHistory(userState, logEntry);
  saveStore(store);

  return { sentCount, expiredEndpoints, logEntry };
}

export async function sendTestNotificationForUser(uid: string): Promise<{
  ok: boolean;
  sentCount: number;
  expiredEndpoints: string[];
  logEntry: StoredNotificationLog;
  reason?: string;
}> {
  const store = loadStore();
  const userState = store.users[uid];

  if (!userState || !userState.settings || userState.settings.permissionStatus !== 'granted') {
    const today = getZonedClock(userState?.settings?.timezone || 'Africa/Accra').localDate;
    const logEntry: StoredNotificationLog = {
      id: `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: 'LIFETRACK Test Notification',
      body: 'Skipped — browser notification permission has not been granted.',
      category: 'Test',
      channel: 'test',
      status: 'failed',
      dedupKey: `test:${Date.now()}`,
      localDate: today,
      sentAtIso: new Date().toISOString(),
    };
    return {
      ok: false,
      sentCount: 0,
      expiredEndpoints: [],
      logEntry,
      reason: 'Notification permission is not granted for this account.',
    };
  }

  const activeSubs = userState.subscriptions.filter((s) => s.active && !s.expired);
  if (activeSubs.length === 0) {
    const today = getZonedClock(userState.settings.timezone).localDate;
    const logEntry: StoredNotificationLog = {
      id: `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: 'LIFETRACK Test Notification',
      body: 'No active push subscription found for this device.',
      category: 'Test',
      channel: 'test',
      status: 'failed',
      dedupKey: `test:${Date.now()}`,
      localDate: today,
      sentAtIso: new Date().toISOString(),
    };
    return {
      ok: false,
      sentCount: 0,
      expiredEndpoints: [],
      logEntry,
      reason: 'No active push subscription registered on this browser. Enable push notifications first.',
    };
  }

  const clock = getZonedClock(userState.settings.timezone);
  const snap = userState.summarySnapshot;
  const currency = snap?.currency || 'GH₵';
  const summaryLine = snap
    ? `Recorded balance: ${currency}${snap.balance.toFixed(2)} • Weekly savings: ${currency}${snap.weekSavings.toFixed(2)}/${currency}${snap.weeklySavingsTarget.toFixed(2)}.`
    : 'Background push delivery is active and working.';

  const res = await dispatchToUserSubscriptions(store, userState, {
    title: 'LIFETRACK Push Connected',
    body: summaryLine,
    category: 'Test',
    channel: 'test',
    dedupKey: `test:${clock.localDate}:${Date.now()}`,
    localDate: clock.localDate,
    url: '/?module=notifications',
  });

  return {
    ok: res.sentCount > 0,
    sentCount: res.sentCount,
    expiredEndpoints: res.expiredEndpoints,
    logEntry: res.logEntry,
    reason:
      res.sentCount === 0
        ? res.expiredEndpoints.length > 0
          ? 'Your browser push subscription expired. Please re-subscribe on this device.'
          : 'Push service rejected the notification.'
        : undefined,
  };
}

function buildMorningSummaryMessage(userState: StoredUserPushState): { title: string; body: string } {
  const snap = userState.summarySnapshot;
  const title = 'GOOD MORNING! ☀️';
  const checklist = [
    'Welcome to your new day.',
    '1. Record your breakfast.',
    '2. Drink enough water.',
    '3. Check your spending.',
    '4. Review your savings.',
    '5. Complete your daily goals.',
    'Have a productive day!',
  ].join('\n');

  if (!snap) {
    return { title, body: checklist };
  }

  const cur = snap.currency || 'GH₵';
  const limit = snap.weeklySpendingLimit ?? 120;
  const dailyLimit = snap.dailySpendingLimit ?? 30;
  const todayExp = snap.todayExpense ?? 0;
  const dailySegment =
    dailyLimit > 0 ? `Daily cap: ${cur}${todayExp.toFixed(2)}/${cur}${dailyLimit.toFixed(2)} • ` : '';
  const spendSegment =
    limit > 0
      ? `Spent: ${cur}${snap.weekExpense.toFixed(2)}/${cur}${limit.toFixed(2)} limit`
      : `Week spent: ${cur}${snap.weekExpense.toFixed(2)}`;
  const summaryFooter = `Balance: ${cur}${snap.balance.toFixed(2)} • ${dailySegment}${spendSegment} • Savings: ${cur}${snap.weekSavings.toFixed(2)}/${cur}${snap.weeklySavingsTarget.toFixed(2)}`;
  return {
    title,
    body: `${checklist}\n${summaryFooter}`,
  };
}

function pruneOldDedupKeys(store: PushStoreFile): void {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const [k, dateStr] of Object.entries(store.sentDedupKeys)) {
    const parsed = Date.parse(`${dateStr}T00:00:00Z`);
    if (Number.isFinite(parsed) && parsed < cutoff) {
      delete store.sentDedupKeys[k];
    }
  }
}

let schedulerRunning = false;

export async function runPushSchedulerTick(now = new Date()): Promise<{
  evaluatedUsers: number;
  dispatched: number;
}> {
  if (schedulerRunning) {
    return { evaluatedUsers: 0, dispatched: 0 };
  }
  schedulerRunning = true;
  let evaluatedUsers = 0;
  let dispatched = 0;

  try {
    const store = loadStore();
    pruneOldDedupKeys(store);

    for (const userState of Object.values(store.users)) {
      const settings = userState.settings;
      if (!settings || !settings.enabled || settings.permissionStatus !== 'granted') {
        continue;
      }

      const activeSubs = userState.subscriptions.filter((s) => s.active && !s.expired);
      if (activeSubs.length === 0) continue;

      evaluatedUsers += 1;
      const clock = getZonedClock(settings.timezone, now);
      const candidates: DispatchPayload[] = [];
      const snap = userState.summarySnapshot;
      const cur = snap?.currency || 'GH₵';

      if (settings.categories.morningSummary && settings.dailySummaryTime === clock.hhmm) {
        const msg = buildMorningSummaryMessage(userState);
        candidates.push({
          title: msg.title,
          body: msg.body,
          category: 'Morning Summary',
          channel: 'scheduled',
          dedupKey: `morningSummary:${clock.localDate}:${clock.hhmm}`,
          localDate: clock.localDate,
          url: '/?module=overview',
        });
      }

      if (settings.categories.meal) {
        if (settings.categoryTimes.mealBreakfast === clock.hhmm) {
          candidates.push({
            title: 'Breakfast Check-In',
            body: 'Record your morning meal and any food cost to keep your daily food log complete.',
            category: 'Meal',
            channel: 'scheduled',
            dedupKey: `mealBreakfast:${clock.localDate}:${clock.hhmm}`,
            localDate: clock.localDate,
            url: '/?module=food',
          });
        }
        if (settings.categoryTimes.mealLunch === clock.hhmm) {
          candidates.push({
            title: 'Lunch Check-In',
            body: 'Remember to log your lunch items, category, and spending in LIFETRACK.',
            category: 'Meal',
            channel: 'scheduled',
            dedupKey: `mealLunch:${clock.localDate}:${clock.hhmm}`,
            localDate: clock.localDate,
            url: '/?module=food',
          });
        }
        if (settings.categoryTimes.mealDinner === clock.hhmm) {
          candidates.push({
            title: 'Dinner Check-In',
            body: 'Wrap up today’s food history by logging dinner and evening drinks.',
            category: 'Meal',
            channel: 'scheduled',
            dedupKey: `mealDinner:${clock.localDate}:${clock.hhmm}`,
            localDate: clock.localDate,
            url: '/?module=food',
          });
        }
      }

      if (settings.categories.water) {
        if (settings.categoryTimes.waterMorning === clock.hhmm) {
          candidates.push({
            title: 'Morning Hydration Reminder',
            body:
              snap && snap.todayWaterMl > 0
                ? `You have logged ${snap.todayWaterMl} ml of water today. Drink another glass and update LIFETRACK.`
                : 'Stay hydrated — drink a glass of water and log your intake in Health & Activity.',
            category: 'Water',
            channel: 'scheduled',
            dedupKey: `waterMorning:${clock.localDate}:${clock.hhmm}`,
            localDate: clock.localDate,
            url: '/?module=health',
          });
        }
        if (settings.categoryTimes.waterAfternoon === clock.hhmm) {
          candidates.push({
            title: 'Afternoon Hydration Reminder',
            body:
              snap && snap.todayWaterMl > 0
                ? `Current hydration logged today: ${snap.todayWaterMl} ml. Keep pacing your water intake.`
                : 'Afternoon water check-in — log your hydration in Health & Activity.',
            category: 'Water',
            channel: 'scheduled',
            dedupKey: `waterAfternoon:${clock.localDate}:${clock.hhmm}`,
            localDate: clock.localDate,
            url: '/?module=health',
          });
        }
      }

      if (settings.categories.expense && settings.categoryTimes.expenseTime === clock.hhmm) {
        const limit = snap?.weeklySpendingLimit ?? 120;
        const dailyLimit = snap?.dailySpendingLimit ?? 30;
        const todayExp = snap?.todayExpense ?? 0;
        const dailyPart =
          snap && dailyLimit > 0
            ? todayExp > dailyLimit
              ? `Today: ${cur}${todayExp.toFixed(2)} (over ${cur}${dailyLimit.toFixed(2)} daily limit by ${cur}${(todayExp - dailyLimit).toFixed(2)}). `
              : `Today: ${cur}${todayExp.toFixed(2)} of ${cur}${dailyLimit.toFixed(2)} daily limit (${cur}${(dailyLimit - todayExp).toFixed(2)} left). `
            : '';
        const limitMsg =
          snap && limit > 0
            ? snap.weekExpense > limit
              ? `${dailyPart}Week: ${cur}${snap.weekExpense.toFixed(2)}, over your ${cur}${limit.toFixed(2)} weekly limit by ${cur}${(snap.weekExpense - limit).toFixed(2)}.`
              : `${dailyPart}Week: ${cur}${snap.weekExpense.toFixed(2)} of ${cur}${limit.toFixed(2)} weekly limit (${cur}${(limit - snap.weekExpense).toFixed(2)} remaining).`
            : snap
            ? `${dailyPart}Week's recorded expenses stand at ${cur}${snap.weekExpense.toFixed(2)}. Log any unrecorded spending from today.`
            : 'Take a moment to record any expenses from today in Finance.';
        candidates.push({
          title: 'Daily Expense Check-In',
          body: limitMsg,
          category: 'Expense',
          channel: 'scheduled',
          dedupKey: `expense:${clock.localDate}:${clock.hhmm}`,
          localDate: clock.localDate,
          url: '/?module=finance',
        });
      }

      if (settings.categories.savings && settings.categoryTimes.savingsTime === clock.hhmm) {
        candidates.push({
          title: 'Weekly Savings Reminder',
          body: snap
            ? `Weekly savings recorded: ${cur}${snap.weekSavings.toFixed(2)} of your ${cur}${snap.weeklySavingsTarget.toFixed(2)} target.`
            : 'Check your weekly savings progress and log any savings transfer.',
          category: 'Savings',
          channel: 'scheduled',
          dedupKey: `savings:${clock.localDate}:${clock.hhmm}`,
          localDate: clock.localDate,
          url: '/?module=finance',
        });
      }

      if (settings.categories.goal && settings.categoryTimes.goalTime === clock.hhmm) {
        candidates.push({
          title: 'Daily Goal Check-In',
          body:
            snap && snap.activeGoalsCount > 0
              ? `You have ${snap.activeGoalsCount} active goal${snap.activeGoalsCount === 1 ? '' : 's'}${snap.activeGoalsTopTitle ? ` (including "${snap.activeGoalsTopTitle}")` : ''}. Update your progress today.`
              : 'Review your daily, weekly, and monthly goals in LIFETRACK.',
          category: 'Goal',
          channel: 'scheduled',
          dedupKey: `goal:${clock.localDate}:${clock.hhmm}`,
          localDate: clock.localDate,
          url: '/?module=goals',
        });
      }

      for (const rem of userState.customReminders) {
        if (!rem.active || rem.time !== clock.hhmm) continue;
        if (rem.daysOfWeek.length > 0 && !rem.daysOfWeek.includes(clock.weekday)) continue;
        candidates.push({
          title: rem.title,
          body: rem.message,
          category: rem.category || 'Custom',
          channel: 'custom',
          dedupKey: `custom:${rem.id}:${clock.localDate}:${clock.hhmm}`,
          localDate: clock.localDate,
          url: '/?module=notifications',
        });
      }

      for (const item of candidates) {
        const globalDedupId = `${userState.uid}:${item.dedupKey}`;
        if (store.sentDedupKeys[globalDedupId]) {
          continue; // Strict duplicate prevention
        }
        store.sentDedupKeys[globalDedupId] = clock.localDate;
        saveStore(store);

        const res = await dispatchToUserSubscriptions(store, userState, item);
        if (res.sentCount > 0) {
          dispatched += 1;
        }
      }
    }
  } finally {
    schedulerRunning = false;
  }

  return { evaluatedUsers, dispatched };
}

let intervalHandle: ReturnType<typeof setInterval> | null = null;

export function startPushSchedulerLoop(): void {
  getVapidConfig();
  if (intervalHandle) return;
  // Run every 30 seconds on the server so HH:MM matches reliably without relying on browser timers
  intervalHandle = setInterval(() => {
    runPushSchedulerTick().catch((err) => {
      console.error('Push scheduler tick failed:', err);
    });
  }, 30_000);
}
