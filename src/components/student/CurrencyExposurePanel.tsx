import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { analyzeCurrencyExposure } from '../../lib/advancedTradingTools';
import type { TradeDirection } from '../../types/domain';

interface CurrencyExposurePanelProps {
  hypotheticalSetup?: {
    instrument: string;
    direction: TradeDirection;
    riskPercent: number;
  } | null;
}

export const CurrencyExposurePanel: React.FC<CurrencyExposurePanelProps> = ({
  hypotheticalSetup,
}) => {
  const { trades, activeAccount, activeAccountId, riskPolicy } = useMentorship();

  const scopedTrades = useMemo(
    () =>
      activeAccountId === 'all'
        ? trades
        : trades.filter((t) => t.accountId === activeAccountId),
    [trades, activeAccountId]
  );

  const accountBalance = activeAccount?.currentBalance || activeAccount?.initialBalance || 10000;

  const analysis = useMemo(
    () =>
      analyzeCurrencyExposure({
        trades: scopedTrades,
        riskPolicy,
        accountBalance,
        hypotheticalSetup,
      }),
    [scopedTrades, riskPolicy, accountBalance, hypotheticalSetup]
  );

  const openUsagePct =
    analysis.policyOpenLimitPercent > 0
      ? Math.min(100, Math.round((analysis.totalOpenRiskPercent / analysis.policyOpenLimitPercent) * 100))
      : 0;

  return (
    <section
      aria-labelledby="currency-exposure-heading"
      className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2
            id="currency-exposure-heading"
            className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
          >
            Currency Exposure &amp; Risk Readiness Guard
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live directional currency exposure across open, planned, and simulated calculator positions
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
            analysis.cooldownActive
              ? 'text-red-600 dark:text-red-400'
              : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {analysis.cooldownActive ? (
            <>
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Cooldown Active</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Cleared for Execution</span>
            </>
          )}
        </div>
      </div>

      {/* Risk Readiness & Headroom Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
        <div className="py-2 sm:py-0 sm:pr-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Live Open Risk
          </div>
          <div className="text-base font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {analysis.totalOpenRiskPercent.toFixed(2)}%{' '}
            <span className="text-xs font-normal text-zinc-400">
              / {analysis.policyOpenLimitPercent}% cap
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-[#0B0D10] overflow-hidden">
            <div
              className={`h-full transition-all ${
                analysis.totalOpenRiskPercent > analysis.policyOpenLimitPercent
                  ? 'bg-red-500'
                  : openUsagePct >= 75
                  ? 'bg-amber-500'
                  : 'bg-blue-500'
              }`}
              style={{ width: `${openUsagePct}%` }}
            />
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Available Headroom
          </div>
          <div
            className={`text-base font-semibold font-mono tabular-nums ${
              analysis.openHeadroomPercent <= 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {analysis.openHeadroomPercent.toFixed(2)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            {analysis.openTradesCount} open · {analysis.plannedTradesCount} planned
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Today&apos;s Realized Loss
          </div>
          <div
            className={`text-base font-semibold font-mono tabular-nums ${
              analysis.dailyRealizedLossPercent >= riskPolicy.maxDailyLossPercent
                ? 'text-red-600 dark:text-red-400'
                : 'text-zinc-900 dark:text-zinc-100'
            }`}
          >
            {analysis.dailyRealizedLossPercent.toFixed(2)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Daily limit: {riskPolicy.maxDailyLossPercent}%
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:pl-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Consecutive Losses
          </div>
          <div
            className={`text-base font-semibold font-mono tabular-nums ${
              analysis.consecutiveLossStreak >= riskPolicy.maxConsecutiveLosses
                ? 'text-red-600 dark:text-red-400'
                : 'text-zinc-900 dark:text-zinc-100'
            }`}
          >
            {analysis.consecutiveLossStreak}{' '}
            <span className="text-xs font-normal text-zinc-400">
              / {riskPolicy.maxConsecutiveLosses} pause
            </span>
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {analysis.cooldownActive ? 'Pause before next entry' : 'Streak within rule'}
          </div>
        </div>
      </div>

      {/* Cooldown & Correlation Alerts */}
      {(analysis.cooldownReasons.length > 0 || analysis.correlationWarnings.length > 0) && (
        <div className="space-y-2 border-b border-zinc-200 dark:border-zinc-800 pb-4">
          {analysis.cooldownReasons.map((reason, idx) => (
            <div
              key={`cd-${idx}`}
              className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{reason}</span>
            </div>
          ))}
          {analysis.correlationWarnings.map((warn, idx) => (
            <div
              key={`corr-${idx}`}
              className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* Currency Exposure Breakdown */}
      {analysis.exposures.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
          No active, planned, or simulated FX currency exposure detected. Enter a risk % above or log an open setup to inspect currency stacking.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <th className="py-2 pr-3">Currency</th>
                <th className="py-2 px-3 text-right">Long Risk</th>
                <th className="py-2 px-3 text-right">Short Risk</th>
                <th className="py-2 px-3 text-right">Net Bias</th>
                <th className="py-2 pl-3">Contributing Setups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {analysis.exposures.map((item) => {
                const netAbs = Math.abs(item.netRiskPercent);
                const isConcentrated =
                  item.positionsCount >= 2 && netAbs > riskPolicy.maxRiskPerTradePercent * 1.5;
                const biasLabel =
                  Math.abs(item.netRiskPercent) < 0.01
                    ? 'Hedged (0.00%)'
                    : `${item.netRiskPercent > 0 ? 'Net Long' : 'Net Short'} ${netAbs.toFixed(2)}%`;

                return (
                  <tr key={item.currency}>
                    <td className="py-2.5 pr-3 font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                      {item.currency}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {item.longRiskPercent > 0 ? `${item.longRiskPercent.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {item.shortRiskPercent > 0 ? `${item.shortRiskPercent.toFixed(2)}%` : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        isConcentrated
                          ? 'text-amber-600 dark:text-amber-400'
                          : item.netRiskPercent > 0.01
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.netRiskPercent < -0.01
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {biasLabel}
                    </td>
                    <td className="py-2.5 pl-3 text-zinc-600 dark:text-zinc-300 font-mono text-[11px]">
                      {item.instruments.join(', ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
