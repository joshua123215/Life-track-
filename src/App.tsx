import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Wallet,
  Utensils,
  HeartPulse,
  Package,
  MapPin,
  Target,
  Bot,
  Settings,
  Search,
  Sun,
  Moon,
  LogOut,
  Plus,
  Menu,
  X,
  Bell,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingWizard } from './components/OnboardingWizard';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { QuickAddKind, QuickAddModal } from './components/QuickAddModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { NotificationOnboardingBanner } from './components/NotificationOnboardingBanner';
import {
  createDefaultNotificationSettings,
  CustomReminderRecord,
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  HealthRoutineRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  ModuleId,
  NotificationHistoryRecord,
  NotificationSettingsRecord,
  PushSubscriptionRecord,
  RecurringItemRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from './types/lifetrack';
import {
  addWaterIncrement,
  getNotificationSettings,
  listCustomReminders,
  listFoodLogs,
  listGoals,
  listHealthLogs,
  listHealthRoutines,
  listInventoryItems,
  listJournalEntries,
  listNotificationHistory,
  listPushSubscriptions,
  listRecurringItems,
  listSavingsGoals,
  listTransactions,
  markPushSubscriptionsExpired,
  saveNotificationHistoryEntry,
  saveNotificationSettings,
  upsertDailyHealthLog,
  upsertPushSubscription,
} from './services/lifetrackService';
import {
  buildSummarySnapshot,
  deactivatePushOnBackend,
  fetchServerPushHistory,
  getExistingBrowserPushKeys,
  getPushSupportStatus,
  sendServerTestNotification,
  subscribeBrowserPush,
  syncPushStateToBackend,
  unsubscribeBrowserPush,
} from './lib/webPush';
import { getStartOfWeekIso, getTodayIso } from './lib/validation';
import { OverviewModule } from './modules/OverviewModule';
import { FinanceModule } from './modules/FinanceModule';
import { FoodModule } from './modules/FoodModule';
import { HealthModule } from './modules/HealthModule';
import { InventoryModule } from './modules/InventoryModule';
import { JournalModule } from './modules/JournalModule';
import { GoalsModule } from './modules/GoalsModule';
import { AssistantModule } from './modules/AssistantModule';
import { NotificationsModule } from './modules/NotificationsModule';
import { SettingsModule } from './modules/SettingsModule';

const NAV_ITEMS: { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'food', label: 'Food & Drinks', icon: Utensils },
  { id: 'health', label: 'Health & Activity', icon: HeartPulse },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'journal', label: 'Journal & Places', icon: MapPin },
  { id: 'goals', label: 'Goals & Plans', icon: Target },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const LifetrackWorkspace: React.FC = () => {
  const { user, profile, authReady, profileLoading, signOut, setProfileLocal, getIdToken } = useAuth();
  const { resolvedTheme, toggleTheme, setThemePreference } = useTheme();

  const [activeModule, setActiveModule] = useState<ModuleId>(() => {
    if (typeof window === 'undefined') return 'overview';
    const param = new URLSearchParams(window.location.search).get('module') as ModuleId | null;
    const valid: ModuleId[] = [
      'overview',
      'finance',
      'food',
      'health',
      'inventory',
      'journal',
      'goals',
      'assistant',
      'notifications',
      'settings',
    ];
    return param && valid.includes(param) ? param : 'overview';
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddKind, setQuickAddKind] = useState<QuickAddKind | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoalRecord[]>([]);
  const [recurringItems, setRecurringItems] = useState<RecurringItemRecord[]>([]);
  const [foodLogs, setFoodLogs] = useState<FoodLogRecord[]>([]);
  const [healthLogs, setHealthLogs] = useState<HealthLogRecord[]>([]);
  const [healthRoutines, setHealthRoutines] = useState<HealthRoutineRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettingsRecord | null>(null);
  const [pushSubscriptions, setPushSubscriptions] = useState<PushSubscriptionRecord[]>([]);
  const [customReminders, setCustomReminders] = useState<CustomReminderRecord[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<NotificationHistoryRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const pushSupport = useMemo(() => getPushSupportStatus(), [activeModule]);

  useEffect(() => {
    if (profile?.themePreference) {
      setThemePreference(profile.themePreference);
    }
  }, [profile?.themePreference, setThemePreference]);

  const syncServerHistoryIntoFirestore = useCallback(
    async (uid: string) => {
      try {
        const idToken = await getIdToken();
        const serverData = await fetchServerPushHistory(idToken);
        if (serverData.expiredSubscriptions.length > 0) {
          await markPushSubscriptionsExpired(
            uid,
            serverData.expiredSubscriptions.map((s) => s.endpoint)
          );
        }
        for (const entry of serverData.history.slice(0, 30)) {
          await saveNotificationHistoryEntry(uid, entry);
        }
        const refreshedHistory = await listNotificationHistory(uid);
        setNotificationHistory(refreshedHistory);
        const refreshedSubs = await listPushSubscriptions(uid);
        setPushSubscriptions(refreshedSubs);
      } catch {
        // Non-fatal background sync
      }
    },
    [getIdToken]
  );

  const loadAllData = useCallback(async () => {
    if (!user || !profile?.onboardingCompleted) return;
    setDataLoading(true);
    setLoadError(null);
    try {
      const uid = user.uid;
      const ps = profile.privacySettings;
      const [tx, sav, rec, food, hlth, rtn, inv, jrn, gol, nSet, pSubs, cRems, nHist] = await Promise.all([
        ps.trackFinance ? listTransactions(uid) : Promise.resolve([]),
        ps.trackFinance ? listSavingsGoals(uid) : Promise.resolve([]),
        ps.trackFinance ? listRecurringItems(uid) : Promise.resolve([]),
        ps.trackFood ? listFoodLogs(uid) : Promise.resolve([]),
        ps.trackHealth ? listHealthLogs(uid) : Promise.resolve([]),
        ps.trackHealth ? listHealthRoutines(uid) : Promise.resolve([]),
        ps.trackInventory ? listInventoryItems(uid) : Promise.resolve([]),
        ps.trackJournal ? listJournalEntries(uid) : Promise.resolve([]),
        listGoals(uid),
        getNotificationSettings(uid),
        listPushSubscriptions(uid),
        listCustomReminders(uid),
        listNotificationHistory(uid),
      ]);
      setTransactions(tx);
      setSavingsGoals(sav);
      setRecurringItems(rec);
      setFoodLogs(food);
      setHealthLogs(hlth);
      setHealthRoutines(rtn);
      setInventoryItems(inv);
      setJournalEntries(jrn);
      setGoals(gol);
      setNotificationSettings(nSet);
      setPushSubscriptions(pSubs);
      setCustomReminders(cRems);
      setNotificationHistory(nHist);

      // Sync latest summary snapshot & settings to backend scheduler
      try {
        const idToken = await getIdToken();
        const existingKeys = await getExistingBrowserPushKeys().catch(() => null);
        const livePerm = getPushSupportStatus().permission;
        const effectiveSettings: NotificationSettingsRecord = {
          ...nSet,
          permissionStatus: livePerm,
        };
        const snap = buildSummarySnapshot({
          profile,
          transactions: tx,
          foodLogs: food,
          healthLogs: hlth,
          goals: gol,
        });
        const syncRes = await syncPushStateToBackend({
          idToken,
          settings: effectiveSettings,
          customReminders: cRems,
          summarySnapshot: snap,
          subscription: existingKeys
            ? {
                endpoint: existingKeys.endpoint,
                p256dh: existingKeys.p256dh,
                auth: existingKeys.auth,
                timezone: effectiveSettings.timezone,
                userAgent: navigator.userAgent,
                active: effectiveSettings.enabled && livePerm === 'granted',
                expired: false,
              }
            : undefined,
        });
        if (syncRes.expiredSubscriptions.length > 0) {
          await markPushSubscriptionsExpired(
            uid,
            syncRes.expiredSubscriptions.map((s) => s.endpoint)
          );
          setPushSubscriptions(await listPushSubscriptions(uid));
        }
        await syncServerHistoryIntoFirestore(uid);
      } catch {
        // Non-blocking backend sync
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your records.');
    } finally {
      setDataLoading(false);
    }
  }, [user, profile, getIdToken, syncServerHistoryIntoFirestore]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Keyboard shortcut Cmd/Ctrl + K for global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const todayHealthLog = useMemo(() => {
    const today = getTodayIso();
    return healthLogs.find((h) => h.date === today) ?? null;
  }, [healthLogs]);

  const todayHealthId = todayHealthLog?.id ?? null;

  const todayExpense = useMemo(() => {
    const today = getTodayIso();
    return transactions
      .filter((t) => t.type === 'expense' && t.date === today)
      .reduce((sum, t) => sum + t.amount, 0);
  }, [transactions]);

  const weekExpense = useMemo(() => {
    const weekStart = getStartOfWeekIso();
    return transactions
      .filter((t) => t.type === 'expense' && t.date >= weekStart)
      .reduce((sum, t) => sum + t.amount, 0);
  }, [transactions]);

  const effectiveSettings = useMemo(() => {
    return notificationSettings || createDefaultNotificationSettings(user?.uid ?? '');
  }, [notificationSettings, user?.uid]);

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Loading LIFETRACK...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!profile || !profile.onboardingCompleted) {
    return <OnboardingWizard />;
  }

  const handleSaveNotificationSettings = async (next: NotificationSettingsRecord) => {
    const livePerm = getPushSupportStatus().permission;
    const saved = await saveNotificationSettings(user.uid, {
      ...next,
      permissionStatus: livePerm,
    });
    setNotificationSettings(saved);
    const idToken = await getIdToken();
    const snap = buildSummarySnapshot({ profile, transactions, foodLogs, healthLogs, goals });
    const existingKeys = await getExistingBrowserPushKeys().catch(() => null);
    await syncPushStateToBackend({
      idToken,
      settings: saved,
      customReminders,
      summarySnapshot: snap,
      subscription: existingKeys
        ? {
            endpoint: existingKeys.endpoint,
            p256dh: existingKeys.p256dh,
            auth: existingKeys.auth,
            timezone: saved.timezone,
            userAgent: navigator.userAgent,
            active: saved.enabled && livePerm === 'granted',
            expired: false,
          }
        : undefined,
    });
  };

  const handleEnablePush = async () => {
    const { permission, keys } = await subscribeBrowserPush();
    const tz = effectiveSettings.timezone;
    await upsertPushSubscription(user.uid, {
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      timezone: tz,
      userAgent: navigator.userAgent,
      active: true,
      expired: false,
    });
    const saved = await saveNotificationSettings(user.uid, {
      ...effectiveSettings,
      enabled: true,
      permissionStatus: permission,
      onboardingDismissed: true,
    });
    setNotificationSettings(saved);
    setPushSubscriptions(await listPushSubscriptions(user.uid));

    const idToken = await getIdToken();
    const snap = buildSummarySnapshot({ profile, transactions, foodLogs, healthLogs, goals });
    await syncPushStateToBackend({
      idToken,
      settings: saved,
      customReminders,
      summarySnapshot: snap,
      subscription: {
        endpoint: keys.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        timezone: tz,
        userAgent: navigator.userAgent,
        active: true,
        expired: false,
      },
    });
  };

  const handleDisablePush = async () => {
    const endpoint = await unsubscribeBrowserPush().catch(() => null);
    const livePerm = getPushSupportStatus().permission;
    const saved = await saveNotificationSettings(user.uid, {
      ...effectiveSettings,
      enabled: false,
      permissionStatus: livePerm,
    });
    setNotificationSettings(saved);
    const idToken = await getIdToken();
    await deactivatePushOnBackend(idToken, endpoint || undefined);
    await syncPushStateToBackend({ idToken, settings: saved, customReminders });
    setPushSubscriptions(await listPushSubscriptions(user.uid));
  };

  const handleDismissOnboarding = async () => {
    const saved = await saveNotificationSettings(user.uid, {
      ...effectiveSettings,
      onboardingDismissed: true,
      permissionStatus: getPushSupportStatus().permission,
    });
    setNotificationSettings(saved);
  };

  const handleSendTestNotification = async (): Promise<{ ok: boolean; message: string }> => {
    const idToken = await getIdToken();
    const snap = buildSummarySnapshot({ profile, transactions, foodLogs, healthLogs, goals });
    const existingKeys = await getExistingBrowserPushKeys().catch(() => null);
    if (existingKeys) {
      await syncPushStateToBackend({
        idToken,
        settings: { ...effectiveSettings, permissionStatus: getPushSupportStatus().permission },
        summarySnapshot: snap,
        subscription: {
          endpoint: existingKeys.endpoint,
          p256dh: existingKeys.p256dh,
          auth: existingKeys.auth,
          timezone: effectiveSettings.timezone,
          userAgent: navigator.userAgent,
          active: true,
          expired: false,
        },
      });
    }

    const res = await sendServerTestNotification(idToken);
    if (res.logEntry) {
      await saveNotificationHistoryEntry(user.uid, res.logEntry);
    }
    if (res.expiredEndpoints.length > 0) {
      await markPushSubscriptionsExpired(user.uid, res.expiredEndpoints);
      setPushSubscriptions(await listPushSubscriptions(user.uid));
    }
    setNotificationHistory(await listNotificationHistory(user.uid));

    return {
      ok: res.ok,
      message: res.ok
        ? `Test notification dispatched to ${res.sentCount} device${res.sentCount === 1 ? '' : 's'}.`
        : res.error || 'Could not deliver test notification.',
    };
  };

  const handleQuickWater = async (ml: number) => {
    if (todayHealthLog) {
      await addWaterIncrement(user.uid, todayHealthLog.id, ml);
    } else {
      await upsertDailyHealthLog(user.uid, null, {
        date: getTodayIso(),
        waterMl: ml,
        sleepHours: 0,
        sleepQuality: 'good',
        exerciseMinutes: 0,
        exerciseType: '',
        steps: 0,
        habitsCompleted: [],
        medicineTaken: [],
        source: 'manual',
        notes: '',
      });
    }
    await loadAllData();
  };

  const hasExpiredSubscription = pushSubscriptions.some((s) => s.expired);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.id === 'finance' && !profile.privacySettings.trackFinance) return false;
    if (item.id === 'food' && !profile.privacySettings.trackFood) return false;
    if (item.id === 'health' && !profile.privacySettings.trackHealth) return false;
    if (item.id === 'inventory' && !profile.privacySettings.trackInventory) return false;
    if (item.id === 'journal' && !profile.privacySettings.trackJournal) return false;
    return true;
  });

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeModule)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight">LIFETRACK</span>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {profile.currency}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{profile.displayName}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{profile.email}</div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Top Bar (compact 56px on mobile, 64px on desktop) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display font-bold text-base shrink-0">LIFETRACK</span>
            <span className="hidden sm:inline text-sm text-slate-500 dark:text-slate-400 truncate">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-2 hover:text-slate-900 dark:hover:text-white"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search records</span>
            </button>

            <button
              type="button"
              onClick={() => setQuickAddKind('expense')}
              className="min-h-[40px] px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('notifications')}
              aria-label="Notifications and reminders"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border ${
                activeModule === 'notifications'
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bell className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          <OfflineIndicator />

          {activeModule !== 'notifications' && (
            <NotificationOnboardingBanner
              settings={effectiveSettings}
              browserPermission={pushSupport.permission}
              pushSupported={pushSupport.supported}
              hasExpiredSubscription={hasExpiredSubscription}
              onEnablePush={handleEnablePush}
              onDismissOnboarding={handleDismissOnboarding}
              onOpenNotifications={() => setActiveModule('notifications')}
            />
          )}

          {loadError && (
            <div className="mb-4 text-sm px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
              {loadError}
            </div>
          )}

          {dataLoading && transactions.length === 0 && foodLogs.length === 0 && (
            <div className="mb-4 text-xs text-slate-500 dark:text-slate-400">
              Syncing your records...
            </div>
          )}

          {activeModule === 'overview' && (
            <OverviewModule
              profile={profile}
              transactions={transactions}
              savingsGoals={savingsGoals}
              recurringItems={recurringItems}
              foodLogs={foodLogs}
              healthLogs={healthLogs}
              healthRoutines={healthRoutines}
              inventoryItems={inventoryItems}
              journalEntries={journalEntries}
              goals={goals}
              onNavigate={setActiveModule}
              onQuickAdd={(k) => setQuickAddKind(k)}
            />
          )}

          {activeModule === 'finance' && (
            <FinanceModule
              profile={profile}
              transactions={transactions}
              savingsGoals={savingsGoals}
              recurringItems={recurringItems}
              onRefresh={loadAllData}
            />
          )}

          {activeModule === 'food' && (
            <FoodModule
              profile={profile}
              foodLogs={foodLogs}
              todayWaterMl={todayHealthLog?.waterMl ?? 0}
              todayExpense={todayExpense}
              weekExpense={weekExpense}
              onQuickWater={profile.privacySettings.trackHealth ? handleQuickWater : undefined}
              onRefresh={loadAllData}
            />
          )}

          {activeModule === 'health' && (
            <HealthModule
              profile={profile}
              healthLogs={healthLogs}
              routines={healthRoutines}
              onRefresh={loadAllData}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryModule
              profile={profile}
              items={inventoryItems}
              onRefresh={loadAllData}
            />
          )}

          {activeModule === 'journal' && (
            <JournalModule
              profile={profile}
              entries={journalEntries}
              onRefresh={loadAllData}
              onProfileChange={setProfileLocal}
            />
          )}

          {activeModule === 'goals' && (
            <GoalsModule
              profile={profile}
              goals={goals}
              onRefresh={loadAllData}
            />
          )}

          {activeModule === 'assistant' && (
            <AssistantModule
              profile={profile}
              transactions={transactions}
              savingsGoals={savingsGoals}
              recurringItems={recurringItems}
              foodLogs={foodLogs}
              healthLogs={healthLogs}
              inventoryItems={inventoryItems}
              journalEntries={journalEntries}
              goals={goals}
            />
          )}

          {activeModule === 'notifications' && (
            <NotificationsModule
              profile={profile}
              settings={effectiveSettings}
              subscriptions={pushSubscriptions}
              customReminders={customReminders}
              history={notificationHistory}
              browserPermission={pushSupport.permission}
              pushSupported={pushSupport.supported}
              pushSupportReason={pushSupport.reason}
              onSaveSettings={handleSaveNotificationSettings}
              onEnablePush={handleEnablePush}
              onDisablePush={handleDisablePush}
              onSendTest={handleSendTestNotification}
              onSyncServerHistory={() => syncServerHistoryIntoFirestore(user.uid)}
              onRefreshAll={loadAllData}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsModule
              profile={profile}
              onProfileChange={setProfileLocal}
              transactions={transactions}
              foodLogs={foodLogs}
              healthLogs={healthLogs}
              inventoryItems={inventoryItems}
              journalEntries={journalEntries}
              goals={goals}
            />
          )}
        </main>
      </div>

      {/* Android / Mobile Fixed Bottom Navigation Bar (56px, <= 15% aggregate with 56px top bar) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {(
          [
            ['overview', 'Home', LayoutDashboard],
            ['finance', 'Finance', Wallet],
            ['food', 'Food', Utensils],
            ['assistant', 'AI', Bot],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = activeModule === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveModule(id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 ${
                active
                  ? 'text-teal-600 dark:text-teal-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-none">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="h-full flex flex-col items-center justify-center gap-0.5 text-slate-500 dark:text-slate-400"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] leading-none">Modules</span>
        </button>
      </nav>

      {/* Mobile Modules Bottom Sheet */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-t-3xl p-5 space-y-4 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-semibold">All Modules</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[48px] px-3 rounded-xl border text-left text-sm font-medium flex items-center gap-2.5 ${
                      activeModule === item.id
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={signOut}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectModule={setActiveModule}
        currency={profile.currency}
        transactions={transactions}
        savingsGoals={savingsGoals}
        recurringItems={recurringItems}
        foodLogs={foodLogs}
        healthLogs={healthLogs}
        inventoryItems={inventoryItems}
        journalEntries={journalEntries}
        goals={goals}
      />

      <QuickAddModal
        kind={quickAddKind}
        profile={profile}
        todayHealthId={todayHealthId}
        todayExpense={todayExpense}
        weekExpense={weekExpense}
        onClose={() => setQuickAddKind(null)}
        onSaved={loadAllData}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <LifetrackWorkspace />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
