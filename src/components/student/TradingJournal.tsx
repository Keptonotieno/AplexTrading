import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  Edit3,
  History,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { exportTradesToCsv } from '../../lib/exporters';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { formatCurrency, INSTRUMENT_SPECS, STRATEGY_OPTIONS } from '../../lib/forexCalculations';
import { deleteDraftTrade } from '../../services/mentorshipService';
import type { TradeRecord } from '../../types/domain';
import { TradeModal } from './TradeModal';

export const TradingJournal: React.FC = () => {
  const { trades, tradeEditLogs, activeAccountId, activeAccount, challengeCycles, tradeReviews } =
    useMentorship();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<TradeRecord | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<TradeRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Trading Journal
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Manual trade ledger · Planned, open, closed, and draft records with immutable edit history
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => exportTradesToCsv(filtered)}
            disabled={filtered.length === 0}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTrade(null);
              setModalOpen(true);
            }}
            className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            Add New Trade
          </button>
        </div>
      </div>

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
              className="w-full h-9 pl-9 pr-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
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
            className="h-9 px-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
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
            className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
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
            className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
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
          <div className="flex flex-wrap items-center gap-2.5">
            <span>Date range:</span>
            <input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
            <span>to</span>
            <input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
            />
          </div>
          {(dateFrom || dateTo || statusFilter !== 'all' || instrumentFilter !== 'all' || strategyFilter !== 'all' || cycleFilter !== 'all' || search) && (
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
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Reset Filters
            </button>
          )}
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

      {/* Trades Table */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Trade Record
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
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
                        {t.netPnl !== undefined ? formatCurrency(t.netPnl, currency) : '—'}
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
            <div className="flex items-center gap-2 shrink-0">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 text-xs border-y border-zinc-200 dark:border-zinc-800 divide-y sm:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="py-3 lg:pr-4">
              <div className="text-zinc-500 dark:text-zinc-400">Planned R:R</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {selectedTrade.riskRewardRatio ? `1 : ${selectedTrade.riskRewardRatio}` : '—'}
              </div>
            </div>
            <div className="py-3 lg:px-4">
              <div className="text-zinc-500 dark:text-zinc-400">Gross / Net P/L</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                {selectedTrade.grossPnl !== undefined ? formatCurrency(selectedTrade.grossPnl, currency) : '—'} /{' '}
                {selectedTrade.netPnl !== undefined ? formatCurrency(selectedTrade.netPnl, currency) : '—'}
              </div>
            </div>
            <div className="py-3 lg:px-4">
              <div className="text-zinc-500 dark:text-zinc-400">Fees (Comm / Swap)</div>
              <div className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                ${(selectedTrade.commission ?? 0).toFixed(2)} / ${(selectedTrade.swap ?? 0).toFixed(2)}
              </div>
            </div>
            <div className="py-3 lg:pl-4">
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
                <div className="flex items-center gap-1.5 font-semibold text-zinc-700 dark:text-zinc-200 mb-2">
                  <History className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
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
    </div>
  );
};
