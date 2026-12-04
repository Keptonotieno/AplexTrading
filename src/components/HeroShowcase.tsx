import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Eye,
  Layers,
  Lock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { DEFAULT_RISK_POLICY, DEFAULT_SYSTEM_SETTINGS } from '../lib/forexCalculations';

export type HeroPreviewInstrument = 'EURUSD' | 'XAUUSD' | 'NAS100';

interface HeroInstrumentScenario {
  symbol: HeroPreviewInstrument;
  label: string;
  session: string;
  direction: 'LONG' | 'SHORT';
  entry: string;
  stopLoss: string;
  stopDistance: string;
  standardLots: string;
  centLots: string;
  riskPercent: string;
  realizedR: string;
  netPnlUsd: string;
  winRate: string;
  profitFactor: string;
  maxDrawdownUsed: string;
  equityPoints: number[];
}

const HERO_SCENARIOS: Record<HeroPreviewInstrument, HeroInstrumentScenario> = {
  EURUSD: {
    symbol: 'EURUSD',
    label: 'EUR/USD',
    session: 'London Open · M15 Structure',
    direction: 'LONG',
    entry: '1.08420',
    stopLoss: '1.08170',
    stopDistance: '25.0 pips',
    standardLots: '0.40 lots',
    centLots: '4.00 micro',
    riskPercent: '1.00%',
    realizedR: '+2.84R',
    netPnlUsd: '+$284.00',
    winRate: '62.5%',
    profitFactor: '2.41',
    maxDrawdownUsed: '1.4%',
    equityPoints: [100, 101.8, 100.9, 103.4, 105.1, 104.2, 107.6, 110.2, 112.8],
  },
  XAUUSD: {
    symbol: 'XAUUSD',
    label: 'XAU/USD',
    session: 'NY Overlap · Liquidity Sweep',
    direction: 'SHORT',
    entry: '2,648.50',
    stopLoss: '2,654.50',
    stopDistance: '60.0 pips',
    standardLots: '0.17 lots',
    centLots: '1.70 micro',
    riskPercent: '1.00%',
    realizedR: '+3.15R',
    netPnlUsd: '+$315.00',
    winRate: '58.0%',
    profitFactor: '2.68',
    maxDrawdownUsed: '1.9%',
    equityPoints: [100, 99.1, 102.0, 101.2, 104.8, 108.1, 107.3, 111.0, 114.6],
  },
  NAS100: {
    symbol: 'NAS100',
    label: 'NAS100',
    session: 'NY Cash Open · Order Block',
    direction: 'LONG',
    entry: '20,415.0',
    stopLoss: '20,375.0',
    stopDistance: '40.0 pts',
    standardLots: '0.25 lots',
    centLots: '2.50 micro',
    riskPercent: '1.00%',
    realizedR: '+2.40R',
    netPnlUsd: '+$240.00',
    winRate: '60.0%',
    profitFactor: '2.24',
    maxDrawdownUsed: '1.6%',
    equityPoints: [100, 101.2, 103.5, 102.7, 104.9, 106.8, 106.1, 109.4, 111.9],
  },
};

function buildSparklinePaths(points: number[], width: number, height: number, padX = 6, padY = 10) {
  const min = Math.min(...points) - 1.2;
  const max = Math.max(...points) + 1.0;
  const range = max - min || 1;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / Math.max(points.length - 1, 1)) * innerW;
    const y = padY + innerH - ((val - min) / range) * innerH;
    return { x, y };
  });

  const line = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - 2).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - 2).toFixed(1)} Z`;

  return { line, area, last: coords[coords.length - 1] };
}

export const HeroTelemetryDisplay: React.FC = () => {
  const [selectedPair, setSelectedPair] = useState<HeroPreviewInstrument>('EURUSD');
  const scenario = HERO_SCENARIOS[selectedPair];

  const chart = useMemo(() => buildSparklinePaths(scenario.equityPoints, 480, 116), [scenario]);

  return (
    <div className="bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03),0_10px_28px_-12px_rgba(0,0,0,0.06)] dark:shadow-none overflow-hidden">
      {/* Top Instrument Selector Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
            Execution Preview
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700 hidden sm:inline">
            ·
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate hidden sm:inline">
            {scenario.session}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Preview instrument"
          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-zinc-200/70 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800"
        >
          {(['EURUSD', 'XAUUSD', 'NAS100'] as HeroPreviewInstrument[]).map((pair) => {
            const active = selectedPair === pair;
            return (
              <button
                key={pair}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedPair(pair)}
                className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {HERO_SCENARIOS[pair].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Curve + Headline Telemetry */}
      <div className="px-4 sm:px-5 pt-4 pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-4 mb-2">
          <div>
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Sample 30-Day Account Curve ($1,000 Base · {scenario.riskPercent} Fixed Risk)
            </div>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <span className="text-xl sm:text-[22px] font-bold font-mono tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
                {scenario.equityPoints[scenario.equityPoints.length - 1]
                  ? `+${(scenario.equityPoints[scenario.equityPoints.length - 1] - 100).toFixed(1)}%`
                  : '+12.8%'}
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {scenario.realizedR} Last Setup
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-right font-mono tabular-nums">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Profit Factor
              </div>
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {scenario.profitFactor}
              </div>
            </div>
            <div className="h-6 w-px bg-zinc-200 dark:bg-zinc-800" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Max DD Used
              </div>
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {scenario.maxDrawdownUsed} <span className="text-zinc-400 dark:text-zinc-500">/ 6.0%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Precision SVG Curve */}
        <div className="relative w-full h-[106px]">
          <svg
            viewBox="0 0 480 116"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={`Illustrative ${scenario.label} disciplined equity trajectory`}
          >
            <defs>
              <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {/* Subtle horizontal reference guides */}
            <line
              x1="6"
              y1="28"
              x2="474"
              y2="28"
              className="stroke-zinc-200/70 dark:stroke-zinc-800"
              strokeDasharray="3 4"
              strokeWidth="1"
            />
            <line
              x1="6"
              y1="66"
              x2="474"
              y2="66"
              className="stroke-zinc-200/70 dark:stroke-zinc-800"
              strokeDasharray="3 4"
              strokeWidth="1"
            />
            <line
              x1="6"
              y1="102"
              x2="474"
              y2="102"
              className="stroke-red-500/35 dark:stroke-red-500/40"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <path d={chart.area} fill="url(#heroCurveFill)" />
            <path
              d={chart.line}
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={chart.last.x}
              cy={chart.last.y}
              r="4"
              className="fill-blue-600 stroke-white dark:stroke-[#13161B]"
              strokeWidth="2"
            />
          </svg>
        </div>
      </div>

      {/* Hairline Separated Execution Specs */}
      <div className="grid grid-cols-3 border-t border-zinc-200/80 dark:border-zinc-800 divide-x divide-zinc-200/80 dark:divide-zinc-800 bg-[#F8F9FB]/70 dark:bg-[#0B0D10]/70">
        <div className="px-3.5 sm:px-4 py-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Entry / Stop
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {scenario.entry} <span className="text-zinc-400">·</span> {scenario.stopDistance}
          </div>
        </div>
        <div className="px-3.5 sm:px-4 py-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Position Scale
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {scenario.standardLots} <span className="text-zinc-400">/</span> {scenario.centLots}
          </div>
        </div>
        <div className="px-3.5 sm:px-4 py-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {scenario.direction} Result
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 truncate">
            {scenario.realizedR} ({scenario.netPnlUsd})
          </div>
        </div>
      </div>
    </div>
  );
};

interface WorkbenchProps {
  onSelectRegister: () => void;
  onSelectSignIn: () => void;
}

type WorkbenchTab = 'ledger' | 'guardrails' | 'evaluation';

interface SampleTradeRow {
  pair: string;
  direction: 'LONG' | 'SHORT';
  timeframe: string;
  strategy: string;
  entryExit: string;
  pips: string;
  standardLot: number;
  riskPct: string;
  rMultiple: string;
  pnlBase1000: number;
  grade: 'A+' | 'A' | 'B';
  positive: boolean;
}

const SAMPLE_TRADES: SampleTradeRow[] = [
  {
    pair: 'XAU/USD',
    direction: 'SHORT',
    timeframe: 'M15',
    strategy: 'Liquidity Sweep',
    entryExit: '2,654.20 → 2,636.80',
    pips: '174.0',
    standardLot: 0.17,
    riskPct: '0.95%',
    rMultiple: '+2.90R',
    pnlBase1000: 275.5,
    grade: 'A+',
    positive: true,
  },
  {
    pair: 'EUR/USD',
    direction: 'LONG',
    timeframe: 'H1',
    strategy: 'Order Block',
    entryExit: '1.08180 → 1.08690',
    pips: '51.0',
    standardLot: 0.4,
    riskPct: '1.00%',
    rMultiple: '+2.12R',
    pnlBase1000: 212.0,
    grade: 'A',
    positive: true,
  },
  {
    pair: 'GBP/JPY',
    direction: 'SHORT',
    timeframe: 'M30',
    strategy: 'Market Structure Shift',
    entryExit: '192.450 → 192.810',
    pips: '-36.0',
    standardLot: 0.35,
    riskPct: '0.90%',
    rMultiple: '-1.00R',
    pnlBase1000: -90.0,
    grade: 'B',
    positive: false,
  },
  {
    pair: 'NAS100',
    direction: 'LONG',
    timeframe: 'M15',
    strategy: 'Fair Value Gap',
    entryExit: '20,380.0 → 20,484.0',
    pips: '104.0',
    standardLot: 0.25,
    riskPct: '1.00%',
    rMultiple: '+2.60R',
    pnlBase1000: 260.0,
    grade: 'A+',
    positive: true,
  },
];

export const LandingWorkbenchAndProof: React.FC<WorkbenchProps> = ({
  onSelectRegister,
  onSelectSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('ledger');
  const [accountTier, setAccountTier] = useState<'standard' | 'cent'>('standard');
  const [sampleCapital, setSampleCapital] = useState<100 | 500 | 1000>(1000);
  const [simulateBreach, setSimulateBreach] = useState(false);

  const scaleFactor = sampleCapital / 1000;
  const lotLabelMultiplier = accountTier === 'cent' ? 10 : 1;

  const scoringFactors = [
    {
      label: 'Risk Management',
      weight: DEFAULT_SYSTEM_SETTINGS.weightRiskManagement,
      detail: 'Adherence to per-trade %, stop-loss placement, and exposure limits.',
    },
    {
      label: 'Trading Discipline',
      weight: DEFAULT_SYSTEM_SETTINGS.weightDiscipline,
      detail: 'Zero revenge entries, impulsive lot sizing, or unlogged executions.',
    },
    {
      label: 'Consistency',
      weight: DEFAULT_SYSTEM_SETTINGS.weightConsistency,
      detail: 'Steady session execution without erratic variance spikes.',
    },
    {
      label: 'Risk-Adjusted Profit',
      weight: DEFAULT_SYSTEM_SETTINGS.weightProfitability,
      detail: 'Net return relative to maximum drawdown consumed.',
    },
    {
      label: 'Journal Completion',
      weight: DEFAULT_SYSTEM_SETTINGS.weightJournalCompletion,
      detail: 'Pre-trade thesis, chart screenshots, and post-trade reflections.',
    },
  ];

  const guardrails = [
    {
      rule: 'Max Risk Per Trade',
      limit: `${DEFAULT_RISK_POLICY.maxRiskPerTradePercent.toFixed(1)}%`,
      normalUsed: 0.9,
      normalMax: DEFAULT_RISK_POLICY.maxRiskPerTradePercent,
      breachUsed: 2.4,
      breachLabel: 'Oversized lot flagged before scaling',
    },
    {
      rule: 'Daily Loss Buffer',
      limit: `${DEFAULT_RISK_POLICY.maxDailyLossPercent.toFixed(1)}%`,
      normalUsed: 0.5,
      normalMax: DEFAULT_RISK_POLICY.maxDailyLossPercent,
      breachUsed: 2.2,
      breachLabel: 'Daily loss threshold reached · Cool-off alert',
    },
    {
      rule: 'Max Account Drawdown',
      limit: `${DEFAULT_RISK_POLICY.maxDrawdownPercent.toFixed(1)}%`,
      normalUsed: 1.4,
      normalMax: DEFAULT_RISK_POLICY.maxDrawdownPercent,
      breachUsed: 4.8,
      breachLabel: 'Drawdown buffer narrowed to 1.2%',
    },
    {
      rule: 'Max Open Exposure',
      limit: `${DEFAULT_RISK_POLICY.maxOpenExposurePercent.toFixed(1)}%`,
      normalUsed: 1.0,
      normalMax: DEFAULT_RISK_POLICY.maxOpenExposurePercent,
      breachUsed: 3.5,
      breachLabel: 'Correlated open positions exceed 3.0% cap',
    },
  ];

  return (
    <div className="space-y-16 sm:space-y-20 pt-8 pb-4">
      {/* SECTION 1: Interactive Platform Workbench */}
      <section id="workbench" className="scroll-mt-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-tight text-zinc-600 dark:text-zinc-400">
              <span className="w-5 h-px bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
              <span>Interactive Workspace Preview</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              Built around the numbers that keep trading accounts alive.
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Inspect how your executions, contract scaling, risk violations, and 30-day evaluation scores are organized from your first $10 entry onward.
            </p>
          </div>

          {/* 3-Tab Switcher */}
          <div
            role="tablist"
            aria-label="Platform capabilities preview"
            className="inline-grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              onClick={() => setActiveTab('ledger')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'ledger'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              01 · Trade Ledger
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'guardrails'}
              onClick={() => setActiveTab('guardrails')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'guardrails'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              02 · Risk Guardrails
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'evaluation'}
              onClick={() => setActiveTab('evaluation')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'evaluation'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              03 · 30-Day Scoring
            </button>
          </div>
        </div>

        {/* Single-Elevation Workbench Frame */}
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-none">
          {activeTab === 'ledger' && (
            <div>
              {/* Interactive Simulator Toolbar */}
              <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Interactive Position Scale Preview
                  </span>
                  <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700 hidden sm:inline">
                    ·
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-zinc-200/70 dark:bg-[#13161B] p-0.5 border border-zinc-200 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setAccountTier('standard')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        accountTier === 'standard'
                          ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Standard (100k/lot)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountTier('cent')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        accountTier === 'cent'
                          ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Cent (1k/lot · 0.01x)
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Sample Capital:
                  </span>
                  {([100, 500, 1000] as const).map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSampleCapital(amt)}
                      className={`px-2.5 py-1 text-[11px] font-mono tabular-nums font-semibold rounded-md border transition-colors ${
                        sampleCapital === amt
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                          : 'bg-white dark:bg-[#13161B] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                      }`}
                    >
                      ${amt.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Execution Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      <th className="py-3 px-5">Instrument</th>
                      <th className="py-3 px-4">Setup &amp; TF</th>
                      <th className="py-3 px-4">Entry → Exit</th>
                      <th className="py-3 px-4 text-right">Distance</th>
                      <th className="py-3 px-4 text-right">
                        {accountTier === 'cent' ? 'Cent Size' : 'Lot Size'}
                      </th>
                      <th className="py-3 px-4 text-right">Risk</th>
                      <th className="py-3 px-4 text-right">R-Multiple</th>
                      <th className="py-3 px-5 text-right">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                    {SAMPLE_TRADES.map((row) => {
                      const scaledLot = (row.standardLot * scaleFactor * lotLabelMultiplier).toFixed(2);
                      const scaledPnl = row.pnlBase1000 * scaleFactor;
                      return (
                        <tr
                          key={row.pair}
                          className="hover:bg-zinc-50/80 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                                {row.pair}
                              </span>
                              <span
                                className={`text-[10px] font-mono font-semibold uppercase ${
                                  row.direction === 'LONG'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {row.direction}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                              {row.strategy}
                            </span>{' '}
                            <span className="font-mono text-zinc-400 dark:text-zinc-500">
                              · {row.timeframe} · {row.grade}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                            {row.entryExit}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                            {row.pips}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                            {scaledLot} {accountTier === 'cent' ? 'micro' : 'lots'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                            {row.riskPct}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              row.positive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {row.rMultiple}
                          </td>
                          <td
                            className={`py-3.5 px-5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              row.positive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {scaledPnl >= 0 ? `+$${scaledPnl.toFixed(2)}` : `-$${Math.abs(scaledPnl).toFixed(2)}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Bottom Summary Strip */}
              <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  Contract scaling, pip values, and R-multiples calculate automatically when you log a closed or open position.
                </span>
                <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                  4 Sample Trades · Net +6.62R ({`+$${(657.5 * scaleFactor).toFixed(2)}`})
                </span>
              </div>
            </div>
          )}

          {activeTab === 'guardrails' && (
            <div>
              <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Automated Risk Policy Enforcement
                  </span>
                  <span className="hidden sm:inline text-zinc-400 dark:text-zinc-600 mx-2">·</span>
                  <span className="block sm:inline text-xs text-zinc-500 dark:text-zinc-400">
                    Real-time violation checks before bad habits wipe out weeks of progress
                  </span>
                </div>

                <div className="inline-flex items-center gap-1 rounded-lg bg-zinc-200/70 dark:bg-[#13161B] p-0.5 border border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setSimulateBreach(false)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      !simulateBreach
                        ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Disciplined Session
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulateBreach(true)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      simulateBreach
                        ? 'bg-white dark:bg-[#1F242D] text-red-600 dark:text-red-400 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Simulate Rule Breach
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800">
                <div className="p-5 sm:p-6 space-y-5">
                  {guardrails.map((item) => {
                    const current = simulateBreach ? item.breachUsed : item.normalUsed;
                    const ratio = Math.min((current / item.normalMax) * 100, 100);
                    const breached = current > item.normalMax || (simulateBreach && ratio >= 80);

                    return (
                      <div key={item.rule} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">
                            {item.rule}
                          </span>
                          <span className="font-mono tabular-nums font-semibold">
                            <span
                              className={
                                breached
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-zinc-900 dark:text-zinc-100'
                              }
                            >
                              {current.toFixed(1)}%
                            </span>
                            <span className="text-zinc-400 dark:text-zinc-500"> / {item.limit} max</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-sm bg-zinc-100 dark:bg-[#0B0D10] overflow-hidden border border-zinc-200/70 dark:border-zinc-800">
                          <div
                            className={`h-full transition-all duration-300 ${
                              breached ? 'bg-red-500' : 'bg-blue-600'
                            }`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        {simulateBreach && (
                          <div className="text-[11px] text-red-600 dark:text-red-400">
                            {item.breachLabel}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="p-5 sm:p-6 flex flex-col justify-between space-y-5 bg-[#F8F9FB]/50 dark:bg-[#0B0D10]/40">
                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Automated Diagnostic Verdict
                    </div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      {simulateBreach
                        ? 'Violation Detected · Risk Thresholds Exceeded'
                        : 'All Guardrails Compliant · Capital Protected'}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {simulateBreach
                        ? 'When a logged trade exceeds the 1.0% risk limit, pushes daily losses past 2.0%, or triggers 3 consecutive losses, the system records a structured violation and alerts both trader and mentor.'
                        : 'Stay under 1.0% per position, respect the 2.0% daily stop, and cap open correlated exposure at 3.0% so one bad session never compromises your account.'}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Consecutive Loss Cap
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                        {simulateBreach ? '3 / 3 Streak Triggered' : `1 / ${DEFAULT_RISK_POLICY.maxConsecutiveLosses} Allowed`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Daily Discipline Check-In
                      </div>
                      <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                        {simulateBreach ? 'Revenge-Trade Risk Flagged' : 'Calm · Rule-Adherent'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'evaluation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200/80 dark:divide-zinc-800">
              <div className="lg:col-span-7 p-5 sm:p-6 space-y-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Multi-Factor Evaluation Rubric
                  </div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Rankings reward discipline and consistency — never reckless leverage.
                  </h3>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {scoringFactors.map((factor) => (
                    <div
                      key={factor.label}
                      className="py-3 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {factor.label}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {factor.detail}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-blue-600 dark:text-blue-400 shrink-0">
                        {factor.weight}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 p-5 sm:p-6 bg-[#F8F9FB]/60 dark:bg-[#0B0D10]/50 flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    30-Day Mentor Review Cycle
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="pb-3 border-b border-zinc-200/80 dark:border-zinc-800">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Privacy-First Leaderboard
                      </div>
                      <p className="mt-1 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Optional opt-in rankings compare risk-adjusted scores after a {DEFAULT_SYSTEM_SETTINGS.minTradesForLeaderboard}-trade verification floor. Dollar balances and private chart notes never leave your workspace.
                      </p>
                    </div>

                    <div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Structured Weekly Feedback
                      </div>
                      <p className="mt-1 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Mentors inspect your higher-timeframe bias, entry screenshot, stop placement, and mistake tags directly inside your trade log.
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onSelectRegister}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Start Your First 30-Day Cycle</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: Asymmetric Architecture Bento */}
      <section id="capabilities" className="scroll-mt-8 space-y-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-tight text-zinc-600 dark:text-zinc-400">
            <span className="w-5 h-px bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
            <span>Platform Architecture</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
            Engineered for real broker structures and strict privacy.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Asymmetric Row 1: Wide (7) + Narrow (5) */}
          <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <span className="font-mono tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
                  01
                </span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Enroll From $10 Across Standard, Cent &amp; Custom Tiers
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Start with $10 to $1,000+ in Standard, Cent, Demo, Prop Challenge, or Funded accounts—or configure a Custom tier from $1 with 1x, 0.1x, 0.01x, or exact contract multipliers across 7 base currencies.
              </p>
            </div>

            <div className="grid grid-cols-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-800 gap-4 text-xs">
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  100,000 / lot
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Standard Scale (1x)</div>
              </div>
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  1,000 / lot
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Cent / Micro (0.01x)</div>
              </div>
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  7 Currencies
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">USD · EUR · GBP · JPY+</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <span className="font-mono tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
                  02
                </span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Non-Custodial &amp; Broker-Independent
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Zero MT4/MT5 investor passwords, zero broker API keys, and zero external account sync risks. All trade data is encrypted and isolated per authenticated trader profile.
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Private balances &amp; charts stay strictly confidential</span>
            </div>
          </div>

          {/* Asymmetric Row 2: Narrow (5) + Wide (7) */}
          <div className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </div>
                <span className="font-mono tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
                  03
                </span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Chart Evidence &amp; Setup Tagging
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Attach execution screenshots, timeframes from M5 to W1, setup grades (A+ to C), and structured mistake diagnostics like FOMO, moved stop-loss, or overtrading.
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 text-xs font-mono text-zinc-500 dark:text-zinc-400">
              Order Blocks · Liquidity Sweeps · Market Structure
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <span className="font-mono tabular-nums text-xs font-medium text-zinc-400 dark:text-zinc-500">
                  04
                </span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Daily P&amp;L Summaries, Audit Trail &amp; Psychology Correlation
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Log daily session P&amp;L, currency pairs, and trade notes directly from your dashboard while tracking emotional state and rule compliance alongside your equity curve—with an immutable edit audit log for accountability.
              </p>
            </div>

            <div className="grid grid-cols-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-800 gap-4 text-xs">
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">Quick P&amp;L Log</div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Direct dashboard entry</div>
              </div>
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">Audit History</div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Tamper-evident edits</div>
              </div>
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">Mentor Critique</div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Trade-by-trade review</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: 3-Step Progression & Conversion Band */}
      <section id="workflow" className="scroll-mt-8 space-y-6">
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800">
            <div className="p-6 space-y-2">
              <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                Step 01
              </div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Configure Your Account ($10+)
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Register with email or Google, verify your email, and initialize your Standard, Cent, Prop Challenge, or Custom account scale.
              </p>
            </div>

            <div className="p-6 space-y-2">
              <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                Step 02
              </div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Journal Trades &amp; Risk Metrics
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Record entries, stops, chart screenshots, and daily P&amp;L notes while live guardrails monitor drawdown and overtrading exposure.
              </p>
            </div>

            <div className="p-6 space-y-2">
              <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                Step 03
              </div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Verify Edge &amp; Receive Feedback
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Review expectancy, win rate by session, and mentor notes across 30-day cycles to build repeatable institutional consistency.
              </p>
            </div>
          </div>

          {/* Conversion Footer Strip */}
          <div className="px-6 py-5 border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Ready to measure every trade with institutional precision?</span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Open your student workspace in under two minutes with zero broker credentials required.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onSelectSignIn}
                className="h-10 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] hover:border-zinc-300 dark:hover:border-zinc-600 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={onSelectRegister}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <span>Create Student Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
