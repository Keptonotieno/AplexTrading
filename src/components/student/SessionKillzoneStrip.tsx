import React, { useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { getSessionClockSnapshot } from '../../lib/advancedTradingTools';
import { formatCurrency } from '../../lib/forexCalculations';

export const SessionKillzoneStrip: React.FC = () => {
  const { trades, activeAccount, activeAccountId } = useMentorship();
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const scopedTrades = useMemo(
    () =>
      activeAccountId === 'all'
        ? trades
        : trades.filter((t) => t.accountId === activeAccountId),
    [trades, activeAccountId]
  );

  const snapshot = useMemo(
    () => getSessionClockSnapshot(scopedTrades, now),
    [scopedTrades, now]
  );
  const currency = activeAccount?.currency || 'USD';
  const progressPct = Math.min(100, Math.max(0, (snapshot.utcHourDecimal / 24) * 100));

  return (
    <section
      aria-labelledby="session-killzones-heading"
      className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2
            id="session-killzones-heading"
            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
          >
            Market Sessions &amp; Personal Session Edge
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live UTC liquidity windows paired with your historical win rate and P/L per session
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            {snapshot.utcTimeString}
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
            ·
          </span>
          <span>
            {snapshot.activeSessions.length > 0
              ? `Open: ${snapshot.activeSessions.join(', ')}`
              : 'Market Closed (Weekend)'}
          </span>
        </div>
      </div>

      {/* 24-Hour UTC Session Progress Bar */}
      <div className="space-y-1.5">
        <div className="relative h-2 rounded-full bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          {/* Tokyo 00-09 */}
          <div
            className="absolute inset-y-0 bg-zinc-300/70 dark:bg-zinc-700/60"
            style={{ left: '0%', width: '37.5%' }}
            title="Tokyo (00:00-09:00 UTC)"
          />
          {/* London 08-17 */}
          <div
            className="absolute inset-y-0 bg-blue-500/35 dark:bg-blue-500/30"
            style={{ left: '33.33%', width: '37.5%' }}
            title="London (08:00-17:00 UTC)"
          />
          {/* London/NY Overlap 13-17 */}
          <div
            className="absolute inset-y-0 bg-emerald-500/50 dark:bg-emerald-500/45"
            style={{ left: '54.17%', width: '16.67%' }}
            title="London / NY Overlap (13:00-17:00 UTC)"
          />
          {/* NY 13-22 */}
          <div
            className="absolute inset-y-0 bg-indigo-500/30 dark:bg-indigo-400/25"
            style={{ left: '54.17%', width: '37.5%' }}
            title="New York (13:00-22:00 UTC)"
          />
          {/* Current UTC Marker */}
          <div
            className="absolute inset-y-0 w-0.5 bg-zinc-900 dark:bg-white z-10"
            style={{ left: `${progressPct}%` }}
            title={`Current Time: ${snapshot.utcTimeString}`}
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-400">
          <span>00:00 Tokyo</span>
          <span>08:00 London</span>
          <span>13:00 Overlap</span>
          <span>17:00 NY PM</span>
          <span>22:00 Sydney</span>
        </div>
      </div>

      {/* 5-Session Breakdown Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 pt-3.5">
        {snapshot.windows.map((win, idx) => {
          const isBest = snapshot.bestSession === win.id;
          return (
            <div
              key={win.id}
              className={`py-2.5 sm:py-1 ${
                idx === 0
                  ? 'sm:pr-3'
                  : idx === snapshot.windows.length - 1
                  ? 'sm:pl-3'
                  : 'sm:px-3'
              } space-y-1`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {win.label}
                </span>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    win.isOpen
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {win.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>

              <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                {win.statusText}
              </div>

              <div className="pt-1 text-[11px] font-mono tabular-nums flex items-center justify-between gap-2">
                <span className="text-zinc-600 dark:text-zinc-300">
                  {win.closedCount > 0 ? `${win.winRate}% (${win.closedCount})` : `${win.tradesCount} logged`}
                </span>
                <span
                  className={`font-semibold ${
                    win.closedCount === 0
                      ? 'text-zinc-400'
                      : win.netPnl >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {win.closedCount > 0 ? formatCurrency(win.netPnl, currency) : '—'}
                </span>
              </div>

              {isBest && (
                <div className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                  Strongest Historical Session
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
