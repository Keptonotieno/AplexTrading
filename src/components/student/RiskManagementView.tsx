import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import {
  calculatePositionSizing,
  formatCurrency,
  formatPlainCurrency,
  getAccountContractScale,
  getCurrencySymbol,
  INSTRUMENT_SPECS,
  LEVERAGE_PRESETS,
  SUPPORTED_ACCOUNT_CURRENCIES,
} from '../../lib/forexCalculations';
import { acknowledgeViolation } from '../../services/mentorshipService';
import type { TradeDirection } from '../../types/domain';
import { CurrencyExposurePanel } from './CurrencyExposurePanel';
import type { TradeSetupDraft } from './TradeModal';

interface FxRatesPayload {
  base: string;
  rates: Record<string, number>;
  provider: string;
  asOfDate: string;
  fetchedAt: string;
  cached?: boolean;
}

function formatPipMoney(val: number | null | undefined, currency: string): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const symbol = getCurrencySymbol(currency);
  const abs = Math.abs(val);
  const decimals = abs > 0 && abs < 1 ? 4 : 2;
  return `${val < 0 ? '-' : ''}${symbol}${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimals,
  })}`;
}

interface RiskViewProps {
  onUseSetupInTrade?: (setup: TradeSetupDraft) => void;
}

export const RiskManagementView: React.FC<RiskViewProps> = ({ onUseSetupInTrade }) => {
  const { firebaseUser, activeAccount, riskPolicy, riskViolations, metrics } = useMentorship();

  const [instrument, setInstrument] = useState('EURUSD');
  const [direction, setDirection] = useState<TradeDirection>('BUY');
  const [accountCurrency, setAccountCurrency] = useState<string>(
    activeAccount?.currency || 'USD'
  );
  const [balance, setBalance] = useState(
    activeAccount?.currentBalance ? String(activeAccount.currentBalance) : ''
  );
  const [riskPercent, setRiskPercent] = useState(String(riskPolicy.maxRiskPerTradePercent || 1));

  const [stopLossMode, setStopLossMode] = useState<'price' | 'pips'>('price');
  const [entryPrice, setEntryPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [stopLossPipsInput, setStopLossPipsInput] = useState('25');
  const [takeProfitPipsInput, setTakeProfitPipsInput] = useState('50');

  const [leverageSelect, setLeverageSelect] = useState<string>('100');
  const [customLeverageInput, setCustomLeverageInput] = useState<string>('100');
  const [maxMarginCapInput, setMaxMarginCapInput] = useState<string>('100');

  const [fxData, setFxData] = useState<FxRatesPayload | null>(null);
  const [fxLoading, setFxLoading] = useState<boolean>(false);
  const [fxError, setFxError] = useState<string | null>(null);
  const [customConversionRate, setCustomConversionRate] = useState<string>('');

  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);

  const loadFxRates = useCallback(
    async (forceRefresh = false) => {
      if (!firebaseUser) return;
      setFxLoading(true);
      setFxError(null);
      try {
        const token = await firebaseUser.getIdToken();
        const url = forceRefresh ? '/api/fx/rates?refresh=1' : '/api/fx/rates';
        const resp = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) {
          const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            errPayload.error || `Unable to load live conversion rates (HTTP ${resp.status}).`
          );
        }
        const payload = (await resp.json()) as FxRatesPayload;
        setFxData(payload);
      } catch (err: unknown) {
        setFxError(
          err instanceof Error
            ? err.message
            : 'Live currency conversion feed unavailable. Enter a custom rate or retry.'
        );
      } finally {
        setFxLoading(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    void loadFxRates(false);
  }, [loadFxRates]);

  useEffect(() => {
    if (activeAccount?.currentBalance) {
      setBalance(String(activeAccount.currentBalance));
    }
    if (activeAccount?.currency) {
      setAccountCurrency(activeAccount.currency);
    }
  }, [activeAccount?.id, activeAccount?.currentBalance, activeAccount?.currency]);

  useEffect(() => {
    if (riskPolicy?.maxRiskPerTradePercent) {
      setRiskPercent(String(riskPolicy.maxRiskPerTradePercent));
    }
  }, [riskPolicy?.maxRiskPerTradePercent]);

  const handleAcknowledge = async (violationId: string) => {
    setAcknowledgingId(violationId);
    setAckError(null);
    try {
      await acknowledgeViolation(violationId);
    } catch (err: unknown) {
      setAckError(err instanceof Error ? err.message : 'Unable to acknowledge incident.');
    } finally {
      setAcknowledgingId(null);
    }
  };

  const activeLeverage = useMemo(() => {
    const raw =
      leverageSelect === 'custom' ? Number(customLeverageInput) : Number(leverageSelect);
    return Number.isFinite(raw) && raw >= 1 && raw <= 5000 ? raw : 100;
  }, [leverageSelect, customLeverageInput]);

  const activeMaxMarginCap = useMemo(() => {
    const parsed = Number(maxMarginCapInput);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 100 ? parsed : 100;
  }, [maxMarginCapInput]);

  const parsedCustomRate = useMemo(() => {
    if (!customConversionRate.trim()) return undefined;
    const val = Number(customConversionRate);
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }, [customConversionRate]);

  const calc = useMemo(
    () =>
      calculatePositionSizing({
        instrument,
        direction,
        accountBalance: Number(balance) || 0,
        riskPercent: Number(riskPercent) || 0,
        entryPrice: Number(entryPrice) || 0,
        stopLoss: Number(stopLoss) || 0,
        stopLossMode,
        stopLossPips: Number(stopLossPipsInput) || 0,
        takeProfit: takeProfit ? Number(takeProfit) : undefined,
        takeProfitPips: takeProfitPipsInput ? Number(takeProfitPipsInput) : undefined,
        accountCurrency,
        accountType: activeAccount?.accountType,
        customContractScale: activeAccount?.customContractScale,
        fxRates: fxData?.rates || null,
        quoteToAccountRateOverride: parsedCustomRate,
        leverage: activeLeverage,
        maxMarginUtilizationPercent: activeMaxMarginCap,
      }),
    [
      instrument,
      direction,
      balance,
      riskPercent,
      entryPrice,
      stopLoss,
      stopLossMode,
      stopLossPipsInput,
      takeProfit,
      takeProfitPipsInput,
      accountCurrency,
      activeAccount?.accountType,
      activeAccount?.customContractScale,
      fxData?.rates,
      parsedCustomRate,
      activeLeverage,
      activeMaxMarginCap,
    ]
  );

  const spec = INSTRUMENT_SPECS[instrument];
  const exceedsPerTrade = Number(riskPercent) > riskPolicy.maxRiskPerTradePercent;
  const accountDisplayCurrency = activeAccount?.currency || 'USD';
  const contractScale = getAccountContractScale(
    activeAccount?.accountType,
    activeAccount?.customContractScale
  );

  const handleSyncAccount = () => {
    if (activeAccount?.currentBalance) {
      setBalance(String(activeAccount.currentBalance));
    }
    if (activeAccount?.currency) {
      setAccountCurrency(activeAccount.currency);
    }
    if (riskPolicy?.maxRiskPerTradePercent) {
      setRiskPercent(String(riskPolicy.maxRiskPerTradePercent));
    }
    setCustomConversionRate('');
  };

  const handleApplySafeLeverageRisk = () => {
    if (
      !calc.valid ||
      calc.maxLotSizeByLeverage === null ||
      calc.maxLotSizeByLeverage <= 0 ||
      !calc.stopLossPips ||
      !calc.pipValuePerLot ||
      !(Number(balance) > 0)
    ) {
      return;
    }
    const rawPipPerLot =
      calc.quoteToAccountRate && spec
        ? spec.contractSize * spec.pipSize * contractScale * calc.quoteToAccountRate
        : calc.pipValuePerLot;
    const safeRiskAmount = calc.maxLotSizeByLeverage * calc.stopLossPips * rawPipPerLot;
    const safeRiskPct = Math.max(
      0.05,
      Math.floor(((safeRiskAmount / Number(balance)) * 100) * 100) / 100
    );
    setRiskPercent(String(safeRiskPct));
  };

  const isSameQuoteAsAccount = spec?.quoteCurrency.toUpperCase() === accountCurrency.toUpperCase();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Risk Management & Position Sizing
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Live currency-converted lot sizing, pip valuation, margin & leverage checks, and programme policy compliance
        </p>
      </div>

      {/* Live Risk Exposure & Drawdown Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 items-stretch">
        {(() => {
          const dailyUsedPct =
            riskPolicy.maxDailyLossPercent > 0
              ? Math.min(100, (metrics.dailyLossPercent / riskPolicy.maxDailyLossPercent) * 100)
              : 0;
          const dailyRemaining = Math.max(
            0,
            riskPolicy.maxDailyLossPercent - metrics.dailyLossPercent
          );
          const ddUsedPct =
            riskPolicy.maxDrawdownPercent > 0
              ? Math.min(100, (metrics.maxDrawdownPercent / riskPolicy.maxDrawdownPercent) * 100)
              : 0;
          const ddRemaining = Math.max(0, riskPolicy.maxDrawdownPercent - metrics.maxDrawdownPercent);
          const openUsedPct =
            riskPolicy.maxOpenExposurePercent > 0
              ? Math.min(
                  100,
                  (metrics.openExposurePercent / riskPolicy.maxOpenExposurePercent) * 100
                )
              : 0;
          const streakPct =
            riskPolicy.maxConsecutiveLosses > 0
              ? Math.min(
                  100,
                  (metrics.currentConsecutiveLosses / riskPolicy.maxConsecutiveLosses) * 100
                )
              : 0;

          return (
            <>
              <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">Daily Loss Monitor</span>
                  <span className="font-mono whitespace-nowrap shrink-0">
                    Limit: {riskPolicy.maxDailyLossPercent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      metrics.dailyLossPercent >= riskPolicy.maxDailyLossPercent
                        ? 'text-red-600 dark:text-red-400'
                        : metrics.dailyLossPercent >= riskPolicy.maxDailyLossPercent * 0.7
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {metrics.dailyLossPercent.toFixed(2)}%
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                    Buffer: {dailyRemaining.toFixed(2)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      dailyUsedPct >= 90
                        ? 'bg-red-500'
                        : dailyUsedPct >= 70
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${dailyUsedPct}%` }}
                  />
                </div>
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  Today P/L: {formatCurrency(metrics.todayNetPnl, accountDisplayCurrency)}
                </div>
              </div>

              <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">Open Risk Exposure</span>
                  <span className="font-mono whitespace-nowrap shrink-0">
                    Limit: {riskPolicy.maxOpenExposurePercent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      metrics.openExposurePercent > riskPolicy.maxOpenExposurePercent
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {metrics.openExposurePercent.toFixed(2)}%
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    {metrics.openTradesCount} open
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      openUsedPct >= 100 ? 'bg-amber-500' : 'bg-blue-600 dark:bg-blue-500'
                    }`}
                    style={{ width: `${openUsedPct}%` }}
                  />
                </div>
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  Headroom:{' '}
                  {Math.max(0, riskPolicy.maxOpenExposurePercent - metrics.openExposurePercent).toFixed(2)}%
                </div>
              </div>

              <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">Max Drawdown</span>
                  <span className="font-mono whitespace-nowrap shrink-0">
                    Limit: {riskPolicy.maxDrawdownPercent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      metrics.maxDrawdownPercent >= riskPolicy.maxDrawdownPercent
                        ? 'text-red-600 dark:text-red-400'
                        : metrics.maxDrawdownPercent >= riskPolicy.maxDrawdownPercent * 0.75
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {metrics.maxDrawdownPercent.toFixed(2)}%
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                    Buffer: {ddRemaining.toFixed(2)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      ddUsedPct >= 90
                        ? 'bg-red-500'
                        : ddUsedPct >= 70
                        ? 'bg-amber-500'
                        : 'bg-blue-600 dark:bg-blue-500'
                    }`}
                    style={{ width: `${ddUsedPct}%` }}
                  />
                </div>
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  Current: {metrics.currentDrawdownPercent.toFixed(2)}% · Peak{' '}
                  {formatPlainCurrency(metrics.peakEquity, accountDisplayCurrency)}
                </div>
              </div>

              <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">Consecutive Losses</span>
                  <span className="font-mono whitespace-nowrap shrink-0">
                    Limit: {riskPolicy.maxConsecutiveLosses}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      metrics.currentConsecutiveLosses >= riskPolicy.maxConsecutiveLosses
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {metrics.currentConsecutiveLosses}
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                    {metrics.currentConsecutiveWins > 0
                      ? `${metrics.currentConsecutiveWins}W streak`
                      : `Max L: ${metrics.maxConsecutiveLosses}`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      streakPct >= 100 ? 'bg-amber-500' : 'bg-zinc-500 dark:bg-zinc-400'
                    }`}
                    style={{ width: `${streakPct}%` }}
                  />
                </div>
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  Compliance: {metrics.riskComplianceRate.toFixed(0)}%
                </div>
              </div>
            </>
          );
        })()}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Advanced Position Size, Pip Value & Leverage Calculator */}
        <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-5">
          {/* Header & Contract Info */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Advanced Position Size & Pip Value Calculator
              </h2>
              {spec && (
                <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-1">
                  Contract: {(spec.contractSize * contractScale).toLocaleString()} units/lot · Pip:{' '}
                  {spec.pipSize} · Quote: {spec.quoteCurrency}
                  {activeAccount?.accountType === 'cent'
                    ? ' · Cent Scale'
                    : activeAccount?.accountType === 'custom'
                    ? ` · ${activeAccount.customTypeLabel || 'Custom Scale'}`
                    : ''}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSyncAccount}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 whitespace-nowrap shrink-0 transition-colors"
                title="Reset balance and currency to active trading account"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Sync Account
              </button>
              <button
                type="button"
                disabled={fxLoading}
                onClick={() => void loadFxRates(true)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
                {fxLoading ? 'Updating...' : 'Refresh FX'}
              </button>
            </div>
          </div>

          {/* Live Currency Conversion Strip */}
          <div className="py-3 px-3.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-200 font-medium">
                <ArrowRightLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-mono tabular-nums">{calc.conversionPairLabel}</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {fxData
                  ? `${fxData.provider} · ${fxData.asOfDate}`
                  : fxLoading
                  ? 'Fetching live FX rates...'
                  : 'Live feed unavailable'}
              </div>
            </div>

            {fxError && !parsedCustomRate && !isSameQuoteAsAccount && (
              <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{fxError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80">
              {fxData && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span>1 USD =</span>
                  {(['EUR', 'GBP', 'JPY', 'CAD', 'CHF', 'AUD'] as const).map((ccy) => {
                    const rate = fxData.rates[ccy];
                    if (!rate) return null;
                    return (
                      <span
                        key={ccy}
                        className={
                          ccy === accountCurrency || ccy === spec?.quoteCurrency
                            ? 'text-zinc-900 dark:text-zinc-100 font-semibold'
                            : ''
                        }
                      >
                        {ccy} {ccy === 'JPY' ? rate.toFixed(2) : rate.toFixed(4)}
                      </span>
                    );
                  })}
                </div>
              )}

              {!isSameQuoteAsAccount && (
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto sm:ml-auto">
                  <label
                    htmlFor="custom-fx-rate"
                    className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap"
                  >
                    Custom {spec?.quoteCurrency}→{accountCurrency}:
                  </label>
                  <input
                    id="custom-fx-rate"
                    type="number"
                    step="any"
                    min="0"
                    value={customConversionRate}
                    onChange={(e) => setCustomConversionRate(e.target.value)}
                    placeholder={calc.quoteToAccountRate ? calc.quoteToAccountRate.toFixed(5) : 'Rate'}
                    className="w-28 h-7 px-2 text-xs font-mono tabular-nums rounded bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  {customConversionRate && (
                    <button
                      type="button"
                      onClick={() => setCustomConversionRate('')}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      Use Live
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Policy & Leverage Limit Warnings */}
          {exceedsPerTrade && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Configured risk ({riskPercent}%) exceeds the programme guideline of{' '}
                {riskPolicy.maxRiskPerTradePercent}% per trade.
              </span>
            </div>
          )}

          {calc.valid && calc.exceedsLeverageLimit && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-red-700 dark:text-red-400">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Position size ({calc.recommendedLotSize?.toFixed(2)} lots) requires{' '}
                  {formatPlainCurrency(calc.requiredMargin, accountCurrency)} margin (
                  {calc.marginUtilizationPercent?.toFixed(1)}% of balance), exceeding your 1:
                  {activeLeverage} / {activeMaxMarginCap}% cap (max{' '}
                  {calc.maxLotSizeByLeverage?.toFixed(2)} lots).
                </span>
              </div>
              {calc.maxLotSizeByLeverage !== null && calc.maxLotSizeByLeverage > 0 && (
                <button
                  type="button"
                  onClick={handleApplySafeLeverageRisk}
                  className="min-h-[32px] py-1 px-2.5 rounded bg-red-600 hover:bg-red-700 text-white font-medium text-center leading-snug shrink-0 transition-colors"
                >
                  Clamp Risk to {calc.maxLotSizeByLeverage.toFixed(2)} Lots
                </button>
              )}
            </div>
          )}

          {calc.valid && calc.belowMinLotThreshold && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Target risk ({riskPercent}%) requires less than 0.01 lots. Minimum broker size
                (0.01 lots) risks {formatPlainCurrency(calc.actualRiskAmount, accountCurrency)} (
                {calc.actualRiskPercent}%).
              </span>
            </div>
          )}

          {/* Core Configuration Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Instrument
              </label>
              <select
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {Object.keys(INSTRUMENT_SPECS).map((sym) => (
                  <option key={sym} value={sym}>
                    {sym} ({INSTRUMENT_SPECS[sym].category})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Direction
              </label>
              <div className="h-10 grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
                {(['BUY', 'SELL'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDirection(d)}
                    className={`h-full text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      direction === d
                        ? d === 'BUY'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-red-600 text-white'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Currency
              </label>
              <select
                value={accountCurrency}
                onChange={(e) => setAccountCurrency(e.target.value)}
                className="w-full h-10 px-2.5 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {SUPPORTED_ACCOUNT_CURRENCIES.map((ccy) => (
                  <option key={ccy} value={ccy}>
                    {ccy}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Balance ({accountCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="Enter balance"
                className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="lg:col-span-4">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Risk Percentage (%)
                </label>
                <div className="flex items-center gap-1.5">
                  {[0.5, 1, 2].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRiskPercent(String(preset))}
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded transition-colors ${
                        Number(riskPercent) === preset
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step="0.1"
                min="0.05"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <input
                type="range"
                aria-label="Adjust risk percentage slider"
                min="0.1"
                max="5"
                step="0.1"
                value={Math.min(5, Math.max(0.1, Number(riskPercent) || 0.1))}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="w-full mt-2 fm-slider"
              />
            </div>

            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Leverage Limit
              </label>
              <div className="flex gap-2 min-w-0">
                <select
                  value={leverageSelect}
                  onChange={(e) => setLeverageSelect(e.target.value)}
                  className="w-full min-w-0 h-10 px-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {LEVERAGE_PRESETS.map((lev) => (
                    <option key={lev} value={String(lev)}>
                      1 : {lev}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                {leverageSelect === 'custom' && (
                  <input
                    type="number"
                    min="1"
                    max="5000"
                    value={customLeverageInput}
                    onChange={(e) => setCustomLeverageInput(e.target.value)}
                    aria-label="Custom leverage ratio"
                    className="w-20 sm:w-24 min-w-0 shrink-0 h-10 px-2.5 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                )}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Margin Cap (% Balance)
              </label>
              <select
                value={maxMarginCapInput}
                onChange={(e) => setMaxMarginCapInput(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="100">100% (Full Equity)</option>
                <option value="80">80% (Conservative)</option>
                <option value="50">50% (Strict Buffer)</option>
                <option value="25">25% (Institutional Cap)</option>
                <option value="10">10% (Micro Margin)</option>
              </select>
            </div>
          </div>

          {/* Stop-Loss Input Mode Toggle & Price / Pip Fields */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Stop-Loss & Target Definition
              </span>
              <div className="inline-grid grid-cols-2 p-0.5 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setStopLossMode('price')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    stopLossMode === 'price'
                      ? 'bg-white dark:bg-[#13161B] text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Price Levels
                </button>
                <button
                  type="button"
                  onClick={() => setStopLossMode('pips')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    stopLossMode === 'pips'
                      ? 'bg-white dark:bg-[#13161B] text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Pip Distance
                </button>
              </div>
            </div>

            {stopLossMode === 'price' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Entry Price
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    placeholder={spec?.priceDecimals === 3 ? '0.000' : spec?.priceDecimals === 2 ? '0.00' : '0.00000'}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Stop-Loss Price
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    placeholder={spec?.priceDecimals === 3 ? '0.000' : spec?.priceDecimals === 2 ? '0.00' : '0.00000'}
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Take-Profit (Optional)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                    placeholder="Optional target price"
                    className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-1">
                    Quick SL:
                  </span>
                  {[10, 20, 25, 35, 50, 100].map((pipPreset) => (
                    <button
                      key={pipPreset}
                      type="button"
                      onClick={() => setStopLossPipsInput(String(pipPreset))}
                      className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                        Number(stopLossPipsInput) === pipPreset
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                          : 'bg-zinc-50 dark:bg-[#0B0D10] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                      }`}
                    >
                      {pipPreset} pips
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Stop-Loss Distance (Pips)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={stopLossPipsInput}
                      onChange={(e) => setStopLossPipsInput(e.target.value)}
                      placeholder="25"
                      className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                    <input
                      type="range"
                      aria-label="Adjust stop-loss pips"
                      min="5"
                      max="150"
                      step="1"
                      value={Math.min(150, Math.max(5, Number(stopLossPipsInput) || 5))}
                      onChange={(e) => setStopLossPipsInput(e.target.value)}
                      className="w-full mt-2 fm-slider"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Take-Profit (Pips, Optional)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={takeProfitPipsInput}
                      onChange={(e) => setTakeProfitPipsInput(e.target.value)}
                      placeholder="50"
                      className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Ref. Entry Price (Optional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={entryPrice}
                      onChange={(e) => setEntryPrice(e.target.value)}
                      placeholder="For margin notional"
                      className="w-full h-10 px-3 text-xs font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Calculation Results */}
          {!calc.valid ? (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {calc.incompleteReason}
              </p>
              {calc.pipValuePerStandardLot !== null && (
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 pt-2 border-t border-zinc-100 dark:border-zinc-800/70">
                  <div className="pb-2 sm:pb-0 sm:pr-3">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Std (1.00) Pip</div>
                    <div className="text-xs font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {formatPipMoney(calc.pipValuePerStandardLot, accountCurrency)}
                    </div>
                  </div>
                  <div className="py-2 sm:py-0 sm:px-3">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Mini (0.10) Pip</div>
                    <div className="text-xs font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {formatPipMoney(calc.pipValuePerMiniLot, accountCurrency)}
                    </div>
                  </div>
                  <div className="pt-2 sm:pt-0 sm:pl-3">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Micro (0.01) Pip</div>
                    <div className="text-xs font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {formatPipMoney(calc.pipValuePerMicroLot, accountCurrency)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
              {onUseSetupInTrade && calc.recommendedLotSize && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Ready to execute this setup? Transfer calculated size straight to your ledger.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const refEntry = Number(entryPrice);
                      const derivedSl =
                        stopLossMode === 'price'
                          ? stopLoss
                          : refEntry > 0 && spec && calc.stopLossPips
                          ? (
                              direction === 'BUY'
                                ? refEntry - calc.stopLossPips * spec.pipSize
                                : refEntry + calc.stopLossPips * spec.pipSize
                            ).toFixed(spec.priceDecimals)
                          : '';
                      const derivedTp =
                        stopLossMode === 'price'
                          ? takeProfit
                          : refEntry > 0 && spec && calc.takeProfitPips
                          ? (
                              direction === 'BUY'
                                ? refEntry + calc.takeProfitPips * spec.pipSize
                                : refEntry - calc.takeProfitPips * spec.pipSize
                            ).toFixed(spec.priceDecimals)
                          : '';
                      onUseSetupInTrade({
                        instrument,
                        direction,
                        entryPrice: entryPrice || '',
                        stopLoss: derivedSl,
                        takeProfit: derivedTp,
                        lotSize: String(calc.recommendedLotSize),
                        plannedRiskPercent: String(calc.actualRiskPercent ?? riskPercent),
                      });
                    }}
                    className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Pre-Fill Trade Log →
                  </button>
                </div>
              )}

              {/* Primary Sizing Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
                <div className="pb-3 sm:pb-0 sm:pr-4 space-y-1">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Recommended Lot Size
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {calc.recommendedLotSize?.toFixed(2)} Lots
                  </div>
                  <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {calc.recommendedUnits?.toLocaleString()} units
                    {calc.exceedsLeverageLimit && calc.leverageCappedLotSize !== null
                      ? ` · Max safe ${calc.leverageCappedLotSize.toFixed(2)}`
                      : ''}
                  </div>
                </div>

                <div className="py-3 sm:py-0 sm:px-4 space-y-1">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Monetary Risk</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatPlainCurrency(calc.actualRiskAmount, accountCurrency)}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {calc.actualRiskPercent}% risk · {calc.stopLossPips} pips SL
                  </div>
                </div>

                <div className="pt-3 sm:pt-0 sm:pl-4 space-y-1">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Risk-to-Reward</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {calc.riskRewardRatio ? `1 : ${calc.riskRewardRatio}` : '—'}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {calc.projectedRewardAmount !== null
                      ? `${formatCurrency(calc.projectedRewardAmount, accountCurrency)} (${calc.takeProfitPips} pips)`
                      : 'Set TP to project reward'}
                  </div>
                </div>
              </div>

              {/* Pip Value Breakdown Strip */}
              <div className="pt-3.5 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Position Pip Value
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPipMoney(calc.pipValueForRecommendedLot, accountCurrency)}/pip
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Standard (1.00 Lot)
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPipMoney(calc.pipValuePerStandardLot, accountCurrency)}/pip
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Mini (0.10 Lot)
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPipMoney(calc.pipValuePerMiniLot, accountCurrency)}/pip
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Micro (0.01 Lot)
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPipMoney(calc.pipValuePerMicroLot, accountCurrency)}/pip
                  </div>
                </div>
              </div>

              {/* Leverage & Margin Limit Breakdown */}
              <div className="pt-3.5 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Leverage & Margin Utilization (1:{activeLeverage} · Cap {activeMaxMarginCap}%)
                  </span>
                  {calc.marginUtilizationPercent !== null && (
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        calc.exceedsLeverageLimit
                          ? 'text-red-600 dark:text-red-400'
                          : calc.marginUtilizationPercent >= activeMaxMarginCap * 0.75
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {calc.marginUtilizationPercent.toFixed(1)}% Used
                    </span>
                  )}
                </div>

                {calc.requiredMargin !== null ? (
                  <>
                    <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          calc.exceedsLeverageLimit
                            ? 'bg-red-500'
                            : (calc.marginUtilizationPercent ?? 0) >= activeMaxMarginCap * 0.75
                            ? 'bg-amber-500'
                            : 'bg-blue-600 dark:bg-blue-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, calc.marginUtilizationPercent ?? 0))}%`,
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Required Margin
                        </div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {formatPlainCurrency(calc.requiredMargin, accountCurrency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Free Margin
                        </div>
                        <div
                          className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                            (calc.freeMarginRemaining ?? 0) < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {formatPlainCurrency(calc.freeMarginRemaining, accountCurrency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Max Lots Allowed
                        </div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {calc.maxLotSizeByLeverage !== null
                            ? `${calc.maxLotSizeByLeverage.toFixed(2)} Lots`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Effective Leverage
                        </div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {calc.effectiveLeverage !== null ? `${calc.effectiveLeverage}x` : '—'}
                        </div>
                      </div>
                    </div>
                    {calc.notionalValueInAccount !== null && (
                      <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        Notional Position Exposure:{' '}
                        {formatPlainCurrency(calc.notionalValueInAccount, accountCurrency)}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {calc.marginUnavailableReason ||
                      'Provide a reference entry price to inspect margin and leverage exposure.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Programme Policy & Violation History */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {riskPolicy.name}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Educational programme guidelines configured by your mentor. Exceeding thresholds automatically logs a review incident.
            </p>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              <div className="py-2 flex justify-between">
                <span className="text-zinc-500">Max Risk Per Trade</span>
                <span className="font-mono tabular-nums font-semibold">
                  {riskPolicy.maxRiskPerTradePercent}%
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-zinc-500">Daily Loss Threshold</span>
                <span className="font-mono tabular-nums font-semibold">
                  {riskPolicy.maxDailyLossPercent}%
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-zinc-500">Max Drawdown Threshold</span>
                <span className="font-mono tabular-nums font-semibold">
                  {riskPolicy.maxDrawdownPercent}%
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-zinc-500">Max Open Exposure</span>
                <span className="font-mono tabular-nums font-semibold">
                  {riskPolicy.maxOpenExposurePercent}%
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-zinc-500">Consecutive Loss Pause Limit</span>
                <span className="font-mono tabular-nums font-semibold">
                  {riskPolicy.maxConsecutiveLosses} losses
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Risk Violation Log ({riskViolations.length})
            </h2>
            {ackError && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
                {ackError}
              </div>
            )}
            {riskViolations.length === 0 ? (
              <div className="py-4 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Zero risk policy breaches recorded.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-64 overflow-y-auto pr-1">
                {riskViolations.map((v) => (
                  <div key={v.id} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-red-600 dark:text-red-400">
                        {v.policyRule}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
                        {formatFirestoreDate(v.createdAt)}
                      </span>
                    </div>
                    {!v.acknowledged && (
                      <button
                        type="button"
                        disabled={acknowledgingId === v.id}
                        onClick={() => void handleAcknowledge(v.id)}
                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 whitespace-nowrap"
                      >
                        {acknowledgingId === v.id ? 'Acknowledging...' : 'Acknowledge Incident'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <CurrencyExposurePanel
        hypotheticalSetup={{
          instrument,
          direction,
          riskPercent: Number(riskPercent) || 0,
        }}
      />
    </div>
  );
};
