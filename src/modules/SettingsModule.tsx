import React, { useState } from 'react';
import { AlertTriangle, Bell, Download, Save, Shield, Sun, Trash2 } from 'lucide-react';
import {
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  PaymentDay,
  PrivacySettings,
  ThemePreference,
  TransactionRecord,
  UserProfile,
} from '../types/lifetrack';
import {
  deleteAllUserData,
  updateUserFinancialSettings,
  updateUserPrivacySettings,
  updateUserThemePreference,
} from '../services/lifetrackService';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { exportRowsToCsv, getTodayIso } from '../lib/validation';
import { unsubscribeBrowserPush } from '../lib/webPush';

const PAYMENT_DAYS: PaymentDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

interface SettingsProps {
  profile: UserProfile;
  onProfileChange: (next: UserProfile) => void;
  transactions: TransactionRecord[];
  foodLogs: FoodLogRecord[];
  healthLogs: HealthLogRecord[];
  inventoryItems: InventoryItemRecord[];
  journalEntries: JournalEntryRecord[];
  goals: GoalRecord[];
}

export const SettingsModule: React.FC<SettingsProps> = ({
  profile,
  onProfileChange,
  transactions,
  foodLogs,
  healthLogs,
  inventoryItems,
  journalEntries,
  goals,
}) => {
  const { getIdToken, deleteAccount } = useAuth();
  const { preference, setThemePreference } = useTheme();
  const today = getTodayIso();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [currency, setCurrency] = useState(profile.currency);
  const [weeklyIncome, setWeeklyIncome] = useState(String(profile.weeklyIncome));
  const [paymentDay, setPaymentDay] = useState<PaymentDay>(profile.paymentDay);
  const [weeklySavingsTarget, setWeeklySavingsTarget] = useState(String(profile.weeklySavingsTarget));
  const [weeklySpendingLimit, setWeeklySpendingLimit] = useState(
    String(profile.weeklySpendingLimit ?? 120)
  );
  const [dailySpendingLimit, setDailySpendingLimit] = useState(
    String(profile.dailySpendingLimit ?? 30)
  );
  const [startingLocation, setStartingLocation] = useState(profile.startingLocation);
  const [startingBalance, setStartingBalance] = useState(String(profile.startingBalance));

  const [privacy, setPrivacy] = useState<PrivacySettings>(profile.privacySettings);
  const [busy, setBusy] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const handleSaveFinancial = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const updates = {
        displayName,
        currency: currency.trim() || 'GH₵',
        weeklyIncome: Number(weeklyIncome) || 0,
        paymentDay,
        weeklySavingsTarget: Number(weeklySavingsTarget) || 0,
        weeklySpendingLimit:
          weeklySpendingLimit.trim() === '' ? 120 : Math.max(0, Number(weeklySpendingLimit) || 0),
        dailySpendingLimit:
          dailySpendingLimit.trim() === '' ? 30 : Math.max(0, Number(dailySpendingLimit) || 0),
        startingLocation: startingLocation.trim() || 'Ghana',
        startingBalance: Number(startingBalance) || 0,
      };
      await updateUserFinancialSettings(profile.uid, updates);
      onProfileChange({ ...profile, ...updates });
      setFeedback({ kind: 'ok', text: 'Financial and profile settings saved.' });
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrivacy = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await updateUserPrivacySettings(profile.uid, privacy);
      onProfileChange({ ...profile, privacySettings: privacy });
      setFeedback({ kind: 'ok', text: 'Privacy and data controls updated.' });
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save privacy settings.' });
    } finally {
      setBusy(false);
    }
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setThemePreference(next);
    await updateUserThemePreference(profile.uid, next);
    onProfileChange({ ...profile, themePreference: next });
  };

  const handleExportAll = () => {
    exportRowsToCsv(
      `lifetrack-all-records-${today}.csv`,
      ['Module', 'Date', 'Title / Description', 'Category', 'Amount / Value', 'Notes'],
      [
        ...transactions.map((t) => ['Finance', t.date, t.description, t.category, `${t.type} ${profile.currency}${t.amount}`, t.paymentMethod]),
        ...foodLogs.map((f) => ['Food', f.date, f.items, f.mealType, `${profile.currency}${f.cost}`, f.notes || '']),
        ...healthLogs.map((h) => ['Health', h.date, `Water ${h.waterMl}ml / Sleep ${h.sleepHours}h`, h.sleepQuality, `${h.steps} steps`, h.notes || '']),
        ...inventoryItems.map((i) => ['Inventory', i.purchaseDate, i.name, i.category, `${profile.currency}${i.purchasePrice}`, i.warrantyExpiry || '']),
        ...journalEntries.map((j) => ['Journal', j.date, j.title, j.mood, j.placeName || '', j.notes]),
        ...goals.map((g) => ['Goal', g.dueDate, g.title, g.timeframe, `${g.currentValue}/${g.targetValue} ${g.unit}`, g.status]),
      ]
    );
  };

  const toggleAiMod = (mod: string) => {
    setPrivacy((prev) => ({
      ...prev,
      aiAllowedModules: prev.aiAllowedModules.includes(mod)
        ? prev.aiAllowedModules.filter((m) => m !== mod)
        : [...prev.aiAllowedModules, mod],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Settings & Privacy</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Edit financial parameters, data collection permissions, theme, and exports
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportAll}
          className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Full Archive CSV
        </button>
      </div>

      {feedback && (
        <div
          className={`text-sm px-4 py-2.5 rounded-lg border ${
            feedback.kind === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Financial Settings */}
        <form
          onSubmit={handleSaveFinancial}
          className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Profile & Financial Configuration</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Currency
              </label>
              <input
                type="text"
                required
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Starting Location
              </label>
              <input
                type="text"
                required
                value={startingLocation}
                onChange={(e) => setStartingLocation(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Weekly Income ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={weeklyIncome}
                onChange={(e) => setWeeklyIncome(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Day
              </label>
              <select
                value={paymentDay}
                onChange={(e) => setPaymentDay(e.target.value as PaymentDay)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {PAYMENT_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Weekly Savings Target ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={weeklySavingsTarget}
                onChange={(e) => setWeeklySavingsTarget(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Weekly Spending Limit ({currency}/wk)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={weeklySpendingLimit}
                onChange={(e) => setWeeklySpendingLimit(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
              <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                {Number(weeklySpendingLimit) === 0
                  ? 'Weekly spending cap disabled.'
                  : 'Warns before logging expenses beyond this weekly cap.'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Daily Expense Limit ({currency}/day)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={dailySpendingLimit}
                onChange={(e) => setDailySpendingLimit(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
              <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                {Number(dailySpendingLimit) === 0
                  ? 'Daily expense cap disabled.'
                  : 'Warns before logging expenses beyond this daily cap.'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Starting Balance ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Save Financial Settings
          </button>
        </form>

        {/* Privacy + Theme + Notifications */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sun className="w-4 h-4 text-teal-600" />
              <h2 className="font-display text-base font-semibold">Appearance & Notifications</h2>
            </div>
            <div className="flex items-center gap-2">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleThemeChange(t)}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-medium capitalize border ${
                    preference === t
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                onClick={async () => {
                  if ('Notification' in window) {
                    const res = await Notification.requestPermission();
                    setFeedback({
                      kind: res === 'granted' ? 'ok' : 'error',
                      text:
                        res === 'granted'
                          ? 'Browser notifications enabled for reminders.'
                          : 'Notification permission was not granted.',
                    });
                  }
                }}
                className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 ml-auto"
              >
                <Bell className="w-3.5 h-3.5" />
                Enable Browser Alerts
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-teal-600" />
              <h2 className="font-display text-base font-semibold">Privacy & Data Collection Controls</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  ['trackFinance', 'Finance Module'],
                  ['trackFood', 'Food Module'],
                  ['trackHealth', 'Health Module'],
                  ['trackInventory', 'Inventory Module'],
                  ['trackJournal', 'Journal Module'],
                  ['locationTrackingEnabled', 'Manual GPS Location Capture (Opt-in)'],
                  ['aiAssistantEnabled', 'AI Personal Assistant Access'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <span className="text-sm">{label}</span>
                  <input
                    type="checkbox"
                    checked={privacy[key]}
                    onChange={(e) =>
                      setPrivacy((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="w-5 h-5 accent-teal-600"
                  />
                </label>
              ))}
            </div>

            {privacy.aiAssistantEnabled && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                  Modules accessible to AI Assistant:
                </span>
                <div className="flex flex-wrap gap-2">
                  {['finance', 'food', 'health', 'inventory', 'journal', 'goals'].map((mod) => (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => toggleAiMod(mod)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                        privacy.aiAllowedModules.includes(mod)
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mod}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleSavePrivacy}
              className="min-h-[44px] px-5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium"
            >
              Save Privacy Preferences
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-base font-semibold">Danger Zone — Delete Account</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Permanently delete your LIFETRACK account, all financial records, meal logs, health entries, inventory,
              journal notes, goals, and push notification subscriptions. Export your CSV archive above first if you
              want a backup.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Type <span className="font-mono font-semibold">DELETE</span> to confirm permanent removal
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <button
              type="button"
              disabled={deletingAccount || deleteConfirmText.trim() !== 'DELETE'}
              onClick={async () => {
                setDeletingAccount(true);
                setFeedback(null);
                try {
                  await unsubscribeBrowserPush().catch(() => null);
                  const idToken = await getIdToken();
                  const purgeRes = await fetch('/api/push/delete-account', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${idToken}` },
                  });
                  if (!purgeRes.ok) {
                    const errBody = await purgeRes.json().catch(() => ({}));
                    throw new Error(errBody.error || 'Could not purge notification records.');
                  }
                  await deleteAllUserData(profile.uid);
                  await deleteAccount();
                } catch (err: unknown) {
                  setFeedback({
                    kind: 'error',
                    text: err instanceof Error ? err.message : 'Unable to delete account right now.',
                  });
                  setDeletingAccount(false);
                }
              }}
              className="min-h-[44px] px-5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              {deletingAccount ? 'Deleting Account & Records...' : 'Delete My Account Permanently'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
