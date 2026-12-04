import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import {
  computeMonthlyGoalProgress,
  formatCurrency,
  formatPlainCurrency,
  getCurrentMonthKey,
  round2,
} from '../../lib/forexCalculations';
import { deleteMonthlyGoal, saveMonthlyGoal } from '../../services/mentorshipService';
import type { MonthlyGoal } from '../../types/domain';

function formatMonthDisplay(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return monthKey;
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return getCurrentMonthKey();
  const next = new Date(year, month - 1 + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

export const MonthlyGoalCard: React.FC = () => {
  const {
    firebaseUser,
    tradingAccounts,
    activeAccountId,
    activeAccount,
    trades,
    monthlyGoals,
  } = useMentorship();

  const currentMonthKey = useMemo(() => getCurrentMonthKey(), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [scopeAccountId, setScopeAccountId] = useState<string>(activeAccountId || 'all');

  useEffect(() => {
    setScopeAccountId(activeAccountId || 'all');
  }, [activeAccountId]);

  const scopedAccount = useMemo(() => {
    if (scopeAccountId === 'all') return null;
    return tradingAccounts.find((a) => a.id === scopeAccountId) || null;
  }, [scopeAccountId, tradingAccounts]);

  const activeGoal = useMemo(() => {
    if (scopeAccountId === 'all') {
      return monthlyGoals.find((g) => g.monthKey === selectedMonth && !g.accountId) || null;
    }
    return (
      monthlyGoals.find((g) => g.monthKey === selectedMonth && g.accountId === scopeAccountId) ||
      null
    );
  }, [monthlyGoals, selectedMonth, scopeAccountId]);

  const currency =
    activeGoal?.currency ||
    scopedAccount?.currency ||
    activeAccount?.currency ||
    'USD';

  const referenceCapital = useMemo(() => {
    if (scopedAccount) {
      return scopedAccount.currentBalance > 0
        ? scopedAccount.currentBalance
        : scopedAccount.initialBalance;
    }
    const total = tradingAccounts.reduce(
      (sum, a) => sum + (a.currentBalance > 0 ? a.currentBalance : a.initialBalance),
      0
    );
    return total;
  }, [scopedAccount, tradingAccounts]);

  const progress = useMemo(() => {
    return computeMonthlyGoalProgress({
      monthKey: selectedMonth,
      targetProfitAmount: activeGoal?.targetProfitAmount ?? 0,
      trades,
      accountId: scopeAccountId,
    });
  }, [selectedMonth, activeGoal?.targetProfitAmount, trades, scopeAccountId]);

  // Editor form state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editingGoal, setEditingGoal] = useState<MonthlyGoal | null>(null);
  const [formMonth, setFormMonth] = useState<string>(currentMonthKey);
  const [formAccountId, setFormAccountId] = useState<string>('all');
  const [formTargetAmount, setFormTargetAmount] = useState<string>('');
  const [formGrowthPct, setFormGrowthPct] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const openCreateForm = () => {
    setEditingGoal(null);
    setFormMonth(selectedMonth);
    setFormAccountId(scopeAccountId);
    setFormTargetAmount('');
    setFormGrowthPct('');
    setFormNotes('');
    setErrorMsg(null);
    setStatusMsg(null);
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const openEditForm = (goal: MonthlyGoal) => {
    setEditingGoal(goal);
    setFormMonth(goal.monthKey);
    setFormAccountId(goal.accountId || 'all');
    setFormTargetAmount(String(goal.targetProfitAmount));
    setFormGrowthPct(
      goal.targetGrowthPercent !== undefined ? String(goal.targetGrowthPercent) : ''
    );
    setFormNotes(goal.notes || '');
    setErrorMsg(null);
    setStatusMsg(null);
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const closeForm = () => {
    setIsEditing(false);
    setEditingGoal(null);
    setErrorMsg(null);
  };

  const formCapitalBase = useMemo(() => {
    if (formAccountId !== 'all') {
      const acc = tradingAccounts.find((a) => a.id === formAccountId);
      if (acc) return acc.currentBalance > 0 ? acc.currentBalance : acc.initialBalance;
    }
    return tradingAccounts.reduce(
      (sum, a) => sum + (a.currentBalance > 0 ? a.currentBalance : a.initialBalance),
      0
    );
  }, [formAccountId, tradingAccounts]);

  const formCurrency = useMemo(() => {
    if (formAccountId !== 'all') {
      const acc = tradingAccounts.find((a) => a.id === formAccountId);
      if (acc) return acc.currency;
    }
    return activeAccount?.currency || 'USD';
  }, [formAccountId, tradingAccounts, activeAccount?.currency]);

  const applyGrowthPreset = (pct: number) => {
    setFormGrowthPct(String(pct));
    if (formCapitalBase > 0) {
      setFormTargetAmount(String(round2((formCapitalBase * pct) / 100)));
    }
  };

  const handleAmountChange = (raw: string) => {
    setFormTargetAmount(raw);
    const val = Number(raw);
    if (formCapitalBase > 0 && Number.isFinite(val) && val > 0) {
      setFormGrowthPct(String(round2((val / formCapitalBase) * 100)));
    } else if (raw.trim() === '') {
      setFormGrowthPct('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    setErrorMsg(null);
    setStatusMsg(null);

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(formMonth)) {
      setErrorMsg('Choose a valid calendar month.');
      return;
    }

    const numericTarget = Number(formTargetAmount);
    if (!formTargetAmount.trim() || !Number.isFinite(numericTarget) || numericTarget <= 0) {
      setErrorMsg('Enter a positive monthly profit target greater than 0.');
      return;
    }
    if (numericTarget > 100000000) {
      setErrorMsg('Profit target exceeds maximum supported limit.');
      return;
    }

    let parsedGrowth: number | undefined;
    if (formGrowthPct.trim() !== '') {
      const g = Number(formGrowthPct);
      if (!Number.isFinite(g) || g <= 0 || g > 10000) {
        setErrorMsg('Target growth % must be between 0.01 and 10,000.');
        return;
      }
      parsedGrowth = g;
    }

    // Match an existing goal on the same (month, scope) if user didn't start from edit button
    const duplicateTarget =
      editingGoal ||
      monthlyGoals.find(
        (g) =>
          g.monthKey === formMonth &&
          (g.accountId || 'all') === (formAccountId || 'all')
      );

    setSaving(true);
    try {
      await saveMonthlyGoal({
        existingGoal: duplicateTarget,
        userId: firebaseUser.uid,
        accountId: formAccountId === 'all' ? undefined : formAccountId,
        monthKey: formMonth,
        currency: formCurrency,
        targetProfitAmount: numericTarget,
        targetGrowthPercent: parsedGrowth,
        notes: formNotes,
      });

      setSelectedMonth(formMonth);
      setScopeAccountId(formAccountId || 'all');
      setIsEditing(false);
      setEditingGoal(null);
      setStatusMsg(
        `${duplicateTarget ? 'Updated' : 'Saved'} ${formatMonthDisplay(formMonth)} target (${formatPlainCurrency(numericTarget, formCurrency)}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save monthly profit goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!firebaseUser || !activeGoal) return;
    setDeleting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteMonthlyGoal(activeGoal, firebaseUser.uid);
      setConfirmDelete(false);
      setStatusMsg(`Removed profit goal for ${formatMonthDisplay(activeGoal.monthKey)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete monthly profit goal.');
    } finally {
      setDeleting(false);
    }
  };

  const statusTextColor =
    progress.statusLabel === 'Achieved'
      ? 'text-emerald-600 dark:text-emerald-400'
      : progress.statusLabel === 'On Pace'
      ? 'text-blue-600 dark:text-blue-400'
      : progress.statusLabel === 'Behind'
      ? 'text-amber-600 dark:text-amber-400'
      : progress.statusLabel === 'Drawdown'
      ? 'text-red-600 dark:text-red-400'
      : 'text-zinc-600 dark:text-zinc-300';

  const progressBarColor =
    progress.statusLabel === 'Achieved'
      ? 'bg-emerald-600 dark:bg-emerald-500'
      : progress.statusLabel === 'On Pace'
      ? 'bg-blue-600 dark:bg-blue-500'
      : progress.statusLabel === 'Behind'
      ? 'bg-amber-500'
      : progress.statusLabel === 'Drawdown'
      ? 'bg-red-500'
      : 'bg-blue-600 dark:bg-blue-500';

  const scopeLabel = scopedAccount ? scopedAccount.name : 'All Accounts';

  const otherGoals = useMemo(
    () =>
      monthlyGoals
        .filter((g) => g.id !== activeGoal?.id)
        .slice(0, 4),
    [monthlyGoals, activeGoal?.id]
  );

  const fieldClass =
    'w-full h-10 px-3 text-sm rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-[#13161B] focus:outline-none focus-visible:border-blue-600 dark:focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-600/20 transition-colors';

  return (
    <section
      aria-labelledby="monthly-goal-heading"
      className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <h2
              id="monthly-goal-heading"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Monthly Profit Target
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Define monthly profit objectives and track realized closed-trade progress in real time · Scope:{' '}
            <span className="font-medium text-zinc-700 dark:text-zinc-200">{scopeLabel}</span>
          </p>
        </div>

        {/* Month Navigation + Primary Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center h-9 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
              aria-label="Previous month"
              className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              aria-label="Select goal month"
              value={selectedMonth}
              onChange={(e) => {
                if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) {
                  setSelectedMonth(e.target.value);
                }
              }}
              className="h-full bg-transparent px-1.5 text-xs font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
              aria-label="Next month"
              className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {tradingAccounts.length > 0 && (
            <select
              aria-label="Goal account scope"
              value={scopeAccountId}
              onChange={(e) => setScopeAccountId(e.target.value)}
              className="h-9 px-3 text-xs font-medium rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="all">All Accounts</option>
              {tradingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currency})
                </option>
              ))}
            </select>
          )}

          {!isEditing && activeGoal && (
            <>
              <button
                type="button"
                onClick={() => openEditForm(activeGoal)}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Target
              </button>

              {confirmDelete ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {deleting ? 'Removing…' : 'Confirm Remove'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Remove monthly goal"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {!isEditing && !activeGoal && (
            <button
              type="button"
              onClick={openCreateForm}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Set Target
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banners */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-xs text-red-700 dark:text-red-400"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss notification"
            className="text-emerald-700/70 dark:text-emerald-400/70 hover:text-emerald-900 dark:hover:text-emerald-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Goal Editor Form OR Active Goal Progress OR Empty State */}
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {editingGoal
                ? `Update ${formatMonthDisplay(editingGoal.monthKey)} Profit Target`
                : `Set Monthly Profit Target · ${formatMonthDisplay(formMonth)}`}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="goal-month"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Target Month *
              </label>
              <input
                id="goal-month"
                type="month"
                required
                value={formMonth}
                onChange={(e) => setFormMonth(e.target.value)}
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label
                htmlFor="goal-account"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Account Scope
              </label>
              <select
                id="goal-account"
                value={formAccountId}
                onChange={(e) => setFormAccountId(e.target.value)}
                className={fieldClass}
              >
                <option value="all">All Accounts (Portfolio)</option>
                {tradingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="goal-target-amount"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Target Profit ({formCurrency}) *
                </label>
                {formCapitalBase > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                    {[5, 10, 15].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyGrowthPreset(pct)}
                        className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                id="goal-target-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={formTargetAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder="e.g. 1000.00"
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label
                htmlFor="goal-growth-pct"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Target Growth % (Optional)
              </label>
              <input
                id="goal-growth-pct"
                type="number"
                step="0.01"
                min="0.01"
                max="10000"
                value={formGrowthPct}
                onChange={(e) => setFormGrowthPct(e.target.value)}
                placeholder="e.g. 10.0"
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="goal-notes"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Execution Plan / Discipline Focus (Optional)
              </label>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                {formNotes.length} / 1000
              </span>
            </div>
            <input
              id="goal-notes"
              type="text"
              maxLength={1000}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="e.g. Cap risk at 1% per setup, trade London/NY overlap only, avoid news spikes."
              className={fieldClass}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {formCapitalBase > 0
                ? `Scoped capital base: ${formatPlainCurrency(formCapitalBase, formCurrency)}`
                : 'Target is tracked automatically against closed trades in the selected month.'}
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={closeForm}
                className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {saving
                  ? 'Saving Goal…'
                  : editingGoal
                  ? 'Update Monthly Goal'
                  : 'Save Monthly Goal'}
              </button>
            </div>
          </div>
        </form>
      ) : activeGoal ? (
        <div className="space-y-5">
          {/* Primary Readout + Progress Bar */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {formatMonthDisplay(selectedMonth)} Realized Profit
                  {activeGoal.targetGrowthPercent !== undefined
                    ? ` · ${activeGoal.targetGrowthPercent}% growth objective`
                    : ''}
                </div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span
                    className={`text-2xl md:text-3xl font-bold font-mono tabular-nums tracking-tight ${
                      progress.realizedPnl > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : progress.realizedPnl < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {formatCurrency(progress.realizedPnl, activeGoal.currency)}
                  </span>
                  <span className="text-sm font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    / {formatPlainCurrency(activeGoal.targetProfitAmount, activeGoal.currency)} target
                  </span>
                </div>
              </div>

              <div className="text-left sm:text-right space-y-0.5">
                <div className={`text-sm font-semibold ${statusTextColor}`}>
                  {progress.statusLabel}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {progress.progressPercent.toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Progress Track with Calendar Pace Marker */}
            <div className="space-y-1.5">
              <div
                role="progressbar"
                aria-label="Monthly profit goal completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress.barPercent)}
                className="relative h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                  style={{ width: `${progress.barPercent}%` }}
                />
                {progress.expectedPacePercent > 0 && progress.expectedPacePercent < 100 && (
                  <div
                    title={`Calendar pace: ${progress.expectedPacePercent.toFixed(0)}% of month elapsed`}
                    className="absolute top-0 bottom-0 w-0.5 bg-zinc-900/40 dark:bg-white/50"
                    style={{ left: `${progress.expectedPacePercent}%` }}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                <span>
                  {progress.statusLabel === 'Achieved'
                    ? `Target exceeded by ${formatPlainCurrency(progress.exceededAmount, activeGoal.currency)}`
                    : `${formatPlainCurrency(progress.remainingAmount, activeGoal.currency)} remaining to target`}
                </span>
                <span>
                  Calendar pace: {progress.expectedPacePercent.toFixed(0)}% elapsed (Day{' '}
                  {progress.daysElapsed} / {progress.daysInMonth})
                </span>
              </div>
            </div>
          </div>

          {/* Hairline-Divided 4-Metric Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <div className="pb-3 lg:pb-0 lg:pr-4 space-y-0.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {progress.exceededAmount > 0 ? 'Target Surplus' : 'Remaining Gap'}
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {progress.exceededAmount > 0
                  ? formatCurrency(progress.exceededAmount, activeGoal.currency)
                  : formatPlainCurrency(progress.remainingAmount, activeGoal.currency)}
              </div>
            </div>

            <div className="pb-3 lg:pb-0 lg:px-4 space-y-0.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {progress.statusLabel === 'Achieved'
                  ? 'Avg Daily Pace'
                  : 'Required Daily Pace'}
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {progress.statusLabel === 'Achieved'
                  ? `${formatCurrency(progress.currentDailyPace, activeGoal.currency)}/day`
                  : `${formatPlainCurrency(progress.requiredDailyPace, activeGoal.currency)}/day`}
              </div>
            </div>

            <div className="pt-3 lg:pt-0 lg:px-4 space-y-0.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Monthly Closed Trades
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {progress.closedTradesCount}{' '}
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                  · {progress.winRate.toFixed(0)}% win ({progress.winningTrades}W /{' '}
                  {progress.losingTrades}L)
                </span>
              </div>
            </div>

            <div className="pt-3 lg:pt-0 lg:pl-4 space-y-0.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Month Window
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {progress.daysRemaining === 0
                  ? 'Month closed'
                  : `${progress.daysRemaining} day${progress.daysRemaining === 1 ? '' : 's'} left`}
              </div>
            </div>
          </div>

          {activeGoal.notes && (
            <p className="text-xs text-zinc-600 dark:text-zinc-300 border-t border-zinc-200 dark:border-zinc-800 pt-3 leading-relaxed">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Plan focus: </span>
              {activeGoal.notes}
            </p>
          )}
        </div>
      ) : (
        /* Empty State for Selected Month & Scope */
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 px-4 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800">
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
              No profit target set for {formatMonthDisplay(selectedMonth)} ({scopeLabel})
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              Realized so far:{' '}
              <span
                className={
                  progress.realizedPnl > 0
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : progress.realizedPnl < 0
                    ? 'text-red-600 dark:text-red-400 font-semibold'
                    : 'text-zinc-700 dark:text-zinc-200 font-semibold'
                }
              >
                {formatCurrency(progress.realizedPnl, currency)}
              </span>{' '}
              across {progress.closedTradesCount} closed trade
              {progress.closedTradesCount === 1 ? '' : 's'}
              {referenceCapital > 0
                ? ` · Capital base ${formatPlainCurrency(referenceCapital, currency)}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateForm}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Define Monthly Target
          </button>
        </div>
      )}

      {/* Historical / Other Defined Monthly Targets */}
      {!isEditing && otherGoals.length > 0 && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-2.5">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Other Saved Targets
          </div>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {otherGoals.map((g) => {
              const gAccount = g.accountId
                ? tradingAccounts.find((a) => a.id === g.accountId)
                : null;
              const gProgress = computeMonthlyGoalProgress({
                monthKey: g.monthKey,
                targetProfitAmount: g.targetProfitAmount,
                trades,
                accountId: g.accountId || 'all',
              });
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(g.monthKey);
                    setScopeAccountId(g.accountId || 'all');
                  }}
                  className="w-full py-2.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {formatMonthDisplay(g.monthKey)}
                    </span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400 truncate">
                      {gAccount ? gAccount.name : 'All Accounts'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0">
                    <span
                      className={
                        gProgress.realizedPnl >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }
                    >
                      {formatCurrency(gProgress.realizedPnl, g.currency)}
                    </span>
                    <span className="text-zinc-400">
                      / {formatPlainCurrency(g.targetProfitAmount, g.currency)}
                    </span>
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200 w-12 text-right">
                      {gProgress.progressPercent.toFixed(0)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
