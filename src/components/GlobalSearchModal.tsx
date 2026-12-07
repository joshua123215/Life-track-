import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  ModuleId,
  RecurringItemRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from '../types/lifetrack';
import { formatMoney } from '../lib/validation';

interface SearchResult {
  id: string;
  module: ModuleId;
  moduleLabel: string;
  title: string;
  subtitle: string;
}

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
  onSelectModule: (mod: ModuleId) => void;
  currency: string;
  transactions: TransactionRecord[];
  savingsGoals: SavingsGoalRecord[];
  recurringItems: RecurringItemRecord[];
  foodLogs: FoodLogRecord[];
  healthLogs: HealthLogRecord[];
  inventoryItems: InventoryItemRecord[];
  journalEntries: JournalEntryRecord[];
  goals: GoalRecord[];
}

export const GlobalSearchModal: React.FC<GlobalSearchProps> = ({
  open,
  onClose,
  onSelectModule,
  currency,
  transactions,
  savingsGoals,
  recurringItems,
  foodLogs,
  healthLogs,
  inventoryItems,
  journalEntries,
  goals,
}) => {
  const [queryText, setQueryText] = useState('');

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const list: SearchResult[] = [];

    for (const t of transactions) {
      if (
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.date.includes(q)
      ) {
        list.push({
          id: t.id,
          module: 'finance',
          moduleLabel: 'Finance',
          title: t.description,
          subtitle: `${t.date} · ${t.category} · ${formatMoney(t.amount, currency)}`,
        });
      }
    }

    for (const s of savingsGoals) {
      if (s.title.toLowerCase().includes(q)) {
        list.push({
          id: s.id,
          module: 'finance',
          moduleLabel: 'Savings',
          title: s.title,
          subtitle: `${formatMoney(s.currentAmount, currency)} / ${formatMoney(s.targetAmount, currency)}`,
        });
      }
    }

    for (const r of recurringItems) {
      if (r.title.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)) {
        list.push({
          id: r.id,
          module: 'finance',
          moduleLabel: 'Recurring',
          title: r.title,
          subtitle: `${formatMoney(r.amount, currency)} · ${r.frequency} (${r.dueDay})`,
        });
      }
    }

    for (const f of foodLogs) {
      if (f.items.toLowerCase().includes(q) || f.category.toLowerCase().includes(q) || f.date.includes(q)) {
        list.push({
          id: f.id,
          module: 'food',
          moduleLabel: 'Food',
          title: f.items,
          subtitle: `${f.date} · ${f.mealType} · ${formatMoney(f.cost, currency)}`,
        });
      }
    }

    for (const h of healthLogs) {
      if (h.date.includes(q) || (h.exerciseType || '').toLowerCase().includes(q) || (h.notes || '').toLowerCase().includes(q)) {
        list.push({
          id: h.id,
          module: 'health',
          moduleLabel: 'Health',
          title: `Health log ${h.date}`,
          subtitle: `${h.waterMl}ml water · ${h.sleepHours}h sleep · ${h.steps} steps`,
        });
      }
    }

    for (const i of inventoryItems) {
      if (i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || (i.vendor || '').toLowerCase().includes(q)) {
        list.push({
          id: i.id,
          module: 'inventory',
          moduleLabel: 'Inventory',
          title: i.name,
          subtitle: `${i.category} · ${formatMoney(i.purchasePrice, currency)}`,
        });
      }
    }

    for (const j of journalEntries) {
      if (
        j.title.toLowerCase().includes(q) ||
        j.notes.toLowerCase().includes(q) ||
        (j.placeName || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: j.id,
          module: 'journal',
          moduleLabel: 'Journal',
          title: j.title,
          subtitle: `${j.date} · ${j.placeName || j.mood}`,
        });
      }
    }

    for (const g of goals) {
      if (g.title.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)) {
        list.push({
          id: g.id,
          module: 'goals',
          moduleLabel: 'Goals',
          title: g.title,
          subtitle: `${g.currentValue}/${g.targetValue} ${g.unit} · ${g.timeframe}`,
        });
      }
    }

    return list.slice(0, 30);
  }, [queryText, transactions, savingsGoals, recurringItems, foodLogs, healthLogs, inventoryItems, journalEntries, goals, currency]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start justify-center p-4 pt-16 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search transactions, meals, inventory, journal, or goals..."
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {!queryText.trim() ? (
            <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Type any keyword, category, item name, or date (YYYY-MM-DD) to search across all modules.
            </p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching records found for “{queryText}”.
            </p>
          ) : (
            results.map((r) => (
              <button
                key={`${r.module}-${r.id}`}
                type="button"
                onClick={() => {
                  onSelectModule(r.module);
                  onClose();
                }}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{r.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {r.subtitle}
                  </div>
                </div>
                <span className="text-xs font-medium text-teal-700 dark:text-teal-400 shrink-0">
                  {r.moduleLabel}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
