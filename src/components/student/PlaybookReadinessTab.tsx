import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Download, X } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { computePlaybookAndReadiness } from '../../lib/advancedTradingTools';
import { exportPerformanceReportPdf } from '../../lib/exporters';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { formatCurrency } from '../../lib/forexCalculations';
import type { TradeRecord, TradeScreenshot } from '../../types/domain';
import { AuthenticatedImage } from '../AuthenticatedImage';

interface PlaybookReadinessTabProps {
  scopedTrades: TradeRecord[];
  currency: string;
}

export const PlaybookReadinessTab: React.FC<PlaybookReadinessTabProps> = ({
  scopedTrades,
  currency,
}) => {
  const {
    screenshots,
    psychologyAssessments,
    riskViolations,
    riskPolicy,
    activeAccount,
    studentProfile,
    userAccount,
    metrics,
  } = useMentorship();

  const [showcaseModal, setShowcaseModal] = useState<{
    trade: TradeRecord;
    screenshot?: TradeScreenshot;
  } | null>(null);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computePlaybookAndReadiness({
        trades: scopedTrades,
        screenshots,
        assessments: psychologyAssessments,
        violations: riskViolations,
        riskPolicy,
        account: activeAccount,
      }),
    [
      scopedTrades,
      screenshots,
      psychologyAssessments,
      riskViolations,
      riskPolicy,
      activeAccount,
    ]
  );

  const handleDownloadAuditPdf = () => {
    const name = studentProfile?.fullName || userAccount?.displayName || 'Trader';
    const closed = scopedTrades.filter((t) => t.status === 'closed');
    const res = exportPerformanceReportPdf({
      studentName: name,
      periodLabel: activeAccount
        ? `${activeAccount.name} Funded Readiness Audit`
        : 'Funded Readiness Audit',
      metrics,
      currency,
      trades: closed,
    });
    setPdfFeedback(`Downloaded readiness performance report (${res.fileName}).`);
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Prop-Firm Readiness & Process Habit Streaks */}
      <section
        aria-labelledby="prop-readiness-heading"
        className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2
              id="prop-readiness-heading"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Funded Challenge Readiness Audit &amp; Process Streaks
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Evaluated dynamically against sample size, risk discipline, drawdown limits, single-day consistency, and reflection quality
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-right">
              <div
                className={`text-sm font-semibold font-mono tabular-nums ${
                  report.readiness.readyForFunded
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {report.readiness.scorePercent}% Ready ({report.readiness.passedCount}/
                {report.readiness.totalCount})
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {report.readiness.readyForFunded
                  ? 'All funded evaluation gates satisfied'
                  : 'Complete remaining criteria before scaling'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadAuditPdf}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Audit PDF
            </button>
          </div>
        </div>

        {pdfFeedback && (
          <div className="text-xs text-emerald-600 dark:text-emerald-400">
            {pdfFeedback}
          </div>
        )}

        {/* Process Streaks */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
          <div className="py-2 lg:py-0 lg:pr-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Policy-Compliant Streak
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {report.streaks.policyCompliantStreak} trades
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Plan-Followed Streak
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
              {report.streaks.planFollowedStreak} trades
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:px-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Journal Notes Streak
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
              {report.streaks.documentedNotesStreak} trades
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:pl-4">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Psychology Check-In Rate
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
              {report.streaks.psychCheckInRate.toFixed(0)}%
            </div>
          </div>
        </div>

        {/* 5-Gate Readiness Checklist */}
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {report.readiness.checks.map((chk) => (
            <div
              key={chk.id}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div className="flex items-start gap-2.5">
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {chk.label}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {chk.detail}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0">
                <span className="text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                  {chk.valueText}
                </span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    chk.passed
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {chk.passed ? 'Passed' : 'In Progress'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Verified Strategy Playbooks */}
      <section aria-labelledby="playbooks-heading" className="space-y-4">
        <div className="space-y-0.5">
          <h2
            id="playbooks-heading"
            className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
          >
            Strategy Playbooks &amp; A/A+ Execution Library
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Automatically compiles statistics and showcase setups grouped by strategy across your logged trades
          </p>
        </div>

        {report.playbooks.length === 0 ? (
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-6 text-xs text-zinc-500 dark:text-zinc-400">
            No non-draft trades logged in this scope yet. Record trades in your Trading Journal to generate strategy playbooks automatically.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {report.playbooks.map((pb) => (
              <div
                key={pb.strategy}
                className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {pb.strategy}
                    </h3>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
                      {pb.closedTrades} closed / {pb.totalTrades} total
                      {pb.topSession ? ` · Top: ${pb.topSession}` : ''}
                      {pb.topInstruments.length > 0
                        ? ` · ${pb.topInstruments.join(', ')}`
                        : ''}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-semibold font-mono tabular-nums shrink-0 ${
                      pb.netPnl >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatCurrency(pb.netPnl, currency)}
                  </div>
                </div>

                <div className="grid grid-cols-4 divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800 py-2.5 text-xs">
                  <div className="pr-2">
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Win Rate</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">
                      {pb.winRate.toFixed(0)}%
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Profit Factor</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">
                      {pb.profitFactor !== null ? pb.profitFactor.toFixed(2) : '—'}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Avg R</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">
                      {pb.avgRMultiple !== null ? `${pb.avgRMultiple.toFixed(2)}R` : '—'}
                    </div>
                  </div>
                  <div className="pl-2">
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Plan Adherence</div>
                    <div className="font-semibold font-mono tabular-nums mt-0.5">
                      {pb.planAdherenceRate.toFixed(0)}% · {pb.aPlusCount} A/A+
                    </div>
                  </div>
                </div>

                {pb.showcaseTrades.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Top A / A+ Winning Setups
                    </div>
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                      {pb.showcaseTrades.map(({ trade, screenshot }) => (
                        <button
                          key={trade.id}
                          type="button"
                          onClick={() => setShowcaseModal({ trade, screenshot })}
                          className="w-full py-2 flex items-center justify-between gap-3 text-left text-xs hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        >
                          <span className="font-mono font-medium truncate">
                            {trade.instrument} {trade.direction} · {trade.setupGrade} ·{' '}
                            {formatFirestoreDate(trade.openedAt)}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {typeof trade.rMultiple === 'number' ? `+${trade.rMultiple}R · ` : ''}
                            {formatCurrency(trade.netPnl ?? 0, currency)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Grade winning setups as A or A+ in your Trading Journal to archive them here as model playbook examples.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Showcase Setup Inspector Modal */}
      {showcaseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="showcase-trade-title"
        >
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="showcase-trade-title"
                  className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  {showcaseModal.trade.instrument} {showcaseModal.trade.direction} —{' '}
                  {showcaseModal.trade.strategy} ({showcaseModal.trade.setupGrade})
                </h3>
                <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {formatFirestoreDate(showcaseModal.trade.openedAt)} · {showcaseModal.trade.session}{' '}
                  · {formatCurrency(showcaseModal.trade.netPnl ?? 0, currency)}
                  {typeof showcaseModal.trade.rMultiple === 'number'
                    ? ` (${showcaseModal.trade.rMultiple}R)`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowcaseModal(null)}
                aria-label="Close setup showcase"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showcaseModal.screenshot?.imageUrl && (
              <div className="rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10]">
                <AuthenticatedImage
                  src={showcaseModal.screenshot.imageUrl}
                  alt={`${showcaseModal.trade.instrument} setup chart`}
                  className="w-full max-h-80 object-contain"
                />
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <div className="font-semibold text-zinc-700 dark:text-zinc-200">
                  Entry Justification
                </div>
                <p className="text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                  {showcaseModal.trade.entryJustification || 'No entry justification recorded.'}
                </p>
              </div>
              <div>
                <div className="font-semibold text-zinc-700 dark:text-zinc-200">
                  Lessons Learned
                </div>
                <p className="text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                  {showcaseModal.trade.lessonsLearned || 'No post-trade lessons recorded.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
