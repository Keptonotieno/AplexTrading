import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import {
  buildBrokerImportPreview,
  parseBrokerCsvText,
  type CsvColumnKey,
  type CsvColumnMapping,
  type ParsedCsvGrid,
} from '../../lib/brokerCsvParser';
import {
  calculateRealizedTradeMetrics,
  formatCurrency,
  round2,
  STRATEGY_OPTIONS,
} from '../../lib/forexCalculations';
import { saveTradeRecord } from '../../services/mentorshipService';
import type { TradeRecord } from '../../types/domain';

interface BrokerCsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: (count: number) => void;
}

const COLUMN_FIELDS: Array<{ key: CsvColumnKey; label: string; required?: boolean }> = [
  { key: 'instrument', label: 'Instrument / Pair', required: true },
  { key: 'direction', label: 'Direction (Buy/Sell)', required: true },
  { key: 'lotSize', label: 'Volume / Lots', required: true },
  { key: 'entryPrice', label: 'Entry Price', required: true },
  { key: 'stopLoss', label: 'Stop Loss' },
  { key: 'takeProfit', label: 'Take Profit' },
  { key: 'exitPrice', label: 'Exit Price' },
  { key: 'openedAt', label: 'Open Time' },
  { key: 'closedAt', label: 'Close Time' },
  { key: 'profit', label: 'Profit / Gross P&L' },
  { key: 'commission', label: 'Commission' },
  { key: 'swap', label: 'Swap' },
  { key: 'notes', label: 'Comment / Notes' },
];

export const BrokerCsvImportModal: React.FC<BrokerCsvImportModalProps> = ({
  open,
  onClose,
  onImported,
}) => {
  const { firebaseUser, tradingAccounts, activeAccount, riskPolicy, trades } = useMentorship();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [pasteMode, setPasteMode] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);

  const [grid, setGrid] = useState<ParsedCsvGrid | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping>({});

  const [targetAccountId, setTargetAccountId] = useState<string>(
    activeAccount?.id || tradingAccounts[0]?.id || ''
  );
  const [defaultStrategy, setDefaultStrategy] = useState<string>(STRATEGY_OPTIONS[0]);
  const [importStatus, setImportStatus] = useState<'draft' | 'closed'>('draft');
  const [defaultRiskPercent, setDefaultRiskPercent] = useState<string>(
    String(riskPolicy.maxRiskPerTradePercent || 1)
  );
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [selectedRowIndices, setSelectedRowIndices] = useState<Set<number>>(new Set());

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [importResult, setImportResult] = useState<{
    imported: number;
    failed: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!targetAccountId || !tradingAccounts.some((a) => a.id === targetAccountId)) {
      setTargetAccountId(activeAccount?.id || tradingAccounts[0]?.id || '');
    }
  }, [open, activeAccount?.id, tradingAccounts, targetAccountId]);

  const targetAccount = useMemo(
    () => tradingAccounts.find((a) => a.id === targetAccountId) || activeAccount || tradingAccounts[0] || null,
    [tradingAccounts, targetAccountId, activeAccount]
  );

  const existingFingerprints = useMemo(() => {
    const set = new Set<string>();
    trades.forEach((t) => {
      if (targetAccount && t.accountId !== targetAccount.id) return;
      const fp = `${t.instrument.toUpperCase()}|${t.direction}|${t.openedAt.slice(0, 16)}|${round2(
        t.lotSize
      )}`;
      set.add(fp);
    });
    return set;
  }, [trades, targetAccount]);

  const previewRows = useMemo(() => {
    if (!grid) return [];
    return buildBrokerImportPreview({
      grid,
      mapping,
      existingFingerprints,
    });
  }, [grid, mapping, existingFingerprints]);

  const isRowBlocked = (r: (typeof previewRows)[number]) =>
    !r.valid ||
    (skipDuplicates && r.isDuplicate) ||
    (importStatus === 'closed' && r.exitPrice === undefined && r.grossPnl === undefined);

  // Auto-select all valid selectable rows whenever parsed rows, duplicate rule, or target status updates
  useEffect(() => {
    const next = new Set<number>();
    previewRows.forEach((r) => {
      if (!isRowBlocked(r)) {
        next.add(r.rowIndex);
      }
    });
    setSelectedRowIndices(next);
  }, [previewRows, skipDuplicates, importStatus]);

  if (!open) return null;

  const handleLoadText = (text: string, sourceLabel: string) => {
    setParseError(null);
    setImportResult(null);
    try {
      const parsed = parseBrokerCsvText(text);
      setGrid(parsed);
      setMapping(parsed.mapping);
      setFileName(sourceLabel);
      setPasteMode(false);
    } catch (err: unknown) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to parse CSV statement content.'
      );
      setGrid(null);
    }
  };

  const handleFileSelected = async (file: File) => {
    const text = await file.text();
    handleLoadText(text, file.name);
  };

  const selectableRows = previewRows.filter((r) => !isRowBlocked(r));
  const selectedRows = selectableRows.filter((r) => selectedRowIndices.has(r.rowIndex));

  const toggleRow = (rowIndex: number) => {
    setSelectedRowIndices((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  };

  const toggleAllRows = () => {
    if (selectedRows.length === selectableRows.length) {
      setSelectedRowIndices(new Set());
    } else {
      setSelectedRowIndices(new Set(selectableRows.map((r) => r.rowIndex)));
    }
  };

  const handleImport = async () => {
    if (!firebaseUser || !targetAccount || selectedRows.length === 0) return;

    const parsedRisk = Math.min(100, Math.max(0.1, Number(defaultRiskPercent) || 1));

    setImporting(true);
    setImportResult(null);
    setImportProgress({ done: 0, total: selectedRows.length });

    let imported = 0;
    let failed = 0;
    let lastError: string | undefined;

    // Maintain running account balance & trade history so sequential closed imports accumulate cleanly
    let workingAccount = { ...targetAccount };
    let runningTrades: TradeRecord[] = [...trades];

    for (let i = 0; i < selectedRows.length; i++) {
      const row = selectedRows[i];
      const balanceAtEntry =
        workingAccount.currentBalance > 0
          ? workingAccount.currentBalance
          : workingAccount.initialBalance > 0
          ? workingAccount.initialBalance
          : 1000;

      // Broker exports commonly report commissions and negative swaps as negative numbers.
      // `calculateRealizedTradeMetrics` computes `netPnl = grossPnl - commission - swap`.
      const commissionFee = Math.abs(row.commission || 0);
      const swapFee = row.swap < 0 ? Math.abs(row.swap) : 0;
      const swapCredit = row.swap > 0 ? row.swap : 0;
      const grossOverride =
        row.grossPnl !== undefined ? round2(row.grossPnl + swapCredit) : undefined;

      const formPayload = {
        instrument: row.instrument,
        direction: row.direction,
        entryPrice: row.entryPrice,
        stopLoss: row.stopLoss,
        takeProfit: row.takeProfit,
        exitPrice: row.exitPrice,
        lotSize: row.lotSize,
        accountBalanceAtEntry: balanceAtEntry,
        plannedRiskPercent: parsedRisk,
        commission: commissionFee,
        swap: swapFee,
        grossPnlOverride: grossOverride,
        session: row.session,
        strategy: defaultStrategy,
        status: importStatus,
        openedAt: row.openedAt,
        closedAt:
          importStatus === 'closed' ? row.closedAt || row.openedAt : row.closedAt,
        observations: row.notes
          ? `Imported from ${grid?.detectedPlatform || 'Broker CSV'}: ${row.notes}`
          : `Imported from ${grid?.detectedPlatform || 'Broker CSV'}`,
        planFollowed: true,
      } as const;

      try {
        const res = await saveTradeRecord({
          userId: firebaseUser.uid,
          account: workingAccount,
          riskPolicy,
          allUserTrades: runningTrades,
          form: formPayload,
        });

        const previewCalc = calculateRealizedTradeMetrics({
          instrument: row.instrument,
          direction: row.direction,
          entryPrice: row.entryPrice,
          stopLoss: row.stopLoss,
          exitPrice: row.exitPrice,
          lotSize: row.lotSize,
          accountBalanceAtEntry: balanceAtEntry,
          plannedRiskPercent: parsedRisk,
          commission: commissionFee,
          swap: swapFee,
          grossPnlOverride: grossOverride,
          accountType: workingAccount.accountType,
          customContractScale: workingAccount.customContractScale,
          accountCurrency: workingAccount.currency,
        });

        if (importStatus === 'closed' && previewCalc.netPnl !== undefined) {
          workingAccount = {
            ...workingAccount,
            currentBalance: round2(workingAccount.currentBalance + previewCalc.netPnl),
          };
        }

        runningTrades = [
          ...runningTrades,
          {
            id: res.tradeId,
            userId: firebaseUser.uid,
            accountId: workingAccount.id,
            instrument: row.instrument,
            direction: row.direction,
            entryPrice: row.entryPrice,
            stopLoss: row.stopLoss,
            takeProfit: row.takeProfit,
            exitPrice: row.exitPrice,
            lotSize: row.lotSize,
            accountBalanceAtEntry: balanceAtEntry,
            plannedRiskPercent: parsedRisk,
            plannedRiskAmount: previewCalc.plannedRiskAmount,
            grossPnl: importStatus === 'closed' ? previewCalc.grossPnl : undefined,
            commission: commissionFee,
            swap: swapFee,
            netPnl: importStatus === 'closed' ? previewCalc.netPnl : undefined,
            rMultiple: importStatus === 'closed' ? previewCalc.rMultiple : undefined,
            session: row.session,
            strategy: defaultStrategy,
            status: importStatus,
            openedAt: row.openedAt,
            closedAt: formPayload.closedAt,
            planFollowed: true,
            riskViolation: res.violationsTriggered.length > 0,
            editCount: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ];

        imported += 1;
      } catch (err: unknown) {
        failed += 1;
        lastError = err instanceof Error ? err.message : 'Failed to save imported trade row.';
      }

      setImportProgress({ done: i + 1, total: selectedRows.length });
    }

    setImporting(false);
    setImportResult({ imported, failed, error: lastError });
    if (imported > 0) {
      onImported?.(imported);
    }
  };

  const resetModal = () => {
    setGrid(null);
    setFileName('');
    setParseError(null);
    setImportResult(null);
    setImportProgress(null);
    setRawPaste('');
    onClose();
  };

  const currency = targetAccount?.currency || 'USD';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="broker-csv-import-title"
    >
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="space-y-0.5">
            <h2
              id="broker-csv-import-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Import Broker Statement (MT4 / MT5 / cTrader / TradingView CSV)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Auto-maps columns, normalizes symbols &amp; sessions, skips duplicates, and imports directly into your journal
            </p>
          </div>
          <button
            type="button"
            onClick={resetModal}
            aria-label="Close CSV importer"
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!grid && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFileSelected(f);
                }}
                className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                  dragOver
                    ? 'border-blue-500 bg-blue-500/5'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10]'
                }`}
              >
                <FileSpreadsheet className="w-8 h-8 text-zinc-400 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Drop your broker trade history CSV / TSV file here
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Supports comma, semicolon, and tab-delimited exports from MetaTrader 4/5, cTrader, and TradingView
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileSelected(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose CSV File
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteMode((v) => !v)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] transition-colors whitespace-nowrap shrink-0"
                  >
                    {pasteMode ? 'Hide Text Paste' : 'Paste Raw CSV Text'}
                  </button>
                </div>
              </div>

              {pasteMode && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Paste CSV or Tab-Separated Trade History
                  </label>
                  <textarea
                    rows={6}
                    value={rawPaste}
                    onChange={(e) => setRawPaste(e.target.value)}
                    placeholder="Symbol,Type,Volume,Open Price,S/L,T/P,Close Price,Open Time,Close Time,Profit"
                    className="w-full p-3 text-xs font-mono rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={!rawPaste.trim()}
                    onClick={() => handleLoadText(rawPaste, 'Pasted CSV Data')}
                    className="min-h-[36px] px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors"
                  >
                    Parse Pasted Rows
                  </button>
                </div>
              )}
            </div>
          )}

          {parseError && (
            <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400 border border-red-500/25 bg-red-500/5 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {grid && (
            <div className="space-y-5">
              {/* Parsed File Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-zinc-700 dark:text-zinc-300">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{fileName}</span>
                  <span className="text-zinc-400">·</span>
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    Detected: {grid.detectedPlatform}
                  </span>
                  <span className="text-zinc-400">·</span>
                  <span className="font-mono tabular-nums">{grid.rows.length} rows parsed</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGrid(null);
                    setImportResult(null);
                  }}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Load Another File
                </button>
              </div>

              {/* Target Account & Import Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-300 block">
                    Target Account
                  </span>
                  <select
                    value={targetAccount?.id || ''}
                    onChange={(e) => setTargetAccountId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                  >
                    {tradingAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-300 block">
                    Default Strategy
                  </span>
                  <select
                    value={defaultStrategy}
                    onChange={(e) => setDefaultStrategy(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                  >
                    {STRATEGY_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-300 block">
                    Import As Status
                  </span>
                  <select
                    value={importStatus}
                    onChange={(e) => setImportStatus(e.target.value as 'draft' | 'closed')}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="draft">Draft (Review before balance sync)</option>
                    <option value="closed">Closed (Apply P/L to balance)</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-300 block">
                    Fallback Risk % / Trade
                  </span>
                  <input
                    type="number"
                    min="0.1"
                    max="25"
                    step="0.1"
                    value={defaultRiskPercent}
                    onChange={(e) => setDefaultRiskPercent(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                </label>
              </div>

              {/* Column Mapping Controls */}
              <details className="border-t border-b border-zinc-200 dark:border-zinc-800 py-3">
                <summary className="cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-200 select-none">
                  Column Mapping ({Object.keys(mapping).length} of {COLUMN_FIELDS.length} mapped — click to adjust)
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3">
                  {COLUMN_FIELDS.map((field) => (
                    <label key={field.key} className="space-y-1 text-[11px]">
                      <span className="text-zinc-500 dark:text-zinc-400 block">
                        {field.label}
                        {field.required ? ' *' : ''}
                      </span>
                      <select
                        value={mapping[field.key] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMapping((prev) => {
                            const next = { ...prev };
                            if (val === '') delete next[field.key];
                            else next[field.key] = Number(val);
                            return next;
                          });
                        }}
                        className="w-full h-8 px-2 text-xs rounded-md bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                      >
                        <option value="">— Unmapped —</option>
                        {grid.headers.map((h, idx) => (
                          <option key={`${h}-${idx}`} value={idx}>
                            Col {idx + 1}: {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>

              {/* Preview Table Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                    />
                    Skip duplicate trades already in account
                  </label>
                  <button
                    type="button"
                    onClick={toggleAllRows}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    {selectedRows.length === selectableRows.length
                      ? 'Deselect All Ready'
                      : `Select All Ready (${selectableRows.length})`}
                  </button>
                </div>

                <div className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {selectedRows.length} selected ·{' '}
                  {previewRows.filter((r) => r.isDuplicate).length} duplicates ·{' '}
                  {previewRows.filter((r) => !r.valid).length} skipped/non-trade
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto max-h-72">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-zinc-50 dark:bg-[#0B0D10] border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <tr>
                      <th className="py-2 px-2.5 w-8">Use</th>
                      <th className="py-2 px-2.5">Pair</th>
                      <th className="py-2 px-2.5">Side</th>
                      <th className="py-2 px-2.5 text-right">Lots</th>
                      <th className="py-2 px-2.5 text-right">Entry</th>
                      <th className="py-2 px-2.5 text-right">SL</th>
                      <th className="py-2 px-2.5 text-right">Exit</th>
                      <th className="py-2 px-2.5">Opened (UTC)</th>
                      <th className="py-2 px-2.5 text-right">Gross P/L</th>
                      <th className="py-2 px-2.5">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {previewRows.slice(0, 150).map((row) => {
                      const missingClosedData =
                        importStatus === 'closed' &&
                        row.exitPrice === undefined &&
                        row.grossPnl === undefined;
                      const blocked = isRowBlocked(row);
                      const checked = !blocked && selectedRowIndices.has(row.rowIndex);
                      return (
                        <tr
                          key={row.rowIndex}
                          className={blocked ? 'opacity-50' : ''}
                        >
                          <td className="py-2 px-2.5">
                            <input
                              type="checkbox"
                              disabled={blocked}
                              checked={checked}
                              onChange={() => toggleRow(row.rowIndex)}
                              className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
                            />
                          </td>
                          <td className="py-2 px-2.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                            {row.instrument}
                          </td>
                          <td
                            className={`py-2 px-2.5 font-semibold ${
                              row.direction === 'BUY'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {row.direction}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {row.lotSize.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {row.entryPrice || '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {row.stopLoss || '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {row.exitPrice ?? '—'}
                          </td>
                          <td className="py-2 px-2.5 font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                            {row.openedAt.replace('T', ' ')} · {row.session}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right font-mono tabular-nums font-medium ${
                              row.grossPnl === undefined
                                ? 'text-zinc-400'
                                : row.grossPnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {row.grossPnl !== undefined
                              ? formatCurrency(row.grossPnl, currency)
                              : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-[11px]">
                            {!row.valid ? (
                              <span className="text-red-600 dark:text-red-400">{row.reason}</span>
                            ) : missingClosedData ? (
                              <span className="text-amber-600 dark:text-amber-400">
                                Needs Exit Price or Profit for Closed status
                              </span>
                            ) : row.isDuplicate ? (
                              <span className="text-amber-600 dark:text-amber-400">
                                Duplicate match
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {previewRows.length > 150 && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Showing first 150 rows in preview; all {selectedRows.length} selected valid rows will be imported.
                </p>
              )}
            </div>
          )}

          {importResult && (
            <div
              className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
                importResult.failed > 0 && importResult.imported === 0
                  ? 'border-red-500/30 bg-red-500/5 text-red-600 dark:text-red-400'
                  : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                Imported <span className="font-semibold">{importResult.imported}</span> trade
                {importResult.imported === 1 ? '' : 's'} into {targetAccount?.name || 'account'}.
                {importResult.failed > 0 && (
                  <span className="ml-1 text-red-600 dark:text-red-400">
                    ({importResult.failed} failed{importResult.error ? `: ${importResult.error}` : ''})
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] shrink-0">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {importing && importProgress
              ? `Importing ${importProgress.done} of ${importProgress.total}...`
              : targetAccount
              ? `Destination: ${targetAccount.name} (${formatCurrency(
                  targetAccount.currentBalance,
                  targetAccount.currency
                )})`
              : 'Create a trading account first to import trades.'}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetModal}
              disabled={importing}
              className="min-h-[38px] px-4 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {importResult && importResult.imported > 0 ? 'Done' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={
                importing ||
                !firebaseUser ||
                !targetAccount ||
                selectedRows.length === 0
              }
              onClick={() => void handleImport()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {importing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  Import {selectedRows.length} Trade{selectedRows.length === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
