import React, { useMemo, useState } from 'react';
import { Bot, Lock, Send, Sparkles } from 'lucide-react';
import {
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  RecurringItemRecord,
  SavingsGoalRecord,
  TransactionRecord,
  UserProfile,
} from '../types/lifetrack';
import { useAuth } from '../context/AuthContext';
import { getStartOfMonthIso, getStartOfWeekIso, getTodayIso } from '../lib/validation';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

interface AssistantProps {
  profile: UserProfile;
  transactions: TransactionRecord[];
  savingsGoals: SavingsGoalRecord[];
  recurringItems: RecurringItemRecord[];
  foodLogs: FoodLogRecord[];
  healthLogs: HealthLogRecord[];
  inventoryItems: InventoryItemRecord[];
  journalEntries: JournalEntryRecord[];
  goals: GoalRecord[];
}

const SUGGESTED_PROMPTS = [
  'Analyze my spending patterns and check how close I am to my weekly savings target.',
  'Summarize what I have eaten recently and how much I spent on food.',
  'Review my sleep, water intake, and exercise logs and highlight gaps.',
  'Check my recurring bills, debt schedules, and upcoming warranties or goals.',
];

export const AssistantModule: React.FC<AssistantProps> = ({
  profile,
  transactions,
  savingsGoals,
  recurringItems,
  foodLogs,
  healthLogs,
  inventoryItems,
  journalEntries,
  goals,
}) => {
  const { getIdToken } = useAuth();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowed = profile.privacySettings.aiAllowedModules;
  const aiEnabled = profile.privacySettings.aiAssistantEnabled;

  // Build strict, privacy-scoped context from actual Firestore records only
  const scopedContext = useMemo(() => {
    const today = getTodayIso();
    const weekStart = getStartOfWeekIso();
    const monthStart = getStartOfMonthIso();

    const ctx: Record<string, unknown> = {
      today,
      weekStart,
      monthStart,
      profileSettings: {
        currency: profile.currency,
        weeklyIncome: profile.weeklyIncome,
        paymentDay: profile.paymentDay,
        weeklySavingsTarget: profile.weeklySavingsTarget,
        weeklySpendingLimit: profile.weeklySpendingLimit ?? 120,
        dailySpendingLimit: profile.dailySpendingLimit ?? 30,
        startingLocation: profile.startingLocation,
        startingBalance: profile.startingBalance,
      },
      permittedModules: allowed,
    };

    if (allowed.includes('finance') && profile.privacySettings.trackFinance) {
      const totalIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const totalExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      const totalSavings = transactions.filter((t) => t.type === 'savings').reduce((s, t) => s + t.amount, 0);
      const todayExpense = transactions
        .filter((t) => t.type === 'expense' && t.date === today)
        .reduce((s, t) => s + t.amount, 0);
      const weekExpense = transactions
        .filter((t) => t.type === 'expense' && t.date >= weekStart)
        .reduce((s, t) => s + t.amount, 0);
      const weeklyLimit = profile.weeklySpendingLimit ?? 120;
      const dailyLimit = profile.dailySpendingLimit ?? 30;
      ctx.finance = {
        calculatedBalance: profile.startingBalance + totalIncome - totalExpense - totalSavings,
        todayExpense,
        dailySpendingLimit: dailyLimit,
        dailySpendingLimitRemaining: dailyLimit > 0 ? dailyLimit - todayExpense : null,
        weekExpense,
        weeklySpendingLimit: weeklyLimit,
        weeklySpendingLimitRemaining: weeklyLimit > 0 ? weeklyLimit - weekExpense : null,
        totalRecordedTransactions: transactions.length,
        recentTransactions: transactions.slice(0, 60).map((t) => ({
          date: t.date,
          type: t.type,
          amount: t.amount,
          category: t.category,
          description: t.description,
        })),
        savingsGoals: savingsGoals.map((g) => ({
          title: g.title,
          currentAmount: g.currentAmount,
          targetAmount: g.targetAmount,
          status: g.status,
          deadline: g.deadline,
        })),
        recurringAndDebts: recurringItems.map((r) => ({
          title: r.title,
          kind: r.kind,
          amount: r.amount,
          frequency: r.frequency,
          dueDay: r.dueDay,
          remainingBalance: r.remainingBalance,
          active: r.active,
        })),
      };
    }

    if (allowed.includes('food') && profile.privacySettings.trackFood) {
      ctx.food = {
        totalFoodLogs: foodLogs.length,
        recentMeals: foodLogs.slice(0, 50).map((f) => ({
          date: f.date,
          time: f.time,
          mealType: f.mealType,
          items: f.items,
          category: f.category,
          cost: f.cost,
          estimatedCalories: f.estimatedCalories,
          isNutritionEstimated: f.isNutritionEstimated,
        })),
      };
    }

    if (allowed.includes('health') && profile.privacySettings.trackHealth) {
      ctx.health = {
        totalHealthLogs: healthLogs.length,
        recentHealthLogs: healthLogs.slice(0, 30).map((h) => ({
          date: h.date,
          waterMl: h.waterMl,
          sleepHours: h.sleepHours,
          sleepQuality: h.sleepQuality,
          exerciseMinutes: h.exerciseMinutes,
          steps: h.steps,
          habitsCompleted: h.habitsCompleted,
          medicineTaken: h.medicineTaken,
        })),
      };
    }

    if (allowed.includes('inventory') && profile.privacySettings.trackInventory) {
      ctx.inventory = inventoryItems.slice(0, 40).map((i) => ({
        name: i.name,
        category: i.category,
        purchaseDate: i.purchaseDate,
        purchasePrice: i.purchasePrice,
        warrantyExpiry: i.warrantyExpiry,
        nextMaintenanceDate: i.nextMaintenanceDate,
        condition: i.condition,
      }));
    }

    if (allowed.includes('journal') && profile.privacySettings.trackJournal) {
      ctx.journal = journalEntries.slice(0, 20).map((j) => ({
        date: j.date,
        title: j.title,
        mood: j.mood,
        placeName: j.placeName,
        activities: j.activities,
      }));
    }

    if (allowed.includes('goals')) {
      ctx.goals = goals.slice(0, 30).map((g) => ({
        title: g.title,
        timeframe: g.timeframe,
        currentValue: g.currentValue,
        targetValue: g.targetValue,
        unit: g.unit,
        dueDate: g.dueDate,
        status: g.status,
      }));
    }

    return ctx;
  }, [profile, allowed, transactions, savingsGoals, recurringItems, foodLogs, healthLogs, inventoryItems, journalEntries, goals]);

  const askAssistant = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    setError(null);
    setLoading(true);
    const userMsg: ChatMessage = {
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');

    try {
      const token = await getIdToken();
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question: trimmed,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          userContext: scopedContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assistant request failed.');

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  if (!aiEnabled) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
        <Lock className="w-7 h-7 text-slate-400 mx-auto" />
        <h1 className="font-display text-xl font-bold">AI Personal Assistant is Disabled</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          You opted out of AI analysis in your privacy settings. Enable AI Personal Assistant in
          Settings whenever you want to ask questions about your records.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">AI Personal Assistant</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Authorized modules: {allowed.length > 0 ? allowed.join(', ') : 'None'} · Separates
          recorded facts from estimates
        </p>
      </div>

      {/* Suggested Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => askAssistant(p)}
            className="text-left p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-500 text-xs sm:text-sm text-slate-700 dark:text-slate-200 transition-colors flex items-start gap-2.5"
          >
            <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
            <span>{p}</span>
          </button>
        ))}
      </div>

      {/* Conversation Thread */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 min-h-[320px] flex flex-col justify-between">
        <div className="space-y-4">
          {messages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Bot className="w-7 h-7 text-teal-600 dark:text-teal-400 mx-auto" />
              <p className="text-sm font-medium">Ask anything about your recorded life data</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                The assistant analyzes only the real records saved in your permitted modules and
                clearly separates verified facts from estimates.
              </p>
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl border ${
                  m.role === 'user'
                    ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-900 ml-4 sm:ml-12'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 mr-4 sm:mr-8'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {m.role === 'user' ? profile.displayName : 'LIFETRACK Analyst'}
                  </span>
                  <span className="font-mono tabular-nums">{m.timestamp}</span>
                </div>
                <div className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {m.content}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Analyzing your recorded entries...
            </div>
          )}
        </div>

        {error && (
          <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAssistant(question);
          }}
          className="flex items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about spending, meals, weekly savings pace, or habits..."
            className="flex-1 min-h-[44px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="min-h-[44px] px-4 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
};
