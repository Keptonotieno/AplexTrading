import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { exportTradesToCsv, exportTradingJournalPdf } from '../../lib/exporters';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { formatCurrency, INSTRUMENT_SPECS, STRATEGY_OPTIONS } from '../../lib/forexCalculations';
import { deleteDraftTrade } from '../../services/mentorshipService';
import type { TradeRecord, TradingAccount } from '../../types/domain';
import { BrokerCsvImportModal } from './BrokerCsvImportModal';
import { TradeModal } from './TradeModal';

export const TradingJournal: React.FC = () => {
  const {
    trades,
    tradeEditLogs,
    tradingAccounts,
    activeAccountId,
    activeAccount,
    challengeCycles,
    tradeReviews,
    dailySummaries,
    studentProfile,
    userAccount,
  } = useMentorship();

  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<TradeRecord | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<TradeRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [exportPanelOpen, setExportPanelOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'filtered' | 'all'>('filtered');
  const [includeNotesInPdf, setIncludeNotesInPdf] = useState(true);
  const [includeBreakdownInPdf, setIncludeBreakdownInPdf] = useState(true);
  const [includeDailySummariesInPdf, setIncludeDailySummariesInPdf] = useState(true);
  const [exportBusy, setExportBusy] = useState<'csv' | 'pdf' | 'single-pdf' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleDeleteDraft = async (tradeId: string) => {
    setDeletingId(tradeId);
    setDeleteError(null);
    try {
      await deleteDraftTrade(tradeId);
      setConfirmDeleteId(null);
      if (selectedTrade?.id === tradeId) {
        setSelectedTrade(null);
      }
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete draft trade.');
    } finally {
      setDeletingId(null);
    }
  };

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('all');
  const [strategyFilter, setStrategyFilter] = useState<string>('all');
  const [cycleFilter, setCycleFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const accountMap = useMemo(() => {
    const map = new Map<string, TradingAccount>();
    tradingAccounts.forEach((acc) => map.set(acc.id, acc));
    return map;
  }, [tradingAccounts]);

  const hasActiveFilters = Boolean(
    dateFrom ||
      dateTo ||
      statusFilter !== 'all' ||
      instrumentFilter !== 'all' ||
      strategyFilter !== 'all' ||
      cycleFilter !== 'all' ||
      search.trim()
  );

  const filtered = useMemo(() => {
    return trades.filter((t) => {
      if (activeAccountId !== 'all' && t.accountId !== activeAccountId) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (instrumentFilter !== 'all' && t.instrument !== instrumentFilter) return false;
      if (strategyFilter !== 'all' && t.strategy !== strategyFilter) return false;
      if (cycleFilter !== 'all' && t.challengeCycleId !== cycleFilter) return false;
      if (dateFrom && t.openedAt.slice(0, 10) < dateFrom) return false;
      if (dateTo && t.openedAt.slice(0, 10) > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          t.instrument.toLowerCase().includes(q) ||
          t.strategy.toLowerCase().includes(q) ||
          (t.entryJustification || '').toLowerCase().includes(q) ||
          (t.lessonsLearned || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    trades,
    activeAccountId,
    statusFilter,
    instrumentFilter,
    strategyFilter,
    cycleFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  const selectedLogs = useMemo(
    () =>
      selectedTrade
        ? tradeEditLogs.filter((l) => l.tradeId === selectedTrade.id)
        : [],
    [selectedTrade, tradeEditLogs]
  );

  const selectedReviews = useMemo(
    () =>
      selectedTrade
        ? tradeReviews.filter((r) => r.tradeId === selectedTrade.id)
        : [],
    [selectedTrade, tradeReviews]
  );

  const currency = activeAccount?.currency || 'USD';
  const studentDisplayName = studentProfile?.fullName || userAccount?.displayName || 'Trader';

  const exportTargetTrades = exportScope === 'all' ? trades : filtered;

  const buildFilterSummary = (): string => {
    if (exportScope === 'all') {
      return `Complete Trade History (${trades.length} records across ${Math.max(1, tradingAccounts.length)} account${tradingAccounts.length === 1 ? '' : 's'})`;
    }
    const parts: string[] = [];
    if (activeAccount) parts.push(`Account: ${activeAccount.name}`);
    if (statusFilter !== 'all') parts.push(`Status: ${statusFilter}`);
    if (instrumentFilter !== 'all') parts.push(`Pair: ${instrumentFilter}`);
    if (strategyFilter !== 'all') parts.push(`Strategy: ${strategyFilter}`);
    if (cycleFilter !== 'all') {
      const cycleTitle = challengeCycles.find((c) => c.id === cycleFilter)?.title;
      if (cycleTitle) parts.push(`Cycle: ${cycleTitle}`);
    }
    if (dateFrom || dateTo) parts.push(`Dates: ${dateFrom || '...'} to ${dateTo || '...'}`);
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : `All Visible Trades (${filtered.length} records)`;
  };

  const scopedDailySummaries = useMemo(() => {
    if (exportScope === 'all' || activeAccountId === 'all') return dailySummaries;
    return dailySummaries.filter((s) => !s.accountId || s.accountId === activeAccountId);
  }, [dailySummaries, exportScope, activeAccountId]);

  const handleExport = (format: 'csv' | 'pdf') => {
    if (exportTargetTrades.length === 0) {
      setExportFeedback({
        type: 'error',
        message: 'No trade records match the selected export scope.',
      });
      return;
    }

    setExportBusy(format);
    setExportFeedback(null);

    const scopeSlug = exportScope === 'all' ? 'full-history' : 'filtered-view';
    const stamp = new Date().toISOString().slice(0, 10);

    window.setTimeout(() => {
      try {
        if (format === 'csv') {
          const result = exportTradesToCsv(exportTargetTrades, {
            fileName: `trading-journal-${scopeSlug}-${stamp}.csv`,
            accounts: tradingAccounts,
            cycles: challengeCycles,
            reviews: tradeReviews,
          });
          setExportFeedback({
            type: 'success',
            message: `Downloaded CSV spreadsheet with ${result.count} trade${result.count === 1 ? '' : 's'} (${result.fileName}).`,
          });
        } else {
          const scopeLabel =
            exportScope === 'all'
              ? `All Accounts (${Math.max(1, tradingAccounts.length)})`
              : activeAccount
              ? `${activeAccount.name} (${activeAccount.currency})`
              : 'All Accounts';

          const result = exportTradingJournalPdf({
            trades: exportTargetTrades,
            accounts: tradingAccounts,
            cycles: challengeCycles,
            reviews: tradeReviews,
            editLogs: tradeEditLogs,
            dailySummaries: includeDailySummariesInPdf ? scopedDailySummaries : [],
            studentName: studentDisplayName,
            reportTitle: 'Trading Journal Report',
            scopeLabel,
            filterSummary: buildFilterSummary(),
            currency,
            includeNotes: includeNotesInPdf,
            includeBreakdown: includeBreakdownInPdf,
            includeAuditTrail: includeNotesInPdf,
            fileName: `trading-journal-${scopeSlug}-${stamp}.pdf`,
          });
          setExportFeedback({
            type: 'success',
            message: `Downloaded formatted PDF report with ${result.count} trade${result.count === 1 ? '' : 's'} (${result.fileName}).`,
          });
        }
      } catch (err: unknown) {
        setExportFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Unable to generate your journal export. Please try again.',
        });
      } finally {
        setExportBusy(null);
      }
    }, 30);
  };

  const handleSingleTradePdf = (trade: TradeRecord) => {
    setExportBusy('single-pdf');
    setExportFeedback(null);
    const stamp = trade.openedAt.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const tradeAccount = accountMap.get(trade.accountId);
    window.setTimeout(() => {
      try {
        const result = exportTradingJournalPdf({
          trades: [trade],
          accounts: tradingAccounts,
          cycles: challengeCycles,
          reviews: tradeReviews,
          editLogs: tradeEditLogs,
          studentName: studentDisplayName,
          reportTitle: `Trade Log Report — ${trade.instrument} ${trade.direction}`,
          scopeLabel: tradeAccount ? `${tradeAccount.name} (${tradeAccount.currency})` : 'Single Trade',
          filterSummary: `${trade.instrument} ${trade.direction} · ${trade.strategy} · ${formatFirestoreDate(trade.openedAt)}`,
          currency: tradeAccount?.currency || currency,
          includeNotes: true,
          includeBreakdown: false,
          includeAuditTrail: true,
          fileName: `trade-log-${trade.instrument.toLowerCase()}-${stamp}.pdf`,
        });
        setExportFeedback({
          type: 'success',
          message: `Downloaded trade PDF report (${result.fileName}).`,
        });
      } catch (err: unknown) {
        setExportFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to export trade PDF.',
        });
      } finally {
        setExportBusy(null);
      }
    }, 30);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Trading Journal
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Manual trade ledger · Planned, open, closed, and draft records with immutable edit history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setImportModalOpen(true);
              setExportFeedback(null);
            }}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setExportPanelOpen((prev) => !prev);
              setExportFeedback(null);
            }}
            disabled={trades.length === 0}
            aria-expanded={exportPanelOpen}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              exportPanelOpen
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27]'
            }`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Export PDF / CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTrade(null);
              setModalOpen(true);
            }}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            Add New Trade
          </button>
        </div>
      </div>

      {/* Export Journal Panel */}
      {exportPanelOpen && (
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Export Trading Journal Logs (PDF Report &amp; CSV Spreadsheet)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Download a complete CSV spreadsheet for Excel/Sheets or a formatted multi-section PDF report with metrics, notes, and mentor critiques.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setExportPanelOpen(false)}
              aria-label="Close export panel"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start pt-1">
            <div className="lg:col-span-7 space-y-3">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Export Scope
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setExportScope('filtered')}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                    exportScope === 'filtered'
                      ? 'border-blue-500/60 bg-blue-500/10 text-zinc-900 dark:text-zinc-100'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Current Filtered View</div>
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
                    {activeAccount ? ` · ${activeAccount.name}` : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setExportScope('all')}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                    exportScope === 'all'
                      ? 'border-blue-500/60 bg-blue-500/10 text-zinc-900 dark:text-zinc-100'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Full Trade History</div>
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {trades.length} {trades.length === 1 ? 'record' : 'records'} · All accounts
                  </div>
                </button>
              </div>

              <div className="flex flex-col gap-2 pt-1 text-xs text-zinc-700 dark:text-zinc-300">
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBreakdownInPdf}
                    onChange={(e) => setIncludeBreakdownInPdf(e.target.checked)}
                    className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                  />
                  <span>Include instrument &amp; strategy breakdown table in PDF</span>
                </label>
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeNotesInPdf}
                    onChange={(e) => setIncludeNotesInPdf(e.target.checked)}
                    className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                  />
                  <span>Include trade notes, psychology, mentor critiques &amp; audit trail in PDF</span>
                </label>
                {scopedDailySummaries.length > 0 && (
                  <label className="inline-flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeDailySummariesInPdf}
                      onChange={(e) => setIncludeDailySummariesInPdf(e.target.checked)}
                      className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                    />
                    <span>
                      Append daily trading summary logs ({scopedDailySummaries.length}) in PDF
                    </span>
                  </label>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2.5 lg:pt-5">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                disabled={exportBusy !== null || exportTargetTrades.length === 0}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D10] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                {exportBusy === 'csv' && (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                )}
                {exportBusy === 'csv' ? 'Preparing CSV...' : 'Export CSV (.csv)'}
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                disabled={exportBusy !== null || exportTargetTrades.length === 0}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                {exportBusy === 'pdf' && (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                )}
                {exportBusy === 'pdf' ? 'Generating PDF...' : 'Export PDF Report (.pdf)'}
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pair, strategy, justification..."
              className="w-full h-10 pl-9 pr-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="closed">Closed</option>
            <option value="open">Open</option>
            <option value="planned">Planned</option>
            <option value="draft">Draft</option>
          </select>
          <select
            aria-label="Filter by instrument"
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="h-10 px-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
          >
            <option value="all">All Pairs</option>
            {Object.keys(INSTRUMENT_SPECS).map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by strategy"
            value={strategyFilter}
            onChange={(e) => setStrategyFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
          >
            <option value="all">All Strategies</option>
            {STRATEGY_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by challenge cycle"
            value={cycleFilter}
            onChange={(e) => setCycleFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
          >
            <option value="all">All Cycles</option>
            {challengeCycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <span className="w-full sm:w-auto">Date range:</span>
            <input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="flex-1 sm:flex-none min-w-[130px] h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
            <span className="shrink-0">to</span>
            <input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="flex-1 sm:flex-none min-w-[130px] h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
              Showing {filtered.length} of {trades.length} records
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setInstrumentFilter('all');
                  setStrategyFilter('all');
                  setCycleFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 py-1"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      </div>

      {deleteError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 flex items-center justify-between gap-3">
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="text-[11px] font-medium hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Trades Ledger (Responsive Mobile Cards + Desktop Table) */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 sm:p-12 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              No trading records match your current filters
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Record your setups manually to track risk-to-reward, R-multiples, and mentor reviews.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingTrade(null);
                setModalOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Trade Record
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.map((t) => {
                const isBuy = t.direction === 'BUY';
                const tradeCurrency = accountMap.get(t.accountId)?.currency || currency;
                const tradeAccountName = accountMap.get(t.accountId)?.name;

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTrade(t)}
                    className="p-4 space-y-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {t.instrument}
                          </span>
                          {t.riskViolation && (
                            <span title="Risk policy threshold breached">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                              isBuy ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {isBuy ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                            {t.direction}
                          </span>
                          <span className="text-[11px] capitalize text-zinc-500 dark:text-zinc-400">
                            · {t.status}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 truncate">
                          {t.strategy}
                          {tradeAccountName && activeAccountId === 'all' ? ` · ${tradeAccountName}` : ''}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            t.netPnl === undefined
                              ? 'text-zinc-400'
                              : t.netPnl >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {t.netPnl !== undefined ? formatCurrency(t.netPnl, tradeCurrency) : '—'}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                          {formatFirestoreDate(t.openedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/70 text-[11px]">
                      <div>
                        <div className="text-zinc-400">Entry</div>
                        <div className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {t.entryPrice}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-400">Lots</div>
                        <div className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {t.lotSize.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-400">Risk</div>
                        <div className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {t.plannedRiskPercent.toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-400">R-Mult</div>
                        <div className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {t.rMultiple !== undefined ? `${t.rMultiple}R` : '—'}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTrade(t)}
                        className="min-h-[36px] text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        View Notes &amp; Audit
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTrade(t);
                            setModalOpen(true);
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        {t.status === 'draft' &&
                          (confirmDeleteId === t.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === t.id}
                                onClick={() => void handleDeleteDraft(t.id)}
                                className="min-h-[36px] px-2.5 rounded-md text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {deletingId === t.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === t.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setConfirmDeleteId(t.id);
                              }}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-red-500"
                              title="Delete draft"
                              aria-label="Delete draft"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-[#0B0D10]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-3">Pair</th>
                    <th className="py-3 px-3">Direction</th>
                    <th className="py-3 px-3 text-right">Entry</th>
                    <th className="py-3 px-3 text-right">SL / TP</th>
                    <th className="py-3 px-3 text-right">Lots</th>
                    <th className="py-3 px-3 text-right">Risk %</th>
                    <th className="py-3 px-3 text-right">R-Mult</th>
                    <th className="py-3 px-3 text-right">Net P/L</th>
                    <th className="py-3 px-3">Strategy</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                  {filtered.map((t) => {
                    const isBuy = t.direction === 'BUY';
                    const tradeCurrency = accountMap.get(t.accountId)?.currency || currency;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => setSelectedTrade(t)}
                        className="hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                          {formatFirestoreDate(t.openedAt)}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {t.instrument}
                            {t.riskViolation && (
                              <span title="Risk policy threshold breached">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isBuy ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {isBuy ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                            {t.direction}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                          {t.entryPrice}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                          {t.stopLoss} / {t.takeProfit ?? '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                          {t.lotSize.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                          {t.plannedRiskPercent.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                          {t.rMultiple !== undefined ? `${t.rMultiple}R` : '—'}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            t.netPnl === undefined
                              ? 'text-zinc-400'
                              : t.netPnl >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {t.netPnl !== undefined ? formatCurrency(t.netPnl, tradeCurrency) : '—'}
                        </td>
                        <td className="py-3 px-3 text-zinc-600 dark:text-zinc-300 max-w-[190px]">
                          <div className="truncate">{t.strategy}</div>
                          {(t.timeframe || t.setupGrade) && (
                            <div className="text-[11px] font-mono text-zinc-400 truncate">
                              {[t.timeframe, t.setupGrade ? `Grade ${t.setupGrade}` : null].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 capitalize text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                          {t.status}
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTrade(t);
                              setModalOpen(true);
                            }}
                            className="p-1.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                            title="Edit trade"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {t.status === 'draft' &&
                            (confirmDeleteId === t.id ? (
                              <span className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  disabled={deletingId === t.id}
                                  onClick={() => void handleDeleteDraft(t.id)}
                                  className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  {deletingId === t.id ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === t.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setConfirmDeleteId(t.id);
                                }}
                                className="p-1.5 rounded text-zinc-400 hover:text-red-500"
                                title="Delete draft"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Trade Detail & Audit History Drawer */}
      {selectedTrade && (
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedTrade.instrument} {selectedTrade.direction} · {selectedTrade.strategy}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Session: {selectedTrade.session}
                {selectedTrade.timeframe ? ` · TF: ${selectedTrade.timeframe}` : ''}
                {selectedTrade.setupGrade ? ` · Grade: ${selectedTrade.setupGrade}` : ''}
                {selectedTrade.emotionTag ? ` · Emotion: ${selectedTrade.emotionTag}` : ''}
                {` · Status: ${selectedTrade.status} · Edit Count: ${selectedTrade.editCount}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() => handleSingleTradePdf(selectedTrade)}
                className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTrade(selectedTrade);
                  setModalOpen(true);
                }}
                className="h-9 px-3.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                Edit Trade
              </button>
              <button
                type="button"
                onClick={() => setSelectedTrade(null)}
                className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 lg:gap-0 text-xs py-3.5 border-y border-zinc-200 dark:border-zinc-800 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="lg:pr-4">
              <div className="text-zinc-500 dark:text-zinc-400">Planned R:R</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {selectedTrade.riskRewardRatio ? `1 : ${selectedTrade.riskRewardRatio}` : '—'}
              </div>
            </div>
            <div className="lg:px-4">
              <div className="text-zinc-500 dark:text-zinc-400">Gross / Net P/L</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {selectedTrade.grossPnl !== undefined
                  ? formatCurrency(
                      selectedTrade.grossPnl,
                      accountMap.get(selectedTrade.accountId)?.currency || currency
                    )
                  : '—'}{' '}
                /{' '}
                {selectedTrade.netPnl !== undefined
                  ? formatCurrency(
                      selectedTrade.netPnl,
                      accountMap.get(selectedTrade.accountId)?.currency || currency
                    )
                  : '—'}
              </div>
            </div>
            <div className="lg:px-4">
              <div className="text-zinc-500 dark:text-zinc-400">Fees (Comm / Swap)</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {formatCurrency(
                  selectedTrade.commission ?? 0,
                  accountMap.get(selectedTrade.accountId)?.currency || currency
                )}{' '}
                /{' '}
                {formatCurrency(
                  selectedTrade.swap ?? 0,
                  accountMap.get(selectedTrade.accountId)?.currency || currency
                )}
              </div>
            </div>
            <div className="lg:pl-4">
              <div className="text-zinc-500 dark:text-zinc-400">Plan Adherence</div>
              <div className={`font-semibold mt-1 ${selectedTrade.planFollowed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {selectedTrade.planFollowed ? 'Plan Followed' : 'Plan Deviated'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-3">
              <div>
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">Entry Justification:</span>
                <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                  {selectedTrade.entryJustification || 'Not documented.'}
                </p>
              </div>
              <div>
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">Exit Justification:</span>
                <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                  {selectedTrade.exitJustification || 'Not documented.'}
                </p>
              </div>
              {selectedTrade.partialCloseNotes && (
                <div>
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">Partial Close / Scaling Notes:</span>
                  <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                    {selectedTrade.partialCloseNotes}
                  </p>
                </div>
              )}
              {selectedTrade.observations && (
                <div>
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">Observations:</span>
                  <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                    {selectedTrade.observations}
                  </p>
                </div>
              )}
              <div>
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">Lessons Learned:</span>
                <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                  {selectedTrade.lessonsLearned || 'Not documented.'}
                </p>
              </div>
              {selectedTrade.mistakeTags && selectedTrade.mistakeTags.length > 0 && (
                <div>
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">Mistake Tags: </span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    {selectedTrade.mistakeTags.join(' · ')}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <div className="font-semibold text-zinc-700 dark:text-zinc-200 mb-2">
                  Immutable Edit Audit Trail ({selectedLogs.length})
                </div>
                {selectedLogs.length === 0 ? (
                  <p className="text-zinc-500">Original entry — no post-creation modifications.</p>
                ) : (
                  <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
                    {selectedLogs.map((log) => (
                      <li
                        key={log.id}
                        className="py-2 flex items-start justify-between gap-3"
                      >
                        <span className="text-zinc-700 dark:text-zinc-300 leading-relaxed">{log.summary}</span>
                        <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
                          {formatFirestoreDate(log.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {selectedReviews.length > 0 && (
                <div>
                  <div className="font-semibold text-zinc-700 dark:text-zinc-200 mb-2">
                    Mentor Reviews
                  </div>
                  <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
                    {selectedReviews.map((rev) => (
                      <div key={rev.id} className="py-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 font-medium">
                          <span className="text-zinc-900 dark:text-zinc-100">
                            {rev.mentorName} · {rev.assessment.replace('_', ' ')}
                          </span>
                          <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">{rev.rating}/5</span>
                        </div>
                        <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <TradeModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        existingTrade={editingTrade}
      />

      <BrokerCsvImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(count) =>
          setExportFeedback({
            type: 'success',
            message: `Imported ${count} broker statement trade${count === 1 ? '' : 's'} into your journal.`,
          })
        }
      />
    </div>
  );
};
