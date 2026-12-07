import React, { useState } from 'react';
import { X } from 'lucide-react';
import { MealType, TransactionType, UserProfile } from '../types/lifetrack';
import {
  addWaterIncrement,
  createFoodLog,
  createGoal,
  createJournalEntry,
  createTransaction,
  upsertDailyHealthLog,
} from '../services/lifetrackService';
import { formatMoney, getCurrentTimeHHMM, getTodayIso } from '../lib/validation';

export type QuickAddKind = 'expense' | 'income' | 'food' | 'health' | 'journal' | 'goal';

interface QuickAddProps {
  kind: QuickAddKind | null;
  profile: UserProfile;
  todayHealthId: string | null;
  todayExpense?: number;
  weekExpense?: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const QuickAddModal: React.FC<QuickAddProps> = ({
  kind,
  profile,
  todayHealthId,
  todayExpense = 0,
  weekExpense = 0,
  onClose,
  onSaved,
}) => {
  const today = getTodayIso();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('General');
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [waterMl, setWaterMl] = useState('500');
  const [notes, setNotes] = useState('');
  const [confirmOverLimit, setConfirmOverLimit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!kind) return null;

  const dailyLimit = profile.dailySpendingLimit ?? 30;
  const weeklyLimit = profile.weeklySpendingLimit ?? 120;
  const enteredAmount = Number(amount) || 0;
  const isSpendEntry = kind === 'expense' || (kind === 'food' && enteredAmount > 0);
  const projectedDailySpend = todayExpense + enteredAmount;
  const projectedWeeklySpend = weekExpense + enteredAmount;
  const wouldExceedDailyLimit =
    dailyLimit > 0 && isSpendEntry && enteredAmount > 0 && projectedDailySpend > dailyLimit;
  const wouldExceedWeeklyLimit =
    weeklyLimit > 0 && isSpendEntry && enteredAmount > 0 && projectedWeeklySpend > weeklyLimit;
  const wouldExceedLimit = wouldExceedDailyLimit || wouldExceedWeeklyLimit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (wouldExceedLimit && !confirmOverLimit) {
      const reasons: string[] = [];
      if (wouldExceedDailyLimit) {
        reasons.push(
          `daily spend to ${formatMoney(projectedDailySpend, profile.currency)} (over your ${formatMoney(
            dailyLimit,
            profile.currency
          )} daily limit)`
        );
      }
      if (wouldExceedWeeklyLimit) {
        reasons.push(
          `weekly spend to ${formatMoney(projectedWeeklySpend, profile.currency)} (over your ${formatMoney(
            weeklyLimit,
            profile.currency
          )} weekly limit)`
        );
      }
      setError(`This brings your ${reasons.join(' and ')}.`);
      return;
    }
    setBusy(true);
    try {
      if (kind === 'expense' || kind === 'income') {
        await createTransaction(profile.uid, {
          type: kind as TransactionType,
          amount: Number(amount),
          category: category || (kind === 'income' ? 'Salary / Income' : 'General'),
          description: title,
          date: today,
          paymentMethod: 'Mobile Money',
        });
      } else if (kind === 'food') {
        const costNum = Number(amount) || 0;
        await createFoodLog(
          profile.uid,
          {
            mealType,
            items: title,
            category: 'Local Meal',
            cost: costNum,
            isNutritionEstimated: false,
            date: today,
            time: getCurrentTimeHHMM(),
            notes,
          },
          undefined,
          costNum > 0
        );
      } else if (kind === 'health') {
        const ml = Number(waterMl) || 250;
        if (todayHealthId) {
          await addWaterIncrement(profile.uid, todayHealthId, ml);
        } else {
          await upsertDailyHealthLog(profile.uid, null, {
            date: today,
            waterMl: ml,
            sleepHours: 0,
            sleepQuality: 'good',
            exerciseMinutes: 0,
            steps: 0,
            habitsCompleted: [],
            medicineTaken: [],
            source: 'manual',
            notes: '',
          });
        }
      } else if (kind === 'journal') {
        await createJournalEntry(profile.uid, {
          date: today,
          title,
          notes: notes || title,
          activities: '',
          mood: 'calm',
          placeName: profile.startingLocation,
          locationCapturedWithConsent: false,
        });
      } else if (kind === 'goal') {
        await createGoal(profile.uid, {
          title,
          timeframe: 'weekly',
          category: 'Personal',
          targetValue: Number(amount) || 1,
          currentValue: 0,
          unit: profile.currency,
          dueDate: today,
          reminderTime: '09:00',
          reminderEnabled: true,
          status: 'active',
          notes,
        });
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold capitalize">Quick Add {kind}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {kind !== 'health' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {kind === 'food' ? 'Meal / Drink Items' : kind === 'goal' ? 'Goal Title' : 'Title / Description'}
              </label>
              <input
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          {(kind === 'expense' || kind === 'income' || kind === 'food' || kind === 'goal') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {kind === 'goal'
                  ? 'Target Value'
                  : `Amount / Cost (${profile.currency})`}
              </label>
              <input
                type="number"
                step="0.01"
                min={kind === 'food' ? '0' : '0.01'}
                required={kind !== 'food'}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          )}

          {(kind === 'expense' || kind === 'income') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={kind === 'income' ? 'Salary / Income' : 'Food & Drinks, Transport...'}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          {kind === 'food' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Meal Type
              </label>
              <select
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm capitalize"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
                <option value="drink">Drink</option>
              </select>
            </div>
          )}

          {kind === 'health' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Add Water Intake (ml)
              </label>
              <input
                type="number"
                min="50"
                max="5000"
                required
                value={waterMl}
                onChange={(e) => setWaterMl(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          )}

          {kind === 'journal' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes
              </label>
              <textarea
                rows={3}
                required
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          {wouldExceedLimit && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              {wouldExceedDailyLimit && (
                <p className="font-medium">
                  Daily limit alert: projected spend today {formatMoney(projectedDailySpend, profile.currency)} exceeds your{' '}
                  {formatMoney(dailyLimit, profile.currency)} daily cap.
                </p>
              )}
              {wouldExceedWeeklyLimit && (
                <p className="font-medium">
                  Weekly limit alert: projected spend {formatMoney(projectedWeeklySpend, profile.currency)} exceeds your{' '}
                  {formatMoney(weeklyLimit, profile.currency)} weekly cap.
                </p>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmOverLimit}
                  onChange={(e) => setConfirmOverLimit(e.target.checked)}
                  className="w-4 h-4 accent-amber-600 shrink-0"
                />
                <span>Allow exceeding spending limit</span>
              </label>
            </div>
          )}

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
          >
            {busy ? 'Saving...' : 'Save Entry'}
          </button>
        </form>
      </div>
    </div>
  );
};
