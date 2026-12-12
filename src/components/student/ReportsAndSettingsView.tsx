import React, { useEffect, useMemo, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import {
  exportPerformanceReportPdf,
  exportTradesToCsv,
  exportTradingJournalPdf,
} from '../../lib/exporters';
import { auth } from '../../lib/firebase';
import { formatFirebaseAuthError } from '../../lib/authHelpers';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { formatCurrency, INSTRUMENT_SPECS } from '../../lib/forexCalculations';
import { updateStudentProfile } from '../../services/mentorshipService';
import type { MentorReview, StudentProfile } from '../../types/domain';

export const ReportsAndSettingsView: React.FC<{ initialTab?: 'reports' | 'settings' }> = ({
  initialTab = 'settings',
}) => {
  const {
    firebaseUser,
    userAccount,
    studentProfile,
    privateInfo,
    tradingAccounts,
    activeAccountId,
    activeAccount,
    trades,
    tradeEditLogs,
    tradeReviews,
    challengeCycles,
    dailySummaries,
    metrics,
    myMentorReviews,
    theme,
    toggleTheme,
  } = useMentorship();

  const [tab, setTab] = useState<'reports' | 'settings'>(initialTab);
  const [fullName, setFullName] = useState(studentProfile?.fullName || '');
  const [phone, setPhone] = useState(privateInfo?.phone || '');
  const [country, setCountry] = useState(privateInfo?.country || '');
  const [experienceLevel, setExperienceLevel] = useState<StudentProfile['experienceLevel']>(
    studentProfile?.experienceLevel || 'intermediate'
  );
  const [brokerName, setBrokerName] = useState(studentProfile?.brokerName || '');
  const [preferredInstruments, setPreferredInstruments] = useState<string[]>(
    studentProfile?.preferredInstruments || []
  );
  const [publicLeaderboardOptIn, setPublicLeaderboardOptIn] = useState(
    Boolean(studentProfile?.publicLeaderboardOptIn)
  );
  const [saving, setSaving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [backupScope, setBackupScope] = useState<'active' | 'all'>('active');
  const [includeNotesInPdf, setIncludeNotesInPdf] = useState(true);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const currency = activeAccount?.currency || 'USD';
  const studentDisplayName = studentProfile?.fullName || userAccount?.displayName || 'Trader';

  const scopedTrades = useMemo(
    () =>
      activeAccountId === 'all'
        ? trades
        : trades.filter((t) => t.accountId === activeAccountId),
    [trades, activeAccountId]
  );

  const backupTargetTrades = backupScope === 'all' ? trades : scopedTrades;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (studentProfile) {
      setFullName(studentProfile.fullName || '');
      setExperienceLevel(studentProfile.experienceLevel || 'intermediate');
      setBrokerName(studentProfile.brokerName || '');
      setPreferredInstruments(
        studentProfile.preferredInstruments?.length ? studentProfile.preferredInstruments : []
      );
      setPublicLeaderboardOptIn(Boolean(studentProfile.publicLeaderboardOptIn));
    }
  }, [studentProfile]);

  useEffect(() => {
    if (privateInfo) {
      setPhone(privateInfo.phone || '');
      setCountry(privateInfo.country || '');
    }
  }, [privateInfo]);

  const toggleInstrument = (sym: string) => {
    setPreferredInstruments((prev) =>
      prev.includes(sym) ? prev.filter((x) => x !== sym) : prev.length < 15 ? [...prev, sym] : prev
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !studentProfile) return;
    if (!country.trim()) {
      setError('Country of residence is required.');
      return;
    }
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await updateStudentProfile({
        uid: firebaseUser.uid,
        fullName: fullName.trim() || studentProfile.fullName,
        experienceLevel,
        preferredInstruments,
        brokerName: brokerName.trim() || undefined,
        publicLeaderboardOptIn,
        phone: phone.trim() || undefined,
        country: country.trim(),
        email: privateInfo?.email || firebaseUser.email || '',
        completedLessonIds: studentProfile.completedLessonIds,
      });
      setNotice('Profile and privacy settings saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save profile settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordRecovery = async () => {
    if (!firebaseUser?.email || sendingReset) return;
    setSendingReset(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      setNotice(`Password reset link sent to ${firebaseUser.email}.`);
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err, 'reset');
      setError(formatted.message || 'Unable to send password reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleJournalBackup = (format: 'csv' | 'pdf') => {
    if (backupTargetTrades.length === 0) {
      setExportFeedback({
        type: 'error',
        message: 'No trade records available in the selected account scope.',
      });
      return;
    }

    const busyKey = `journal-${format}`;
    setExportBusy(busyKey);
    setExportFeedback(null);
    const stamp = new Date().toISOString().slice(0, 10);
    const scopeSlug =
      backupScope === 'all' || activeAccountId === 'all'
        ? 'all-accounts'
        : (activeAccount?.name || 'account').toLowerCase().replace(/[^a-z0-9]+/g, '-');

    window.setTimeout(() => {
      try {
        if (format === 'csv') {
          const res = exportTradesToCsv(backupTargetTrades, {
            fileName: `trading-journal-${scopeSlug}-${stamp}.csv`,
            accounts: tradingAccounts,
            cycles: challengeCycles,
            reviews: tradeReviews,
          });
          setExportFeedback({
            type: 'success',
            message: `Exported ${res.count} trade${res.count === 1 ? '' : 's'} to ${res.fileName}.`,
          });
        } else {
          const scopeLabel =
            backupScope === 'all' || !activeAccount
              ? `All Accounts (${Math.max(1, tradingAccounts.length)})`
              : `${activeAccount.name} (${activeAccount.currency})`;

          const distinctCurrencies = new Set(
            tradingAccounts.map((a) => a.currency).filter(Boolean)
          );
          const resolvedPdfCurrency =
            backupScope === 'all'
              ? distinctCurrencies.size === 1
                ? Array.from(distinctCurrencies)[0]
                : 'USD'
              : currency;

          const targetSummaries =
            backupScope === 'all' || activeAccountId === 'all'
              ? dailySummaries
              : dailySummaries.filter((s) => !s.accountId || s.accountId === activeAccountId);

          const res = exportTradingJournalPdf({
            trades: backupTargetTrades,
            accounts: tradingAccounts,
            cycles: challengeCycles,
            reviews: tradeReviews,
            editLogs: tradeEditLogs,
            dailySummaries: targetSummaries,
            studentName: studentDisplayName,
            reportTitle: 'Trading Journal Report',
            scopeLabel,
            filterSummary: `${backupTargetTrades.length} recorded trade${backupTargetTrades.length === 1 ? '' : 's'} (${scopeLabel})`,
            currency: resolvedPdfCurrency,
            includeNotes: includeNotesInPdf,
            includeBreakdown: true,
            includeAuditTrail: includeNotesInPdf,
            fileName: `trading-journal-${scopeSlug}-${stamp}.pdf`,
          });
          setExportFeedback({
            type: 'success',
            message: `Generated PDF report with ${res.count} trade${res.count === 1 ? '' : 's'} (${res.fileName}).`,
          });
        }
      } catch (err: unknown) {
        setExportFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to export journal backup.',
        });
      } finally {
        setExportBusy(null);
      }
    }, 30);
  };

  const handlePerformancePdf = (review?: MentorReview) => {
    const busyKey = review ? `review-${review.id}` : 'performance-pdf';
    setExportBusy(busyKey);
    setExportFeedback(null);

    window.setTimeout(() => {
      try {
        const res = exportPerformanceReportPdf({
          studentName: review ? review.studentName : studentDisplayName,
          periodLabel: review
            ? review.periodLabel
            : activeAccount
            ? `${activeAccount.name} Performance Report`
            : 'Cumulative Portfolio Report',
          metrics,
          currency,
          review,
          trades: review ? undefined : scopedTrades.filter((t) => t.status === 'closed'),
        });
        setExportFeedback({
          type: 'success',
          message: `Downloaded PDF report (${res.fileName}).`,
        });
      } catch (err: unknown) {
        setExportFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to generate PDF report.',
        });
      } finally {
        setExportBusy(null);
      }
    }, 30);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            {tab === 'reports' ? 'Personal & Mentor Reports' : 'Profile & Account Security'}
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Export PDF/CSV journal backups &amp; performance audits, read mentor evaluations, and manage profile privacy
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex h-10 items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-[#0E1013] border border-zinc-200 dark:border-zinc-800 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`h-8 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'reports'
                ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Reports & Exports
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`h-8 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'settings'
                ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Profile Settings
          </button>
        </div>
      </div>

      {tab === 'reports' && (
        <div className="space-y-6">
          {exportFeedback && (
            <div
              role="status"
              className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                exportFeedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                  : 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                {exportFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="break-words">{exportFeedback.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setExportFeedback(null)}
                className="text-[11px] font-medium hover:underline shrink-0 py-1 px-1.5"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Offline Journal Backup Card */}
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Offline Trading Journal Backup
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Download a complete offline archive of all planned, open, draft, and closed trades—including entry/exit justifications, R-multiples, and lessons learned—in CSV or multi-page PDF format.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleJournalBackup('csv')}
                  disabled={exportBusy !== null || backupTargetTrades.length === 0}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  {exportBusy === 'journal-csv' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  {exportBusy === 'journal-csv' ? 'Preparing CSV...' : 'Export Journal CSV'}
                </button>
                <button
                  type="button"
                  onClick={() => handleJournalBackup('pdf')}
                  disabled={exportBusy !== null || backupTargetTrades.length === 0}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  {exportBusy === 'journal-pdf' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  {exportBusy === 'journal-pdf' ? 'Generating PDF...' : 'Export Journal PDF'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {activeAccountId !== 'all' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setBackupScope('active')}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                        backupScope === 'active'
                          ? 'border-blue-500/60 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {activeAccount?.name || 'Active Account'} ({scopedTrades.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupScope('all')}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                        backupScope === 'all'
                          ? 'border-blue-500/60 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      All Accounts ({trades.length})
                    </button>
                  </>
                ) : (
                  <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    Scope: All Accounts ({trades.length} {trades.length === 1 ? 'record' : 'records'})
                  </span>
                )}
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-600 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={includeNotesInPdf}
                  onChange={(e) => setIncludeNotesInPdf(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                />
                <span>Include trade justifications &amp; lessons in PDF</span>
              </label>
            </div>
          </div>

          {/* Personal Performance Report Card */}
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Generate Personal Performance Report
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Includes capital-adjusted growth, R-multiples, current &amp; max drawdown, 30-day comparisons, 5-pillar score, and closed trades
                  {activeAccount ? ` for ${activeAccount.name}` : ''}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePerformancePdf()}
                  disabled={exportBusy !== null}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  {exportBusy === 'performance-pdf' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  {exportBusy === 'performance-pdf' ? 'Generating PDF...' : 'Download Performance PDF'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3.5 lg:gap-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 pt-4 border-t border-zinc-200 dark:border-zinc-800 text-xs">
              <div className="lg:py-1 lg:pr-5 space-y-1 min-w-0">
                <div className="text-zinc-500 dark:text-zinc-400">Last 30 Days Net P/L</div>
                <div
                  className={`text-base font-mono font-bold tabular-nums ${
                    metrics.periodComparison.current30d.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatCurrency(metrics.periodComparison.current30d.netPnl, currency)}
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Prior 30d: {formatCurrency(metrics.periodComparison.prior30d.netPnl, currency)}
                </div>
              </div>
              <div className="lg:py-1 lg:px-5 space-y-1 min-w-0">
                <div className="text-zinc-500 dark:text-zinc-400">This Month Win Rate</div>
                <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {metrics.periodComparison.thisMonth.winRate}%
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Last Month: {metrics.periodComparison.lastMonth.winRate}%
                </div>
              </div>
              <div className="lg:py-1 lg:px-5 space-y-1 min-w-0">
                <div className="text-zinc-500 dark:text-zinc-400">Max / Current Drawdown</div>
                <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {metrics.maxDrawdownPercent}% / {metrics.currentDrawdownPercent}%
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Compliance: {metrics.riskComplianceRate}%
                </div>
              </div>
              <div className="lg:py-1 lg:pl-5 space-y-1 min-w-0">
                <div className="text-zinc-500 dark:text-zinc-400">Overall 5-Pillar Score</div>
                <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {metrics.scores.overall.toFixed(0)} / 100
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Journal: {metrics.scores.journalCompletion}%
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Mentor Weekly &amp; Monthly Evaluations ({myMentorReviews.length})
            </h2>

            {myMentorReviews.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center">
                No formal weekly or challenge evaluations issued by your mentor yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {myMentorReviews.map((rep) => (
                  <div
                    key={rep.id}
                    className="py-4 first:pt-0 last:pb-0 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                          {rep.periodLabel}
                        </span>
                        <span className="ml-2 capitalize text-zinc-500 dark:text-zinc-400 font-medium">
                          · {rep.periodType} Review
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono text-zinc-400 whitespace-nowrap">
                          {formatFirestoreDate(rep.createdAt)}
                        </span>
                        <button
                          type="button"
                          disabled={exportBusy !== null}
                          onClick={() => handlePerformancePdf(rep)}
                          className="min-h-[36px] px-3 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1F242D] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          {exportBusy === `review-${rep.id}` ? 'Exporting...' : 'Export PDF'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 border-y border-zinc-100 dark:border-zinc-800/70 py-2">
                      <div>Trades: {rep.totalTrades}</div>
                      <div>Win Rate: {rep.winRate}%</div>
                      <div>Net P/L: {formatCurrency(rep.netPnl, currency)}</div>
                      <div>Max DD: {rep.maxDrawdownPercent}%</div>
                      <div>Violations: {rep.riskViolationsCount}</div>
                    </div>

                    <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">Recommendations:</span>{' '}
                      {rep.mentorRecommendations}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-8 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5 text-xs"
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Student Profile & Preferences
            </h2>

            {notice && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                {notice}
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3.5 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Country
                </label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full h-10 px-3.5 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-10 px-3.5 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Trading Experience Level
                </label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value as StudentProfile['experienceLevel'])}
                  className="w-full h-10 px-3.5 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="funded">Funded / Prop</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Broker Name (Descriptive Only — Never share credentials)
                </label>
                <input
                  type="text"
                  value={brokerName}
                  onChange={(e) => setBrokerName(e.target.value)}
                  className="w-full h-10 px-3.5 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Preferred Instruments
              </label>
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(INSTRUMENT_SPECS).map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleInstrument(sym)}
                    className={`h-7 px-2.5 text-xs rounded-md font-mono border transition-colors whitespace-nowrap shrink-0 ${
                      preferredInstruments.includes(sym)
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-zinc-50 dark:bg-[#0B0D10] border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={publicLeaderboardOptIn}
                onChange={(e) => setPublicLeaderboardOptIn(e.target.checked)}
                className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
              />
              <span className="text-zinc-700 dark:text-zinc-200 leading-relaxed">
                Opt into public Community Performance Rankings (percentage growth & discipline scores only)
              </span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Profile Settings'}
            </button>
          </form>

          <div className="lg:col-span-4 space-y-5">
            <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Account Security
              </h2>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                <div className="py-2.5 first:pt-0 flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">Account Status</span>
                  <span className="font-semibold capitalize text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {studentProfile?.status || 'active'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">Email Verification</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
                    {firebaseUser?.emailVerified ? 'Verified' : 'Pending'}
                  </span>
                </div>
                <div className="py-2.5 last:pb-0 flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">Theme Appearance</span>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium capitalize whitespace-nowrap"
                  >
                    {theme} Mode (Switch)
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={sendingReset || !firebaseUser?.email}
                onClick={handlePasswordRecovery}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-60 font-medium whitespace-nowrap transition-colors"
              >
                {sendingReset && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                {sendingReset ? 'Sending Reset Email...' : 'Send Password Reset Email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
