import React, { useMemo, useState } from 'react';
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMentorship } from '../../context/MentorshipContext';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { formatCurrency, formatPlainCurrency, round2 } from '../../lib/forexCalculations';

type ChartViewMode = 'capital' | 'growth' | 'pnl';
type TimeRangeKey = '7d' | '30d' | '90d' | 'ytd' | 'all';

interface EnrichedEquityPoint {
  idx: number;
  date: string;
  shortDate: string;
  label: string;
  equity: number;
  peakEquity: number;
  cumulativePnl: number;
  growthPercent: number;
  tradePnl: number;
  drawdownPercent: number;
}

interface CumulativeEquityChartProps {
  currency: string;
}

export const CumulativeEquityChart: React.FC<CumulativeEquityChartProps> = ({ currency }) => {
  const { metrics, theme } = useMentorship();
  const [viewMode, setViewMode] = useState<ChartViewMode>('capital');
  const [timeRange, setTimeRange] = useState<TimeRangeKey>('all');
  const [showHighWaterMark, setShowHighWaterMark] = useState<boolean>(true);

  const chartData = useMemo<EnrichedEquityPoint[]>(() => {
    const raw = metrics.equitySeries;
    if (!raw || raw.length === 0) return [];

    // First build full cumulative trading P/L series
    let runningPnl = 0;
    const withPnl = raw.map((pt) => {
      runningPnl = round2(runningPnl + (pt.tradePnl || 0));
      return {
        ...pt,
        cumulativePnlTotal: runningPnl,
      };
    });

    // Apply time range filter while preserving a baseline anchor just before the cutoff
    let sliced = withPnl;
    if (timeRange !== 'all') {
      const now = new Date();
      let cutoffMs = 0;
      if (timeRange === '7d') {
        cutoffMs = now.getTime() - 7 * 86_400_000;
      } else if (timeRange === '30d') {
        cutoffMs = now.getTime() - 30 * 86_400_000;
      } else if (timeRange === '90d') {
        cutoffMs = now.getTime() - 90 * 86_400_000;
      } else if (timeRange === 'ytd') {
        cutoffMs = new Date(now.getFullYear(), 0, 1).getTime();
      }

      const firstInsideIdx = withPnl.findIndex(
        (pt) => new Date(pt.date).getTime() >= cutoffMs
      );
      if (firstInsideIdx === -1) {
        // All points occurred prior to range; display latest state flat
        const last = withPnl[withPnl.length - 1];
        sliced = [last];
      } else if (firstInsideIdx > 0) {
        sliced = withPnl.slice(firstInsideIdx - 1);
      }
    }

    const baseEquity = sliced[0]?.equity ?? 0;
    const basePnl = sliced[0]?.cumulativePnlTotal ?? 0;
    let peak = baseEquity;

    return sliced.map((pt, idx) => {
      if (pt.equity > peak) peak = pt.equity;
      const growthPercent =
        baseEquity > 0 ? round2(((pt.equity - baseEquity) / baseEquity) * 100) : 0;
      return {
        idx,
        date: pt.date,
        shortDate: formatFirestoreDate(pt.date).replace(/, \d{4}$/, ''),
        label: idx === 0 && timeRange !== 'all' ? 'Period Start' : pt.label,
        equity: round2(pt.equity),
        peakEquity: round2(peak),
        cumulativePnl: round2(pt.cumulativePnlTotal - basePnl),
        growthPercent,
        tradePnl: round2(pt.tradePnl || 0),
        drawdownPercent: round2(pt.drawdownPercent || 0),
      };
    });
  }, [metrics.equitySeries, timeRange]);

  const summary = useMemo(() => {
    if (chartData.length === 0) {
      return {
        startEquity: 0,
        endEquity: 0,
        netChange: 0,
        netReturnPct: 0,
        cumulativeTradePnl: 0,
        peakEquity: 0,
        maxDdPct: 0,
      };
    }
    const first = chartData[0];
    const last = chartData[chartData.length - 1];
    const maxDdPct = chartData.reduce((m, pt) => Math.max(m, pt.drawdownPercent), 0);
    const peakEquity = chartData.reduce((m, pt) => Math.max(m, pt.peakEquity), first.equity);
    const netChange = round2(last.equity - first.equity);
    return {
      startEquity: first.equity,
      endEquity: last.equity,
      netChange,
      netReturnPct: last.growthPercent,
      cumulativeTradePnl: last.cumulativePnl,
      peakEquity,
      maxDdPct: round2(maxDdPct),
    };
  }, [chartData]);

  const isPositive =
    viewMode === 'pnl' ? summary.cumulativeTradePnl >= 0 : summary.netChange >= 0;
  const strokeColor =
    viewMode === 'capital'
      ? isPositive
        ? '#10B981'
        : '#EF4444'
      : isPositive
      ? '#2563EB'
      : '#EF4444';

  const gridColor = theme === 'dark' ? '#22262E' : '#E4E6EB';
  const tickColor = theme === 'dark' ? '#8F96A3' : '#6B7280';

  const activeDataKey: keyof EnrichedEquityPoint =
    viewMode === 'capital'
      ? 'equity'
      : viewMode === 'growth'
      ? 'growthPercent'
      : 'cumulativePnl';

  const hasEnoughPoints = chartData.length > 1;

  return (
    <section
      aria-labelledby="cumulative-equity-heading"
      className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
    >
      {/* Header & Interactive Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="space-y-0.5">
          <h2
            id="cumulative-equity-heading"
            className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
          >
            Cumulative Equity Curve &amp; Capital Growth
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Interactive chronological progression across closed trades and capital adjustments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Metric View Switcher */}
          <div
            role="group"
            aria-label="Equity chart metric view"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-[#0E1013] border border-zinc-200 dark:border-zinc-800"
          >
            {(
              [
                ['capital', 'Account Equity'],
                ['growth', 'Growth %'],
                ['pnl', 'Net Trading P/L'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === id
                    ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Time Horizon Switcher */}
          <div
            role="group"
            aria-label="Timeframe filter"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-[#0E1013] border border-zinc-200 dark:border-zinc-800"
          >
            {(
              [
                ['7d', '7D'],
                ['30d', '30D'],
                ['90d', '90D'],
                ['ytd', 'YTD'],
                ['all', 'All'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTimeRange(id)}
                className={`h-7 px-2.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeRange === id
                    ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {viewMode === 'capital' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer select-none px-1 whitespace-nowrap">
              <input
                type="checkbox"
                checked={showHighWaterMark}
                onChange={(e) => setShowHighWaterMark(e.target.checked)}
                className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
              />
              Peak High-Water Mark
            </label>
          )}
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
        <div className="py-2 sm:py-0 sm:pr-4">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Starting Capital</div>
          <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
            {formatPlainCurrency(summary.startEquity, currency)}
          </div>
        </div>
        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Current Equity</div>
          <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
            {formatPlainCurrency(summary.endEquity, currency)}
          </div>
        </div>
        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {viewMode === 'pnl' ? 'Cumulative Trading P/L' : 'Period Net Growth'}
          </div>
          <div
            className={`text-sm sm:text-base font-semibold font-mono tabular-nums mt-0.5 ${
              (viewMode === 'pnl' ? summary.cumulativeTradePnl : summary.netChange) >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {viewMode === 'pnl'
              ? formatCurrency(summary.cumulativeTradePnl, currency)
              : `${formatCurrency(summary.netChange, currency)} (${
                  summary.netReturnPct >= 0 ? '+' : ''
                }${summary.netReturnPct.toFixed(2)}%)`}
          </div>
        </div>
        <div className="py-2 sm:py-0 sm:pl-4">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Peak Equity / Max DD
          </div>
          <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
            {formatPlainCurrency(summary.peakEquity, currency)}{' '}
            <span className="text-xs font-normal text-red-600 dark:text-red-400">
              (-{summary.maxDdPct.toFixed(2)}%)
            </span>
          </div>
        </div>
      </div>

      {/* Main Interactive Recharts Area / Composed Chart */}
      <div className="h-[320px] sm:h-[350px] w-full">
        {hasEnoughPoints ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient id="cumulativeEquityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="shortDate"
                tick={{ fontSize: 11, fill: tickColor }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: tickColor }}
                axisLine={false}
                tickLine={false}
                width={74}
                domain={['auto', 'auto']}
                tickFormatter={(val) => {
                  const num = Number(val);
                  if (viewMode === 'growth') return `${num >= 0 ? '+' : ''}${num.toFixed(1)}%`;
                  return formatPlainCurrency(num, currency).replace(/\.00$/, '');
                }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as EnrichedEquityPoint;
                  return (
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] px-3.5 py-2.5 shadow-md text-xs space-y-1.5 min-w-[205px]">
                      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-1">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {pt.label}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {formatFirestoreDate(pt.date)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 font-mono tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">Equity</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {formatPlainCurrency(pt.equity, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 font-mono tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">Cum. Net P/L</span>
                        <span
                          className={`font-semibold ${
                            pt.cumulativePnl >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatCurrency(pt.cumulativePnl, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 font-mono tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">Growth</span>
                        <span
                          className={
                            pt.growthPercent >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {pt.growthPercent >= 0 ? '+' : ''}
                          {pt.growthPercent.toFixed(2)}%
                        </span>
                      </div>
                      {pt.tradePnl !== 0 && (
                        <div className="flex justify-between gap-4 font-mono tabular-nums">
                          <span className="text-zinc-500 dark:text-zinc-400">Event P/L</span>
                          <span
                            className={
                              pt.tradePnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }
                          >
                            {formatCurrency(pt.tradePnl, currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-4 font-mono tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">Drawdown</span>
                        <span className="text-amber-600 dark:text-amber-400">
                          -{pt.drawdownPercent.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                y={viewMode === 'capital' ? summary.startEquity : 0}
                stroke={theme === 'dark' ? '#3F4654' : '#CBD5E1'}
                strokeDasharray="4 4"
              />
              {viewMode === 'capital' && showHighWaterMark && (
                <Line
                  type="monotone"
                  dataKey="peakEquity"
                  name="High-Water Mark"
                  stroke="#94A3B8"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                />
              )}
              <Area
                type="monotone"
                dataKey={activeDataKey}
                stroke={strokeColor}
                strokeWidth={2.25}
                fill="url(#cumulativeEquityFill)"
                dot={chartData.length <= 24 ? { r: 3, fill: strokeColor, strokeWidth: 0 } : false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: theme === 'dark' ? '#13161B' : '#FFFFFF' }}
              />
              {chartData.length >= 8 && (
                <Brush
                  dataKey="shortDate"
                  height={22}
                  stroke={theme === 'dark' ? '#3F4654' : '#CBD5E1'}
                  fill={theme === 'dark' ? '#0B0D10' : '#F8FAFC'}
                  travellerWidth={8}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              No cumulative equity progression recorded in this range yet
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-md">
              Close trades in your Trading Journal or record capital deposits/withdrawals to visualize cumulative account growth over time.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
