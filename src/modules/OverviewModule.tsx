import React, { useMemo } from 'react';
import {
  Plus,
  Download,
  ArrowRight,
  Utensils,
  Droplets,
  Target,
  Wallet,
  Bell,
} from 'lucide-react';
import {
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  HealthRoutineRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  ModuleId,
  RecurringItemRecord,
  SavingsGoalRecord,
  TransactionRecord,
  UserProfile,
} from '../types/lifetrack';
import {
  exportRowsToCsv,
  formatMoney,
  getStartOfMonthIso,
  getStartOfWeekIso,
  getTodayIso,
} from '../lib/validation';
import { CashflowBarChart, CategoryBreakdownList, MiniProgressRing } from '../components/Charts';

interface OverviewProps {
  profile: UserProfile;
  transactions: TransactionRecord[];
  savingsGoals: SavingsGoalRecord[];
  recurringItems: RecurringItemRecord[];
  foodLogs: FoodLogRecord[];
  healthLogs: HealthLogRecord[];
  healthRoutines: HealthRoutineRecord[];
  inventoryItems: InventoryItemRecord[];
  journalEntries: JournalEntryRecord[];
  goals: GoalRecord[];
  onNavigate: (mod: ModuleId) => void;
  onQuickAdd: (kind: 'expense' | 'income' | 'food' | 'health' | 'journal' | 'goal') => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatReadableToday(): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return getTodayIso();
  }
}

export const OverviewModule: React.FC<OverviewProps> = ({
  profile,
  transactions,
  savingsGoals,
  recurringItems,
  foodLogs,
  healthLogs,
  healthRoutines,
  inventoryItems,
  journalEntries,
  goals,
  onNavigate,
  onQuickAdd,
}) => {
  const today = getTodayIso();
  const weekStart = getStartOfWeekIso();
  const monthStart = getStartOfMonthIso();
  const cur = profile.currency;
  const firstName = profile.displayName?.trim().split(/\s+/)[0] || 'there';

  const financeSummary = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let totalSavings = 0;
    let weekIncome = 0;
    let todayExpense = 0;
    let weekExpense = 0;
    let weekSavings = 0;
    let monthExpense = 0;

    const categoryMap = new Map<string, { amount: number; count: number }>();

    for (const tx of transactions) {
      if (tx.type === 'income') {
        totalIncome += tx.amount;
        if (tx.date >= weekStart) weekIncome += tx.amount;
      }
      if (tx.type === 'expense') {
        totalExpense += tx.amount;
        if (tx.date === today) todayExpense += tx.amount;
        if (tx.date >= weekStart) weekExpense += tx.amount;
        if (tx.date >= monthStart) monthExpense += tx.amount;
        const prev = categoryMap.get(tx.category) || { amount: 0, count: 0 };
        categoryMap.set(tx.category, { amount: prev.amount + tx.amount, count: prev.count + 1 });
      }
      if (tx.type === 'savings') {
        totalSavings += tx.amount;
        if (tx.date >= weekStart) weekSavings += tx.amount;
      }
    }

    const accountBalance = profile.startingBalance + totalIncome - totalExpense - totalSavings;
    const categorySlices = Array.from(categoryMap.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.amount - a.amount);

    const seriesMap = new Map<string, { income: number; expense: number; savings: number }>();
    for (let i = 9; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      seriesMap.set(iso, { income: 0, expense: 0, savings: 0 });
    }
    for (const tx of transactions) {
      const bucket = seriesMap.get(tx.date);
      if (bucket) {
        bucket[tx.type] += tx.amount;
      }
    }
    const series = Array.from(seriesMap.entries()).map(([date, vals]) => ({
      date,
      label: date.slice(5),
      ...vals,
    }));

    return {
      accountBalance,
      totalIncome,
      totalExpense,
      totalSavings,
      todayExpense,
      weekIncome,
      weekExpense,
      weekSavings,
      monthExpense,
      categorySlices,
      series,
    };
  }, [transactions, profile.startingBalance, today, weekStart, monthStart]);

  const todayHealth = healthLogs.find((h) => h.date === today);
  const todayFood = foodLogs.filter((f) => f.date === today);
  const todayFoodCost = todayFood.reduce((s, f) => s + f.cost, 0);

  const activeGoals = goals.filter((g) => g.status === 'active');
  const completedGoalsCount = goals.filter((g) => g.status === 'completed').length;
  const recentTransactions = useMemo(
    () => [...transactions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5),
    [transactions]
  );

  const upcomingAlerts = useMemo(() => {
    const alerts: { kind: string; label: string; detail: string; target: ModuleId }[] = [];
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const in30Iso = `${in30Days.getFullYear()}-${String(in30Days.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(in30Days.getDate()).padStart(2, '0')}`;

    for (const item of inventoryItems) {
      if (item.warrantyExpiry && item.warrantyExpiry >= today && item.warrantyExpiry <= in30Iso) {
        alerts.push({
          kind: 'Warranty',
          label: item.name,
          detail: `Expires ${item.warrantyExpiry}`,
          target: 'inventory',
        });
      }
      if (item.nextMaintenanceDate && item.nextMaintenanceDate <= in30Iso) {
        alerts.push({
          kind: 'Maintenance',
          label: item.name,
          detail: `Scheduled ${item.nextMaintenanceDate}`,
          target: 'inventory',
        });
      }
    }

    for (const r of healthRoutines) {
      if (r.active && r.kind === 'medicine' && r.reminderEnabled) {
        const taken = todayHealth?.medicineTaken?.includes(r.title);
        if (!taken) {
          alerts.push({
            kind: 'Medicine',
            label: r.title,
            detail: `Scheduled at ${r.scheduleTime}`,
            target: 'health',
          });
        }
      }
    }

    for (const g of activeGoals) {
      if (g.dueDate <= today) {
        alerts.push({
          kind: 'Goal Due',
          label: g.title,
          detail: `${g.currentValue} / ${g.targetValue} ${g.unit}`,
          target: 'goals',
        });
      }
    }

    return alerts.slice(0, 6);
  }, [inventoryItems, healthRoutines, todayHealth, activeGoals, today]);

  const handleExportSummary = () => {
    exportRowsToCsv(
      `lifetrack-transactions-${today}.csv`,
      ['Date', 'Type', 'Category', 'Description', 'Amount', 'Currency', 'Payment Method'],
      transactions.map((t) => [
        t.date,
        t.type,
        t.category,
        t.description,
        t.amount,
        cur,
        t.paymentMethod,
      ])
    );
  };

  const savingsPct =
    profile.weeklySavingsTarget > 0
      ? Math.min(100, Math.round((financeSummary.weekSavings / profile.weeklySavingsTarget) * 100))
      : 0;

  const weekFoodCount = foodLogs.filter((f) => f.date >= weekStart).length;
  const weekExerciseMinutes = healthLogs
    .filter((h) => h.date >= weekStart)
    .reduce((sum, h) => sum + (h.exerciseMinutes || 0), 0);

  const weeklyIncomePlan = Math.max(profile.weeklyIncome, 1);
  const savingsAllocPct = Math.min(100, Math.round((profile.weeklySavingsTarget / weeklyIncomePlan) * 100));
  const flexibleWeeklyBudget = Math.max(0, profile.weeklyIncome - profile.weeklySavingsTarget);
  const dailyLimit = profile.dailySpendingLimit ?? 30;
  const dailyLimitPct =
    dailyLimit > 0 ? Math.min(100, Math.round((financeSummary.todayExpense / dailyLimit) * 100)) : 0;
  const overDailyLimit = dailyLimit > 0 && financeSummary.todayExpense > dailyLimit;
  const nearDailyLimit = dailyLimit > 0 && !overDailyLimit && dailyLimitPct >= 80;
  const weeklyLimit = profile.weeklySpendingLimit ?? 120;
  const weeklyLimitPct =
    weeklyLimit > 0 ? Math.min(100, Math.round((financeSummary.weekExpense / weeklyLimit) * 100)) : 0;
  const overWeeklyLimit = weeklyLimit > 0 && financeSummary.weekExpense > weeklyLimit;
  const nearWeeklyLimit = weeklyLimit > 0 && !overWeeklyLimit && weeklyLimitPct >= 80;

  const moduleRows = (
    [
      profile.privacySettings.trackFinance && {
        id: 'finance' as ModuleId,
        name: 'Finance & Bills',
        metric: `${transactions.length} entries`,
        detail: `${savingsGoals.length} savings goals · ${recurringItems.length} schedules`,
      },
      profile.privacySettings.trackFood && {
        id: 'food' as ModuleId,
        name: 'Food & Drinks',
        metric: `${foodLogs.length} logged`,
        detail: `${todayFood.length} today · ${formatMoney(todayFoodCost, cur)}`,
      },
      profile.privacySettings.trackHealth && {
        id: 'health' as ModuleId,
        name: 'Health & Activity',
        metric: `${healthLogs.length} days`,
        detail: `${healthRoutines.length} routines & medicine alerts`,
      },
      profile.privacySettings.trackInventory && {
        id: 'inventory' as ModuleId,
        name: 'Personal Inventory',
        metric: `${inventoryItems.length} items`,
        detail: 'Purchases, warranties & maintenance',
      },
      profile.privacySettings.trackJournal && {
        id: 'journal' as ModuleId,
        name: 'Journal & Places',
        metric: `${journalEntries.length} notes`,
        detail: 'Daily activities & opt-in places',
      },
      {
        id: 'goals' as ModuleId,
        name: 'Goals & Plans',
        metric: `${activeGoals.length} active`,
        detail: `${completedGoalsCount} completed`,
      },
    ] as const
  ).filter((row): row is { id: ModuleId; name: string; metric: string; detail: string } => Boolean(row));

  return (
    <div className="space-y-6">
      {/* Tier 1: Hero Greeting & Weekly Plan Split (12-column balanced stretch) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Primary Balance & Weekly Plan Card (8 cols) */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {formatReadableToday()} · {profile.startingLocation}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                {getTimeGreeting()}, {firstName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Payday: {profile.paymentDay} · Weekly income {formatMoney(profile.weeklyIncome, cur)}
              </p>
            </div>

            <div className="sm:text-right shrink-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Calculated Balance
              </div>
              <div className="font-mono tabular-nums text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {formatMoney(financeSummary.accountBalance, cur)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                Start {formatMoney(profile.startingBalance, cur)} · {transactions.length} entries
              </div>
            </div>
          </div>

          {/* Weekly Income Plan Allocation Bar */}
          <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Weekly Plan Allocation ({formatMoney(profile.weeklyIncome, cur)})
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Savings {formatMoney(profile.weeklySavingsTarget, cur)}
                {dailyLimit > 0 ? ` · Daily cap ${formatMoney(dailyLimit, cur)}` : ''}
                {weeklyLimit > 0 ? ` · Weekly cap ${formatMoney(weeklyLimit, cur)}` : ''} · Flexible {formatMoney(flexibleWeeklyBudget, cur)}
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="h-full bg-teal-600 dark:bg-teal-500"
                style={{ width: `${savingsAllocPct}%` }}
                title={`Savings target: ${formatMoney(profile.weeklySavingsTarget, cur)}`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-teal-600 dark:bg-teal-500" aria-hidden="true" />
                Savings target ({savingsAllocPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
                Flexible budget ({Math.max(0, 100 - savingsAllocPct)}%)
              </span>
            </div>
          </div>

          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onQuickAdd('expense')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Expense
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('income')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Income
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('food')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Meal
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('health')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Health
            </button>
            <button
              type="button"
              onClick={handleExportSummary}
              disabled={transactions.length === 0}
              className="sm:ml-auto min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </section>

        {/* Savings Target & Totals Panel (4 cols) */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Weekly Savings Progress
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {formatMoney(financeSummary.weekSavings, cur)}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                of {formatMoney(profile.weeklySavingsTarget, cur)} target ({savingsPct}%)
              </p>
            </div>
            <MiniProgressRing
              value={financeSummary.weekSavings}
              max={Math.max(1, profile.weeklySavingsTarget)}
              size={64}
              strokeWidth={6}
              colorClass="stroke-teal-600 dark:stroke-teal-400"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Total Income / Expenses</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatMoney(financeSummary.totalIncome, cur)} / {formatMoney(financeSummary.totalExpense, cur)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Daily Expense Limit</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  overDailyLimit
                    ? 'text-rose-600 dark:text-rose-400'
                    : nearDailyLimit
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {dailyLimit > 0
                  ? `${formatMoney(financeSummary.todayExpense, cur)} / ${formatMoney(dailyLimit, cur)}`
                  : 'Disabled'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Weekly Spend Limit</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  overWeeklyLimit
                    ? 'text-rose-600 dark:text-rose-400'
                    : nearWeeklyLimit
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {weeklyLimit > 0
                  ? `${formatMoney(financeSummary.weekExpense, cur)} / ${formatMoney(weeklyLimit, cur)}`
                  : 'Disabled'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Weekly Activity</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {weekFoodCount} meals · {weekExerciseMinutes}m active
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center justify-between transition-colors"
          >
            <span>Open Finance Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      </div>

      {/* Tier 2: Compact 4-Column Activity Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>This Week Spending</span>
            <Wallet
              className={`w-4 h-4 ${
                overWeeklyLimit
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-rose-500 dark:text-rose-400'
              }`}
            />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {formatMoney(financeSummary.weekExpense, cur)}
          </div>
          {weeklyLimit > 0 && (
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  overWeeklyLimit
                    ? 'bg-rose-600 dark:bg-rose-500'
                    : nearWeeklyLimit
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : 'bg-teal-600 dark:bg-teal-500'
                }`}
                style={{ width: `${weeklyLimitPct}%` }}
              />
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {weeklyLimit > 0
              ? overWeeklyLimit
                ? `Over ${formatMoney(weeklyLimit, cur)} wk limit by ${formatMoney(
                    financeSummary.weekExpense - weeklyLimit,
                    cur
                  )}`
                : `${formatMoney(weeklyLimit - financeSummary.weekExpense, cur)} left of ${formatMoney(
                    weeklyLimit,
                    cur
                  )} wk limit`
              : `Month: ${formatMoney(financeSummary.monthExpense, cur)} · In: ${formatMoney(
                  financeSummary.weekIncome,
                  cur
                )}`}
          </p>
          {dailyLimit > 0 && (
            <p
              className={`text-[11px] font-mono tabular-nums ${
                overDailyLimit
                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                  : nearDailyLimit
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {overDailyLimit
                ? `Today: ${formatMoney(financeSummary.todayExpense, cur)} (over ${formatMoney(dailyLimit, cur)} daily)`
                : `Today: ${formatMoney(financeSummary.todayExpense, cur)} / ${formatMoney(dailyLimit, cur)} daily`}
            </p>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('food')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Today&rsquo;s Food Records</span>
            <Utensils className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {todayFood.length} meal{todayFood.length === 1 ? '' : 's'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
            {todayFood.length === 0
              ? 'No meals recorded today'
              : `${formatMoney(todayFoodCost, cur)} · ${todayFood[0].items}`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Water & Sleep Today</span>
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {todayHealth ? `${todayHealth.waterMl} ml · ${todayHealth.sleepHours}h` : '0 ml · 0h'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {todayHealth
              ? `${todayHealth.sleepQuality} sleep · ${todayHealth.steps} steps`
              : 'Tap to log water, sleep & steps'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('goals')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Goals & Plans</span>
            <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
            {activeGoals.length} active
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {completedGoalsCount} completed · {savingsGoals.length} savings targets
          </p>
        </button>
      </div>

      {/* Tier 3: Charts & Category Breakdown (12-column split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                10-Day Cashflow
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily recorded income compared against spending
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Ledger
            </button>
          </div>
          <CashflowBarChart data={financeSummary.series} currency={cur} />
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Spending by Category
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cumulative recorded expenses
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-200">
                {formatMoney(financeSummary.totalExpense, cur)}
              </span>
            </div>
            <CategoryBreakdownList items={financeSummary.categorySlices} currency={cur} />
          </div>

          {recentTransactions.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Recent Transactions
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentTransactions.slice(0, 3).map((tx) => (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                        {tx.description}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {tx.date} · {tx.category}
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-semibold shrink-0 ${
                        tx.type === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : tx.type === 'savings'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, cur)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Tier 4: Module Directory & Active Reminders (12-column balanced split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Tracked Life Modules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Direct jump to recorded datasets
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {moduleRows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => onNavigate(row.id)}
                className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {row.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {row.detail}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {row.metric}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Upcoming Reminders & Due Dates
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Warranties, maintenance, medicine & goal deadlines
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                Push Schedule
              </button>
            </div>

            {upcomingAlerts.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No overdue goals, medicine reminders, or expiring warranties in the next 30 days.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Configure 7:00 AM daily push summaries
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingAlerts.map((a, idx) => (
                  <div key={idx} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          {a.kind}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {a.detail}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {a.label}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(a.target)}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
