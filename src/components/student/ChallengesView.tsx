import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, CheckCircle2, Crown, ShieldAlert, Target, Trophy } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMentorship } from '../../context/MentorshipContext';
import {
  computeChallengeProgress,
  ENROLLMENT_AMOUNT_PRESETS,
  ENROLLMENT_MAX_AMOUNT,
  ENROLLMENT_MIN_AMOUNT,
  formatCurrency,
  formatPlainCurrency,
} from '../../lib/forexCalculations';
import { enrollInChallengeCycle } from '../../services/mentorshipService';

export const ChallengesView: React.FC = () => {
  const {
    firebaseUser,
    studentProfile,
    tradingAccounts,
    activeAccount,
    challengeCycles,
    myChallenges,
    trades,
    metrics,
    riskPolicy,
    theme,
  } = useMentorship();

  const [selectedAccountId, setSelectedAccountId] = useState(
    activeAccount?.id || tradingAccounts[0]?.id || ''
  );
  const selectedAccountCurrency =
    (tradingAccounts.find((a) => a.id === selectedAccountId) || activeAccount || tradingAccounts[0])
      ?.currency || 'USD';
  const defaultEnrollAmount = useMemo(() => {
    const acc = tradingAccounts.find((a) => a.id === selectedAccountId) || activeAccount || tradingAccounts[0];
    const bal = acc?.currentBalance ?? 100;
    return String(Math.min(ENROLLMENT_MAX_AMOUNT, Math.max(ENROLLMENT_MIN_AMOUNT, bal)));
  }, [tradingAccounts, selectedAccountId, activeAccount]);
  const [enrollmentAmount, setEnrollmentAmount] = useState<string>(defaultEnrollAmount);
  const hasInitializedAccountRef = useRef(Boolean(activeAccount?.id || tradingAccounts[0]?.id));
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  useEffect(() => {
    if (tradingAccounts.length === 0) return;
    if (!selectedAccountId || !tradingAccounts.some((a) => a.id === selectedAccountId)) {
      const fallback = activeAccount || tradingAccounts[0];
      if (fallback) {
        setSelectedAccountId(fallback.id);
        if (!hasInitializedAccountRef.current) {
          hasInitializedAccountRef.current = true;
          const bal = fallback.currentBalance ?? 100;
          setEnrollmentAmount(
            String(Math.min(ENROLLMENT_MAX_AMOUNT, Math.max(ENROLLMENT_MIN_AMOUNT, bal)))
          );
        }
      }
    }
  }, [tradingAccounts, selectedAccountId, activeAccount]);

  const cycleReports = useMemo(() => {
    return challengeCycles.map((cycle) => {
      const participation = myChallenges.find((p) => p.cycleId === cycle.id);
      const enrolledAccount = participation
        ? tradingAccounts.find((a) => a.id === participation.accountId)
        : tradingAccounts.find((a) => a.id === selectedAccountId) || activeAccount || tradingAccounts[0];
      const report = computeChallengeProgress({
        cycle,
        participation,
        account: enrolledAccount,
        trades,
        riskPolicy,
      });
      return {
        cycle,
        participation,
        currency: enrolledAccount?.currency || activeAccount?.currency || 'USD',
        report,
      };
    });
  }, [challengeCycles, myChallenges, tradingAccounts, selectedAccountId, activeAccount, trades, riskPolicy]);

  const inspectedItem = useMemo(() => {
    if (cycleReports.length === 0) return null;
    return (
      cycleReports.find((item) => item.cycle.id === selectedCycleId) ||
      cycleReports.find((item) => item.cycle.status === 'active' && item.participation) ||
      cycleReports.find((item) => item.cycle.status === 'active') ||
      cycleReports[0]
    );
  }, [cycleReports, selectedCycleId]);

  const handleJoin = async (cycleId: string) => {
    const cycle = challengeCycles.find((c) => c.id === cycleId);
    const acc =
      tradingAccounts.find((a) => a.id === selectedAccountId) || tradingAccounts[0];
    if (!firebaseUser || !studentProfile || !cycle || !acc) return;

    const parsedAmount = Number(enrollmentAmount);
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount < ENROLLMENT_MIN_AMOUNT ||
      parsedAmount > ENROLLMENT_MAX_AMOUNT
    ) {
      setEnrollError(
        `Enrollment amount must be between $${ENROLLMENT_MIN_AMOUNT} and $${ENROLLMENT_MAX_AMOUNT.toLocaleString()}.`
      );
      return;
    }

    setEnrollError(null);
    setEnrollingId(cycleId);
    try {
      await enrollInChallengeCycle({
        cycle,
        userId: firebaseUser.uid,
        studentName: studentProfile.fullName,
        account: acc,
        enrollmentAmount: parsedAmount,
        metrics,
      });
      setSelectedCycleId(cycleId);
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Unable to enroll in challenge cycle.');
    } finally {
      setEnrollingId(null);
    }
  };

  const stateTextStyle = (state: string) => {
    if (state === 'Passed') return 'text-emerald-600 dark:text-emerald-400';
    if (state === 'Breached') return 'text-red-600 dark:text-red-400';
    if (state === 'At Risk') return 'text-amber-600 dark:text-amber-400';
    if (state === 'On Track') return 'text-blue-600 dark:text-blue-400';
    return 'text-zinc-500 dark:text-zinc-400';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Recurring Trading Challenges
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Automated prop-style challenge monitoring · Enroll with any amount from $10 to $1,000
        </p>
      </div>

      {tradingAccounts.length > 0 && (
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Account for challenge enrollment"
              value={selectedAccountId || tradingAccounts[0]?.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedAccountId(nextId);
                const nextAcc = tradingAccounts.find((a) => a.id === nextId);
                if (nextAcc) {
                  setEnrollmentAmount(
                    String(
                      Math.min(
                        ENROLLMENT_MAX_AMOUNT,
                        Math.max(ENROLLMENT_MIN_AMOUNT, nextAcc.currentBalance)
                      )
                    )
                  );
                }
                setEnrollError(null);
              }}
              className="h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {tradingAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  Account: {a.name} ({formatPlainCurrency(a.currentBalance, a.currency)})
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <label
                htmlFor="challenge-enroll-amount"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap"
              >
                Enroll ($10–$1,000):
              </label>
              <input
                id="challenge-enroll-amount"
                type="number"
                min={ENROLLMENT_MIN_AMOUNT}
                max={ENROLLMENT_MAX_AMOUNT}
                step="0.01"
                value={enrollmentAmount}
                onChange={(e) => {
                  setEnrollmentAmount(e.target.value);
                  setEnrollError(null);
                }}
                className="w-28 h-9 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ENROLLMENT_AMOUNT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setEnrollmentAmount(String(preset));
                  setEnrollError(null);
                }}
                className={`h-8 px-2.5 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  Number(enrollmentAmount) === preset
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-zinc-50 dark:bg-[#0B0D10] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                ${preset}
              </button>
            ))}
          </div>
        </div>
      )}

      {enrollError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-xs text-red-700 dark:text-red-400"
        >
          {enrollError}
        </div>
      )}

      {challengeCycles.length === 0 ? (
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl p-12 text-center space-y-2.5">
          <Trophy className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
            No challenge cycles created yet
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            When your mentor starts a new challenge cycle, you can enroll and track progress here.
          </p>
        </div>
      ) : (
        <>
          {/* Interactive Prop Challenge Monitor for Selected Cycle */}
          {inspectedItem && (
            <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Target className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Interactive Challenge Monitor · {inspectedItem.cycle.title}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Day {inspectedItem.report.daysElapsed} of {inspectedItem.cycle.durationDays} ({inspectedItem.report.daysRemaining} days left) ·{' '}
                      {inspectedItem.report.tradingDaysCount} active trading days
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap shrink-0 ${stateTextStyle(
                    inspectedItem.report.challengeState
                  )}`}
                >
                  Status: {inspectedItem.report.challengeState}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 text-xs">
                <div className="py-4 sm:pr-5 space-y-1.5">
                  <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                    <span>Profit Target Progress</span>
                    <span className="font-mono">+{inspectedItem.cycle.targetGrowthPercent}%</span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {inspectedItem.report.growthPercent >= 0 ? '+' : ''}
                    {inspectedItem.report.growthPercent}%
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${inspectedItem.report.targetCompletionPercent}%` }}
                    />
                  </div>
                  <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    {inspectedItem.report.remainingToTargetAmount > 0
                      ? `${formatPlainCurrency(inspectedItem.report.remainingToTargetAmount, inspectedItem.currency)} to target`
                      : 'Target achieved'}
                  </div>
                </div>

                <div className="py-4 sm:px-5 space-y-1.5">
                  <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                    <span>Max Drawdown Buffer</span>
                    <span className="font-mono">{inspectedItem.cycle.maxDrawdownPercent}% max</span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {inspectedItem.report.cycleMaxDrawdownPercent.toFixed(2)}% used
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        inspectedItem.report.drawdownBufferRemainingPercent <= 1.5
                          ? 'bg-red-500'
                          : 'bg-blue-600'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          inspectedItem.cycle.maxDrawdownPercent > 0
                            ? (inspectedItem.report.cycleMaxDrawdownPercent /
                                inspectedItem.cycle.maxDrawdownPercent) *
                                100
                            : 0
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    Remaining: {inspectedItem.report.drawdownBufferRemainingPercent.toFixed(2)}%
                  </div>
                </div>

                <div className="py-4 sm:pr-5 lg:px-5 space-y-1.5">
                  <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                    <span>Daily Loss Limit</span>
                    <span className="font-mono">{riskPolicy.maxDailyLossPercent}% max</span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {inspectedItem.report.todayLossPercent.toFixed(2)}% today
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        inspectedItem.report.dailyLossBufferRemainingPercent <= 0.5
                          ? 'bg-red-500'
                          : 'bg-emerald-600'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          riskPolicy.maxDailyLossPercent > 0
                            ? (inspectedItem.report.todayLossPercent / riskPolicy.maxDailyLossPercent) *
                                100
                            : 0
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    Buffer: {inspectedItem.report.dailyLossBufferRemainingPercent.toFixed(2)}%
                  </div>
                </div>

                <div className="py-4 sm:pl-5 space-y-1.5">
                  <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                    <span>Balance vs Target</span>
                    <span className="font-mono">{inspectedItem.report.tradesCount} trades</span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatPlainCurrency(inspectedItem.report.currentBalance, inspectedItem.currency)}
                  </div>
                  <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    Target: {formatPlainCurrency(inspectedItem.report.targetBalance, inspectedItem.currency)}
                  </div>
                  <div className="text-xs font-mono flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                    {inspectedItem.report.ruleViolationsCount > 0 && (
                      <ShieldAlert className="w-3 h-3 text-amber-500" />
                    )}
                    {inspectedItem.report.ruleViolationsCount} risk breach
                    {inspectedItem.report.ruleViolationsCount === 1 ? '' : 'es'} · {inspectedItem.report.winRate}% WR
                  </div>
                </div>
              </div>

              {inspectedItem.report.cycleEquityCurve.length > 1 ? (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={inspectedItem.report.cycleEquityCurve}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        stroke={theme === 'dark' ? '#22262E' : '#E4E6EB'}
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: theme === 'dark' ? '#8F96A3' : '#6B7280' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: theme === 'dark' ? '#8F96A3' : '#6B7280' }}
                        tickFormatter={(v) =>
                          formatPlainCurrency(Number(v), inspectedItem.currency).replace(/\.00$/, '')
                        }
                        axisLine={false}
                        tickLine={false}
                        width={60}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#13161B' : '#FFFFFF',
                          borderColor: theme === 'dark' ? '#27272A' : '#E4E6EB',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: theme === 'dark' ? '#F4F4F5' : '#18181B',
                        }}
                        formatter={(val: unknown, name: unknown) => [
                          formatPlainCurrency(Number(val), inspectedItem.currency),
                          name === 'balance' ? 'Cycle Equity' : 'Target Balance',
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="balance"
                        stroke="#2563EB"
                        fill="#2563EB"
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="targetBalance"
                        stroke="#10B981"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                        dot={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="p-4 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 text-center">
                  Log closed trades linked to <span className="font-semibold">{inspectedItem.cycle.title}</span> to plot your Cycle Equity vs Profit Target curve.
                </div>
              )}
            </div>
          )}

          {/* Challenge Cycles Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 items-stretch">
            {cycleReports.map(({ cycle, participation, currency: cycleCurrency, report }) => {
              const progressPct = Math.round((report.daysElapsed / cycle.durationDays) * 100);
              const isSelected = inspectedItem?.cycle.id === cycle.id;

              return (
                <div
                  key={cycle.id}
                  onClick={() => setSelectedCycleId(cycle.id)}
                  className={`bg-white dark:bg-[#13161B] border rounded-xl p-5 md:p-6 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-blue-600 dark:border-blue-500'
                      : 'border-zinc-200 dark:border-zinc-800/90 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Crown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {cycle.title}
                          </h2>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono whitespace-nowrap">
                            {cycle.startDate.slice(0, 10)} → {cycle.endDate.slice(0, 10)}
                          </span>
                          <span>·</span>
                          <span className="whitespace-nowrap">{cycle.durationDays} Days</span>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold capitalize whitespace-nowrap shrink-0 ${
                          cycle.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : cycle.status === 'closed'
                            ? 'text-zinc-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {cycle.status}
                      </span>
                    </div>

                    {cycle.description && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {cycle.description}
                      </p>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-500 dark:text-zinc-400">
                          Day {report.daysElapsed} of {cycle.durationDays}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                          {progressPct}% Elapsed
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${progressPct}%` }} />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 py-3 text-xs">
                      <div className="pr-3">
                        <div className="text-zinc-500 dark:text-zinc-400">Target Growth</div>
                        <div className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          +{cycle.targetGrowthPercent}%
                        </div>
                      </div>
                      <div className="px-3">
                        <div className="text-zinc-500 dark:text-zinc-400">Max Drawdown</div>
                        <div className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {cycle.maxDrawdownPercent}%
                        </div>
                      </div>
                      <div className="pl-3">
                        <div className="text-zinc-500 dark:text-zinc-400">Max Risk/Trade</div>
                        <div className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {cycle.maxRiskPerTradePercent}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {participation ? (
                    <div className="pt-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Enrolled · Opening {formatPlainCurrency(participation.openingBalance, cycleCurrency)}
                        </span>
                        <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                          {report.tradesCount} Trades · {report.winRate}% WR
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-xs font-mono tabular-nums">
                        <span className="text-zinc-700 dark:text-zinc-300">
                          Cycle Net P/L: {formatCurrency(report.netPnl, cycleCurrency)}
                        </span>
                        <span className={report.growthPercent >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                          {report.growthPercent >= 0 ? '+' : ''}
                          {report.growthPercent}% / +{cycle.targetGrowthPercent}%
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        <span>Max DD Used: {report.cycleMaxDrawdownPercent.toFixed(2)}%</span>
                        <span>DD Buffer: {report.drawdownBufferRemainingPercent.toFixed(2)}%</span>
                      </div>
                      {participation.mentorEvaluation && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 italic">
                          Mentor Evaluation: “{participation.mentorEvaluation}”
                        </p>
                      )}
                    </div>
                  ) : (
                    cycle.status !== 'closed' && (
                      <button
                        type="button"
                        disabled={enrollingId === cycle.id || tradingAccounts.length === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleJoin(cycle.id);
                        }}
                        className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        {enrollingId === cycle.id
                          ? 'Joining Cycle...'
                          : `Join This Challenge (${formatPlainCurrency(
                              Number.isFinite(Number(enrollmentAmount)) ? Number(enrollmentAmount) : 10,
                              selectedAccountCurrency
                            )})`}
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
