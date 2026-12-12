import {
  INSTRUMENT_SPECS,
  round2,
} from './forexCalculations';
import type {
  PsychologyAssessment,
  RiskPolicy,
  RiskViolation,
  TradeDirection,
  TradeRecord,
  TradeScreenshot,
  TradeSession,
  TradingAccount,
} from '../types/domain';

export interface SessionWindowInfo {
  id: TradeSession;
  label: string;
  utcHoursLabel: string;
  isOpen: boolean;
  statusText: string;
  tradesCount: number;
  closedCount: number;
  winRate: number;
  netPnl: number;
  avgR: number | null;
}

export interface SessionClockSnapshot {
  utcTimeString: string;
  utcHourDecimal: number;
  overlapActive: boolean;
  activeSessions: TradeSession[];
  windows: SessionWindowInfo[];
  bestSession: TradeSession | null;
}

function isHourInRange(hour: number, start: number, end: number): boolean {
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

function formatHoursUntil(hours: number): string {
  const totalMins = Math.max(1, Math.round(hours * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function getSessionClockSnapshot(
  trades: TradeRecord[],
  now = new Date()
): SessionClockSnapshot {
  const utcH = now.getUTCHours();
  const utcM = now.getUTCMinutes();
  const utcDay = now.getUTCDay(); // 0 Sun .. 6 Sat
  const utcHourDecimal = utcH + utcM / 60;
  const isWeekend =
    utcDay === 6 || (utcDay === 0 && utcHourDecimal < 22) || (utcDay === 5 && utcHourDecimal >= 22);

  const defs: Array<{
    id: TradeSession;
    label: string;
    start: number;
    end: number;
    utcHoursLabel: string;
  }> = [
    { id: 'Sydney', label: 'Sydney', start: 22, end: 7, utcHoursLabel: '22:00 - 07:00 UTC' },
    { id: 'Tokyo', label: 'Tokyo', start: 0, end: 9, utcHoursLabel: '00:00 - 09:00 UTC' },
    { id: 'London', label: 'London', start: 8, end: 17, utcHoursLabel: '08:00 - 17:00 UTC' },
    { id: 'New York', label: 'New York', start: 13, end: 22, utcHoursLabel: '13:00 - 22:00 UTC' },
  ];

  const overlapActive = !isWeekend && utcHourDecimal >= 13 && utcHourDecimal < 17;

  const statsBySession = new Map<
    TradeSession,
    { total: number; closed: number; wins: number; netPnl: number; rSum: number; rCount: number }
  >();
  (['Sydney', 'Tokyo', 'London', 'New York', 'Overlap'] as TradeSession[]).forEach((s) => {
    statsBySession.set(s, { total: 0, closed: 0, wins: 0, netPnl: 0, rSum: 0, rCount: 0 });
  });

  trades
    .filter((t) => t.status !== 'draft')
    .forEach((t) => {
      const bucket = statsBySession.get(t.session);
      if (!bucket) return;
      bucket.total += 1;
      if (t.status === 'closed' && typeof t.netPnl === 'number') {
        bucket.closed += 1;
        bucket.netPnl += t.netPnl;
        if (t.netPnl > 0.005) bucket.wins += 1;
        if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
          bucket.rSum += t.rMultiple;
          bucket.rCount += 1;
        }
      }
    });

  const activeSessions: TradeSession[] = [];
  const windows: SessionWindowInfo[] = defs.map((def) => {
    const isOpen = !isWeekend && isHourInRange(utcHourDecimal, def.start, def.end);
    if (isOpen) activeSessions.push(def.id);

    let statusText = 'Weekend closed';
    if (!isWeekend) {
      if (isOpen) {
        const hrsLeft =
          def.end > utcHourDecimal
            ? def.end - utcHourDecimal
            : 24 - utcHourDecimal + def.end;
        statusText = `Closes in ${formatHoursUntil(hrsLeft)}`;
      } else {
        const hrsUntil =
          def.start > utcHourDecimal
            ? def.start - utcHourDecimal
            : 24 - utcHourDecimal + def.start;
        statusText = `Opens in ${formatHoursUntil(hrsUntil)}`;
      }
    }

    const st = statsBySession.get(def.id)!;
    return {
      id: def.id,
      label: def.label,
      utcHoursLabel: def.utcHoursLabel,
      isOpen,
      statusText,
      tradesCount: st.total,
      closedCount: st.closed,
      winRate: st.closed > 0 ? round2((st.wins / st.closed) * 100) : 0,
      netPnl: round2(st.netPnl),
      avgR: st.rCount > 0 ? round2(st.rSum / st.rCount) : null,
    };
  });

  if (overlapActive) {
    activeSessions.push('Overlap');
  }
  const overlapStats = statsBySession.get('Overlap')!;
  windows.push({
    id: 'Overlap',
    label: 'LDN/NY Overlap',
    utcHoursLabel: '13:00 - 17:00 UTC',
    isOpen: overlapActive,
    statusText: isWeekend
      ? 'Weekend closed'
      : overlapActive
      ? `Closes in ${formatHoursUntil(17 - utcHourDecimal)}`
      : `Opens in ${formatHoursUntil(
          utcHourDecimal < 13 ? 13 - utcHourDecimal : 24 - utcHourDecimal + 13
        )}`,
    tradesCount: overlapStats.total,
    closedCount: overlapStats.closed,
    winRate: overlapStats.closed > 0 ? round2((overlapStats.wins / overlapStats.closed) * 100) : 0,
    netPnl: round2(overlapStats.netPnl),
    avgR: overlapStats.rCount > 0 ? round2(overlapStats.rSum / overlapStats.rCount) : null,
  });

  const eligibleSessions = windows.filter((w) => w.closedCount >= 2);
  const bestSession =
    eligibleSessions.length > 0
      ? [...eligibleSessions].sort((a, b) => b.netPnl - a.netPnl || b.winRate - a.winRate)[0].id
      : null;

  const hh = String(utcH).padStart(2, '0');
  const mm = String(utcM).padStart(2, '0');

  return {
    utcTimeString: `${hh}:${mm} UTC`,
    utcHourDecimal,
    overlapActive,
    activeSessions,
    windows,
    bestSession,
  };
}

export interface CurrencyExposureItem {
  currency: string;
  longRiskPercent: number;
  shortRiskPercent: number;
  netRiskPercent: number; // positive = net long, negative = net short
  positionsCount: number;
  instruments: string[];
}

export interface ExposureAnalysis {
  openTradesCount: number;
  plannedTradesCount: number;
  totalOpenRiskPercent: number;
  totalPlannedRiskPercent: number;
  combinedExposurePercent: number;
  policyOpenLimitPercent: number;
  openHeadroomPercent: number;
  exposures: CurrencyExposureItem[];
  correlationWarnings: string[];
  consecutiveLossStreak: number;
  dailyRealizedLossPercent: number;
  cooldownActive: boolean;
  cooldownReasons: string[];
}

function resolvePairCurrencies(symbol: string): { base: string; quote: string } | null {
  const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const spec = INSTRUMENT_SPECS[clean];
  if (spec && spec.category !== 'Indices') {
    return { base: spec.baseCurrency, quote: spec.quoteCurrency };
  }
  if (/^[A-Z]{6}$/.test(clean)) {
    return { base: clean.slice(0, 3), quote: clean.slice(3, 6) };
  }
  return null;
}

export function analyzeCurrencyExposure(params: {
  trades: TradeRecord[];
  riskPolicy: RiskPolicy;
  accountBalance: number;
  hypotheticalSetup?: {
    instrument: string;
    direction: TradeDirection;
    riskPercent: number;
  } | null;
}): ExposureAnalysis {
  const { trades, riskPolicy, accountBalance, hypotheticalSetup } = params;
  const openTrades = trades.filter((t) => t.status === 'open');
  const plannedTrades = trades.filter((t) => t.status === 'planned');

  const totalOpenRiskPercent = round2(
    openTrades.reduce((s, t) => s + (t.plannedRiskPercent || 0), 0)
  );
  const totalPlannedRiskPercent = round2(
    plannedTrades.reduce((s, t) => s + (t.plannedRiskPercent || 0), 0)
  );
  const hypoRisk =
    hypotheticalSetup && hypotheticalSetup.riskPercent > 0 ? hypotheticalSetup.riskPercent : 0;
  const combinedExposurePercent = round2(totalOpenRiskPercent + totalPlannedRiskPercent + hypoRisk);

  const map = new Map<
    string,
    { longRisk: number; shortRisk: number; count: number; instruments: Set<string> }
  >();

  const applyPosition = (
    instrument: string,
    direction: TradeDirection,
    riskPct: number,
    tag?: string
  ) => {
    const pair = resolvePairCurrencies(instrument);
    if (!pair || riskPct <= 0) return;

    const addLeg = (ccy: string, isLong: boolean) => {
      const cur = map.get(ccy) || {
        longRisk: 0,
        shortRisk: 0,
        count: 0,
        instruments: new Set<string>(),
      };
      if (isLong) cur.longRisk += riskPct;
      else cur.shortRisk += riskPct;
      cur.count += 1;
      cur.instruments.add(tag ? `${instrument} (${tag})` : instrument);
      map.set(ccy, cur);
    };

    if (direction === 'BUY') {
      addLeg(pair.base, true);
      addLeg(pair.quote, false);
    } else {
      addLeg(pair.base, false);
      addLeg(pair.quote, true);
    }
  };

  openTrades.forEach((t) => applyPosition(t.instrument, t.direction, t.plannedRiskPercent));
  plannedTrades.forEach((t) =>
    applyPosition(t.instrument, t.direction, t.plannedRiskPercent, 'Planned')
  );
  if (hypotheticalSetup && hypoRisk > 0) {
    applyPosition(
      hypotheticalSetup.instrument,
      hypotheticalSetup.direction,
      hypoRisk,
      'Calculator'
    );
  }

  const exposures: CurrencyExposureItem[] = Array.from(map.entries())
    .map(([currency, v]) => ({
      currency,
      longRiskPercent: round2(v.longRisk),
      shortRiskPercent: round2(v.shortRisk),
      netRiskPercent: round2(v.longRisk - v.shortRisk),
      positionsCount: v.count,
      instruments: Array.from(v.instruments),
    }))
    .sort((a, b) => Math.abs(b.netRiskPercent) - Math.abs(a.netRiskPercent));

  const correlationWarnings: string[] = [];
  exposures.forEach((item) => {
    const absNet = Math.abs(item.netRiskPercent);
    if (item.positionsCount >= 2 && absNet > riskPolicy.maxRiskPerTradePercent * 1.5) {
      const bias = item.netRiskPercent >= 0 ? 'Long' : 'Short';
      correlationWarnings.push(
        `Concentrated ${bias} ${item.currency} exposure (${absNet.toFixed(1)}% stacked across ${item.positionsCount} setups: ${item.instruments.join(', ')}).`
      );
    }
  });

  if (totalOpenRiskPercent > riskPolicy.maxOpenExposurePercent) {
    correlationWarnings.push(
      `Live open exposure (${totalOpenRiskPercent.toFixed(1)}%) exceeds your ${riskPolicy.maxOpenExposurePercent}% policy cap.`
    );
  } else if (
    hypoRisk > 0 &&
    totalOpenRiskPercent + hypoRisk > riskPolicy.maxOpenExposurePercent
  ) {
    correlationWarnings.push(
      `Adding this ${hypoRisk.toFixed(1)}% setup brings open exposure to ${(totalOpenRiskPercent + hypoRisk).toFixed(1)}%, breaching the ${riskPolicy.maxOpenExposurePercent}% limit.`
    );
  }

  // Consecutive losses & daily realized loss readiness check
  const closedSorted = trades
    .filter((t) => t.status === 'closed' && typeof t.netPnl === 'number')
    .sort(
      (a, b) =>
        new Date(a.closedAt || a.openedAt).getTime() -
        new Date(b.closedAt || b.openedAt).getTime()
    );

  let consecutiveLossStreak = 0;
  for (let i = closedSorted.length - 1; i >= 0; i--) {
    if ((closedSorted[i].netPnl ?? 0) < -0.005) consecutiveLossStreak += 1;
    else if ((closedSorted[i].netPnl ?? 0) > 0.005) break;
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const todayPnl = closedSorted
    .filter((t) => (t.closedAt || t.openedAt).slice(0, 10) === todayKey)
    .reduce((s, t) => s + (t.netPnl ?? 0), 0);
  const baseCapital = accountBalance > 0 ? accountBalance : 10000;
  const dailyRealizedLossPercent =
    todayPnl < 0 ? round2((Math.abs(todayPnl) / baseCapital) * 100) : 0;

  const cooldownReasons: string[] = [];
  if (dailyRealizedLossPercent >= riskPolicy.maxDailyLossPercent) {
    cooldownReasons.push(
      `Today's realized loss (${dailyRealizedLossPercent.toFixed(2)}%) reached the ${riskPolicy.maxDailyLossPercent}% daily stop.`
    );
  }
  if (consecutiveLossStreak >= riskPolicy.maxConsecutiveLosses) {
    cooldownReasons.push(
      `Consecutive loss streak (${consecutiveLossStreak}) reached the ${riskPolicy.maxConsecutiveLosses}-trade pause rule.`
    );
  }

  return {
    openTradesCount: openTrades.length,
    plannedTradesCount: plannedTrades.length,
    totalOpenRiskPercent,
    totalPlannedRiskPercent,
    combinedExposurePercent,
    policyOpenLimitPercent: riskPolicy.maxOpenExposurePercent,
    openHeadroomPercent: round2(Math.max(0, riskPolicy.maxOpenExposurePercent - totalOpenRiskPercent)),
    exposures,
    correlationWarnings,
    consecutiveLossStreak,
    dailyRealizedLossPercent,
    cooldownActive: cooldownReasons.length > 0,
    cooldownReasons,
  };
}

export interface MonteCarloParams {
  startingBalance: number;
  winRatePercent: number;
  avgWinR: number;
  avgLossR: number;
  riskPerTradePercent: number;
  numTrades: number;
  targetGainPercent: number;
  maxDrawdownPercent: number;
  simulations?: number;
  seed?: number;
}

export interface MonteCarloPoint {
  trade: number;
  p10: number;
  p50: number;
  p90: number;
  targetLevel: number;
  breachLevel: number;
}

export interface MonteCarloResult {
  series: MonteCarloPoint[];
  passProbabilityPercent: number;
  breachProbabilityPercent: number;
  stillActivePercent: number;
  medianEndingBalance: number;
  p10EndingBalance: number;
  p90EndingBalance: number;
  medianMaxDrawdownPercent: number;
  expectancyR: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runMonteCarloSimulation(params: MonteCarloParams): MonteCarloResult {
  const sims = Math.min(2000, Math.max(200, params.simulations ?? 1000));
  const tradesCount = Math.min(250, Math.max(10, Math.round(params.numTrades)));
  const startBal = Math.max(10, params.startingBalance);
  const winProb = Math.min(0.99, Math.max(0.01, params.winRatePercent / 100));
  const winR = Math.max(0.1, params.avgWinR);
  const lossR = Math.max(0.1, params.avgLossR);
  const riskFraction = Math.min(0.25, Math.max(0.0005, params.riskPerTradePercent / 100));
  const targetBal = round2(startBal * (1 + params.targetGainPercent / 100));
  const breachBal = round2(startBal * (1 - params.maxDrawdownPercent / 100));
  const rand = mulberry32(params.seed ?? 42071);

  const stepBuckets: number[][] = Array.from({ length: tradesCount + 1 }, () => []);
  const maxDds: number[] = [];
  let passCount = 0;
  let breachCount = 0;

  for (let s = 0; s < sims; s++) {
    let equity = startBal;
    let peak = startBal;
    let maxDd = 0;
    let outcome: 'open' | 'passed' | 'breached' = 'open';
    stepBuckets[0].push(equity);

    for (let t = 1; t <= tradesCount; t++) {
      if (outcome === 'open') {
        const isWin = rand() < winProb;
        const rResult = isWin ? winR : -lossR;
        equity = Math.max(0, equity + equity * riskFraction * rResult);
        if (equity > peak) peak = equity;
        const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
        if (dd > maxDd) maxDd = dd;

        if (equity <= breachBal || dd >= params.maxDrawdownPercent) {
          outcome = 'breached';
          breachCount += 1;
        } else if (equity >= targetBal) {
          outcome = 'passed';
          passCount += 1;
        }
      }
      stepBuckets[t].push(equity);
    }
    maxDds.push(maxDd);
  }

  const quantile = (sorted: number[], q: number): number => {
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base] ?? 0;
  };

  const series: MonteCarloPoint[] = stepBuckets.map((arr, idx) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return {
      trade: idx,
      p10: round2(quantile(sorted, 0.1)),
      p50: round2(quantile(sorted, 0.5)),
      p90: round2(quantile(sorted, 0.9)),
      targetLevel: targetBal,
      breachLevel: breachBal,
    };
  });

  const finalPoint = series[series.length - 1];
  const sortedDds = [...maxDds].sort((a, b) => a - b);
  const expectancyR = round2(winProb * winR - (1 - winProb) * lossR);

  return {
    series,
    passProbabilityPercent: round2((passCount / sims) * 100),
    breachProbabilityPercent: round2((breachCount / sims) * 100),
    stillActivePercent: round2(Math.max(0, 100 - ((passCount + breachCount) / sims) * 100)),
    medianEndingBalance: finalPoint.p50,
    p10EndingBalance: finalPoint.p10,
    p90EndingBalance: finalPoint.p90,
    medianMaxDrawdownPercent: round2(quantile(sortedDds, 0.5)),
    expectancyR,
  };
}

export interface WhatIfPoint {
  tradeIndex: number;
  label: string;
  actualEquity: number;
  simulatedEquity: number;
}

export interface WhatIfReplayResult {
  tradesEvaluated: number;
  actualNetPnl: number;
  simulatedNetPnl: number;
  pnlDifference: number;
  actualMaxDrawdownPercent: number;
  simulatedMaxDrawdownPercent: number;
  riskCappedCount: number;
  tpCappedCount: number;
  series: WhatIfPoint[];
}

export function runWhatIfReplay(params: {
  trades: TradeRecord[];
  startingBalance: number;
  maxRiskCapPercent: number;
  takeProfitRCap?: number | null;
  excludeRiskViolations?: boolean;
}): WhatIfReplayResult {
  const { trades, startingBalance, maxRiskCapPercent, takeProfitRCap, excludeRiskViolations } =
    params;

  const closed = [...trades]
    .filter((t) => t.status === 'closed' && typeof t.netPnl === 'number')
    .sort(
      (a, b) =>
        new Date(a.closedAt || a.openedAt).getTime() -
        new Date(b.closedAt || b.openedAt).getTime()
    );

  const start = startingBalance > 0 ? startingBalance : 10000;
  let actEq = start;
  let simEq = start;
  let actPeak = start;
  let simPeak = start;
  let actMaxDd = 0;
  let simMaxDd = 0;
  let riskCappedCount = 0;
  let tpCappedCount = 0;

  const series: WhatIfPoint[] = [
    {
      tradeIndex: 0,
      label: 'Start',
      actualEquity: round2(start),
      simulatedEquity: round2(start),
    },
  ];

  closed.forEach((t, idx) => {
    const actualPnl = t.netPnl ?? 0;
    actEq += actualPnl;
    if (actEq > actPeak) actPeak = actEq;
    const actDd = actPeak > 0 ? ((actPeak - actEq) / actPeak) * 100 : 0;
    if (actDd > actMaxDd) actMaxDd = actDd;

    let simPnl = actualPnl;
    if (excludeRiskViolations && t.riskViolation) {
      simPnl = 0;
      riskCappedCount += 1;
    } else {
      if (t.plannedRiskPercent > maxRiskCapPercent && t.plannedRiskPercent > 0) {
        const scale = maxRiskCapPercent / t.plannedRiskPercent;
        simPnl = simPnl * scale;
        riskCappedCount += 1;
      }
      if (
        tpCappedCount >= 0 &&
        takeProfitRCap &&
        takeProfitRCap > 0 &&
        typeof t.rMultiple === 'number' &&
        t.rMultiple > takeProfitRCap
      ) {
        const ratio = takeProfitRCap / t.rMultiple;
        simPnl = simPnl * ratio;
        tpCappedCount += 1;
      }
    }

    simEq += simPnl;
    if (simEq > simPeak) simPeak = simEq;
    const simDd = simPeak > 0 ? ((simPeak - simEq) / simPeak) * 100 : 0;
    if (simDd > simMaxDd) simMaxDd = simDd;

    series.push({
      tradeIndex: idx + 1,
      label: `#${idx + 1} ${t.instrument}`,
      actualEquity: round2(actEq),
      simulatedEquity: round2(simEq),
    });
  });

  const actualNetPnl = round2(actEq - start);
  const simulatedNetPnl = round2(simEq - start);

  return {
    tradesEvaluated: closed.length,
    actualNetPnl,
    simulatedNetPnl,
    pnlDifference: round2(simulatedNetPnl - actualNetPnl),
    actualMaxDrawdownPercent: round2(actMaxDd),
    simulatedMaxDrawdownPercent: round2(simMaxDd),
    riskCappedCount,
    tpCappedCount,
    series,
  };
}

export interface StrategyPlaybookSummary {
  strategy: string;
  totalTrades: number;
  closedTrades: number;
  winRate: number;
  profitFactor: number | null;
  avgRMultiple: number | null;
  netPnl: number;
  planAdherenceRate: number;
  aPlusCount: number;
  topSession: TradeSession | null;
  topInstruments: string[];
  showcaseTrades: Array<{
    trade: TradeRecord;
    screenshot?: TradeScreenshot;
  }>;
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
  valueText: string;
}

export interface PlaybookAndReadinessReport {
  playbooks: StrategyPlaybookSummary[];
  streaks: {
    policyCompliantStreak: number;
    planFollowedStreak: number;
    documentedNotesStreak: number;
    psychCheckInRate: number;
  };
  readiness: {
    scorePercent: number;
    passedCount: number;
    totalCount: number;
    readyForFunded: boolean;
    checks: ReadinessCheckItem[];
  };
}

export function computePlaybookAndReadiness(params: {
  trades: TradeRecord[];
  screenshots: TradeScreenshot[];
  assessments: PsychologyAssessment[];
  violations: RiskViolation[];
  riskPolicy: RiskPolicy;
  account?: TradingAccount | null;
}): PlaybookAndReadinessReport {
  const { trades, screenshots, assessments, riskPolicy, account } = params;

  const nonDraft = [...trades]
    .filter((t) => t.status !== 'draft')
    .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());

  const shotByTrade = new Map<string, TradeScreenshot>();
  screenshots.forEach((s) => {
    if (!shotByTrade.has(s.tradeId)) shotByTrade.set(s.tradeId, s);
  });

  // Group into playbooks by strategy
  const byStrat = new Map<string, TradeRecord[]>();
  nonDraft.forEach((t) => {
    const key = t.strategy || 'Unspecified';
    const arr = byStrat.get(key) || [];
    arr.push(t);
    byStrat.set(key, arr);
  });

  const playbooks: StrategyPlaybookSummary[] = Array.from(byStrat.entries())
    .map(([strategy, list]) => {
      const closed = list.filter((t) => t.status === 'closed' && typeof t.netPnl === 'number');
      const wins = closed.filter((t) => (t.netPnl ?? 0) > 0.005);
      const grossWin = wins.reduce((s, t) => s + (t.netPnl ?? 0), 0);
      const grossLoss = closed
        .filter((t) => (t.netPnl ?? 0) < -0.005)
        .reduce((s, t) => s + Math.abs(t.netPnl ?? 0), 0);

      const rItems = closed.filter((t) => typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple));
      const avgR =
        rItems.length > 0
          ? round2(rItems.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / rItems.length)
          : null;

      const netPnl = round2(closed.reduce((s, t) => s + (t.netPnl ?? 0), 0));
      const planFollowed = list.filter((t) => t.planFollowed).length;
      const aPlusCount = list.filter((t) => t.setupGrade === 'A+' || t.setupGrade === 'A').length;

      const sessionCounts = new Map<TradeSession, number>();
      const instCounts = new Map<string, number>();
      list.forEach((t) => {
        sessionCounts.set(t.session, (sessionCounts.get(t.session) || 0) + 1);
        instCounts.set(t.instrument, (instCounts.get(t.instrument) || 0) + 1);
      });

      const topSession =
        Array.from(sessionCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const topInstruments = Array.from(instCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([sym]) => sym);

      const showcaseTrades = closed
        .filter((t) => (t.setupGrade === 'A+' || t.setupGrade === 'A') && (t.netPnl ?? 0) > 0)
        .sort((a, b) => (b.rMultiple ?? 0) - (a.rMultiple ?? 0))
        .slice(0, 3)
        .map((trade) => ({ trade, screenshot: shotByTrade.get(trade.id) }));

      return {
        strategy,
        totalTrades: list.length,
        closedTrades: closed.length,
        winRate: closed.length > 0 ? round2((wins.length / closed.length) * 100) : 0,
        profitFactor:
          grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 99 : null,
        avgRMultiple: avgR,
        netPnl,
        planAdherenceRate: list.length > 0 ? round2((planFollowed / list.length) * 100) : 100,
        aPlusCount,
        topSession,
        topInstruments,
        showcaseTrades,
      };
    })
    .sort((a, b) => b.closedTrades - a.closedTrades || b.netPnl - a.netPnl);

  // Process & habit streaks (newest -> oldest)
  let policyCompliantStreak = 0;
  for (const t of nonDraft) {
    if (!t.riskViolation && t.plannedRiskPercent <= riskPolicy.maxRiskPerTradePercent) {
      policyCompliantStreak += 1;
    } else {
      break;
    }
  }

  let planFollowedStreak = 0;
  for (const t of nonDraft) {
    if (t.planFollowed) planFollowedStreak += 1;
    else break;
  }

  let documentedNotesStreak = 0;
  for (const t of nonDraft) {
    if (t.entryJustification?.trim() || t.lessonsLearned?.trim()) documentedNotesStreak += 1;
    else break;
  }

  const psychLinkedTrades = new Set(assessments.map((a) => a.tradeId).filter(Boolean));
  const psychCheckInRate =
    nonDraft.length > 0
      ? round2(
          Math.min(
            100,
            (Math.max(psychLinkedTrades.size, Math.min(assessments.length, nonDraft.length)) /
              nonDraft.length) *
              100
          )
        )
      : 0;

  // Prop-firm readiness audit
  const closedChrono = [...nonDraft]
    .filter((t) => t.status === 'closed' && typeof t.netPnl === 'number')
    .sort(
      (a, b) =>
        new Date(a.closedAt || a.openedAt).getTime() -
        new Date(b.closedAt || b.openedAt).getTime()
    );

  const initialBal = account?.initialBalance && account.initialBalance > 0 ? account.initialBalance : 10000;
  let peak = initialBal;
  let eq = initialBal;
  let maxDdPct = 0;
  const pnlByDay = new Map<string, number>();

  closedChrono.forEach((t) => {
    const p = t.netPnl ?? 0;
    eq += p;
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDdPct) maxDdPct = dd;
    const day = (t.closedAt || t.openedAt).slice(0, 10);
    pnlByDay.set(day, (pnlByDay.get(day) || 0) + p);
  });

  const totalNet = closedChrono.reduce((s, t) => s + (t.netPnl ?? 0), 0);
  const maxDayProfit = Math.max(0, ...Array.from(pnlByDay.values()));
  const bestDaySharePct =
    totalNet > 0 ? round2(Math.min(100, (maxDayProfit / totalNet) * 100)) : 0;

  const compliantCount = nonDraft.filter(
    (t) => !t.riskViolation && t.plannedRiskPercent <= riskPolicy.maxRiskPerTradePercent
  ).length;
  const riskCompliancePct =
    nonDraft.length > 0 ? round2((compliantCount / nonDraft.length) * 100) : 0;

  const documentedCount = nonDraft.filter(
    (t) => Boolean(t.entryJustification?.trim() && t.lessonsLearned?.trim())
  ).length;
  const journalQualityPct =
    nonDraft.length > 0 ? round2((documentedCount / nonDraft.length) * 100) : 0;

  const uniqueTradingDays = pnlByDay.size;

  const checks: ReadinessCheckItem[] = [
    {
      id: 'sample',
      label: 'Minimum Verified Sample (15+ Closed Trades & 5+ Days)',
      detail: 'Consistent sample size required before funded challenge allocation.',
      passed: closedChrono.length >= 15 && uniqueTradingDays >= 5,
      valueText: `${closedChrono.length} trades / ${uniqueTradingDays} days`,
    },
    {
      id: 'risk',
      label: `Risk Policy Compliance (>= 90% within ${riskPolicy.maxRiskPerTradePercent}%/trade)`,
      detail: 'Trades must respect programme per-trade and daily loss thresholds.',
      passed: nonDraft.length > 0 && riskCompliancePct >= 90,
      valueText: `${riskCompliancePct}%`,
    },
    {
      id: 'drawdown',
      label: `Max Drawdown Control (<= ${riskPolicy.maxDrawdownPercent}%)`,
      detail: 'Peak-to-trough equity drawdown stays inside programme threshold.',
      passed: closedChrono.length > 0 && maxDdPct <= riskPolicy.maxDrawdownPercent,
      valueText: `${round2(maxDdPct)}% max DD`,
    },
    {
      id: 'consistency',
      label: 'Prop Consistency Rule (Best Day <= 35% of Net Profit)',
      detail: 'Avoids single-day lottery dependence by distributing gains across sessions.',
      passed: totalNet > 0 && bestDaySharePct <= 35,
      valueText: totalNet > 0 ? `${bestDaySharePct}% best day` : 'Net <= 0',
    },
    {
      id: 'journal',
      label: 'Execution Reflection Completeness (>= 75%)',
      detail: 'Entries document both Entry Justification and Lessons Learned.',
      passed: nonDraft.length > 0 && journalQualityPct >= 75,
      valueText: `${journalQualityPct}%`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const scorePercent = round2((passedCount / checks.length) * 100);

  return {
    playbooks,
    streaks: {
      policyCompliantStreak,
      planFollowedStreak,
      documentedNotesStreak,
      psychCheckInRate,
    },
    readiness: {
      scorePercent,
      passedCount,
      totalCount: checks.length,
      readyForFunded: passedCount === checks.length,
      checks,
    },
  };
}
