import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMentorship } from '../../context/MentorshipContext';
import {
  computeWeeklyPerformanceSummary,
  formatCurrency,
  formatPlainCurrency,
  type WeeklySparklinePoint,
} from '../../lib/forexCalculations';
import type { StudentTab } from '../AppShell';

interface Props {
  onNavigate?: (tab: StudentTab) => void;
}

export const WeeklySummaryCard: React.FC<Props> = ({ onNavigate }) => {
  const {
    trades,
    tradingAccounts,
    transactions,
    activeAccountId,
    activeAccount,
    theme,
  } = useMentorship();

  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [showBrief, setShowBrief] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const currency = activeAccount?.currency || 'USD';
  const scopeLabel =
    activeAccountId === 'all'
      ? 'All Accounts'
      : activeAccount?.name || 'Selected Account';

  const summary = useMemo(
    () =>
      computeWeeklyPerformanceSummary({
        trades,
        accounts: tradingAccounts,
        transactions,
        accountId: activeAccountId,
        weekOffset,
        currency,
      }),
    [trades, tradingAccounts, transactions, activeAccountId, weekOffset, currency]
  );

  const hasSparklineMovement = useMemo(
    () => summary.dailySeries.some((pt) => pt.dailyPnl !== 0 || pt.cumulativePnl !== 0),
    [summary.dailySeries]
  );

  const sparkStroke =
    summary.totalPnl > 0
      ? '#10B981'
      : summary.totalPnl < 0
      ? '#EF4444'
      : theme === 'dark'
      ? '#60A5FA'
      : '#2563EB';

  const formattedBriefText = useMemo(() => {
    const lines = [
      `Weekly Trading Performance Summary (${summary.weekLabel})`,
      `Scope: ${scopeLabel}`,
      `Closed Trades: ${summary.closedTradesCount} (${summary.winningTrades}W / ${summary.losingTrades}L / ${summary.breakevenTrades}BE)`,
      `Win Rate: ${summary.winRate.toFixed(1)}%${
        summary.winRateDelta !== null
          ? ` (${summary.winRateDelta >= 0 ? '+' : ''}${summary.winRateDelta.toFixed(1)} pts vs prior week)`
          : ''
      }`,
      `Total PnL: ${formatCurrency(summary.totalPnl, currency)} (${
        summary.weeklyReturnPercent >= 0 ? '+' : ''
      }${summary.weeklyReturnPercent.toFixed(2)}% weekly change)`,
      `Prior-Week PnL Variance: ${formatCurrency(summary.pnlChangeVsPriorWeek, currency)}`,
      `Risk Compliance: ${summary.complianceRate.toFixed(0)}%${
        summary.avgRMultiple !== null ? ` | Avg R: ${summary.avgRMultiple.toFixed(2)}R` : ''
      }${summary.profitFactor !== null ? ` | Profit Factor: ${summary.profitFactor.toFixed(2)}` : ''}${
        summary.topInstrument ? ` | Top Pair: ${summary.topInstrument}` : ''
      }`,
      `Takeaway: ${summary.summaryNarrative}`,
    ];
    return lines.join('\n');
  }, [summary, scopeLabel, currency]);

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(formattedBriefText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const gradientId = useMemo(
    () => `weeklySparkFill_${weekOffset}_${summary.totalPnl >= 0 ? 'pos' : 'neg'}`,
    [weekOffset, summary.totalPnl]
  );

  return (
    <section
      aria-labelledby="weekly-summary-heading"
      className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
    >
      {/* Header + Week Selector + Generate Brief Trigger */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <h2
              id="weekly-summary-heading"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Weekly Performance Summary
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {summary.weekLabel} <span aria-hidden="true">·</span>{' '}
            <span className="font-sans font-medium text-zinc-700 dark:text-zinc-200">
              {scopeLabel}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Quick week filter"
            className="inline-flex items-center h-9 p-1 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800"
          >
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                weekOffset === 0
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              This Week
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(-1)}
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                weekOffset === -1
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              Last Week
            </button>
          </div>

          <div className="inline-flex items-center h-9 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              aria-label="Previous week"
              className="h-full px-2.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={weekOffset >= 0}
              onClick={() => setWeekOffset((w) => Math.min(0, w + 1))}
              aria-label="Next week"
              className="h-full px-2.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBrief((prev) => !prev)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            {showBrief ? 'Hide Brief' : 'Generate Brief'}
          </button>
        </div>
      </div>

      {/* Main Split: Key Metrics (7 cols) + Mini Sparkline Chart (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Hairline-Divided Key Weekly Metrics */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
          <div className="pb-4 sm:pb-0 sm:pr-5 space-y-1">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Total PnL Change
            </div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                summary.totalPnl > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : summary.totalPnl < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {formatCurrency(summary.totalPnl, currency)}
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              <span
                className={
                  summary.weeklyReturnPercent > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : summary.weeklyReturnPercent < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-zinc-600 dark:text-zinc-300'
                }
              >
                {summary.weeklyReturnPercent >= 0 ? '+' : ''}
                {summary.weeklyReturnPercent.toFixed(2)}%
              </span>{' '}
              · {formatCurrency(summary.pnlChangeVsPriorWeek, currency)} vs prior wk
            </div>
          </div>

          <div className="py-4 sm:py-0 sm:px-5 space-y-1">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Weekly Win Rate
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
              {summary.closedTradesCount > 0 ? `${summary.winRate.toFixed(1)}%` : '—'}
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {summary.winningTrades}W / {summary.losingTrades}L
              {summary.winRateDelta !== null ? (
                <span
                  className={
                    summary.winRateDelta >= 0
                      ? ' text-emerald-600 dark:text-emerald-400'
                      : ' text-red-600 dark:text-red-400'
                  }
                >
                  {' '}
                  · {summary.winRateDelta >= 0 ? '+' : ''}
                  {summary.winRateDelta.toFixed(1)} pts
                </span>
              ) : (
                ` · ${summary.closedTradesCount} closed`
              )}
            </div>
          </div>

          <div className="pt-4 sm:pt-0 sm:pl-5 space-y-1">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Execution Quality
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
              {summary.avgRMultiple !== null
                ? `${summary.avgRMultiple >= 0 ? '+' : ''}${summary.avgRMultiple.toFixed(2)}R`
                : summary.profitFactor !== null
                ? `${summary.profitFactor.toFixed(2)} PF`
                : `${summary.closedTradesCount} Trades`}
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
              {summary.profitFactor !== null
                ? `PF ${summary.profitFactor.toFixed(2)} · `
                : ''}
              {summary.topInstrument
                ? `Top ${summary.topInstrument}`
                : `${summary.complianceRate.toFixed(0)}% compliant`}
            </div>
          </div>
        </div>

        {/* Right: Mini Cumulative PnL Sparkline (Mon–Sun) */}
        <div className="lg:col-span-5 lg:border-l lg:border-zinc-200 dark:lg:border-zinc-800 lg:pl-6 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-zinc-500 dark:text-zinc-400">
              7-Day Cumulative PnL
            </span>
            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              Mon–Sun ·{' '}
              <strong
                className={
                  summary.totalPnl > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : summary.totalPnl < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-zinc-700 dark:text-zinc-200'
                }
              >
                {formatCurrency(summary.totalPnl, currency)}
              </strong>
            </span>
          </div>

          <div className="h-28 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={summary.dailySeries}
                margin={{ top: 6, right: 6, left: 6, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={sparkStroke} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={sparkStroke} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <ReferenceLine
                  y={0}
                  stroke={theme === 'dark' ? '#27272A' : '#E4E4E7'}
                  strokeDasharray="2 2"
                />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 10, fill: theme === 'dark' ? '#8F96A3' : '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  hide
                  domain={
                    hasSparklineMovement
                      ? ['auto', 'auto']
                      : [-10, 10]
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const pt = payload[0].payload as WeeklySparklinePoint;
                    return (
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] px-3 py-2 text-xs shadow-sm space-y-0.5">
                        <div className="font-medium text-zinc-900 dark:text-zinc-100">
                          {pt.day} · {pt.shortDate}
                        </div>
                        <div className="font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                          Day: {formatCurrency(pt.dailyPnl, currency)}
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                          Cum: {formatCurrency(pt.cumulativePnl, currency)} ({pt.tradesCount} trade
                          {pt.tradesCount === 1 ? '' : 's'})
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativePnl"
                  stroke={sparkStroke}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  dot={{ r: 2.5, fill: sparkStroke, strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: sparkStroke }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Narrative Summary + Expandable Generated Weekly Brief */}
      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {summary.summaryNarrative}
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Open Full Reports →
            </button>
          )}
        </div>

        {showBrief && (
          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Generated Weekly Execution Brief
              </span>
              <button
                type="button"
                onClick={handleCopyBrief}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] hover:bg-zinc-200 dark:hover:bg-[#1B1F27] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Summary
                  </>
                )}
              </button>
            </div>
            <pre className="text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-white/[0.03] rounded-lg p-3.5 whitespace-pre-wrap leading-relaxed">
              {formattedBriefText}
            </pre>
            {summary.bestTradePnl !== null && (
              <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Best closed execution this week: {formatCurrency(summary.bestTradePnl, currency)} ·
                Opening weekly equity: {formatPlainCurrency(summary.openingWeeklyEquity, currency)}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
