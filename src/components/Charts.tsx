import React, { useState } from 'react';
import { formatMoney } from '../lib/validation';

export interface DailySeriesPoint {
  label: string;
  date: string;
  income: number;
  expense: number;
  savings: number;
}

export const CashflowBarChart: React.FC<{
  data: DailySeriesPoint[];
  currency: string;
}> = ({ data, currency }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No recorded transactions in this period yet.
      </div>
    );
  }

  const hasAnyValues = data.some((d) => d.income > 0 || d.expense > 0 || d.savings > 0);
  const maxVal = Math.max(
    10,
    ...data.map((d) => Math.max(d.income, d.expense, d.savings))
  );

  const width = 640;
  const height = 224;
  const padLeft = 54;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = chartW / data.length;
  const barW = Math.min(18, Math.max(7, slotW * 0.28));

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500" aria-hidden="true" />
            <span>Income</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 dark:bg-rose-400" aria-hidden="true" />
            <span>Expenses</span>
          </span>
        </div>
        {!hasAnyValues && (
          <span>No cashflow entries in the last 10 days</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-56 overflow-visible"
        role="img"
        aria-label="Income and expense trend chart"
      >
        {yTicks.map((t) => {
          const y = padTop + chartH * (1 - t);
          const val = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className={t === 0 ? 'stroke-slate-300 dark:stroke-slate-700' : 'stroke-slate-200/80 dark:stroke-slate-800'}
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
              </text>
            </g>
          );
        })}

        {data.map((point, i) => {
          const cx = padLeft + i * slotW + slotW / 2;
          const incH = (point.income / maxVal) * chartH;
          const expH = (point.expense / maxVal) * chartH;
          const isHovered = hoveredIdx === i;

          return (
            <g
              key={point.date}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={padLeft + i * slotW}
                y={padTop}
                width={slotW}
                height={chartH}
                fill={isHovered ? 'currentColor' : 'transparent'}
                className={isHovered ? 'text-slate-100/80 dark:text-slate-800/50' : ''}
                rx={4}
              />
              <rect
                x={cx - barW - 2}
                y={padTop + chartH - incH}
                width={barW}
                height={Math.max(incH, point.income > 0 ? 3 : 0)}
                rx={3}
                className="fill-emerald-600 dark:fill-emerald-500 transition-opacity"
              />
              <rect
                x={cx + 2}
                y={padTop + chartH - expH}
                width={barW}
                height={Math.max(expH, point.expense > 0 ? 3 : 0)}
                rx={3}
                className="fill-rose-500 dark:fill-rose-400 transition-opacity"
              />
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                className={`text-[10px] font-mono tabular-nums ${
                  isHovered
                    ? 'fill-slate-900 dark:fill-slate-100 font-semibold'
                    : 'fill-slate-500 dark:fill-slate-400'
                }`}
              >
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="min-h-[34px] flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs">
        {hoveredIdx !== null && data[hoveredIdx] ? (
          <>
            <span className="font-medium text-slate-700 dark:text-slate-200 font-mono tabular-nums">
              {data[hoveredIdx].date}
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400">
                In: {formatMoney(data[hoveredIdx].income, currency)}
              </span>
              <span className="text-rose-700 dark:text-rose-400">
                Out: {formatMoney(data[hoveredIdx].expense, currency)}
              </span>
              <span className="text-teal-700 dark:text-teal-400">
                Saved: {formatMoney(data[hoveredIdx].savings, currency)}
              </span>
            </div>
          </>
        ) : (
          <span className="text-slate-500 dark:text-slate-400">
            Hover any day to inspect recorded income, spending, and savings.
          </span>
        )}
      </div>
    </div>
  );
};

export interface CategorySlice {
  category: string;
  amount: number;
  count: number;
}

const SLICE_COLORS = [
  'bg-teal-600 dark:bg-teal-500',
  'bg-amber-600 dark:bg-amber-500',
  'bg-sky-600 dark:bg-sky-500',
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-rose-600 dark:bg-rose-500',
  'bg-slate-600 dark:bg-slate-400',
];

export const CategoryBreakdownList: React.FC<{
  items: CategorySlice[];
  currency: string;
  emptyLabel?: string;
}> = ({ items, currency, emptyLabel = 'No spending categories recorded yet.' }) => {
  const total = items.reduce((acc, i) => acc + i.amount, 0);

  if (items.length === 0 || total <= 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
        {emptyLabel}
      </p>
    );
  }

  return (
    <div className="space-y-3.5">
      {items.slice(0, 6).map((item, idx) => {
        const pct = Math.round((item.amount / total) * 100);
        const colorClass = SLICE_COLORS[idx % SLICE_COLORS.length];
        return (
          <div key={item.category} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-3">
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                {item.category}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                {formatMoney(item.amount, currency)} · {pct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${colorClass}`}
                style={{ width: `${Math.max(3, pct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const MiniProgressRing: React.FC<{
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  colorClass?: string;
}> = ({ value, max, size = 48, strokeWidth = 5, colorClass = 'stroke-teal-600 dark:stroke-teal-400' }) => {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(1, Math.max(0, value / safeMax));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);

  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={strokeWidth}
        className="stroke-slate-200 dark:stroke-slate-800"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={strokeWidth}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className={`${colorClass} transition-all duration-300`}
      />
    </svg>
  );
};
