import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMentorship } from '../../context/MentorshipContext';
import { runMonteCarloSimulation, runWhatIfReplay } from '../../lib/advancedTradingTools';
import { formatCurrency, round2 } from '../../lib/forexCalculations';
import type { TradeRecord } from '../../types/domain';

interface QuantLabTabProps {
  scopedTrades: TradeRecord[];
  currency: string;
  startingBalance: number;
}

export const QuantLabTab: React.FC<QuantLabTabProps> = ({
  scopedTrades,
  currency,
  startingBalance,
}) => {
  const { activeAccountId, riskPolicy, theme } = useMentorship();

  // Derive realistic seed parameters from actual closed trades in scope
  const historicalBaseline = useMemo(() => {
    const closed = scopedTrades.filter(
      (t) => t.status === 'closed' && typeof t.netPnl === 'number'
    );
    const wins = closed.filter((t) => (t.netPnl ?? 0) > 0.005);
    const losses = closed.filter((t) => (t.netPnl ?? 0) < -0.005);

    const winRs = wins
      .map((t) => t.rMultiple)
      .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0);
    const lossRs = losses
      .map((t) => (typeof t.rMultiple === 'number' ? Math.abs(t.rMultiple) : undefined))
      .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0);

    const winRate =
      closed.length >= 3 ? round2((wins.length / closed.length) * 100) : 50;
    const avgWinR =
      winRs.length > 0
        ? round2(winRs.reduce((s, r) => s + r, 0) / winRs.length)
        : 2.0;
    const avgLossR =
      lossRs.length > 0
        ? round2(lossRs.reduce((s, r) => s + r, 0) / lossRs.length)
        : 1.0;

    return {
      closedCount: closed.length,
      winRate,
      avgWinR,
      avgLossR,
    };
  }, [scopedTrades]);

  const [winRateInput, setWinRateInput] = useState<number>(() => historicalBaseline.winRate);
  const [avgWinRInput, setAvgWinRInput] = useState<number>(() => historicalBaseline.avgWinR);
  const [avgLossRInput, setAvgLossRInput] = useState<number>(() => historicalBaseline.avgLossR);
  const [riskPctInput, setRiskPctInput] = useState<number>(
    () => riskPolicy.maxRiskPerTradePercent || 1
  );
  const [numTradesInput, setNumTradesInput] = useState<number>(50);
  const [targetGainInput, setTargetGainInput] = useState<number>(10);
  const [maxDdInput, setMaxDdInput] = useState<number>(
    () => riskPolicy.maxDrawdownPercent || 10
  );
  const [seed, setSeed] = useState<number>(42071);

  // What-If Replay state
  const [whatIfRiskCap, setWhatIfRiskCap] = useState<number>(
    () => riskPolicy.maxRiskPerTradePercent || 1
  );
  const [whatIfTpR, setWhatIfTpR] = useState<string>('');
  const [excludeViolations, setExcludeViolations] = useState<boolean>(true);

  useEffect(() => {
    setWinRateInput(historicalBaseline.winRate);
    setAvgWinRInput(historicalBaseline.avgWinR);
    setAvgLossRInput(historicalBaseline.avgLossR);
    setRiskPctInput(riskPolicy.maxRiskPerTradePercent || 1);
    setMaxDdInput(riskPolicy.maxDrawdownPercent || 10);
    setWhatIfRiskCap(riskPolicy.maxRiskPerTradePercent || 1);
  }, [activeAccountId]);

  const mcResult = useMemo(
    () =>
      runMonteCarloSimulation({
        startingBalance: startingBalance > 0 ? startingBalance : 10000,
        winRatePercent: winRateInput,
        avgWinR: avgWinRInput,
        avgLossR: avgLossRInput,
        riskPerTradePercent: riskPctInput,
        numTrades: numTradesInput,
        targetGainPercent: targetGainInput,
        maxDrawdownPercent: maxDdInput,
        simulations: 1000,
        seed,
      }),
    [
      startingBalance,
      winRateInput,
      avgWinRInput,
      avgLossRInput,
      riskPctInput,
      numTradesInput,
      targetGainInput,
      maxDdInput,
      seed,
    ]
  );

  const parsedTpCap = useMemo(() => {
    const num = Number(whatIfTpR);
    return whatIfTpR.trim() !== '' && Number.isFinite(num) && num > 0 ? num : null;
  }, [whatIfTpR]);

  const whatIfResult = useMemo(
    () =>
      runWhatIfReplay({
        trades: scopedTrades,
        startingBalance: startingBalance > 0 ? startingBalance : 10000,
        maxRiskCapPercent: Math.max(0.1, whatIfRiskCap),
        takeProfitRCap: parsedTpCap,
        excludeRiskViolations: excludeViolations,
      }),
    [scopedTrades, startingBalance, whatIfRiskCap, parsedTpCap, excludeViolations]
  );

  const gridColor = theme === 'dark' ? '#22262E' : '#E4E6EB';
  const tickColor = theme === 'dark' ? '#8F96A3' : '#6B7280';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#13161B' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#27272A' : '#E4E6EB',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#F4F4F5' : '#18181B',
  };

  const applyPreset = (preset: 'phase1' | 'funded' | 'live') => {
    if (preset === 'phase1') {
      setTargetGainInput(10);
      setMaxDdInput(10);
      setNumTradesInput(60);
    } else if (preset === 'funded') {
      setTargetGainInput(8);
      setMaxDdInput(5);
      setNumTradesInput(60);
    } else {
      setWinRateInput(historicalBaseline.winRate);
      setAvgWinRInput(historicalBaseline.avgWinR);
      setAvgLossRInput(historicalBaseline.avgLossR);
      setRiskPctInput(riskPolicy.maxRiskPerTradePercent || 1);
      setMaxDdInput(riskPolicy.maxDrawdownPercent || 10);
    }
  };

  const targetEquity = mcResult.series[0]?.targetLevel ?? startingBalance;
  const breachEquity = mcResult.series[0]?.breachLevel ?? 0;

  return (
    <div className="space-y-6">
      {/* Section 1: Monte Carlo Challenge & Risk-of-Ruin Simulator */}
      <section
        aria-labelledby="monte-carlo-heading"
        className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2
              id="monte-carlo-heading"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Monte Carlo Risk-of-Ruin &amp; Challenge Simulator (1,000 Paths)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {historicalBaseline.closedCount >= 3
                ? `Initialized from your ${historicalBaseline.closedCount} closed trades (${historicalBaseline.winRate}% win rate, ${historicalBaseline.avgWinR}R avg win / ${historicalBaseline.avgLossR}R avg loss)`
                : 'Log at least 3 closed trades to auto-seed from live history; using baseline assumptions below'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => applyPreset('live')}
              className="min-h-[34px] px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap"
            >
              Sync Live Metrics
            </button>
            <button
              type="button"
              onClick={() => applyPreset('phase1')}
              className="min-h-[34px] px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap"
            >
              Prop +10% / -10%
            </button>
            <button
              type="button"
              onClick={() => applyPreset('funded')}
              className="min-h-[34px] px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap"
            >
              Strict +8% / -5%
            </button>
            <button
              type="button"
              onClick={() => setSeed((s) => s + 137)}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-Run Seed
            </button>
          </div>
        </div>

        {/* Parameters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Win Rate %</span>
            <input
              type="number"
              min="5"
              max="95"
              step="1"
              value={winRateInput}
              onChange={(e) => setWinRateInput(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Avg Win (R)</span>
            <input
              type="number"
              min="0.2"
              max="15"
              step="0.1"
              value={avgWinRInput}
              onChange={(e) => setAvgWinRInput(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Avg Loss (R)</span>
            <input
              type="number"
              min="0.2"
              max="5"
              step="0.1"
              value={avgLossRInput}
              onChange={(e) => setAvgLossRInput(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Risk / Trade %</span>
            <input
              type="number"
              min="0.1"
              max="10"
              step="0.1"
              value={riskPctInput}
              onChange={(e) => setRiskPctInput(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Trades Horizon</span>
            <input
              type="number"
              min="10"
              max="250"
              step="5"
              value={numTradesInput}
              onChange={(e) => setNumTradesInput(Number(e.target.value) || 10)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Target Profit %</span>
            <input
              type="number"
              min="1"
              max="100"
              step="0.5"
              value={targetGainInput}
              onChange={(e) => setTargetGainInput(Number(e.target.value) || 1)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 block">Max DD Breach %</span>
            <input
              type="number"
              min="1"
              max="50"
              step="0.5"
              value={maxDdInput}
              onChange={(e) => setMaxDdInput(Number(e.target.value) || 1)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
          <div className="py-2 sm:py-0 sm:pr-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Pass Probability</div>
            <div className="text-base font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {mcResult.passProbabilityPercent.toFixed(1)}%
            </div>
          </div>
          <div className="py-2 sm:py-0 sm:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Breach Risk</div>
            <div className="text-base font-semibold font-mono tabular-nums text-red-600 dark:text-red-400 mt-0.5">
              {mcResult.breachProbabilityPercent.toFixed(1)}%
            </div>
          </div>
          <div className="py-2 sm:py-0 sm:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Expectancy / Trade</div>
            <div
              className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${
                mcResult.expectancyR >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {mcResult.expectancyR >= 0 ? '+' : ''}
              {mcResult.expectancyR.toFixed(2)}R
            </div>
          </div>
          <div className="py-2 sm:py-0 sm:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Median Ending Equity</div>
            <div className="text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
              {formatCurrency(mcResult.medianEndingBalance, currency)}
            </div>
          </div>
          <div className="py-2 sm:py-0 sm:pl-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Median Max DD</div>
            <div className="text-base font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {mcResult.medianMaxDrawdownPercent.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Fan Chart */}
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={mcResult.series} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis
                dataKey="trade"
                tick={{ fontSize: 11, fill: tickColor }}
                tickFormatter={(v) => `#${v}`}
              />
              <YAxis
                tick={{ fontSize: 11, fill: tickColor }}
                width={76}
                domain={['auto', 'auto']}
                tickFormatter={(v) => formatCurrency(Number(v), currency)}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelFormatter={(l) => `After Trade #${l}`}
                formatter={(val, name) => [
                  formatCurrency(Number(val ?? 0), currency),
                  name === 'p90'
                    ? '90th Percentile'
                    : name === 'p50'
                    ? 'Median Path'
                    : '10th Percentile',
                ]}
              />
              <Legend
                formatter={(v) =>
                  v === 'p90'
                    ? 'Top 10% (P90)'
                    : v === 'p50'
                    ? 'Median (P50)'
                    : 'Bottom 10% (P10)'
                }
              />
              <ReferenceLine
                y={targetEquity}
                stroke="#10b981"
                strokeDasharray="4 4"
                label={{ value: `Target +${targetGainInput}%`, fill: '#10b981', fontSize: 10 }}
              />
              <ReferenceLine
                y={breachEquity}
                stroke="#ef4444"
                strokeDasharray="4 4"
                label={{ value: `Breach -${maxDdInput}%`, fill: '#ef4444', fontSize: 10 }}
              />
              <Area
                type="monotone"
                dataKey="p90"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.12}
                strokeWidth={1.75}
              />
              <Area
                type="monotone"
                dataKey="p50"
                stroke="#3b82f6"
                fill="#3b82f6"
                fillOpacity={0.14}
                strokeWidth={2.25}
              />
              <Area
                type="monotone"
                dataKey="p10"
                stroke="#f59e0b"
                fill="#f59e0b"
                fillOpacity={0.08}
                strokeWidth={1.75}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Section 2: Disciplined What-If Policy Replay */}
      <section
        aria-labelledby="what-if-heading"
        className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2
              id="what-if-heading"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Disciplined &ldquo;What-If&rdquo; Trade Replay Optimizer
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Replays your real closed trades under stricter risk caps and rule filters to quantify the dollar cost of indiscipline
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            {whatIfResult.tradesEvaluated} closed trades evaluated
          </span>
        </div>

        {/* Replay Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-600 dark:text-zinc-300 font-medium block">
              Max Risk Cap / Trade ({whatIfRiskCap.toFixed(1)}%)
            </span>
            <input
              type="range"
              min="0.25"
              max="5"
              step="0.25"
              value={whatIfRiskCap}
              onChange={(e) => setWhatIfRiskCap(Number(e.target.value))}
              className="w-full fm-slider"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-600 dark:text-zinc-300 font-medium block">
              Take-Profit R Cap (optional, blank = uncapped)
            </span>
            <input
              type="number"
              min="0.5"
              max="10"
              step="0.5"
              placeholder="e.g. 2.5"
              value={whatIfTpR}
              onChange={(e) => setWhatIfTpR(e.target.value)}
              className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-200 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={excludeViolations}
              onChange={(e) => setExcludeViolations(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
            />
            Exclude trades marked with risk violations
          </label>
        </div>

        {/* Comparison Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
          <div className="py-2 sm:py-0 sm:pr-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Actual Net P/L</div>
            <div
              className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${
                whatIfResult.actualNetPnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatCurrency(whatIfResult.actualNetPnl, currency)}
            </div>
          </div>

          <div className="py-2 sm:py-0 sm:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Simulated Net P/L</div>
            <div
              className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${
                whatIfResult.simulatedNetPnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatCurrency(whatIfResult.simulatedNetPnl, currency)}
            </div>
          </div>

          <div className="py-2 sm:py-0 sm:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Max DD Comparison</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {whatIfResult.actualMaxDrawdownPercent.toFixed(1)}% &rarr;{' '}
              <span className="text-blue-600 dark:text-blue-400">
                {whatIfResult.simulatedMaxDrawdownPercent.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="py-2 sm:py-0 sm:pl-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Trades Adjusted</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {whatIfResult.riskCappedCount} risk / {whatIfResult.tpCappedCount} TP capped
            </div>
          </div>
        </div>

        {whatIfResult.tradesEvaluated === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4">
            No closed trades found in the current account scope yet. Close trades in your journal to replay policy rules against your actual equity curve.
          </p>
        ) : (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={whatIfResult.series}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis
                  dataKey="tradeIndex"
                  tick={{ fontSize: 11, fill: tickColor }}
                  tickFormatter={(v) => `#${v}`}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: tickColor }}
                  width={76}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => formatCurrency(Number(v), currency)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(_, payload) =>
                    (payload?.[0]?.payload as { label?: string } | undefined)?.label || ''
                  }
                  formatter={(val, name) => [
                    formatCurrency(Number(val ?? 0), currency),
                    name === 'actualEquity' ? 'Actual Equity' : 'Disciplined Replay',
                  ]}
                />
                <Legend
                  formatter={(v) =>
                    v === 'actualEquity' ? 'Actual Equity' : 'Disciplined Policy Replay'
                  }
                />
                <Line
                  type="monotone"
                  dataKey="actualEquity"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="simulatedEquity"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
};
