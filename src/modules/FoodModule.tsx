import React, { useMemo, useState } from 'react';
import {
  Camera,
  Download,
  Droplets,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FoodLogRecord, MealType, UserProfile } from '../types/lifetrack';
import {
  createFoodLog,
  deleteFoodLog,
  fetchMealPhoto,
} from '../services/lifetrackService';
import {
  compressMealPhoto,
  exportRowsToCsv,
  formatMoney,
  getCurrentTimeHHMM,
  getStartOfWeekIso,
  getTodayIso,
} from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { CategoryBreakdownList } from '../components/Charts';

const FOOD_CATEGORIES = [
  'Local Meal',
  'Home Cooked',
  'Restaurant / Fast Food',
  'Groceries / Snacks',
  'Beverage / Water',
  'Fruits',
  'Other',
];

interface FoodProps {
  profile: UserProfile;
  foodLogs: FoodLogRecord[];
  todayWaterMl?: number;
  todayExpense?: number;
  weekExpense?: number;
  onQuickWater?: (ml: number) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const FoodModule: React.FC<FoodProps> = ({
  profile,
  foodLogs,
  todayWaterMl = 0,
  todayExpense = 0,
  weekExpense = 0,
  onQuickWater,
  onRefresh,
}) => {
  const { getIdToken } = useAuth();
  const cur = profile.currency;
  const today = getTodayIso();
  const weekStart = getStartOfWeekIso();

  const [mealType, setMealType] = useState<MealType>('lunch');
  const [items, setItems] = useState('');
  const [category, setCategory] = useState(FOOD_CATEGORIES[0]);
  const [cost, setCost] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(getCurrentTimeHHMM());
  const [notes, setNotes] = useState('');
  const [alsoLogExpense, setAlsoLogExpense] = useState(true);

  const [cal, setCal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [isEstimate, setIsEstimate] = useState(false);

  const [confirmOverLimit, setConfirmOverLimit] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [estimating, setEstimating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waterBusy, setWaterBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState<{ title: string; url: string } | null>(null);
  const [period, setPeriod] = useState<'all' | 'today' | 'week'>('all');

  const dailyLimit = profile.dailySpendingLimit ?? 30;
  const weeklyLimit = profile.weeklySpendingLimit ?? 120;
  const enteredCost = Number(cost) || 0;
  const isLoggedAsExpense = alsoLogExpense && enteredCost > 0;
  const projectedDailySpend = date === today ? todayExpense + enteredCost : enteredCost;
  const projectedWeeklySpend = date >= weekStart ? weekExpense + enteredCost : weekExpense;
  const wouldExceedDailyLimit =
    dailyLimit > 0 && isLoggedAsExpense && date === today && projectedDailySpend > dailyLimit;
  const wouldExceedWeeklyLimit =
    weeklyLimit > 0 && isLoggedAsExpense && date >= weekStart && projectedWeeklySpend > weeklyLimit;
  const wouldExceedLimit = wouldExceedDailyLimit || wouldExceedWeeklyLimit;

  const stats = useMemo(() => {
    let todayCost = 0;
    let weekCost = 0;
    let todayCal = 0;
    let weekCal = 0;
    const catMap = new Map<string, { amount: number; count: number }>();

    for (const f of foodLogs) {
      if (f.date === today) {
        todayCost += f.cost;
        todayCal += f.estimatedCalories || 0;
      }
      if (f.date >= weekStart) {
        weekCost += f.cost;
        weekCal += f.estimatedCalories || 0;
      }
      if (f.cost > 0) {
        const prev = catMap.get(f.category) || { amount: 0, count: 0 };
        catMap.set(f.category, { amount: prev.amount + f.cost, count: prev.count + 1 });
      }
    }

    const slices = Array.from(catMap.entries())
      .map(([categoryName, v]) => ({ category: categoryName, ...v }))
      .sort((a, b) => b.amount - a.amount);

    return { todayCost, weekCost, todayCal, weekCal, slices };
  }, [foodLogs, today, weekStart]);

  const filtered = useMemo(() => {
    return foodLogs.filter((f) => {
      if (period === 'today') return f.date === today;
      if (period === 'week') return f.date >= weekStart;
      return true;
    });
  }, [foodLogs, period, today, weekStart]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const compressed = await compressMealPhoto(file);
      setPhotoDataUrl(compressed);
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Photo compression failed.' });
    }
  };

  const handleEstimateNutrition = async () => {
    if (!items.trim()) {
      setFeedback({ kind: 'error', text: 'Enter the food or drink items before estimating nutrition.' });
      return;
    }
    setEstimating(true);
    setFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/ai/estimate-nutrition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items, mealType, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Estimation failed.');

      setCal(String(data.estimatedCalories));
      setProtein(String(data.proteinG));
      setCarbs(String(data.carbsG));
      setFat(String(data.fatG));
      setIsEstimate(true);
      setFeedback({
        kind: 'ok',
        text: `Estimated nutrition filled (${data.assumptionNote}) — labeled as an estimate.`,
      });
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Could not estimate nutrition.' });
    } finally {
      setEstimating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (wouldExceedLimit && !confirmOverLimit) {
      const reasons: string[] = [];
      if (wouldExceedDailyLimit) {
        reasons.push(
          `today's spending to ${formatMoney(projectedDailySpend, cur)} (over your ${formatMoney(
            dailyLimit,
            cur
          )} daily cap)`
        );
      }
      if (wouldExceedWeeklyLimit) {
        reasons.push(
          `weekly spending to ${formatMoney(projectedWeeklySpend, cur)} (over your ${formatMoney(
            weeklyLimit,
            cur
          )} weekly cap)`
        );
      }
      setFeedback({
        kind: 'error',
        text: `Logging this meal expense brings ${reasons.join(' and ')}. Confirm below to continue.`,
      });
      return;
    }
    setBusy(true);
    try {
      await createFoodLog(
        profile.uid,
        {
          mealType,
          items,
          category,
          cost: Number(cost) || 0,
          estimatedCalories: cal ? Number(cal) : undefined,
          proteinG: protein ? Number(protein) : undefined,
          carbsG: carbs ? Number(carbs) : undefined,
          fatG: fat ? Number(fat) : undefined,
          isNutritionEstimated: isEstimate || Boolean(cal || protein || carbs || fat),
          date,
          time,
          notes,
        },
        photoDataUrl || undefined,
        alsoLogExpense && (Number(cost) || 0) > 0
      );

      setItems('');
      setCost('');
      setNotes('');
      setCal('');
      setProtein('');
      setCarbs('');
      setFat('');
      setIsEstimate(false);
      setPhotoDataUrl('');
      setConfirmOverLimit(false);
      setFeedback({ kind: 'ok', text: 'Meal log saved.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to log meal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPhoto = async (food: FoodLogRecord) => {
    if (!food.photoId) return;
    const photo = await fetchMealPhoto(profile.uid, food.photoId);
    if (photo) {
      setViewingPhoto({ title: food.items, url: photo.dataUrl });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Food & Drink Tracker</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Log meals, drinks, food spending, photos, and optional nutritional estimates
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              `lifetrack-food-${today}.csv`,
              ['Date', 'Time', 'Meal Type', 'Items', 'Category', 'Cost', 'Est. Calories', 'Protein(g)', 'Carbs(g)', 'Fat(g)', 'Estimated?'],
              filtered.map((f) => [
                f.date,
                f.time,
                f.mealType,
                f.items,
                f.category,
                f.cost,
                f.estimatedCalories ?? '',
                f.proteinG ?? '',
                f.carbsG ?? '',
                f.fatG ?? '',
                f.isNutritionEstimated,
              ])
            )
          }
          disabled={filtered.length === 0}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Food CSV
        </button>
      </div>

      {/* Food Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Today Food Spend</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {formatMoney(stats.todayCost, cur)}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">This Week Food Spend</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {formatMoney(stats.weekCost, cur)}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Today Est. Calories</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {stats.todayCal} kcal
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Week Est. Calories</span>
          <span className="font-mono tabular-nums text-xl font-bold mt-1 block">
            {stats.weekCal} kcal
          </span>
        </div>
      </div>

      {onQuickWater && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 block">
                Today&apos;s Water Consumption
              </span>
              <span className="font-mono tabular-nums text-sm font-semibold">
                {todayWaterMl} ml ({(todayWaterMl / 1000).toFixed(2)} L)
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={waterBusy}
              onClick={async () => {
                setWaterBusy(true);
                setFeedback(null);
                try {
                  await onQuickWater(250);
                  setFeedback({ kind: 'ok', text: 'Added 250 ml to today’s water intake.' });
                } catch (err: unknown) {
                  setFeedback({
                    kind: 'error',
                    text: err instanceof Error ? err.message : 'Unable to log water.',
                  });
                } finally {
                  setWaterBusy(false);
                }
              }}
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium font-mono tabular-nums"
            >
              +250 ml
            </button>
            <button
              type="button"
              disabled={waterBusy}
              onClick={async () => {
                setWaterBusy(true);
                setFeedback(null);
                try {
                  await onQuickWater(500);
                  setFeedback({ kind: 'ok', text: 'Added 500 ml to today’s water intake.' });
                } catch (err: unknown) {
                  setFeedback({
                    kind: 'error',
                    text: err instanceof Error ? err.message : 'Unable to log water.',
                  });
                } finally {
                  setWaterBusy(false);
                }
              }}
              className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium font-mono tabular-nums"
            >
              +500 ml
            </button>
          </div>
        </div>
      )}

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
        {/* Log Meal Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Record Food or Drink</h2>

          <div className="grid grid-cols-2 gap-3">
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
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              What did you eat or drink?
            </label>
            <input
              type="text"
              required
              maxLength={300}
              value={items}
              onChange={(e) => setItems(e.target.value)}
              placeholder="e.g. Jollof rice with grilled chicken and water"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Cost ({cur})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Time
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={alsoLogExpense}
              onChange={(e) => setAlsoLogExpense(e.target.checked)}
              className="w-4 h-4 accent-teal-600"
            />
            <span>Also record cost as a Food & Drinks expense in Finance</span>
          </label>

          {wouldExceedLimit && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              {wouldExceedDailyLimit && (
                <p className="font-medium">
                  Daily limit alert: today&apos;s spending reaches {formatMoney(projectedDailySpend, cur)}, exceeding your{' '}
                  {formatMoney(dailyLimit, cur)} daily limit.
                </p>
              )}
              {wouldExceedWeeklyLimit && (
                <p className="font-medium">
                  Weekly limit alert: weekly spending reaches {formatMoney(projectedWeeklySpend, cur)}, exceeding your{' '}
                  {formatMoney(weeklyLimit, cur)} weekly limit.
                </p>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmOverLimit}
                  onChange={(e) => setConfirmOverLimit(e.target.checked)}
                  className="w-4 h-4 accent-amber-600 shrink-0"
                />
                <span>Allow recording this food expense above my spending limit</span>
              </label>
            </div>
          )}

          {/* Optional Nutrition Estimates */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Optional Nutritional Estimates
              </span>
              <button
                type="button"
                disabled={estimating}
                onClick={handleEstimateNutrition}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                {estimating ? 'Estimating...' : 'AI Estimate'}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <input
                type="number"
                min="0"
                placeholder="kcal"
                value={cal}
                onChange={(e) => setCal(e.target.value)}
                className="min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
              <input
                type="number"
                min="0"
                placeholder="Prot (g)"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
              <input
                type="number"
                min="0"
                placeholder="Carb (g)"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
              <input
                type="number"
                min="0"
                placeholder="Fat (g)"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Photo Upload */}
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Camera className="w-4 h-4 text-teal-600" />
              <span>{photoDataUrl ? 'Change Meal Photo' : 'Attach Meal Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoSelect}
                className="sr-only"
              />
            </label>
            {photoDataUrl && (
              <div className="relative inline-block ml-3">
                <img
                  src={photoDataUrl}
                  alt="Meal preview"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl('')}
                  aria-label="Remove photo"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <input
            type="text"
            maxLength={400}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes (portion size, restaurant, feeling)"
            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Save Meal Entry
          </button>
        </form>

        {/* Meal History + Category Spend */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold">Meal History</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['all', 'today', 'week'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                      period === p
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No meals or drinks recorded for this period yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((f) => (
                  <div key={f.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-medium">{f.items}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span className="capitalize">{f.mealType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{f.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {f.date} {f.time}
                        </span>
                        {f.estimatedCalories !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              ~{f.estimatedCalories} kcal (Est.)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-semibold">
                        {formatMoney(f.cost, cur)}
                      </span>
                      {f.hasPhoto && f.photoId && (
                        <button
                          type="button"
                          onClick={() => handleOpenPhoto(f)}
                          aria-label="View meal photo"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-teal-600 dark:text-teal-400"
                        >
                          <ImageIcon className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteFoodLog(profile.uid, f);
                          await onRefresh();
                        }}
                        aria-label="Delete meal log"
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

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Food Spending by Category</h2>
            <CategoryBreakdownList
              items={stats.slices}
              currency={cur}
              emptyLabel="Log meals with a cost to see your food category breakdown."
            />
          </div>
        </div>
      </div>

      {/* Photo Preview Modal */}
      {viewingPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold truncate">{viewingPhoto.title}</h3>
              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={viewingPhoto.url}
              alt={viewingPhoto.title}
              referrerPolicy="no-referrer"
              className="w-full rounded-xl object-cover max-h-80"
            />
          </div>
        </div>
      )}
    </div>
  );
};
