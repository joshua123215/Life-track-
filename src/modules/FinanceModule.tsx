import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Pencil,
  PiggyBank,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  RecurringFrequency,
  RecurringItemRecord,
  RecurringKind,
  SavingsGoalRecord,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../types/lifetrack';
import {
  contributeToSavingsGoal,
  createRecurringItem,
  createSavingsGoal,
  createTransaction,
  deleteRecurringItem,
  deleteSavingsGoal,
  deleteTransaction,
  recordRecurringPayment,
  reopenSavingsGoal,
  toggleRecurringActive,
  updateTransaction,
} from '../services/lifetrackService';
import {
  exportRowsToCsv,
  formatMoney,
  getStartOfMonthIso,
  getStartOfWeekIso,
  getTodayIso,
} from '../lib/validation';
import { CashflowBarChart, CategoryBreakdownList } from '../components/Charts';

const EXPENSE_CATEGORIES = [
  'Food & Drinks',
  'Transport',
  'Data & Airtime',
  'Utilities & Rent',
  'Loan / Debt Repayment',
  'Health & Pharmacy',
  'Personal Care',
  'Family & Support',
  'Other',
];

const INCOME_CATEGORIES = ['Salary / Income', 'Freelance / Side Work', 'Gift / Support', 'Refund', 'Other'];

interface FinanceProps {
  profile: UserProfile;
  transactions: TransactionRecord[];
  savingsGoals: SavingsGoalRecord[];
  recurringItems: RecurringItemRecord[];
  onRefresh: () => Promise<void>;
}

export const FinanceModule: React.FC<FinanceProps> = ({
  profile,
  transactions,
  savingsGoals,
  recurringItems,
  onRefresh,
}) => {
  const cur = profile.currency;
  const today = getTodayIso();
  const weekStart = getStartOfWeekIso();
  const monthStart = getStartOfMonthIso();

  const [tab, setTab] = useState<'transactions' | 'savings' | 'recurring' | 'reports'>('transactions');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');

  // Transaction form state
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(today);
  const [txMethod, setTxMethod] = useState('Mobile Money');

  // Savings goal form
  const [savTitle, setSavTitle] = useState('');
  const [savTarget, setSavTarget] = useState('');
  const [savCurrent, setSavCurrent] = useState('0');
  const [savDeadline, setSavDeadline] = useState('');
  const [savNotes, setSavNotes] = useState('');
  const [contribAmounts, setContribAmounts] = useState<Record<string, string>>({});

  // Recurring / debt form
  const [recTitle, setRecTitle] = useState('');
  const [recKind, setRecKind] = useState<RecurringKind>('bill');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<RecurringFrequency>('weekly');
  const [recDueDay, setRecDueDay] = useState('Saturday');
  const [recTotalOwed, setRecTotalOwed] = useState('0');
  const [recCategory, setRecCategory] = useState('Utilities & Rent');

  const [confirmOverLimit, setConfirmOverLimit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const metrics = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let totalSav = 0;
    let dailySpend = 0;
    let weeklySpend = 0;
    let monthlySpend = 0;
    let weeklySav = 0;

    const catMap = new Map<string, { amount: number; count: number }>();

    for (const t of transactions) {
      if (t.type === 'income') totalIn += t.amount;
      if (t.type === 'savings') {
        totalSav += t.amount;
        if (t.date >= weekStart) weeklySav += t.amount;
      }
      if (t.type === 'expense') {
        totalOut += t.amount;
        if (t.date === today) dailySpend += t.amount;
        if (t.date >= weekStart) weeklySpend += t.amount;
        if (t.date >= monthStart) monthlySpend += t.amount;
        const prev = catMap.get(t.category) || { amount: 0, count: 0 };
        catMap.set(t.category, { amount: prev.amount + t.amount, count: prev.count + 1 });
      }
    }

    const balance = profile.startingBalance + totalIn - totalOut - totalSav;
    const categorySlices = Array.from(catMap.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.amount - a.amount);

    const seriesMap = new Map<string, { income: number; expense: number; savings: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      seriesMap.set(iso, { income: 0, expense: 0, savings: 0 });
    }
    for (const t of transactions) {
      const b = seriesMap.get(t.date);
      if (b) b[t.type] += t.amount;
    }
    const series = Array.from(seriesMap.entries()).map(([date, vals]) => ({
      date,
      label: date.slice(5),
      ...vals,
    }));

    return {
      balance,
      totalIn,
      totalOut,
      totalSav,
      dailySpend,
      weeklySpend,
      monthlySpend,
      weeklySav,
      categorySlices,
      series,
    };
  }, [transactions, profile.startingBalance, today, weekStart, monthStart]);

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (periodFilter === 'daily' && t.date !== today) return false;
      if (periodFilter === 'weekly' && t.date < weekStart) return false;
      if (periodFilter === 'monthly' && t.date < monthStart) return false;
      return true;
    });
  }, [transactions, typeFilter, periodFilter, today, weekStart, monthStart]);

  const dailyLimit = profile.dailySpendingLimit ?? 30;
  const dailyLimitPct =
    dailyLimit > 0 ? Math.min(100, Math.round((metrics.dailySpend / dailyLimit) * 100)) : 0;
  const overDailyLimit = dailyLimit > 0 && metrics.dailySpend > dailyLimit;

  const weeklyLimit = profile.weeklySpendingLimit ?? 120;
  const weeklyLimitPct =
    weeklyLimit > 0 ? Math.min(100, Math.round((metrics.weeklySpend / weeklyLimit) * 100)) : 0;
  const overWeeklyLimit = weeklyLimit > 0 && metrics.weeklySpend > weeklyLimit;

  const enteredAmount = Number(txAmount) || 0;
  const existingTxDateExpense = transactions
    .filter((t) => t.type === 'expense' && t.date === txDate && t.id !== editingTx?.id)
    .reduce((sum, t) => sum + t.amount, 0);
  const projectedDailySpend =
    txType === 'expense' ? existingTxDateExpense + enteredAmount : existingTxDateExpense;
  const wouldExceedDailyLimit =
    dailyLimit > 0 && txType === 'expense' && enteredAmount > 0 && projectedDailySpend > dailyLimit;

  const existingEditingWeekExpense =
    editingTx && editingTx.type === 'expense' && editingTx.date >= weekStart ? editingTx.amount : 0;
  const projectedWeeklySpend =
    txType === 'expense' && txDate >= weekStart
      ? metrics.weeklySpend - existingEditingWeekExpense + enteredAmount
      : metrics.weeklySpend;
  const wouldExceedWeeklyLimit =
    weeklyLimit > 0 &&
    txType === 'expense' &&
    txDate >= weekStart &&
    enteredAmount > 0 &&
    projectedWeeklySpend > weeklyLimit;
  const wouldExceedLimit = wouldExceedDailyLimit || wouldExceedWeeklyLimit;

  const resetTxForm = () => {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxCategory(EXPENSE_CATEGORIES[0]);
    setTxDesc('');
    setTxDate(today);
    setTxMethod('Mobile Money');
    setConfirmOverLimit(false);
  };

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (wouldExceedLimit && !confirmOverLimit) {
      const reasons: string[] = [];
      if (wouldExceedDailyLimit) {
        reasons.push(
          `daily spending for ${txDate} to ${formatMoney(projectedDailySpend, cur)} (over your ${formatMoney(
            dailyLimit,
            cur
          )} daily limit)`
        );
      }
      if (wouldExceedWeeklyLimit) {
        reasons.push(
          `weekly spending to ${formatMoney(projectedWeeklySpend, cur)} (over your ${formatMoney(
            weeklyLimit,
            cur
          )} weekly limit)`
        );
      }
      setFeedback({
        kind: 'error',
        text: `This expense brings your ${reasons.join(' and ')}. Check the confirmation box below if you still want to record it.`,
      });
      return;
    }
    setBusy(true);
    try {
      const amt = Number(txAmount);
      if (editingTx) {
        await updateTransaction(profile.uid, editingTx.id, {
          type: txType,
          amount: amt,
          category: txCategory,
          description: txDesc,
          date: txDate,
          paymentMethod: txMethod,
        });
        setFeedback({ kind: 'ok', text: 'Transaction updated.' });
      } else {
        await createTransaction(profile.uid, {
          type: txType,
          amount: amt,
          category: txCategory,
          description: txDesc,
          date: txDate,
          paymentMethod: txMethod,
        });
        setFeedback({ kind: 'ok', text: 'Transaction recorded.' });
      }
      resetTxForm();
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save transaction.' });
    } finally {
      setBusy(false);
    }
  };

  const handleEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxCategory(tx.category);
    setTxDesc(tx.description);
    setTxDate(tx.date);
    setTxMethod(tx.paymentMethod);
    setTab('transactions');
  };

  const handleDeleteTx = async (id: string) => {
    setBusy(true);
    try {
      await deleteTransaction(profile.uid, id);
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSavings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const current = Number(savCurrent) || 0;
      const target = Number(savTarget);
      await createSavingsGoal(profile.uid, {
        title: savTitle,
        targetAmount: target,
        currentAmount: current,
        deadline: savDeadline,
        status: current >= target ? 'completed' : 'active',
        notes: savNotes,
      });
      setSavTitle('');
      setSavTarget('');
      setSavCurrent('0');
      setSavDeadline('');
      setSavNotes('');
      setFeedback({ kind: 'ok', text: 'Savings goal created.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Could not create savings goal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleContribute = async (goal: SavingsGoalRecord) => {
    const val = Number(contribAmounts[goal.id]);
    if (!Number.isFinite(val) || val <= 0) {
      setFeedback({ kind: 'error', text: 'Enter a positive contribution amount.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await contributeToSavingsGoal(profile.uid, goal, val);
      setContribAmounts((p) => ({ ...p, [goal.id]: '' }));
      setFeedback({ kind: 'ok', text: `Added ${formatMoney(val, cur)} to ${goal.title}.` });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Contribution failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const total = Number(recTotalOwed) || 0;
      await createRecurringItem(profile.uid, {
        title: recTitle,
        kind: recKind,
        amount: Number(recAmount),
        frequency: recFreq,
        dueDay: recDueDay,
        totalOwed: total,
        remainingBalance: total,
        category: recCategory,
        active: true,
      });
      setRecTitle('');
      setRecAmount('');
      setRecTotalOwed('0');
      setFeedback({ kind: 'ok', text: 'Recurring schedule saved.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to create recurring item.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordRecurring = async (item: RecurringItemRecord) => {
    setBusy(true);
    setFeedback(null);
    try {
      await recordRecurringPayment(profile.uid, item);
      setFeedback({ kind: 'ok', text: `Recorded ${formatMoney(item.amount, cur)} for ${item.title}.` });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to record payment.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Finance Tracker</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Balance, cashflow, savings goals, recurring bills, and debt instalments
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              `lifetrack-finance-${today}.csv`,
              ['Date', 'Type', 'Category', 'Description', 'Amount', 'Currency', 'Method'],
              filteredTx.map((t) => [t.date, t.type, t.category, t.description, t.amount, cur, t.paymentMethod])
            )
          }
          disabled={filteredTx.length === 0}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Transactions CSV
        </button>
      </div>

      {/* Balance & Spending KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Account Balance</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {formatMoney(metrics.balance, cur)}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            {dailyLimit > 0 ? 'Today Spent vs Limit' : 'Today Spent'}
          </span>
          <span className="font-mono tabular-nums text-xl font-bold block">
            {formatMoney(metrics.dailySpend, cur)}
            {dailyLimit > 0 && (
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {' '}/ {formatMoney(dailyLimit, cur)}
              </span>
            )}
          </span>
          {dailyLimit > 0 && (
            <>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    overDailyLimit
                      ? 'bg-rose-600 dark:bg-rose-500'
                      : dailyLimitPct >= 80
                      ? 'bg-amber-500 dark:bg-amber-400'
                      : 'bg-teal-600 dark:bg-teal-500'
                  }`}
                  style={{ width: `${dailyLimitPct}%` }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-xs block ${
                  overDailyLimit
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {overDailyLimit
                  ? `Over daily cap by ${formatMoney(metrics.dailySpend - dailyLimit, cur)}`
                  : `${formatMoney(dailyLimit - metrics.dailySpend, cur)} left today`}
              </span>
            </>
          )}
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            {weeklyLimit > 0 ? 'Week Spent vs Limit' : 'Week Spent / Month'}
          </span>
          <span className="font-mono tabular-nums text-xl font-bold block">
            {formatMoney(metrics.weeklySpend, cur)}
            {weeklyLimit > 0 && (
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {' '}/ {formatMoney(weeklyLimit, cur)}
              </span>
            )}
          </span>
          {weeklyLimit > 0 && (
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  overWeeklyLimit
                    ? 'bg-rose-600 dark:bg-rose-500'
                    : weeklyLimitPct >= 80
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : 'bg-teal-600 dark:bg-teal-500'
                }`}
                style={{ width: `${weeklyLimitPct}%` }}
              />
            </div>
          )}
          <span
            className={`font-mono tabular-nums text-xs block ${
              overWeeklyLimit ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {weeklyLimit > 0
              ? overWeeklyLimit
                ? `Over by ${formatMoney(metrics.weeklySpend - weeklyLimit, cur)} · Mo: ${formatMoney(metrics.monthlySpend, cur)}`
                : `${formatMoney(weeklyLimit - metrics.weeklySpend, cur)} left · Mo: ${formatMoney(metrics.monthlySpend, cur)}`
              : `Mo: ${formatMoney(metrics.monthlySpend, cur)}`}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Week Savings vs Target</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {formatMoney(metrics.weeklySav, cur)}
          </span>
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Target: {formatMoney(profile.weeklySavingsTarget, cur)}
          </span>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        {(
          [
            ['transactions', 'Transactions'],
            ['savings', 'Savings Goals'],
            ['recurring', 'Recurring & Debts'],
            ['reports', 'Reports & Charts'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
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

      {tab === 'transactions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add/Edit Transaction Form */}
          <form
            onSubmit={handleTxSubmit}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">
              {editingTx ? 'Edit Transaction' : 'Record Transaction'}
            </h2>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['expense', 'income', 'savings'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    setTxType(tp);
                    setTxCategory(
                      tp === 'income'
                        ? INCOME_CATEGORIES[0]
                        : tp === 'savings'
                        ? 'Savings Contribution'
                        : EXPENSE_CATEGORIES[0]
                    );
                  }}
                  className={`py-2 rounded-md text-xs font-medium capitalize transition-colors ${
                    txType === tp
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Amount ({cur})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {(txType === 'income'
                  ? INCOME_CATEGORIES
                  : txType === 'savings'
                  ? ['Savings Contribution', 'Emergency Fund', 'Device/Goal Fund']
                  : EXPENSE_CATEGORIES
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Description
              </label>
              <input
                type="text"
                required
                maxLength={240}
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="e.g. Waakye lunch, Weekly pay, ECG prepaid"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Method
                </label>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="Mobile Money">Mobile Money</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank / Card">Bank / Card</option>
                  <option value="Account Transfer">Account Transfer</option>
                </select>
              </div>
            </div>

            {wouldExceedLimit && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                {wouldExceedDailyLimit && (
                  <p className="font-medium">
                    Daily limit alert: spend for {txDate} reaches {formatMoney(projectedDailySpend, cur)}, exceeding your{' '}
                    {formatMoney(dailyLimit, cur)} daily limit by{' '}
                    {formatMoney(projectedDailySpend - dailyLimit, cur)}.
                  </p>
                )}
                {wouldExceedWeeklyLimit && (
                  <p className="font-medium">
                    Weekly limit alert: projected spend {formatMoney(projectedWeeklySpend, cur)} exceeds your{' '}
                    {formatMoney(weeklyLimit, cur)} weekly limit by{' '}
                    {formatMoney(projectedWeeklySpend - weeklyLimit, cur)}.
                  </p>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmOverLimit}
                    onChange={(e) => setConfirmOverLimit(e.target.checked)}
                    className="w-4 h-4 accent-amber-600 shrink-0"
                  />
                  <span>Allow recording this expense above my spending limit</span>
                </label>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {editingTx ? 'Save Changes' : 'Add Transaction'}
              </button>
              {editingTx && (
                <button
                  type="button"
                  onClick={resetTxForm}
                  className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          {/* Transaction List */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['all', 'daily', 'weekly', 'monthly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriodFilter(p)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                      periodFilter === p
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
                className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="all">All Types</option>
                <option value="income">Income Only</option>
                <option value="expense">Expenses Only</option>
                <option value="savings">Savings Only</option>
              </select>
            </div>

            {filteredTx.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No recorded transactions match this filter
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Use the form to log your first income, expense, or savings transfer.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((tx) => (
                  <div
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 px-2 rounded-lg"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{tx.description}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono tabular-nums">{tx.date}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.paymentMethod}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-semibold ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.type === 'savings'
                            ? 'text-teal-600 dark:text-teal-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount, cur)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditTx(tx)}
                        aria-label="Edit transaction"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTx(tx.id)}
                        aria-label="Delete transaction"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'savings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateSavings}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">New Savings Goal</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Goal Title
              </label>
              <input
                type="text"
                required
                value={savTitle}
                onChange={(e) => setSavTitle(e.target.value)}
                placeholder="e.g. Emergency Reserve"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target ({cur})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={savTarget}
                  onChange={(e) => setSavTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Starting ({cur})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={savCurrent}
                  onChange={(e) => setSavCurrent(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Date (Optional)
              </label>
              <input
                type="date"
                value={savDeadline}
                onChange={(e) => setSavDeadline(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes
              </label>
              <input
                type="text"
                maxLength={400}
                value={savNotes}
                onChange={(e) => setSavNotes(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <PiggyBank className="w-4 h-4" />
              Create Savings Goal
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {savingsGoals.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No savings goals yet. Create your first savings fund (e.g., toward your {formatMoney(profile.weeklySavingsTarget, cur)} weekly target).
              </div>
            ) : (
              savingsGoals.map((g) => {
                const pct = Math.min(100, Math.round((g.currentAmount / Math.max(1, g.targetAmount)) * 100));
                return (
                  <div
                    key={g.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display text-base font-semibold">{g.title}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Status: {g.status}
                          {g.deadline ? ` · Target ${g.deadline}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {g.status === 'completed' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await reopenSavingsGoal(profile.uid, g.id);
                              await onRefresh();
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reopen
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteSavingsGoal(profile.uid, g.id);
                            await onRefresh();
                          }}
                          aria-label="Delete savings goal"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-mono tabular-nums">
                        <span>{formatMoney(g.currentAmount, cur)} saved</span>
                        <span>
                          {formatMoney(g.targetAmount, cur)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {g.status !== 'completed' && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          placeholder={`Add ${cur}`}
                          value={contribAmounts[g.id] || ''}
                          onChange={(e) =>
                            setContribAmounts((p) => ({ ...p, [g.id]: e.target.value }))
                          }
                          className="w-36 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleContribute(g)}
                          className="min-h-[40px] px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium"
                        >
                          Record Contribution
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'recurring' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateRecurring}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Add Recurring / Debt</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Title
              </label>
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="e.g. ECG Prepaid, Rent, Weekly Pay"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Type
                </label>
                <select
                  value={recKind}
                  onChange={(e) => setRecKind(e.target.value as RecurringKind)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="debt_instalment">Debt / Instalment</option>
                  <option value="bill">Recurring Bill</option>
                  <option value="income">Recurring Income</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Frequency
                </label>
                <select
                  value={recFreq}
                  onChange={(e) => setRecFreq(e.target.value as RecurringFrequency)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Instalment / Amount ({cur})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Due Day
                </label>
                <input
                  type="text"
                  required
                  value={recDueDay}
                  onChange={(e) => setRecDueDay(e.target.value)}
                  placeholder="Saturday or 1st"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            {recKind === 'debt_instalment' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Total Remaining Owed ({cur}, 0 if open-ended)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={recTotalOwed}
                  onChange={(e) => setRecTotalOwed(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <input
                type="text"
                required
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Repeat className="w-4 h-4" />
              Save Schedule
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {recurringItems.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No recurring bills, income schedules, or instalments configured yet.
              </div>
            ) : (
              recurringItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-semibold">{item.title}</h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {item.active ? 'Active' : 'Paused/Paid'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {formatMoney(item.amount, cur)} · {item.frequency} on {item.dueDay}
                      {item.kind === 'debt_instalment' && item.totalOwed > 0
                        ? ` · Remaining: ${formatMoney(item.remainingBalance, cur)} of ${formatMoney(item.totalOwed, cur)}`
                        : ''}
                      {item.lastPaidDate ? ` · Last recorded: ${item.lastPaidDate}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRecordRecurring(item)}
                      className="min-h-[40px] px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {item.kind === 'income' ? 'Log Payday' : 'Record Payment'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await toggleRecurringActive(profile.uid, item);
                        await onRefresh();
                      }}
                      className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      {item.active ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteRecurringItem(profile.uid, item.id);
                        await onRefresh();
                      }}
                      aria-label="Delete recurring item"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">14-Day Financial Flow</h2>
            <CashflowBarChart data={metrics.series} currency={cur} />
          </div>
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Expense Breakdown</h2>
            <CategoryBreakdownList items={metrics.categorySlices} currency={cur} />
          </div>
          <div className="lg:col-span-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm font-mono tabular-nums">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 block font-sans">
                Total Recorded Income
              </span>
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(metrics.totalIn, cur)}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 block font-sans">
                Total Recorded Expenses
              </span>
              <span className="text-lg font-bold text-rose-600 dark:text-rose-400">
                {formatMoney(metrics.totalOut, cur)}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 block font-sans">
                Total Recorded Savings
              </span>
              <span className="text-lg font-bold text-teal-600 dark:text-teal-400">
                {formatMoney(metrics.totalSav, cur)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
