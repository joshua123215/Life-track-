import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Send,
  Plus,
  Trash2,
  RefreshCw,
  Download,
  Globe,
  Smartphone,
} from 'lucide-react';
import {
  CustomReminderRecord,
  getBrowserTimezone,
  NotificationCategoryKey,
  NotificationHistoryRecord,
  NotificationPermissionState,
  NotificationSettingsRecord,
  PushSubscriptionRecord,
  UserProfile,
} from '../types/lifetrack';
import {
  createCustomReminder,
  deleteCustomReminder,
  deleteNotificationHistoryEntry,
  toggleCustomReminder,
} from '../services/lifetrackService';
import { exportRowsToCsv } from '../lib/validation';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface NotificationsModuleProps {
  profile: UserProfile;
  settings: NotificationSettingsRecord;
  subscriptions: PushSubscriptionRecord[];
  customReminders: CustomReminderRecord[];
  history: NotificationHistoryRecord[];
  browserPermission: NotificationPermissionState;
  pushSupported: boolean;
  pushSupportReason?: string;
  onSaveSettings: (next: NotificationSettingsRecord) => Promise<void>;
  onEnablePush: () => Promise<void>;
  onDisablePush: () => Promise<void>;
  onSendTest: () => Promise<{ ok: boolean; message: string }>;
  onSyncServerHistory: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

const COMMON_TIMEZONES = [
  'Africa/Accra',
  'Africa/Lagos',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Dubai',
  'Asia/Singapore',
  'UTC',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const CATEGORY_METADATA: {
  key: NotificationCategoryKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'morningSummary',
    label: 'Morning Greeting & Daily Summary',
    description: 'Personalized morning greeting with recorded balance, weekly savings progress, and active goals.',
  },
  {
    key: 'meal',
    label: 'Meal Reminders',
    description: 'Breakfast, lunch, and dinner check-ins to keep your food log and spending accurate.',
  },
  {
    key: 'water',
    label: 'Water & Hydration Reminders',
    description: 'Morning and afternoon hydration alerts referencing your logged water intake.',
  },
  {
    key: 'expense',
    label: 'Daily Expense Check-In',
    description: 'Evening prompt to record daily spending and review your weekly expense total.',
  },
  {
    key: 'savings',
    label: 'Weekly Savings Reminder',
    description: 'Progress reminder comparing your recorded savings against your weekly savings target.',
  },
  {
    key: 'goal',
    label: 'Goal Progress Reminders',
    description: 'Daily check-in on your active daily, weekly, and monthly goals.',
  },
];

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({
  profile,
  settings,
  subscriptions,
  customReminders,
  history,
  browserPermission,
  pushSupported,
  pushSupportReason,
  onSaveSettings,
  onEnablePush,
  onDisablePush,
  onSendTest,
  onSyncServerHistory,
  onRefreshAll,
}) => {
  const [draft, setDraft] = useState<NotificationSettingsRecord>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Sync draft when external settings change meaningfully
  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  // Custom Reminder Form State
  const [remTitle, setRemTitle] = useState('');
  const [remMessage, setRemMessage] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remCategory, setRemCategory] = useState('Custom');
  const [remDays, setRemDays] = useState<string[]>([]);
  const [creatingRem, setCreatingRem] = useState(false);

  // History Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed' | 'expired'>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | 'scheduled' | 'custom' | 'test'>('all');

  const timezoneOptions = useMemo(() => {
    const detected = getBrowserTimezone();
    const set = new Set<string>([detected, draft.timezone, ...COMMON_TIMEZONES].filter(Boolean));
    return Array.from(set);
  }, [draft.timezone]);

  const activeSubsCount = subscriptions.filter((s) => s.active && !s.expired).length;
  const expiredSubsCount = subscriptions.filter((s) => s.expired).length;

  const filteredHistory = useMemo(() => {
    return history
      .filter((h) => (statusFilter === 'all' ? true : h.status === statusFilter))
      .filter((h) => (channelFilter === 'all' ? true : h.channel === channelFilter))
      .sort((a, b) => (a.sentAtIso < b.sentAtIso ? 1 : -1));
  }, [history, statusFilter, channelFilter]);

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      await onSaveSettings(draft);
      setFeedback({ kind: 'success', text: 'Notification schedule and timezone saved.' });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save schedule.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleEnable = async () => {
    setSubscribing(true);
    setFeedback(null);
    try {
      await onEnablePush();
      setFeedback({
        kind: 'success',
        text: 'Push notifications enabled for this device. Scheduled reminders are synced.',
      });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not enable push notifications.',
      });
    } finally {
      setSubscribing(false);
    }
  };

  const handleDisable = async () => {
    setSubscribing(true);
    setFeedback(null);
    try {
      await onDisablePush();
      setFeedback({
        kind: 'success',
        text: 'Push notifications paused on this device.',
      });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not pause notifications.',
      });
    } finally {
      setSubscribing(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await onSendTest();
      setFeedback({
        kind: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to send test notification.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCreateCustomReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remMessage.trim()) return;
    setCreatingRem(true);
    setFeedback(null);
    try {
      await createCustomReminder(profile.uid, {
        title: remTitle.trim(),
        message: remMessage.trim(),
        time: remTime,
        daysOfWeek: remDays,
        category: remCategory,
        active: true,
      });
      setRemTitle('');
      setRemMessage('');
      setRemDays([]);
      await onRefreshAll();
      setFeedback({ kind: 'success', text: 'Custom reminder added and synced to scheduler.' });
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to create custom reminder.',
      });
    } finally {
      setCreatingRem(false);
    }
  };

  const toggleDay = (day: string) => {
    setRemDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const handleSyncHistory = async () => {
    setSyncingHistory(true);
    try {
      await onSyncServerHistory();
    } finally {
      setSyncingHistory(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Notifications & PWA
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Schedule background Web Push reminders in your local timezone, customize daily categories, and inspect delivery history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton />
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border text-sm flex items-center gap-2.5 ${
            feedback.kind === 'success'
              ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-900 text-teal-800 dark:text-teal-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Device Permission & Push Connection Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <h2 className="font-display text-base font-semibold">
                Device Push Connection
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Background notifications are dispatched server-side via VAPID Web Push even when LIFETRACK is closed (subject to browser and OS power settings).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {pushSupported && browserPermission !== 'denied' && (
              <>
                {!settings.enabled || activeSubsCount === 0 || expiredSubsCount > 0 ? (
                  <button
                    type="button"
                    disabled={subscribing}
                    onClick={handleEnable}
                    className="min-h-[42px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Bell className="w-4 h-4" />
                    {subscribing
                      ? 'Connecting...'
                      : expiredSubsCount > 0
                      ? 'Re-subscribe Device'
                      : 'Enable Push Notifications'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={subscribing}
                    onClick={handleDisable}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <BellOff className="w-4 h-4" />
                    {subscribing ? 'Pausing...' : 'Pause Notifications'}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              disabled={testing || browserPermission !== 'granted' || activeSubsCount === 0}
              onClick={handleTest}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              {testing ? 'Sending...' : 'Send Test Notification'}
            </button>
          </div>
        </div>

        {/* Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Browser Permission</div>
            <div className="mt-1 text-sm font-semibold capitalize">
              {!pushSupported
                ? 'Unsupported'
                : browserPermission === 'granted'
                ? 'Granted'
                : browserPermission === 'denied'
                ? 'Blocked in browser'
                : 'Not yet requested'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Subscriptions</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">
              {activeSubsCount} device{activeSubsCount === 1 ? '' : 's'}
              {expiredSubsCount > 0 ? ` (${expiredSubsCount} expired)` : ''}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Default Morning Brief</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">
              {draft.dailySummaryTime} ({draft.timezone})
            </div>
          </div>
        </div>

        {/* Denied Permission Recovery Help */}
        {browserPermission === 'denied' && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
            <p className="font-semibold">Notifications are currently blocked by your browser</p>
            <p>
              To allow daily summaries: click the lock or site-settings icon in your browser address bar, set <strong>Notifications</strong> to <strong>Allow</strong>, then reload this page. No notifications are ever sent without permission.
            </p>
          </div>
        )}

        {!pushSupported && pushSupportReason && (
          <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300">
            {pushSupportReason}
          </div>
        )}
      </section>

      {/* Schedule, Timezone & Category Controls */}
      <form
        onSubmit={handleSaveSchedule}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">
              Daily Schedule & Notification Categories
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Morning summary defaults to 07:00 in your local timezone. Enable or pause any reminder type below.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              className="w-4 h-4 accent-teal-600 rounded"
            />
            <span>Scheduled notifications active</span>
          </label>
        </div>

        {/* Timezone & 7:00 AM Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              Local Timezone
            </label>
            <div className="flex gap-2">
              <select
                value={draft.timezone}
                onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, timezone: getBrowserTimezone() })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Detect
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Daily Morning Greeting & Summary Time
            </label>
            <input
              type="time"
              value={draft.dailySummaryTime}
              onChange={(e) => setDraft({ ...draft, dailySummaryTime: e.target.value || '07:00' })}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
            />
          </div>
        </div>

        {/* Category Toggles + Custom Times */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
          {CATEGORY_METADATA.map((cat) => {
            const enabled = draft.categories[cat.key];
            return (
              <div key={cat.key} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {cat.label}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {cat.description}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          categories: { ...draft.categories, [cat.key]: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-teal-600 rounded"
                    />
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {enabled ? 'On' : 'Off'}
                    </span>
                  </label>
                </div>

                {enabled && cat.key === 'meal' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Breakfast
                      </label>
                      <input
                        type="time"
                        value={draft.categoryTimes.mealBreakfast}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryTimes: { ...draft.categoryTimes, mealBreakfast: e.target.value },
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Lunch
                      </label>
                      <input
                        type="time"
                        value={draft.categoryTimes.mealLunch}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryTimes: { ...draft.categoryTimes, mealLunch: e.target.value },
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Dinner
                      </label>
                      <input
                        type="time"
                        value={draft.categoryTimes.mealDinner}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryTimes: { ...draft.categoryTimes, mealDinner: e.target.value },
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {enabled && cat.key === 'water' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Morning Hydration
                      </label>
                      <input
                        type="time"
                        value={draft.categoryTimes.waterMorning}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryTimes: { ...draft.categoryTimes, waterMorning: e.target.value },
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Afternoon Hydration
                      </label>
                      <input
                        type="time"
                        value={draft.categoryTimes.waterAfternoon}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryTimes: { ...draft.categoryTimes, waterAfternoon: e.target.value },
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {enabled && cat.key === 'expense' && (
                  <div className="max-w-xs pt-1">
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Daily Expense Reminder Time
                    </label>
                    <input
                      type="time"
                      value={draft.categoryTimes.expenseTime}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          categoryTimes: { ...draft.categoryTimes, expenseTime: e.target.value },
                        })
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </div>
                )}

                {enabled && cat.key === 'savings' && (
                  <div className="max-w-xs pt-1">
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Savings Reminder Time
                    </label>
                    <input
                      type="time"
                      value={draft.categoryTimes.savingsTime}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          categoryTimes: { ...draft.categoryTimes, savingsTime: e.target.value },
                        })
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </div>
                )}

                {enabled && cat.key === 'goal' && (
                  <div className="max-w-xs pt-1">
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Goal Check-In Time
                    </label>
                    <input
                      type="time"
                      value={draft.categoryTimes.goalTime}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          categoryTimes: { ...draft.categoryTimes, goalTime: e.target.value },
                        })
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[42px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium disabled:opacity-50"
          >
            {savingSettings ? 'Saving schedule...' : 'Save Notification Schedule'}
          </button>
        </div>
      </form>

      {/* Custom Reminders Section */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold">Custom Push Reminders</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Create personal reminders for {profile.paymentDay} paydays, savings transfers, medicine, exercise, or study blocks.
          </p>
        </div>

        <form onSubmit={handleCreateCustomReminder} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            maxLength={120}
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Reminder title (e.g. Evening Water Check)"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <input
            type="text"
            required
            maxLength={240}
            value={remMessage}
            onChange={(e) => setRemMessage(e.target.value)}
            placeholder="Message (e.g. Drink water and log today's expenses)"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="time"
              required
              value={remTime}
              onChange={(e) => setRemTime(e.target.value)}
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
            />
            <select
              value={remCategory}
              onChange={(e) => setRemCategory(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value="Custom">Custom</option>
              <option value="Finance">Finance</option>
              <option value="Health">Health</option>
              <option value="Food">Food</option>
              <option value="Goals">Goals</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creatingRem}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {creatingRem ? 'Adding...' : 'Add Reminder'}
          </button>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Days (leave unselected for daily):</span>
            {WEEKDAYS.map((day) => {
              const selected = remDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-teal-600 border-teal-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </form>

        {customReminders.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            No custom reminders created yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {customReminders.map((rem) => (
              <div key={rem.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-300 tabular-nums">
                      {rem.time}
                    </span>
                    <span className="text-sm font-semibold truncate">{rem.title}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      • {rem.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{rem.message}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {rem.daysOfWeek.length > 0 ? rem.daysOfWeek.join(', ') : 'Every day'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleCustomReminder(profile.uid, rem.id, !rem.active);
                      await onRefreshAll();
                    }}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium ${
                      rem.active
                        ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {rem.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${rem.title}`}
                    onClick={async () => {
                      await deleteCustomReminder(profile.uid, rem.id);
                      await onRefreshAll();
                    }}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Notification History Section */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Notification History</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Audit log of scheduled summaries, custom reminders, and test notifications with deduplication keys.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingHistory}
              onClick={handleSyncHistory}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingHistory ? 'animate-spin' : ''}`} />
              Sync Server Logs
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'lifetrack-notification-history.csv',
                  ['Sent At', 'Local Date', 'Channel', 'Category', 'Status', 'Title', 'Body', 'Dedup Key'],
                  filteredHistory.map((h) => [
                    h.sentAtIso,
                    h.localDate,
                    h.channel,
                    h.category,
                    h.status,
                    h.title,
                    h.body,
                    h.dedupKey,
                  ])
                )
              }
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter by status"
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
            <option value="expired">Expired</option>
          </select>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as typeof channelFilter)}
            aria-label="Filter by channel"
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
          >
            <option value="all">All channels</option>
            <option value="scheduled">Scheduled</option>
            <option value="custom">Custom</option>
            <option value="test">Test</option>
          </select>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
            No notification deliveries recorded yet. Enable push notifications and click &ldquo;Send Test Notification&rdquo; to verify delivery.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {filteredHistory.map((item) => (
              <div key={item.id} className="p-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold uppercase tracking-wide ${
                        item.status === 'sent'
                          ? 'text-teal-700 dark:text-teal-300'
                          : item.status === 'expired'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {item.status}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">{item.category}</span>
                    <span className="text-slate-400">•</span>
                    <span className="capitalize text-slate-500 dark:text-slate-400">{item.channel}</span>
                    <span className="text-slate-400">•</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(item.sentAtIso).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{item.body}</p>
                </div>
                <button
                  type="button"
                  aria-label="Delete log entry"
                  onClick={async () => {
                    await deleteNotificationHistoryEntry(profile.uid, item.id);
                    await onRefreshAll();
                  }}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
