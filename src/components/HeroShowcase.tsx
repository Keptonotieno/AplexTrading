import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Search, SlidersHorizontal, TrendingUp } from 'lucide-react';
import {
  ACCOUNT_TYPE_SPECS,
  DEFAULT_RISK_POLICY,
  DEFAULT_SYSTEM_SETTINGS,
  ENROLLMENT_AMOUNT_PRESETS,
  ENROLLMENT_MIN_AMOUNT,
  formatPlainCurrency,
  getAccountContractScale,
  getCurrencySymbol,
  getMinimumInitialBalance,
  getPipValuePerLot,
  INSTRUMENT_SPECS,
  round2,
  SETUP_GRADE_OPTIONS,
  STRATEGY_OPTIONS,
  TIMEFRAME_OPTIONS,
  type InstrumentSpec,
} from '../lib/forexCalculations';
import type { TradingAccount } from '../types/domain';

export interface LandingSetupPreset {
  accountType: TradingAccount['accountType'];
  currency: TradingAccount['currency'];
  balance: number;
  customScale?: number;
}

const SUPPORTED_CURRENCIES: TradingAccount['currency'][] = [
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'CHF',
];

const HERO_INSTRUMENT_KEYS = ['EURUSD', 'XAUUSD', 'NAS100', 'GBPJPY'] as const;
const CAPITAL_QUICK_PRESETS = [10, 100, 500, 1000, 10000] as const;

interface PublicFxResponse {
  rates: Record<string, number>;
  provider: string;
  asOfDate: string;
}

let cachedPublicFx: PublicFxResponse | null = null;
let inflightPublicFx: Promise<PublicFxResponse | null> | null = null;

function fetchSharedPublicFx(): Promise<PublicFxResponse | null> {
  if (cachedPublicFx) return Promise.resolve(cachedPublicFx);
  if (!inflightPublicFx) {
    inflightPublicFx = fetch('/api/public/fx-rates')
      .then(async (resp) => {
        if (!resp.ok) return null;
        const data = (await resp.json()) as PublicFxResponse;
        if (data && data.rates) {
          cachedPublicFx = data;
          return data;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        inflightPublicFx = null;
      });
  }
  return inflightPublicFx;
}

function usePublicFxRates() {
  const [fxInfo, setFxInfo] = useState<PublicFxResponse | null>(() => cachedPublicFx);
  const [fxLoading, setFxLoading] = useState<boolean>(() => !cachedPublicFx);

  useEffect(() => {
    let active = true;
    if (cachedPublicFx) {
      setFxInfo(cachedPublicFx);
      setFxLoading(false);
      return;
    }
    void fetchSharedPublicFx().then((res) => {
      if (!active) return;
      if (res) setFxInfo(res);
      setFxLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return { fxInfo, fxLoading };
}

interface HeroDisplayProps {
  onApplySetup?: (preset: LandingSetupPreset) => void;
}

export const HeroTelemetryDisplay: React.FC<HeroDisplayProps> = ({ onApplySetup }) => {
  const [heroMode, setHeroMode] = useState<'sizer' | 'simulator'>('sizer');

  // Mode 1: Live Position Sizer state
  const [selectedSymbol, setSelectedSymbol] = useState<string>('EURUSD');
  const [tierKey, setTierKey] = useState<'standard' | 'mini' | 'cent'>('standard');
  const [accountCurrency, setAccountCurrency] = useState<TradingAccount['currency']>('USD');
  const [balanceInput, setBalanceInput] = useState<string>('1000');
  const [riskInput, setRiskInput] = useState<string>(
    String(DEFAULT_RISK_POLICY.maxRiskPerTradePercent)
  );
  const [stopPipsInput, setStopPipsInput] = useState<string>('25');
  const [targetRInput, setTargetRInput] = useState<string>('2');
  const [appliedFlash, setAppliedFlash] = useState(false);

  // Mode 2: 30-Trade Mathematical Edge Simulator state
  const [simWinRate, setSimWinRate] = useState<number>(50);
  const [simAvgRR, setSimAvgRR] = useState<number>(2.0);
  const [simRiskPct, setSimRiskPct] = useState<number>(1.0);
  const [simCapital, setSimCapital] = useState<number>(1000);
  const [hoveredTradeIdx, setHoveredTradeIdx] = useState<number | null>(null);

  const { fxInfo, fxLoading } = usePublicFxRates();

  const spec: InstrumentSpec =
    INSTRUMENT_SPECS[selectedSymbol] ?? INSTRUMENT_SPECS.EURUSD;

  const parsedBalance = Math.max(0, Number(balanceInput) || 0);
  const parsedRisk = Math.max(0, Math.min(25, Number(riskInput) || 0));
  const parsedStopPips = Math.max(0.1, Number(stopPipsInput) || 0);
  const parsedTargetR = Math.max(0.5, Math.min(20, Number(targetRInput) || 0));

  const resolvedAccountType: TradingAccount['accountType'] =
    tierKey === 'mini' ? 'custom' : tierKey;
  const resolvedCustomScale = tierKey === 'mini' ? 0.1 : undefined;

  const calculation = useMemo(() => {
    const scale = getAccountContractScale(resolvedAccountType, resolvedCustomScale);
    const pipValuePerLot = getPipValuePerLot(
      spec.symbol,
      undefined,
      resolvedAccountType,
      resolvedCustomScale,
      accountCurrency,
      fxInfo?.rates ?? null
    );
    const riskAmount = round2(parsedBalance * (parsedRisk / 100));
    const rawLots =
      pipValuePerLot !== null && parsedStopPips > 0 && pipValuePerLot > 0
        ? riskAmount / (parsedStopPips * pipValuePerLot)
        : null;
    const lots = rawLots !== null ? Math.max(0, Math.floor(rawLots * 100) / 100) : null;
    const actualRisk =
      lots !== null && pipValuePerLot !== null
        ? round2(lots * parsedStopPips * pipValuePerLot)
        : null;
    const targetReward = actualRisk !== null ? round2(actualRisk * parsedTargetR) : null;
    const contractUnits = Math.round(spec.contractSize * scale);
    const dailyLossBudget = round2(
      parsedBalance * (DEFAULT_RISK_POLICY.maxDailyLossPercent / 100)
    );
    const withinPolicy =
      parsedRisk > 0 && parsedRisk <= DEFAULT_RISK_POLICY.maxRiskPerTradePercent;

    return {
      scale,
      pipValuePerLot,
      riskAmount,
      lots,
      actualRisk,
      targetReward,
      contractUnits,
      dailyLossBudget,
      withinPolicy,
    };
  }, [
    spec,
    resolvedAccountType,
    resolvedCustomScale,
    accountCurrency,
    parsedBalance,
    parsedRisk,
    parsedStopPips,
    parsedTargetR,
    fxInfo?.rates,
  ]);

  const riskShareWidth = Math.min(
    100,
    Math.round((1 / (1 + Math.max(parsedTargetR, 0.5))) * 100)
  );
  const rewardShareWidth = 100 - riskShareWidth;
  const ccySymbol = getCurrencySymbol(accountCurrency);

  // Deterministic 30-trade mathematical expectancy curve using Bresenham-like win/loss distribution
  const simResult = useMemo(() => {
    const totalTrades = 30;
    const targetWins = Math.round((simWinRate / 100) * totalTrades);
    const points: Array<{
      index: number;
      equity: number;
      outcome: 'start' | 'win' | 'loss';
      deltaR: number;
    }> = [{ index: 0, equity: simCapital, outcome: 'start', deltaR: 0 }];

    let equity = simCapital;
    let peak = simCapital;
    let maxDrawdownPct = 0;
    let accum = 0;
    let actualWins = 0;

    for (let i = 1; i <= totalTrades; i++) {
      accum += targetWins;
      const isWin = accum >= totalTrades;
      if (isWin) {
        accum -= totalTrades;
        actualWins += 1;
        equity = round2(equity * (1 + (simRiskPct / 100) * simAvgRR));
      } else {
        equity = round2(equity * (1 - simRiskPct / 100));
      }
      if (equity > peak) peak = equity;
      const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
      points.push({
        index: i,
        equity,
        outcome: isWin ? 'win' : 'loss',
        deltaR: isWin ? simAvgRR : -1,
      });
    }

    const winRateFrac = simWinRate / 100;
    const expectancyR = round2(winRateFrac * simAvgRR - (1 - winRateFrac) * 1);
    const lossesCount = totalTrades - actualWins;
    const profitFactor =
      lossesCount > 0 ? round2((actualWins * simAvgRR) / lossesCount) : simAvgRR * totalTrades;
    const netGrowthPct = simCapital > 0 ? round2(((equity - simCapital) / simCapital) * 100) : 0;

    return {
      points,
      finalEquity: equity,
      expectancyR,
      profitFactor,
      maxDrawdownPct: round2(maxDrawdownPct),
      netGrowthPct,
    };
  }, [simWinRate, simAvgRR, simRiskPct, simCapital]);

  const simSvgPath = useMemo(() => {
    const width = 480;
    const height = 148;
    const padX = 12;
    const padY = 14;
    const vals = simResult.points.map((p) => p.equity);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, simCapital * 0.04, 1);

    const coords = simResult.points.map((pt, i) => {
      const x = padX + (i / (simResult.points.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.equity - minV) / span) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const lineD = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return { width, height, padY, coords, lineD, areaD, minV, maxV };
  }, [simResult, simCapital]);

  const activeHoveredPoint =
    hoveredTradeIdx !== null && simSvgPath.coords[hoveredTradeIdx]
      ? simSvgPath.coords[hoveredTradeIdx]
      : simSvgPath.coords[simSvgPath.coords.length - 1];

  const handleApplyCurrentSetup = () => {
    if (!onApplySetup) return;
    onApplySetup({
      accountType: resolvedAccountType,
      currency: accountCurrency,
      balance: Math.max(getMinimumInitialBalance(resolvedAccountType), Math.round(parsedBalance) || 100),
      customScale: resolvedCustomScale,
    });
    setAppliedFlash(true);
    window.setTimeout(() => setAppliedFlash(false), 1800);
  };

  return (
    <div className="bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03),0_12px_32px_-12px_rgba(0,0,0,0.08)] dark:shadow-none overflow-hidden">
      {/* Interactive Mode Switcher & Quick Controls Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Interactive tool mode"
          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-zinc-200/75 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={heroMode === 'sizer'}
            onClick={() => setHeroMode('sizer')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              heroMode === 'sizer'
                ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Position Sizer</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={heroMode === 'simulator'}
            onClick={() => setHeroMode('simulator')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              heroMode === 'simulator'
                ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <TrendingUp className="w-3 h-3" />
            <span>30-Trade Simulator</span>
          </button>
        </div>

        {heroMode === 'sizer' ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-zinc-200/70 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800">
              {HERO_INSTRUMENT_KEYS.map((sym) => {
                const active = selectedSymbol === sym;
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setSelectedSymbol(sym)}
                    className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>

            <select
              aria-label="All calculator instruments"
              value={selectedSymbol}
              onChange={(e) => setSelectedSymbol(e.target.value)}
              className="h-7 px-2 text-[11px] font-mono font-semibold rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-blue-600"
            >
              {Object.keys(INSTRUMENT_SPECS).map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            Interactive Expectancy Curve · 30 Compounding Trades
          </span>
        )}
      </div>

      {heroMode === 'sizer' ? (
        <>
          <div className="px-4 sm:px-5 pt-4 pb-4 space-y-4">
            {/* Tier, Currency & Capital Presets Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
                  {(
                    [
                      { id: 'standard', label: 'Standard 1x' },
                      { id: 'mini', label: 'Mini 0.1x' },
                      { id: 'cent', label: 'Cent 0.01x' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTierKey(item.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        tierKey === item.id
                          ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Account currency"
                  value={accountCurrency}
                  onChange={(e) => setAccountCurrency(e.target.value as TradingAccount['currency'])}
                  className="h-7 px-2 text-[11px] font-mono font-semibold rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-blue-600"
                >
                  {SUPPORTED_CURRENCIES.map((ccy) => (
                    <option key={ccy} value={ccy}>
                      {ccy}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {CAPITAL_QUICK_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setBalanceInput(String(amt))}
                    className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap ${
                      Number(balanceInput) === amt
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                        : 'bg-zinc-50 dark:bg-[#0B0D10] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                    }`}
                  >
                    {ccySymbol}
                    {amt >= 1000 ? `${amt / 1000}k` : amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Controls with Paired Sliders */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="hero-balance"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                >
                  Balance ({accountCurrency})
                </label>
                <input
                  id="hero-balance"
                  type="number"
                  min="1"
                  step="10"
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums font-semibold rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <label
                    htmlFor="hero-risk"
                    className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                  >
                    Risk (%)
                  </label>
                  <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                    Max {DEFAULT_RISK_POLICY.maxRiskPerTradePercent}%
                  </span>
                </div>
                <input
                  id="hero-risk"
                  type="number"
                  min="0.1"
                  max="25"
                  step="0.1"
                  value={riskInput}
                  onChange={(e) => setRiskInput(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums font-semibold rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
                <input
                  type="range"
                  aria-label="Adjust risk percentage"
                  min="0.2"
                  max="5"
                  step="0.1"
                  value={Math.min(5, Math.max(0.2, parsedRisk))}
                  onChange={(e) => setRiskInput(e.target.value)}
                  className="w-full fm-slider"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hero-stop"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                >
                  Stop ({spec.category === 'Indices' ? 'pts' : 'pips'})
                </label>
                <input
                  id="hero-stop"
                  type="number"
                  min="1"
                  step="1"
                  value={stopPipsInput}
                  onChange={(e) => setStopPipsInput(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums font-semibold rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
                <input
                  type="range"
                  aria-label="Adjust stop distance"
                  min="5"
                  max="120"
                  step="1"
                  value={Math.min(120, Math.max(5, parsedStopPips))}
                  onChange={(e) => setStopPipsInput(e.target.value)}
                  className="w-full fm-slider"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hero-rr"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                >
                  Target (R:R)
                </label>
                <input
                  id="hero-rr"
                  type="number"
                  min="0.5"
                  max="20"
                  step="0.5"
                  value={targetRInput}
                  onChange={(e) => setTargetRInput(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums font-semibold rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
                <input
                  type="range"
                  aria-label="Adjust target risk to reward ratio"
                  min="1"
                  max="6"
                  step="0.5"
                  value={Math.min(6, Math.max(1, parsedTargetR))}
                  onChange={(e) => setTargetRInput(e.target.value)}
                  className="w-full fm-slider"
                />
              </div>
            </div>

            {/* Computed Volume & Risk/Reward Projection */}
            <div className="flex flex-wrap items-baseline justify-between gap-4 pt-1">
              <div>
                <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Calculated Position Size ({tierKey === 'mini' ? 'Mini 0.1x' : ACCOUNT_TYPE_SPECS[resolvedAccountType].shortLabel}) · {spec.label}
                </div>
                <div className="mt-0.5 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-xl sm:text-[22px] font-bold font-mono tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
                    {calculation.lots !== null
                      ? `${calculation.lots.toFixed(2)} ${tierKey === 'cent' ? 'micro lots' : 'lots'}`
                      : fxLoading
                      ? 'Fetching FX...'
                      : 'Live FX Needed'}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      calculation.withinPolicy
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {calculation.withinPolicy
                      ? `Within ${DEFAULT_RISK_POLICY.maxRiskPerTradePercent.toFixed(1)}% Rule`
                      : `Exceeds ${DEFAULT_RISK_POLICY.maxRiskPerTradePercent.toFixed(1)}% Max Risk`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-right font-mono tabular-nums">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Risk (-1R)
                  </div>
                  <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {calculation.actualRisk !== null
                      ? `-${formatPlainCurrency(calculation.actualRisk, accountCurrency)}`
                      : '—'}
                  </div>
                </div>
                <div className="h-6 w-px bg-zinc-200 dark:bg-zinc-800" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Target (+{parsedTargetR}R)
                  </div>
                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {calculation.targetReward !== null
                      ? `+${formatPlainCurrency(calculation.targetReward, accountCurrency)}`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Geometric Risk-to-Reward Allocation Bar */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                <span>
                  Stop Loss (-1.0R
                  {calculation.actualRisk !== null
                    ? ` · -${formatPlainCurrency(calculation.actualRisk, accountCurrency)}`
                    : ''}
                  )
                </span>
                <span>Entry (0.0R)</span>
                <span>
                  Take Profit (+{parsedTargetR.toFixed(1)}R
                  {calculation.targetReward !== null
                    ? ` · +${formatPlainCurrency(calculation.targetReward, accountCurrency)}`
                    : ''}
                  )
                </span>
              </div>
              <div className="h-2.5 w-full rounded-sm overflow-hidden flex border border-zinc-200/80 dark:border-zinc-800 bg-zinc-100 dark:bg-[#0B0D10]">
                <div
                  className="h-full bg-red-500/80 transition-all duration-200"
                  style={{ width: `${riskShareWidth}%` }}
                />
                <div className="w-0.5 h-full bg-zinc-900 dark:bg-white shrink-0" />
                <div
                  className="h-full bg-emerald-500/85 transition-all duration-200"
                  style={{ width: `${rewardShareWidth}%` }}
                />
              </div>
            </div>
          </div>

          {/* Hairline Separated Contract Specs & Setup Transfer Action */}
          <div className="grid grid-cols-1 sm:grid-cols-4 border-t border-zinc-200/80 dark:border-zinc-800 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/80 dark:divide-zinc-800 bg-[#F8F9FB]/70 dark:bg-[#0B0D10]/70">
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Pip Size / Value
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {spec.pipSize} <span className="text-zinc-400">·</span>{' '}
                {calculation.pipValuePerLot !== null
                  ? `${ccySymbol}${calculation.pipValuePerLot.toFixed(2)}/pip`
                  : fxLoading
                  ? 'Loading...'
                  : 'FX N/A'}
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Contract Scale
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {calculation.contractUnits.toLocaleString()} <span className="text-zinc-400">/</span>{' '}
                {calculation.scale}x
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Daily Loss Cap
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {DEFAULT_RISK_POLICY.maxDailyLossPercent.toFixed(1)}% ({formatPlainCurrency(calculation.dailyLossBudget, accountCurrency)})
              </div>
            </div>
            {onApplySetup && (
              <div className="px-3.5 py-2 flex items-center justify-stretch">
                <button
                  type="button"
                  onClick={handleApplyCurrentSetup}
                  className="w-full h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {appliedFlash ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                      <span>Applied to Sign Up</span>
                    </>
                  ) : (
                    <>
                      <span>Use This Setup</span>
                      <ArrowRight className="w-3 h-3" />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Mode 2: Interactive 30-Trade Mathematical Edge Simulator */
        <div className="px-4 sm:px-5 pt-4 pb-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>Win Rate</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {simWinRate}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Simulated win rate percentage"
                min="30"
                max="75"
                step="5"
                value={simWinRate}
                onChange={(e) => setSimWinRate(Number(e.target.value))}
                className="w-full fm-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>Avg Reward</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {simAvgRR.toFixed(1)}R
                </span>
              </div>
              <input
                type="range"
                aria-label="Simulated average R multiple"
                min="1.0"
                max="4.0"
                step="0.25"
                value={simAvgRR}
                onChange={(e) => setSimAvgRR(Number(e.target.value))}
                className="w-full fm-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>Risk / Trade</span>
                <span
                  className={`font-mono tabular-nums ${
                    simRiskPct > DEFAULT_RISK_POLICY.maxRiskPerTradePercent
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {simRiskPct.toFixed(2)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Simulated risk per trade percentage"
                min="0.25"
                max="3.0"
                step="0.25"
                value={simRiskPct}
                onChange={(e) => setSimRiskPct(Number(e.target.value))}
                className="w-full fm-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>Start Capital</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  ${simCapital.toLocaleString()}
                </span>
              </div>
              <select
                aria-label="Simulated starting capital"
                value={simCapital}
                onChange={(e) => setSimCapital(Number(e.target.value))}
                className="w-full h-7 px-2 text-[11px] font-mono tabular-nums font-semibold rounded-md bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
              >
                {[100, 500, 1000, 5000, 10000, 25000].map((v) => (
                  <option key={v} value={v}>
                    ${v.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Interactive SVG Equity Curve */}
          <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
              <span className="text-zinc-600 dark:text-zinc-300">
                Trade #{activeHoveredPoint.index} ·{' '}
                {activeHoveredPoint.outcome === 'start'
                  ? 'Initial Balance'
                  : activeHoveredPoint.outcome === 'win'
                  ? `Target (+${activeHoveredPoint.deltaR.toFixed(1)}R)`
                  : 'Stop (-1.0R)'}
              </span>
              <span className="font-bold text-zinc-900 dark:text-zinc-100">
                ${activeHoveredPoint.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <svg
              viewBox={`0 0 ${simSvgPath.width} ${simSvgPath.height}`}
              className="w-full h-36 overflow-visible"
              role="img"
              aria-label="30-trade expectancy curve"
              onMouseLeave={() => setHoveredTradeIdx(null)}
            >
              <defs>
                <linearGradient id="heroSimGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={simResult.expectancyR >= 0 ? '#2563EB' : '#EF4444'}
                    stopOpacity="0.24"
                  />
                  <stop
                    offset="100%"
                    stopColor={simResult.expectancyR >= 0 ? '#2563EB' : '#EF4444'}
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>

              <path d={simSvgPath.areaD} fill="url(#heroSimGrad)" />
              <path
                d={simSvgPath.lineD}
                fill="none"
                stroke={simResult.expectancyR >= 0 ? '#2563EB' : '#EF4444'}
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {simSvgPath.coords.map((pt) => {
                const isActive = activeHoveredPoint.index === pt.index;
                return (
                  <g key={pt.index}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? 4.5 : 2.2}
                      fill={
                        pt.outcome === 'win'
                          ? '#10B981'
                          : pt.outcome === 'loss'
                          ? '#EF4444'
                          : '#3B82F6'
                      }
                      className="transition-all duration-150"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={10}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredTradeIdx(pt.index)}
                      onClick={() => setHoveredTradeIdx(pt.index)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* 4 Expectancy Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums">
            <div>
              <div className="text-[10px] font-sans uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Expectancy / Trade
              </div>
              <div
                className={`text-sm font-bold mt-0.5 ${
                  simResult.expectancyR >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {simResult.expectancyR >= 0 ? '+' : ''}
                {simResult.expectancyR.toFixed(2)}R
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                30-Trade Equity
              </div>
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                ${simResult.finalEquity.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}{' '}
                <span
                  className={`text-[11px] ${
                    simResult.netGrowthPct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  ({simResult.netGrowthPct >= 0 ? '+' : ''}
                  {simResult.netGrowthPct}%)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Profit Factor
              </div>
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {simResult.profitFactor.toFixed(2)}x
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Sim. Max DD
              </div>
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {simResult.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 border-t border-zinc-200/80 dark:border-zinc-800 pt-2.5">
            Mathematical expectancy simulation using constant compounding risk % (not historical performance or a guarantee of returns).
          </p>
        </div>
      )}
    </div>
  );
};

interface WorkbenchProps {
  onSelectRegister: () => void;
  onSelectSignIn: () => void;
}

type WorkbenchTab = 'ledger' | 'guardrails' | 'evaluation';

export const LandingWorkbenchAndProof: React.FC<WorkbenchProps> = ({
  onSelectRegister,
  onSelectSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('ledger');
  const [accountTier, setAccountTier] = useState<'standard' | 'cent'>('standard');
  const [workbenchCapital, setWorkbenchCapital] = useState<number>(1000);
  const [workbenchStopPips, setWorkbenchStopPips] = useState<number>(25);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [matrixSearch, setMatrixSearch] = useState<string>('');
  const [selectedMatrixSymbol, setSelectedMatrixSymbol] = useState<string>('EURUSD');
  const { fxInfo, fxLoading } = usePublicFxRates();

  // Interactive Guardrail Evaluator inputs
  const [checkRiskPct, setCheckRiskPct] = useState<number>(
    DEFAULT_RISK_POLICY.maxRiskPerTradePercent
  );
  const [checkDailyLossPct, setCheckDailyLossPct] = useState<number>(0);
  const [checkDrawdownPct, setCheckDrawdownPct] = useState<number>(0);
  const [checkOpenExposurePct, setCheckOpenExposurePct] = useState<number>(
    DEFAULT_RISK_POLICY.maxRiskPerTradePercent
  );
  const [checkLossStreak, setCheckLossStreak] = useState<number>(0);

  // Interactive Scoring Rubric simulator scores (0-100)
  const [rubricScores, setRubricScores] = useState<{
    risk: number;
    discipline: number;
    consistency: number;
    profitability: number;
    journal: number;
  }>({
    risk: 92,
    discipline: 88,
    consistency: 80,
    profitability: 76,
    journal: 95,
  });

  const instrumentList = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return Object.values(INSTRUMENT_SPECS).filter((item) => {
      const catMatch = categoryFilter === 'ALL' || item.category === categoryFilter;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, matrixSearch]);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(Object.values(INSTRUMENT_SPECS).map((i) => i.category)))],
    []
  );

  const scale = getAccountContractScale(accountTier);
  const riskBudgetUsd = round2(
    Math.max(1, workbenchCapital) * (DEFAULT_RISK_POLICY.maxRiskPerTradePercent / 100)
  );

  const selectedSpec =
    INSTRUMENT_SPECS[selectedMatrixSymbol] ?? INSTRUMENT_SPECS.EURUSD;
  const selectedPipStd = getPipValuePerLot(
    selectedSpec.symbol,
    undefined,
    accountTier,
    undefined,
    'USD',
    fxInfo?.rates ?? null
  );

  const guardrailEvaluations = useMemo(() => {
    return [
      {
        rule: 'Max Risk Per Trade',
        current: checkRiskPct,
        limit: DEFAULT_RISK_POLICY.maxRiskPerTradePercent,
        unit: '%',
        breached: checkRiskPct > DEFAULT_RISK_POLICY.maxRiskPerTradePercent,
        breachMessage: `Exceeds ${DEFAULT_RISK_POLICY.maxRiskPerTradePercent.toFixed(1)}% policy limit — reduce lot size before entry.`,
      },
      {
        rule: 'Daily Loss Buffer',
        current: checkDailyLossPct,
        limit: DEFAULT_RISK_POLICY.maxDailyLossPercent,
        unit: '%',
        breached: checkDailyLossPct > DEFAULT_RISK_POLICY.maxDailyLossPercent,
        breachMessage: `Daily loss limit of ${DEFAULT_RISK_POLICY.maxDailyLossPercent.toFixed(1)}% exceeded — cease session execution.`,
      },
      {
        rule: 'Max Account Drawdown',
        current: checkDrawdownPct,
        limit: DEFAULT_RISK_POLICY.maxDrawdownPercent,
        unit: '%',
        breached: checkDrawdownPct > DEFAULT_RISK_POLICY.maxDrawdownPercent,
        breachMessage: `Peak-to-valley drawdown exceeded ${DEFAULT_RISK_POLICY.maxDrawdownPercent.toFixed(1)}% programme cap.`,
      },
      {
        rule: 'Max Open Exposure',
        current: checkOpenExposurePct,
        limit: DEFAULT_RISK_POLICY.maxOpenExposurePercent,
        unit: '%',
        breached: checkOpenExposurePct > DEFAULT_RISK_POLICY.maxOpenExposurePercent,
        breachMessage: `Combined open risk exceeds ${DEFAULT_RISK_POLICY.maxOpenExposurePercent.toFixed(1)}% cap.`,
      },
    ];
  }, [checkRiskPct, checkDailyLossPct, checkDrawdownPct, checkOpenExposurePct]);

  const streakBreached = checkLossStreak >= DEFAULT_RISK_POLICY.maxConsecutiveLosses;
  const activeViolationsCount =
    guardrailEvaluations.filter((g) => g.breached).length + (streakBreached ? 1 : 0);

  const scoringFactors = [
    {
      key: 'risk' as const,
      label: 'Risk Management',
      weight: DEFAULT_SYSTEM_SETTINGS.weightRiskManagement,
      detail: 'Adherence to per-trade %, stop-loss placement, and exposure limits.',
    },
    {
      key: 'discipline' as const,
      label: 'Trading Discipline',
      weight: DEFAULT_SYSTEM_SETTINGS.weightDiscipline,
      detail: 'Zero revenge entries, impulsive lot sizing, or unlogged executions.',
    },
    {
      key: 'consistency' as const,
      label: 'Consistency',
      weight: DEFAULT_SYSTEM_SETTINGS.weightConsistency,
      detail: 'Steady session execution without erratic variance spikes.',
    },
    {
      key: 'profitability' as const,
      label: 'Risk-Adjusted Profit',
      weight: DEFAULT_SYSTEM_SETTINGS.weightProfitability,
      detail: 'Net return relative to maximum drawdown consumed.',
    },
    {
      key: 'journal' as const,
      label: 'Journal Completion',
      weight: DEFAULT_SYSTEM_SETTINGS.weightJournalCompletion,
      detail: 'Pre-trade thesis, chart screenshots, and post-trade reflections.',
    },
  ];

  const estimatedCompositeScore = useMemo(() => {
    const weighted =
      (rubricScores.risk * DEFAULT_SYSTEM_SETTINGS.weightRiskManagement +
        rubricScores.discipline * DEFAULT_SYSTEM_SETTINGS.weightDiscipline +
        rubricScores.consistency * DEFAULT_SYSTEM_SETTINGS.weightConsistency +
        rubricScores.profitability * DEFAULT_SYSTEM_SETTINGS.weightProfitability +
        rubricScores.journal * DEFAULT_SYSTEM_SETTINGS.weightJournalCompletion) /
      100;
    return round2(weighted);
  }, [rubricScores]);

  const totalInstrumentsCount = Object.keys(INSTRUMENT_SPECS).length;
  const customMinAmount = getMinimumInitialBalance('custom');

  return (
    <div className="space-y-16 sm:space-y-20 pt-8 pb-4">
      {/* SECTION 1: Interactive Platform Workbench */}
      <section id="workbench" className="scroll-mt-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-tight text-zinc-600 dark:text-zinc-400">
              <span className="w-5 h-px bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
              <span>Interactive Tools &amp; Policy Rules</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              Built around exact broker math and enforceable risk rules.
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Test live contract scaling across all {totalInstrumentsCount} supported instruments, verify your planned risk against programme thresholds, and simulate your {DEFAULT_SYSTEM_SETTINGS.challengeDefaultDays}-day evaluation score.
            </p>
          </div>

          {/* 3-Tab Switcher */}
          <div
            role="tablist"
            aria-label="Platform tools preview"
            className="grid grid-cols-1 sm:inline-grid sm:grid-cols-3 w-full sm:w-auto gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              onClick={() => setActiveTab('ledger')}
              className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'ledger'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              01 · Contract Matrix
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'guardrails'}
              onClick={() => setActiveTab('guardrails')}
              className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'guardrails'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              02 · Risk Validator
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'evaluation'}
              onClick={() => setActiveTab('evaluation')}
              className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'evaluation'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              03 · Scoring Rubric
            </button>
          </div>
        </div>

        {/* Single-Elevation Workbench Frame */}
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-none">
          {activeTab === 'ledger' && (
            <div>
              {/* Interactive Matrix Toolbar */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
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

                  <div className="flex flex-wrap items-center gap-1">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                          categoryFilter === cat
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                            : 'bg-white dark:bg-[#13161B] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                        }`}
                      >
                        {cat === 'ALL' ? `All (${totalInstrumentsCount})` : cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      aria-label="Filter instruments"
                      value={matrixSearch}
                      onChange={(e) => setMatrixSearch(e.target.value)}
                      placeholder="Filter symbol..."
                      className="w-32 sm:w-36 h-7 pl-7 pr-2 text-[11px] rounded-md bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    {ENROLLMENT_AMOUNT_PRESETS.filter((p) => p === 10 || p === 100 || p === 500 || p === 1000).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setWorkbenchCapital(amt)}
                        className={`px-2 py-1 text-[11px] font-mono tabular-nums font-semibold rounded-md border transition-colors ${
                          workbenchCapital === amt
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                            : 'bg-white dark:bg-[#13161B] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                        }`}
                      >
                        ${amt.toLocaleString()}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="matrix-stop-pips"
                      className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Stop:
                    </label>
                    <input
                      id="matrix-stop-pips"
                      type="number"
                      min="1"
                      max="1000"
                      value={workbenchStopPips}
                      onChange={(e) => setWorkbenchStopPips(Math.max(1, Number(e.target.value) || 1))}
                      className="w-14 h-7 px-2 text-[11px] font-mono tabular-nums font-semibold rounded-md bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>

              {/* Selected Instrument Inspector Strip */}
              <div className="px-4 sm:px-5 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-blue-50/40 dark:bg-blue-950/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                    {selectedSpec.symbol}
                  </span>
                  <span className="text-zinc-600 dark:text-zinc-300">
                    {selectedSpec.label}
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-600">·</span>
                  <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    Quote {selectedSpec.quoteCurrency} · {selectedSpec.priceDecimals} decimals
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[11px] text-zinc-700 dark:text-zinc-300">
                  <span>
                    Std (1.00): {selectedPipStd !== null ? `$${selectedPipStd.toFixed(2)}/pip` : '—'}
                  </span>
                  <span>
                    Mini (0.10): {selectedPipStd !== null ? `$${(selectedPipStd * 0.1).toFixed(2)}/pip` : '—'}
                  </span>
                  <span>
                    Micro (0.01): {selectedPipStd !== null ? `$${(selectedPipStd * 0.01).toFixed(3)}/pip` : '—'}
                  </span>
                </div>
              </div>

              {/* Real Instrument Specifications & Calculated Sizing Table */}
              <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-white dark:bg-[#13161B] z-10">
                    <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      <th className="py-3 px-5">Instrument</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Pip Size</th>
                      <th className="py-3 px-4 text-right">Units / Lot</th>
                      <th className="py-3 px-4 text-right">Pip Value</th>
                      <th className="py-3 px-4 text-right">
                        {accountTier === 'cent' ? 'Cent Size' : 'Lot Size'} ({DEFAULT_RISK_POLICY.maxRiskPerTradePercent}% Risk)
                      </th>
                      <th className="py-3 px-5 text-right">Risk Budget</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                    {instrumentList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-zinc-500 dark:text-zinc-400">
                          No instruments match “{matrixSearch}”.
                        </td>
                      </tr>
                    ) : (
                      instrumentList.map((item) => {
                        const pipValue = getPipValuePerLot(
                          item.symbol,
                          undefined,
                          accountTier,
                          undefined,
                          'USD',
                          fxInfo?.rates ?? null
                        );
                        const calcLots =
                          pipValue !== null && workbenchStopPips > 0 && pipValue > 0
                            ? riskBudgetUsd / (workbenchStopPips * pipValue)
                            : null;
                        const unitsPerLot = Math.round(item.contractSize * scale);
                        const isSelected = selectedMatrixSymbol === item.symbol;
                        return (
                          <tr
                            key={item.symbol}
                            onClick={() => setSelectedMatrixSymbol(item.symbol)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-blue-50/70 dark:bg-blue-950/20'
                                : 'hover:bg-zinc-50/80 dark:hover:bg-white/[0.02]'
                            }`}
                          >
                            <td className="py-3 px-5 whitespace-nowrap">
                              <span
                                className={`font-mono font-semibold ${
                                  isSelected
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-zinc-900 dark:text-zinc-100'
                                }`}
                              >
                                {item.symbol}
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400 ml-2">
                                {item.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                              {item.category}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                              {item.pipSize}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                              {unitsPerLot.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                              {pipValue !== null ? `$${pipValue.toFixed(2)}/pip` : fxLoading ? '...' : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                              {calcLots !== null
                                ? `${calcLots.toFixed(2)} ${accountTier === 'cent' ? 'micro' : 'lots'}`
                                : fxLoading
                                ? '...'
                                : '—'}
                            </td>
                            <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                              ${riskBudgetUsd.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bottom Summary Strip */}
              <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  {fxInfo
                    ? `Live FX conversion via ${fxInfo.provider} (${fxInfo.asOfDate}) · Click any row to inspect lot pip tiers.`
                    : fxLoading
                    ? 'Fetching live FX conversion rates for non-USD pairs...'
                    : 'Click any instrument row to inspect Standard, Mini, and Micro pip valuation.'}
                </span>
                <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                  {instrumentList.length} Instruments · {DEFAULT_RISK_POLICY.maxRiskPerTradePercent.toFixed(1)}% Risk = ${riskBudgetUsd.toFixed(2)} @ {workbenchStopPips} pips
                </span>
              </div>
            </div>
          )}

          {activeTab === 'guardrails' && (
            <div>
              <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Live Programme Risk Policy Validator
                  </span>
                  <span className="hidden sm:inline text-zinc-400 dark:text-zinc-600 mx-2">·</span>
                  <span className="block sm:inline text-xs text-zinc-500 dark:text-zinc-400">
                    Drag sliders or load a scenario to test automated guardrail enforcement
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckRiskPct(1.0);
                      setCheckDailyLossPct(0.8);
                      setCheckDrawdownPct(2.0);
                      setCheckOpenExposurePct(1.5);
                      setCheckLossStreak(1);
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-emerald-700 dark:text-emerald-400 hover:border-emerald-400 transition-colors whitespace-nowrap"
                  >
                    Compliant 1.0%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckRiskPct(2.8);
                      setCheckDailyLossPct(1.5);
                      setCheckDrawdownPct(3.5);
                      setCheckOpenExposurePct(3.8);
                      setCheckLossStreak(2);
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-amber-700 dark:text-amber-400 hover:border-amber-400 transition-colors whitespace-nowrap"
                  >
                    Over-Risk Scenario
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckRiskPct(1.5);
                      setCheckDailyLossPct(DEFAULT_RISK_POLICY.maxDailyLossPercent + 1.2);
                      setCheckDrawdownPct(DEFAULT_RISK_POLICY.maxDrawdownPercent + 0.5);
                      setCheckOpenExposurePct(2.0);
                      setCheckLossStreak(DEFAULT_RISK_POLICY.maxConsecutiveLosses);
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-red-700 dark:text-red-400 hover:border-red-400 transition-colors whitespace-nowrap"
                  >
                    Drawdown Breach
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800">
                <div className="p-5 sm:p-6 space-y-5">
                  {guardrailEvaluations.map((item, idx) => {
                    const ratio = Math.min((item.current / item.limit) * 100, 100);
                    const sliderMax = Math.max(item.limit * 2, 5);
                    const onChangeVal = (val: number) => {
                      const clean = Math.max(0, Number.isFinite(val) ? val : 0);
                      if (idx === 0) setCheckRiskPct(clean);
                      else if (idx === 1) setCheckDailyLossPct(clean);
                      else if (idx === 2) setCheckDrawdownPct(clean);
                      else setCheckOpenExposurePct(clean);
                    };

                    return (
                      <div key={item.rule} className="space-y-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">
                            {item.rule}
                          </span>
                          <div className="flex items-center gap-2 font-mono tabular-nums font-semibold">
                            <input
                              type="number"
                              min="0"
                              max={item.limit * 3}
                              step="0.1"
                              aria-label={item.rule}
                              value={item.current}
                              onChange={(e) => onChangeVal(Number(e.target.value))}
                              className={`w-16 h-7 px-2 text-right rounded border bg-zinc-50 dark:bg-[#0B0D10] text-xs ${
                                item.breached
                                  ? 'border-red-400 text-red-600 dark:text-red-400'
                                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                              }`}
                            />
                            <span className="text-zinc-400 dark:text-zinc-500">
                              / {item.limit.toFixed(1)}% max
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          aria-label={`Slide ${item.rule}`}
                          min="0"
                          max={sliderMax}
                          step="0.1"
                          value={Math.min(sliderMax, item.current)}
                          onChange={(e) => onChangeVal(Number(e.target.value))}
                          className="w-full fm-slider"
                        />
                        <div className="h-1.5 rounded-sm bg-zinc-100 dark:bg-[#0B0D10] overflow-hidden border border-zinc-200/70 dark:border-zinc-800">
                          <div
                            className={`h-full transition-all duration-200 ${
                              item.breached ? 'bg-red-500' : 'bg-blue-600'
                            }`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        {item.breached && (
                          <div className="text-[11px] text-red-600 dark:text-red-400">
                            {item.breachMessage}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="p-5 sm:p-6 flex flex-col justify-between space-y-5 bg-[#F8F9FB]/50 dark:bg-[#0B0D10]/40">
                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Automated Policy Check
                    </div>
                    <h3
                      className={`text-base font-semibold ${
                        activeViolationsCount > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {activeViolationsCount > 0
                        ? `${activeViolationsCount} Risk ${activeViolationsCount === 1 ? 'Threshold' : 'Thresholds'} Exceeded`
                        : 'All Guardrails Compliant · Ready to Log'}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {activeViolationsCount > 0
                        ? `When logged trades exceed ${DEFAULT_RISK_POLICY.maxRiskPerTradePercent}% risk per trade, ${DEFAULT_RISK_POLICY.maxDailyLossPercent}% daily loss, ${DEFAULT_RISK_POLICY.maxDrawdownPercent}% total drawdown, or ${DEFAULT_RISK_POLICY.maxConsecutiveLosses} consecutive losses, the system automatically records a violation alert for student and mentor review.`
                        : `Keeping risk at or below ${DEFAULT_RISK_POLICY.maxRiskPerTradePercent}% per trade, daily drawdown within ${DEFAULT_RISK_POLICY.maxDailyLossPercent}%, and total drawdown under ${DEFAULT_RISK_POLICY.maxDrawdownPercent}% preserves capital across losing streaks.`}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label
                        htmlFor="check-loss-streak"
                        className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                      >
                        Consecutive Losses (Max {DEFAULT_RISK_POLICY.maxConsecutiveLosses})
                      </label>
                      <input
                        id="check-loss-streak"
                        type="number"
                        min="0"
                        max="10"
                        step="1"
                        value={checkLossStreak}
                        onChange={(e) => setCheckLossStreak(Math.max(0, Number(e.target.value) || 0))}
                        className={`w-20 h-7 px-2 font-mono tabular-nums font-semibold rounded border bg-white dark:bg-[#13161B] ${
                          streakBreached
                            ? 'border-red-400 text-red-600 dark:text-red-400'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                        }`}
                      />
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Streak Status
                      </div>
                      <div
                        className={`mt-1.5 font-mono font-semibold ${
                          streakBreached
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {streakBreached
                          ? `Pause Triggered (${checkLossStreak}/${DEFAULT_RISK_POLICY.maxConsecutiveLosses})`
                          : `${checkLossStreak} / ${DEFAULT_RISK_POLICY.maxConsecutiveLosses} Allowed`}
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
                    Interactive Evaluation Score Estimator
                  </div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Adjust your performance pillars to see how rankings weigh discipline.
                  </h3>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {scoringFactors.map((factor) => {
                    const currentVal = rubricScores[factor.key];
                    return (
                      <div key={factor.label} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {factor.label}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {factor.detail}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                              {currentVal}/100
                            </span>
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 ml-1.5">
                              ({factor.weight}% wt)
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          aria-label={`Simulate ${factor.label} score`}
                          min="0"
                          max="100"
                          step="1"
                          value={currentVal}
                          onChange={(e) =>
                            setRubricScores((prev) => ({
                              ...prev,
                              [factor.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full fm-slider"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 p-5 sm:p-6 bg-[#F8F9FB]/60 dark:bg-[#0B0D10]/50 flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Estimated Composite Score
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-3xl font-bold font-mono tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
                        {estimatedCompositeScore.toFixed(1)}
                        <span className="text-sm font-normal text-zinc-400"> / 100</span>
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          estimatedCompositeScore >= 85
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : estimatedCompositeScore >= 70
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {estimatedCompositeScore >= 85
                          ? 'Mentor Distinction'
                          : estimatedCompositeScore >= 70
                          ? 'Consistent Trajectory'
                          : 'Needs Risk Focus'}
                      </span>
                    </div>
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
                  <span>Start Your First {DEFAULT_SYSTEM_SETTINGS.challengeDefaultDays}-Day Cycle</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: Architectural Capabilities & Editorial Showcase */}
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

        {/* Visual Editorial Environment Strip */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <figure className="md:col-span-7 relative aspect-[16/10] rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-zinc-900 group">
            <img
              src="/src/assets/images/trading_desk_studio_1797076432455.jpg"
              alt="Minimalist financial trading desk displaying clean candlestick market structure"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
            />
            <figcaption className="absolute inset-x-0 bottom-0 p-4 sm:p-5 text-white flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-300">
                  Focused Execution Environment
                </div>
                <div className="text-sm sm:text-base font-semibold tracking-tight mt-0.5">
                  Clean market structure analysis without noisy distractions
                </div>
              </div>
            </figcaption>
          </figure>

          <figure className="md:col-span-5 relative aspect-[4/3] md:aspect-auto rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-zinc-900 group">
            <img
              src="/src/assets/images/risk_journal_editorial_1797076433354.jpg"
              alt="Structured trading ledger book and precision drafting instruments"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
            />
            <figcaption className="absolute inset-x-0 bottom-0 p-4 sm:p-5 text-white">
              <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-300">
                Immutable Audit Trail
              </div>
              <div className="text-sm sm:text-base font-semibold tracking-tight mt-0.5">
                Every trade thesis, edit history, and critique preserved
              </div>
            </figcaption>
          </figure>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Asymmetric Row 1: Wide (7) + Narrow (5) */}
          <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                01
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Enroll From ${ENROLLMENT_MIN_AMOUNT} Across Standard, Cent &amp; Custom Tiers
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Configure Standard, Cent, Practice, Live, Prop Challenge, or Funded accounts from ${ENROLLMENT_MIN_AMOUNT}—or build a Custom tier from ${customMinAmount} with exact contract multipliers across {SUPPORTED_CURRENCIES.length} base currencies.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-800 gap-3.5 sm:gap-4 text-xs">
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  {(100000 * ACCOUNT_TYPE_SPECS.standard.contractScale).toLocaleString()} / lot
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Standard Scale ({ACCOUNT_TYPE_SPECS.standard.contractScale}x)
                </div>
              </div>
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  {(100000 * ACCOUNT_TYPE_SPECS.cent.contractScale).toLocaleString()} / lot
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Cent / Micro ({ACCOUNT_TYPE_SPECS.cent.contractScale}x)
                </div>
              </div>
              <div>
                <div className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                  {SUPPORTED_CURRENCIES.length} Currencies
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {SUPPORTED_CURRENCIES.slice(0, 4).join(' · ')}+
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                02
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Non-Custodial &amp; Broker-Independent
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Zero MT4/MT5 investor passwords, zero broker API keys, and zero external account sync risks. Every trade record is isolated per verified Firebase account.
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Private balances &amp; charts stay strictly confidential
            </div>
          </div>

          {/* Asymmetric Row 2: Narrow (5) + Wide (7) */}
          <div className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                03
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Chart Evidence &amp; Setup Tagging
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Attach execution screenshots, timeframes from {TIMEFRAME_OPTIONS[0]} to {TIMEFRAME_OPTIONS[TIMEFRAME_OPTIONS.length - 1]}, setup grades ({SETUP_GRADE_OPTIONS[0]} to {SETUP_GRADE_OPTIONS[SETUP_GRADE_OPTIONS.length - 1]}), and structured mistake diagnostics.
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 text-xs font-mono text-zinc-500 dark:text-zinc-400">
              {STRATEGY_OPTIONS.slice(2, 5).join(' · ')}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                04
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Daily P&amp;L Summaries, Audit Trail &amp; Psychology Correlation
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Log daily session P&amp;L, currency pairs, monthly targets, and trade notes directly from your dashboard while tracking emotional state and rule compliance alongside an immutable edit audit log.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-800 gap-3.5 sm:gap-4 text-xs">
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">Quick P&amp;L Log</div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Direct dashboard entry</div>
              </div>
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">CSV &amp; PDF Backup</div>
                <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">Offline journal exports</div>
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
                Configure Your Account (${ENROLLMENT_MIN_AMOUNT}+)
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
                Review expectancy, win rate by session, and mentor notes across {DEFAULT_SYSTEM_SETTINGS.challengeDefaultDays}-day cycles to build repeatable consistency.
              </p>
            </div>
          </div>

          {/* Conversion Footer Strip */}
          <div className="px-6 py-5 border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F8F9FB] dark:bg-[#0B0D10] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Ready to measure every trade with strict risk discipline?
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Create your verified workspace with zero broker credentials required.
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
