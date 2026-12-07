import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, Shield, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  DEFAULT_FINANCIAL_CONFIG,
  DEFAULT_PRIVACY_SETTINGS,
  PaymentDay,
  PrivacySettings,
} from '../types/lifetrack';
import { createInitialUserProfile } from '../services/lifetrackService';

const PAYMENT_DAYS: PaymentDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const OnboardingWizard: React.FC = () => {
  const { user, setProfileLocal } = useAuth();
  const { preference } = useTheme();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [currency, setCurrency] = useState(DEFAULT_FINANCIAL_CONFIG.currency);
  const [weeklyIncome, setWeeklyIncome] = useState(String(DEFAULT_FINANCIAL_CONFIG.weeklyIncome));
  const [paymentDay, setPaymentDay] = useState<PaymentDay>(DEFAULT_FINANCIAL_CONFIG.paymentDay);
  const [weeklySavingsTarget, setWeeklySavingsTarget] = useState(
    String(DEFAULT_FINANCIAL_CONFIG.weeklySavingsTarget)
  );
  const [weeklySpendingLimit, setWeeklySpendingLimit] = useState(
    String(DEFAULT_FINANCIAL_CONFIG.weeklySpendingLimit)
  );
  const [dailySpendingLimit, setDailySpendingLimit] = useState(
    String(DEFAULT_FINANCIAL_CONFIG.dailySpendingLimit)
  );
  const [startingLocation, setStartingLocation] = useState(
    DEFAULT_FINANCIAL_CONFIG.startingLocation
  );
  const [startingBalance, setStartingBalance] = useState('0');

  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY_SETTINGS);
  const [createDefaultRecurring, setCreateDefaultRecurring] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const toggleAiModule = (mod: string) => {
    setPrivacy((prev) => {
      const exists = prev.aiAllowedModules.includes(mod);
      return {
        ...prev,
        aiAllowedModules: exists
          ? prev.aiAllowedModules.filter((m) => m !== mod)
          : [...prev.aiAllowedModules, mod],
      };
    });
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await createInitialUserProfile({
        uid: user.uid,
        email: user.email || '',
        displayName: displayName.trim() || user.displayName || 'LIFETRACK User',
        financialConfig: {
          currency: currency.trim() || 'GH₵',
          weeklyIncome: Number(weeklyIncome) || 0,
          paymentDay,
          weeklySavingsTarget: Number(weeklySavingsTarget) || 0,
          weeklySpendingLimit:
            weeklySpendingLimit.trim() === ''
              ? DEFAULT_FINANCIAL_CONFIG.weeklySpendingLimit
              : Number(weeklySpendingLimit) || 0,
          dailySpendingLimit:
            dailySpendingLimit.trim() === ''
              ? DEFAULT_FINANCIAL_CONFIG.dailySpendingLimit
              : Number(dailySpendingLimit) || 0,
          startingLocation: startingLocation.trim() || 'Ghana',
          startingBalance: Number(startingBalance) || 0,
        },
        privacySettings: privacy,
        themePreference: preference,
        createDefaultRecurring,
      });
      setProfileLocal(profile);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save setup. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              Step {step} of 3 · LIFETRACK Setup
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold mt-1">
              {step === 1 && 'Financial & Profile Defaults'}
              {step === 2 && 'Data Collection & Privacy Controls'}
              {step === 3 && 'Recurring Schedules & Confirmation'}
            </h1>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((s) => (
              <span
                key={s}
                className={`h-2 rounded-full transition-all ${
                  s === step
                    ? 'w-8 bg-teal-600'
                    : s < step
                    ? 'w-3 bg-teal-500/60'
                    : 'w-3 bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        <form onSubmit={handleFinish} className="space-y-6">
          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Currency Symbol
                </label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Starting Location
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={startingLocation}
                  onChange={(e) => setStartingLocation(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Weekly Income ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={weeklyIncome}
                  onChange={(e) => setWeeklyIncome(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Payment Day
                </label>
                <select
                  value={paymentDay}
                  onChange={(e) => setPaymentDay(e.target.value as PaymentDay)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {PAYMENT_DAYS.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Weekly Savings Target ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={weeklySavingsTarget}
                  onChange={(e) => setWeeklySavingsTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Weekly Spending Limit ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={weeklySpendingLimit}
                  onChange={(e) => setWeeklySpendingLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Weekly expense cap & alert threshold (0 to disable).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Daily Expense Limit ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={dailySpendingLimit}
                  onChange={(e) => setDailySpendingLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Daily expense cap & alert threshold (0 to disable).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Starting Account Balance ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={startingBalance}
                  onChange={(e) => setStartingBalance(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <p className="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400">
                All financial settings can be edited later in Settings.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300">
                <Lock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                <span>
                  You decide which modules LIFETRACK enables and whether GPS location or AI data
                  analysis is allowed. Nothing is collected without your consent.
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {(
                  [
                    ['trackFinance', 'Finance Tracker', 'Record income, expenses, savings goals, and instalments'],
                    ['trackFood', 'Food Tracker', 'Log meals, drinks, food spending, and meal photos'],
                    ['trackHealth', 'Health & Activity', 'Track water, sleep, exercise, habits, and medicine'],
                    ['trackInventory', 'Personal Inventory', 'Track possessions, warranties, and maintenance'],
                    ['trackJournal', 'Daily Journal', 'Record daily activities, places visited, and notes'],
                    [
                      'locationTrackingEnabled',
                      'Opt-In GPS Location Capture',
                      'Only captures browser GPS coordinates when you explicitly click Capture Location',
                    ],
                    [
                      'aiAssistantEnabled',
                      'AI Personal Assistant',
                      'Allows Gemini analysis on modules you select below',
                    ],
                  ] as const
                ).map(([key, label, desc]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div>
                      <div className="text-sm font-medium">{label}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacy[key]}
                      onChange={(e) =>
                        setPrivacy((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="w-5 h-5 accent-teal-600 rounded cursor-pointer shrink-0"
                    />
                  </label>
                ))}
              </div>

              {privacy.aiAssistantEnabled && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Modules AI Assistant is allowed to analyze:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {['finance', 'food', 'health', 'inventory', 'journal', 'goals'].map((mod) => {
                      const active = privacy.aiAllowedModules.includes(mod);
                      return (
                        <button
                          key={mod}
                          type="button"
                          onClick={() => toggleAiModule(mod)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors ${
                            active
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {mod}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wallet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>Configured Financial Baseline</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Weekly Income</span>
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {currency}
                      {Number(weeklyIncome || 0).toFixed(2)} ({paymentDay})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Savings Target</span>
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {currency}
                      {Number(weeklySavingsTarget || 0).toFixed(2)} / wk
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Daily Expense Limit</span>
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {Number(dailySpendingLimit || 0) === 0
                        ? 'Disabled'
                        : `${currency}${Number(dailySpendingLimit || 0).toFixed(2)} / day`}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Weekly Spend Limit</span>
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {Number(weeklySpendingLimit || 0) === 0
                        ? 'Disabled'
                        : `${currency}${Number(weeklySpendingLimit || 0).toFixed(2)} / wk`}
                    </span>
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <input
                  type="checkbox"
                  checked={createDefaultRecurring}
                  onChange={(e) => setCreateDefaultRecurring(e.target.checked)}
                  className="w-5 h-5 accent-teal-600 mt-0.5 shrink-0"
                />
                <div className="space-y-1">
                  <span className="text-sm font-medium block">
                    Add my Weekly Income ({currency}{weeklyIncome}/{paymentDay}) to Recurring Items
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    Creates reusable one-click payment schedules without fabricating any past
                    transactions. Your transaction ledger starts empty until you record entries.
                  </span>
                </div>
              </label>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Shield className="w-4 h-4 text-teal-600 shrink-0" />
                <span>
                  GPS location capture is currently{' '}
                  <strong>{privacy.locationTrackingEnabled ? 'Enabled (manual trigger)' : 'Disabled'}</strong>.
                </span>
              </div>
            </div>
          )}

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <span />
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="min-h-[44px] px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                Continue
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-6 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Saving Profile...' : 'Launch LIFETRACK'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
