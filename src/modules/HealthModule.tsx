import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Download,
  Droplets,
  Moon,
  Pill,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  HealthLogRecord,
  HealthRoutineRecord,
  SleepQuality,
  UserProfile,
} from '../types/lifetrack';
import {
  addWaterIncrement,
  createHealthRoutine,
  deleteHealthLog,
  deleteHealthRoutine,
  upsertDailyHealthLog,
} from '../services/lifetrackService';
import { exportRowsToCsv, getTodayIso } from '../lib/validation';

interface HealthProps {
  profile: UserProfile;
  healthLogs: HealthLogRecord[];
  routines: HealthRoutineRecord[];
  onRefresh: () => Promise<void>;
}

export const HealthModule: React.FC<HealthProps> = ({
  profile,
  healthLogs,
  routines,
  onRefresh,
}) => {
  const today = getTodayIso();
  const todayLog = useMemo(() => healthLogs.find((h) => h.date === today) || null, [healthLogs, today]);

  const [selectedDate, setSelectedDate] = useState(today);
  const existingForSelected = useMemo(
    () => healthLogs.find((h) => h.date === selectedDate) || null,
    [healthLogs, selectedDate]
  );

  const [waterMl, setWaterMl] = useState(() => String(todayLog?.waterMl ?? 0));
  const [sleepHours, setSleepHours] = useState(() => String(todayLog?.sleepHours ?? 0));
  const [sleepQuality, setSleepQuality] = useState<SleepQuality>(todayLog?.sleepQuality ?? 'good');
  const [exerciseMinutes, setExerciseMinutes] = useState(() => String(todayLog?.exerciseMinutes ?? 0));
  const [exerciseType, setExerciseType] = useState(() => todayLog?.exerciseType ?? '');
  const [steps, setSteps] = useState(() => String(todayLog?.steps ?? 0));
  const [habitsDone, setHabitsDone] = useState<string[]>(() => todayLog?.habitsCompleted ?? []);
  const [medsDone, setMedsDone] = useState<string[]>(() => todayLog?.medicineTaken ?? []);
  const [notes, setNotes] = useState(() => todayLog?.notes ?? '');

  // Routine / Medicine reminder form
  const [rtnTitle, setRtnTitle] = useState('');
  const [rtnKind, setRtnKind] = useState<'habit' | 'medicine'>('habit');
  const [rtnTime, setRtnTime] = useState('08:00');
  const [rtnDosage, setRtnDosage] = useState('');
  const [rtnReminder, setRtnReminder] = useState(true);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const loadDateIntoForm = (nextDate: string) => {
    setSelectedDate(nextDate);
    const rec = healthLogs.find((h) => h.date === nextDate);
    setWaterMl(String(rec?.waterMl ?? 0));
    setSleepHours(String(rec?.sleepHours ?? 0));
    setSleepQuality(rec?.sleepQuality ?? 'good');
    setExerciseMinutes(String(rec?.exerciseMinutes ?? 0));
    setExerciseType(rec?.exerciseType ?? '');
    setSteps(String(rec?.steps ?? 0));
    setHabitsDone(rec?.habitsCompleted ?? []);
    setMedsDone(rec?.medicineTaken ?? []);
    setNotes(rec?.notes ?? '');
  };

  const handleQuickWater = async (ml: number) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (todayLog) {
        await addWaterIncrement(profile.uid, todayLog.id, ml);
        if (selectedDate === today) {
          setWaterMl(String((todayLog.waterMl || 0) + ml));
        }
      } else {
        await upsertDailyHealthLog(profile.uid, null, {
          date: today,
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
        if (selectedDate === today) setWaterMl(String(ml));
      }
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to update water.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHealthLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await upsertDailyHealthLog(profile.uid, existingForSelected?.id ?? null, {
        date: selectedDate,
        waterMl: Number(waterMl) || 0,
        sleepHours: Number(sleepHours) || 0,
        sleepQuality,
        exerciseMinutes: Number(exerciseMinutes) || 0,
        exerciseType,
        steps: Number(steps) || 0,
        habitsCompleted: habitsDone,
        medicineTaken: medsDone,
        source: 'manual',
        notes,
      });
      setFeedback({ kind: 'ok', text: `Health log saved for ${selectedDate}.` });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Could not save health log.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await createHealthRoutine(profile.uid, {
        title: rtnTitle,
        kind: rtnKind,
        scheduleTime: rtnTime,
        dosageOrTarget: rtnDosage,
        reminderEnabled: rtnReminder,
        active: true,
      });
      setRtnTitle('');
      setRtnDosage('');
      setFeedback({ kind: 'ok', text: 'Routine / reminder added.' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Could not add routine.' });
    } finally {
      setBusy(false);
    }
  };

  // Real CSV health importer (supports standard Google Fit / Health Connect / generic CSV: date,steps,sleepHours,exerciseMinutes,waterMl)
  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) throw new Error('CSV must include a header row and at least one data row.');

      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const dateIdx = headers.findIndex((h) => h.includes('date'));
      if (dateIdx === -1) throw new Error('CSV must contain a "date" column (YYYY-MM-DD).');

      const stepsIdx = headers.findIndex((h) => h.includes('step'));
      const sleepIdx = headers.findIndex((h) => h.includes('sleep'));
      const exIdx = headers.findIndex((h) => h.includes('exercise') || h.includes('active'));
      const waterIdx = headers.findIndex((h) => h.includes('water'));

      let imported = 0;
      for (const line of lines.slice(1, 32)) {
        const cols = line.split(',').map((c) => c.trim());
        const d = cols[dateIdx];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
        const existing = healthLogs.find((h) => h.date === d);
        await upsertDailyHealthLog(profile.uid, existing?.id ?? null, {
          date: d,
          waterMl: waterIdx >= 0 ? Number(cols[waterIdx]) || 0 : existing?.waterMl || 0,
          sleepHours: sleepIdx >= 0 ? Number(cols[sleepIdx]) || 0 : existing?.sleepHours || 0,
          sleepQuality: existing?.sleepQuality || 'good',
          exerciseMinutes: exIdx >= 0 ? Number(cols[exIdx]) || 0 : existing?.exerciseMinutes || 0,
          exerciseType: existing?.exerciseType || 'Imported Activity',
          steps: stepsIdx >= 0 ? Number(cols[stepsIdx]) || 0 : existing?.steps || 0,
          habitsCompleted: existing?.habitsCompleted || [],
          medicineTaken: existing?.medicineTaken || [],
          source: 'imported_csv',
          notes: existing?.notes || 'Imported from health CSV',
        });
        imported++;
      }
      setFeedback({
        kind: 'ok',
        text: `Imported ${imported} health record${imported === 1 ? '' : 's'} from ${file.name}.`,
      });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'CSV import failed.' });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const toggleItem = (list: string[], setter: (v: string[]) => void, value: string) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  const habits = routines.filter((r) => r.kind === 'habit');
  const medicines = routines.filter((r) => r.kind === 'medicine');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Health & Daily Activity</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Water intake, sleep, walking & exercise, personal habits, and medicine reminders
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <Upload className="w-3.5 h-3.5 text-teal-600" />
            <span>Import Health CSV</span>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvImport} className="sr-only" />
          </label>
          <button
            type="button"
            disabled={healthLogs.length === 0}
            onClick={() =>
              exportRowsToCsv(
                `lifetrack-health-${today}.csv`,
                ['Date', 'Water(ml)', 'Sleep(h)', 'Quality', 'Exercise(min)', 'Steps', 'Habits', 'Medicine', 'Source'],
                healthLogs.map((h) => [
                  h.date,
                  h.waterMl,
                  h.sleepHours,
                  h.sleepQuality,
                  h.exerciseMinutes,
                  h.steps,
                  h.habitsCompleted.join('; '),
                  h.medicineTaken.join('; '),
                  h.source,
                ])
              )
            }
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Quick Hydration Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Droplets className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <div>
            <div className="text-sm font-semibold">Today’s Water Intake</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {todayLog?.waterMl ?? 0} ml recorded today
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {[250, 500, 750].map((ml) => (
            <button
              key={ml}
              type="button"
              disabled={busy}
              onClick={() => handleQuickWater(ml)}
              className="min-h-[40px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-mono font-medium transition-colors"
            >
              +{ml}ml
            </button>
          ))}
        </div>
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
        {/* Daily Activity Form */}
        <form
          onSubmit={handleSaveHealthLog}
          className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold">Daily Health Log</h2>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => loadDateIntoForm(e.target.value)}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Water (ml)
              </label>
              <input
                type="number"
                min="0"
                max="25000"
                value={waterMl}
                onChange={(e) => setWaterMl(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Sleep (hours)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Sleep Quality
              </label>
              <select
                value={sleepQuality}
                onChange={(e) => setSleepQuality(e.target.value as SleepQuality)}
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm capitalize"
              >
                <option value="poor">Poor</option>
                <option value="fair">Fair</option>
                <option value="good">Good</option>
                <option value="excellent">Excellent</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Exercise (min)
              </label>
              <input
                type="number"
                min="0"
                max="1440"
                value={exerciseMinutes}
                onChange={(e) => setExerciseMinutes(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Activity Type
              </label>
              <input
                type="text"
                value={exerciseType}
                onChange={(e) => setExerciseType(e.target.value)}
                placeholder="Walking, Jogging"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Walking Steps
              </label>
              <input
                type="number"
                min="0"
                max="200000"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {(habits.length > 0 || medicines.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              {habits.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Habits Completed
                  </span>
                  {habits.map((h) => (
                    <label key={h.id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={habitsDone.includes(h.title)}
                        onChange={() => toggleItem(habitsDone, setHabitsDone, h.title)}
                        className="w-4 h-4 accent-teal-600"
                      />
                      <span>{h.title}</span>
                    </label>
                  ))}
                </div>
              )}
              {medicines.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Medicines Taken
                  </span>
                  {medicines.map((m) => (
                    <label key={m.id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={medsDone.includes(m.title)}
                        onChange={() => toggleItem(medsDone, setMedsDone, m.title)}
                        className="w-4 h-4 accent-teal-600"
                      />
                      <span>
                        {m.title} ({m.scheduleTime})
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional health notes"
            className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Activity className="w-4 h-4" />
            Save Daily Log
          </button>
        </form>

        {/* Habits & Medicine Reminders + History */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleCreateRoutine}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">
              Personal Habits & Medicine Reminders
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={rtnTitle}
                onChange={(e) => setRtnTitle(e.target.value)}
                placeholder="e.g. Morning Stretch or Vitamin D"
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <select
                value={rtnKind}
                onChange={(e) => setRtnKind(e.target.value as 'habit' | 'medicine')}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="habit">Personal Habit</option>
                <option value="medicine">Medicine Reminder</option>
              </select>
              <input
                type="time"
                value={rtnTime}
                onChange={(e) => setRtnTime(e.target.value)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
              <input
                type="text"
                value={rtnDosage}
                onChange={(e) => setRtnDosage(e.target.value)}
                placeholder="Dosage or target (optional)"
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rtnReminder}
                  onChange={(e) => setRtnReminder(e.target.checked)}
                  className="w-4 h-4 accent-teal-600"
                />
                <span>Show active reminder</span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Routine
              </button>
            </div>

            {routines.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                {routines.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {r.kind === 'medicine' ? (
                        <Pill className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <Bell className="w-4 h-4 text-teal-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{r.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {r.kind} · {r.scheduleTime}
                          {r.dosageOrTarget ? ` · ${r.dosageOrTarget}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteHealthRoutine(profile.uid, r.id);
                        await onRefresh();
                      }}
                      aria-label="Delete routine"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold">Recent Health Logs</h2>
            {healthLogs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                No health logs recorded yet. Log today’s metrics or import a CSV export.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {healthLogs.slice(0, 14).map((h) => (
                  <div key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium font-mono tabular-nums">{h.date}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-2 flex-wrap">
                        <span>{h.waterMl}ml water</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Moon className="w-3 h-3" />
                          {h.sleepHours}h ({h.sleepQuality})
                        </span>
                        <span>·</span>
                        <span>{h.exerciseMinutes}m exercise</span>
                        <span>·</span>
                        <span>{h.steps} steps</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteHealthLog(profile.uid, h.id);
                        await onRefresh();
                      }}
                      aria-label="Delete health log"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
