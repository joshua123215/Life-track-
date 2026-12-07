import React, { useState } from 'react';
import { Bell, AlertTriangle, X, ArrowRight } from 'lucide-react';
import { NotificationPermissionState, NotificationSettingsRecord } from '../types/lifetrack';

interface NotificationOnboardingBannerProps {
  settings: NotificationSettingsRecord;
  browserPermission: NotificationPermissionState;
  pushSupported: boolean;
  hasExpiredSubscription: boolean;
  onEnablePush: () => Promise<void>;
  onDismissOnboarding: () => Promise<void>;
  onOpenNotifications: () => void;
}

export const NotificationOnboardingBanner: React.FC<NotificationOnboardingBannerProps> = ({
  settings,
  browserPermission,
  pushSupported,
  hasExpiredSubscription,
  onEnablePush,
  onDismissOnboarding,
  onOpenNotifications,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showOnboarding =
    pushSupported &&
    browserPermission === 'default' &&
    !settings.onboardingDismissed &&
    !settings.enabled;

  const showExpiredAlert = pushSupported && browserPermission === 'granted' && hasExpiredSubscription;

  if (!showOnboarding && !showExpiredAlert) return null;

  const handleEnable = async () => {
    setBusy(true);
    setError(null);
    try {
      await onEnablePush();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not enable push notifications.');
    } finally {
      setBusy(false);
    }
  };

  if (showExpiredAlert) {
    return (
      <div className="mb-5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Push subscription expired on a previous session
            </p>
            <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
              Re-subscribe this device so scheduled 7:00 AM summaries and reminders continue delivering in the background.
            </p>
            {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleEnable}
            className="min-h-[40px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-50"
          >
            {busy ? 'Renewing...' : 'Re-subscribe Device'}
          </button>
          <button
            type="button"
            onClick={onOpenNotifications}
            className="min-h-[40px] px-3 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200"
          >
            Settings
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-sm">
      <div className="flex items-start gap-3.5">
        <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-900 flex items-center justify-center shrink-0 text-teal-600 dark:text-teal-400">
          <Bell className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Enable daily 7:00 AM LIFETRACK summaries & reminders
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Receive your morning briefing, meal, water, expense, and savings reminders in your local timezone ({settings.timezone}), even when the app is closed.
          </p>
          {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{error}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={handleEnable}
          className="min-h-[40px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium disabled:opacity-50"
        >
          {busy ? 'Requesting permission...' : 'Enable Notifications'}
        </button>
        <button
          type="button"
          onClick={onOpenNotifications}
          className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
        >
          Customize
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void onDismissOnboarding()}
          aria-label="Dismiss notification prompt"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
