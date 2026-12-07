import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, Download, Plus, RotateCcw, Target, Trash2 } from 'lucide-react';
import { GoalRecord, GoalTimeframe, UserProfile } from '../types/lifetrack';
import {
  createGoal,
  deleteGoal,
  reopenGoal,
  updateGoalProgress,
} from '../services/lifetrackService';
import { exportRowsToCsv, getTodayIso } from '../lib/validation';

interface GoalsProps {
  profile: UserProfile;
  goals: GoalRecord[];
  onRefresh: () => Promise<void>;
}

export const GoalsModule: React.FC<GoalsProps> = ({ profile, goals, onRefresh }) => {
  const today = getTodayIso();

  const [timeframeFilter, setTimeframeFilter] = useState<'all' | GoalTimeframe>('all');
  const [title, setTitle] = useState('');
  const [timeframe, setTimeframe] = useState<GoalTimeframe>('weekly');
  const [category, setCategory] = useState('Savings & Finance');
  const [targetValue, setTargetValue] = useState('');
  const [currentValue, setCurrentValue] = useState('0');
  const [unit, setUnit] = useState(profile.currency);
  const [dueDate, setDueDate] = useState(today);
  const [reminderTime, setReminderTime] = useState('09:00');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [notes, setNotes] = useState('');

  const [progressInputs, setProgressInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const filtered = useMemo(() => {
    return goals.filter((g) => (timeframeFilter === 'all' ? true : g.timeframe === timeframeFilter));
  }, [goals, timeframeFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const target = Number(targetValue);
      const current = Number(currentValue) || 0;
      await createGoal(profile.uid, {
        title,
        timeframe,
        category,
        targetValue: target,
        currentValue: current,
        unit,
        dueDate,
        reminderTime,
        reminderEnabled,
        status: current >= target ? 'completed' : 'active',
        notes,
      });
      setTitle('');
      setTargetValue('');
      setCurrentValue('0');
      setNotes('');
      setFeedback({ kind: 'ok', text: 'Goal created.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to create goal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProgress = async (goal: GoalRecord) => {
    const val = Number(progressInputs[goal.id]);
    if (!Number.isFinite(val) || val < 0) {
      setFeedback({ kind: 'error', text: 'Enter a valid progress number.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await updateGoalProgress(profile.uid, goal, val);
      setProgressInputs((p) => ({ ...p, [goal.id]: '' }));
      setFeedback({ kind: 'ok', text: 'Goal progress updated.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const requestNotificationReminder = async (goal: GoalRecord) => {
    if (!('Notification' in window)) {
      setFeedback({ kind: 'error', text: 'Notifications are not supported in this browser.' });
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('LIFETRACK Goal Reminder', {
        body: `${goal.title}: ${goal.currentValue}/${goal.targetValue} ${goal.unit} (Due ${goal.dueDate})`,
      });
      setFeedback({ kind: 'ok', text: 'Browser notification sent and enabled.' });
    } else {
      setFeedback({ kind: 'error', text: 'Notification permission was denied by the browser.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Goals & Planning</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Daily, weekly, and monthly targets with progress bars and reminders
          </p>
        </div>
        <button
          type="button"
          disabled={goals.length === 0}
          onClick={() =>
            exportRowsToCsv(
              `lifetrack-goals-${today}.csv`,
              ['Title', 'Timeframe', 'Category', 'Current', 'Target', 'Unit', 'Due Date', 'Status'],
              goals.map((g) => [
                g.title,
                g.timeframe,
                g.category,
                g.currentValue,
                g.targetValue,
                g.unit,
                g.dueDate,
                g.status,
              ])
            )
          }
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Goals CSV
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
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Create Goal</h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Goal Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`e.g. Save ${profile.currency}${profile.weeklySavingsTarget} this week`}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Timeframe
              </label>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as GoalTimeframe)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm capitalize"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Current
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Unit
              </label>
              <input
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="GH₵ / km"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Due Date
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Reminder Time
              </label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
              className="w-4 h-4 accent-teal-600"
            />
            <span>Enable reminder indicator</span>
          </label>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Plan notes (optional)"
            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Save Goal
          </button>
        </form>

        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
            {(['all', 'daily', 'weekly', 'monthly'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframeFilter(tf)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize ${
                  timeframeFilter === tf
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Target className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No goals in this timeframe yet. Add a daily, weekly, or monthly goal.
              </p>
            </div>
          ) : (
            filtered.map((g) => {
              const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
              return (
                <div
                  key={g.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-semibold">{g.title}</h3>
                        {g.status === 'completed' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {g.timeframe} · {g.category} · Due {g.dueDate}
                        {g.reminderEnabled && g.reminderTime ? ` · Reminder ${g.reminderTime}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {g.reminderEnabled && (
                        <button
                          type="button"
                          onClick={() => requestNotificationReminder(g)}
                          aria-label="Send reminder notification"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-teal-600"
                        >
                          <Bell className="w-4 h-4" />
                        </button>
                      )}
                      {g.status === 'completed' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await reopenGoal(profile.uid, g.id);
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
                          await deleteGoal(profile.uid, g.id);
                          await onRefresh();
                        }}
                        aria-label="Delete goal"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-mono tabular-nums">
                      <span>
                        {g.currentValue} / {g.targetValue} {g.unit}
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          g.status === 'completed'
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-teal-600 dark:bg-teal-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {g.status !== 'completed' && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder={`Set current (${g.unit})`}
                        value={progressInputs[g.id] ?? ''}
                        onChange={(e) =>
                          setProgressInputs((p) => ({ ...p, [g.id]: e.target.value }))
                        }
                        className="w-40 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleUpdateProgress(g)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium"
                      >
                        Update Progress
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
