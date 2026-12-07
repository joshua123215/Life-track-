import React from 'react';
import {
  Wallet,
  Utensils,
  HeartPulse,
  Package,
  MapPin,
  Target,
  Bot,
  ShieldCheck,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const CAPABILITIES = [
  {
    icon: Wallet,
    title: 'Finance & Instalments',
    desc: 'Income, expenses, weekly savings targets, recurring bills, and debt balance tracking in GH₵.',
  },
  {
    icon: Utensils,
    title: 'Food & Meal Logs',
    desc: 'Track meals, drinks, food spending, meal photos, and optional nutritional estimates.',
  },
  {
    icon: HeartPulse,
    title: 'Health & Routines',
    desc: 'Daily water, sleep, exercise, steps, habits, medicine reminders, and CSV health imports.',
  },
  {
    icon: Package,
    title: 'Personal Inventory',
    desc: 'Possessions, purchase prices, warranty expirations, and maintenance intervals.',
  },
  {
    icon: MapPin,
    title: 'Journal & Opt-In Places',
    desc: 'Daily notes and activities with explicit, user-controlled location consent.',
  },
  {
    icon: Target,
    title: 'Goals & AI Insights',
    desc: 'Daily, weekly, and monthly planning paired with an AI analyst grounded strictly in your records.',
  },
];

export const AuthScreen: React.FC = () => {
  const { signInWithGoogle, authError } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-xl font-bold tracking-tight whitespace-nowrap shrink-0">
          LIFETRACK
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <section className="lg:col-span-5 space-y-6">
          <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
            Personal Operations Workspace · Ghana Cedi (GH₵) Ready
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
            Your money, meals, health, possessions, and daily notes in one verified ledger.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            LIFETRACK stores only what you choose to record. Start with your weekly income, savings
            target, and payment schedule, control every privacy permission, and export your full
            history at any time.
          </p>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={signInWithGoogle}
              className="w-full sm:w-auto px-6 py-3 min-h-[48px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2.5"
            >
              Continue with Google
            </button>
            {authError && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
            <p>
              No fabricated sample entries. Location capture stays off unless you explicitly enable
              it, and AI analysis only reads the modules you authorize.
            </p>
          </div>
        </section>

        <section className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
              >
                <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
                  <Icon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <h2 className="font-display text-sm font-semibold">{cap.title}</h2>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {cap.desc}
                </p>
              </div>
            );
          })}
          <div className="sm:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start gap-3">
            <Bot className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold">
                AI Personal Analyst with Fact vs. Estimate Separation
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Ask questions about your spending patterns, weekly GH₵300 savings pace, food costs,
                or habits—every answer separates recorded ledger facts from projections.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
