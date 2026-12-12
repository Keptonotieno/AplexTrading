import { jsPDF } from 'jspdf';
import type {
  ChallengeCycle,
  DailyTradingSummary,
  MentorReview,
  StudentProfile,
  TradeEditLog,
  TradeRecord,
  TradeReview,
  TradingAccount,
} from '../types/domain';
import {
  formatCurrency,
  formatPlainCurrency,
  round2,
  type PortfolioMetrics,
} from './forexCalculations';
import { formatFirestoreDate } from './firestore-helpers';

export interface ExportCsvOptions {
  fileName?: string;
  accounts?: TradingAccount[];
  cycles?: ChallengeCycle[];
  reviews?: TradeReview[];
  studentProfiles?: StudentProfile[];
}

export interface ExportJournalPdfParams {
  trades: TradeRecord[];
  accounts?: TradingAccount[];
  cycles?: ChallengeCycle[];
  reviews?: TradeReview[];
  editLogs?: TradeEditLog[];
  dailySummaries?: DailyTradingSummary[];
  studentProfiles?: StudentProfile[];
  studentName: string;
  reportTitle?: string;
  scopeLabel?: string;
  filterSummary?: string;
  currency?: string;
  includeNotes?: boolean;
  includeBreakdown?: boolean;
  includeAuditTrail?: boolean;
  fileName?: string;
}

export interface ExportDailyCsvOptions {
  fileName?: string;
  accounts?: TradingAccount[];
}

export interface ExportDailyPdfParams {
  summaries: DailyTradingSummary[];
  accounts?: TradingAccount[];
  studentName: string;
  scopeLabel?: string;
  filterSummary?: string;
  fileName?: string;
}

export interface ExportResult {
  count: number;
  fileName: string;
}

function getLocalStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(val: unknown): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '';
  }
  let s = val === undefined || val === null ? '' : String(val);
  if (s && /^[\s\u0000-\u001F]*[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s.trim())) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Normalizes typography and strips unsupported glyphs so standard PDF Helvetica
 * renders cleanly without garbled characters or spacing errors.
 */
function sanitizePdfText(val: unknown): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/\u2212/g, '-')
    .replace(/[\u2013\u2014]/g, '--')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A3\u00A5\u00B0\u00B1\u00B7\u00C0-\u00FF\u20AC]/g, '');
}

function formatPriceCell(val: number | undefined, maxLen = 10): string {
  if (val === undefined || !Number.isFinite(val)) return '--';
  return String(val).slice(0, maxLen);
}

function formatMultiCurrencyTotals(
  totalsByCurrency: Map<string, number>,
  fallbackCurrency: string
): string {
  if (totalsByCurrency.size === 0) return formatCurrency(0, fallbackCurrency);
  const parts: string[] = [];
  totalsByCurrency.forEach((amount, curr) => {
    parts.push(sanitizePdfText(formatCurrency(round2(amount), curr)));
  });
  return parts.join(' | ');
}

export function exportTradesToCsv(
  trades: TradeRecord[],
  fileNameOrOptions?: string | ExportCsvOptions
): ExportResult {
  if (!trades || trades.length === 0) {
    throw new Error('No trade records available to export.');
  }

  const options: ExportCsvOptions =
    typeof fileNameOrOptions === 'string'
      ? { fileName: fileNameOrOptions }
      : fileNameOrOptions || {};

  const fileName = options.fileName || `trading-journal-${getLocalStamp()}.csv`;
  const accountMap = new Map<string, TradingAccount>();
  (options.accounts || []).forEach((acc) => accountMap.set(acc.id, acc));

  const cycleMap = new Map<string, string>();
  (options.cycles || []).forEach((cyc) => cycleMap.set(cyc.id, cyc.title));

  const profileMap = new Map<string, string>();
  (options.studentProfiles || []).forEach((p) => profileMap.set(p.uid, p.fullName));

  const reviewsByTrade = new Map<string, TradeReview[]>();
  (options.reviews || []).forEach((rev) => {
    const existing = reviewsByTrade.get(rev.tradeId) || [];
    existing.push(rev);
    reviewsByTrade.set(rev.tradeId, existing);
  });

  const includeTraderColumn = (options.studentProfiles?.length ?? 0) > 0;

  const headers = [
    'ID',
    ...(includeTraderColumn ? ['Trader'] : []),
    'Account',
    'Currency',
    'Challenge Cycle',
    'Opened At',
    'Closed At',
    'Instrument',
    'Direction',
    'Status',
    'Session',
    'Timeframe',
    'Market Condition',
    'Strategy',
    'Setup Grade',
    'Emotion Tag',
    'Mistake Tags',
    'Entry Price',
    'Stop Loss',
    'Take Profit',
    'Exit Price',
    'Lot Size',
    'Account Balance At Entry',
    'Planned Risk %',
    'Planned Risk Amount',
    'R:R',
    'Gross P/L',
    'Commission',
    'Swap',
    'Net P/L',
    'R-Multiple',
    'Plan Followed',
    'Risk Violation',
    'Edit Count',
    'Mentor Feedback',
    'Partial Close Notes',
    'Entry Justification',
    'Exit Justification',
    'Observations',
    'Lessons Learned',
  ];

  const sortedTrades = [...trades].sort(
    (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
  );

  const rows = sortedTrades.map((t) => {
    const acc = accountMap.get(t.accountId);
    const tradeReviews = reviewsByTrade.get(t.id) || [];
    const mentorFeedbackSummary = tradeReviews
      .map(
        (r) =>
          `[${r.mentorName} (${r.assessment.replace('_', ' ')}, ${r.rating}/5)] ${r.comment}${
            r.recommendations ? ` | Rec: ${r.recommendations}` : ''
          }`
      )
      .join(' || ');

    return [
      t.id,
      ...(includeTraderColumn ? [profileMap.get(t.userId) || t.userId] : []),
      acc?.name || t.accountId,
      acc?.currency || 'USD',
      t.challengeCycleId ? cycleMap.get(t.challengeCycleId) || t.challengeCycleId : '',
      t.openedAt,
      t.closedAt ?? '',
      t.instrument,
      t.direction,
      t.status,
      t.session,
      t.timeframe ?? '',
      t.marketCondition ?? '',
      t.strategy,
      t.setupGrade ?? '',
      t.emotionTag ?? '',
      (t.mistakeTags || []).join('; '),
      t.entryPrice,
      t.stopLoss,
      t.takeProfit ?? '',
      t.exitPrice ?? '',
      t.lotSize,
      t.accountBalanceAtEntry,
      t.plannedRiskPercent,
      t.plannedRiskAmount ?? '',
      t.riskRewardRatio ?? '',
      t.grossPnl ?? '',
      t.commission ?? 0,
      t.swap ?? 0,
      t.netPnl ?? '',
      t.rMultiple ?? '',
      t.planFollowed ? 'Yes' : 'No',
      t.riskViolation ? 'Yes' : 'No',
      t.editCount ?? 0,
      mentorFeedbackSummary,
      t.partialCloseNotes ?? '',
      t.entryJustification ?? '',
      t.exitJustification ?? '',
      t.observations ?? '',
      t.lessonsLearned ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Prepend UTF-8 BOM so Excel and spreadsheet apps preserve currency symbols and formatting
  const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\n')}`;
  const safeFileName = downloadBlob(csvContent, fileName, 'text/csv;charset=utf-8;');
  return { count: sortedTrades.length, fileName: safeFileName };
}

export function exportDailySummariesToCsv(
  summaries: DailyTradingSummary[],
  fileNameOrOptions?: string | ExportDailyCsvOptions
): ExportResult {
  if (!summaries || summaries.length === 0) {
    throw new Error('No daily summary logs available to export.');
  }

  const options: ExportDailyCsvOptions =
    typeof fileNameOrOptions === 'string'
      ? { fileName: fileNameOrOptions }
      : fileNameOrOptions || {};

  const fileName = options.fileName || `daily-trading-summaries-${getLocalStamp()}.csv`;
  const accountMap = new Map<string, TradingAccount>();
  (options.accounts || []).forEach((acc) => accountMap.set(acc.id, acc));

  const sorted = [...summaries].sort((a, b) => b.summaryDate.localeCompare(a.summaryDate));

  const headers = [
    'ID',
    'Summary Date',
    'Account',
    'Pair',
    'Currency',
    'Outcome',
    'Net P/L',
    'Notes',
  ];

  const rows = sorted.map((s) => {
    const acc = s.accountId ? accountMap.get(s.accountId) : undefined;
    const outcome = s.pnl === 0 ? 'Breakeven' : s.pnl > 0 ? 'Profit' : 'Loss';
    return [
      s.id,
      s.summaryDate,
      acc?.name || (s.accountId ? s.accountId : 'Primary'),
      s.pair,
      s.currency,
      outcome,
      s.pnl,
      s.notes,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\n')}`;
  const safeFileName = downloadBlob(csvContent, fileName, 'text/csv;charset=utf-8;');
  return { count: sorted.length, fileName: safeFileName };
}

export function exportTradingJournalPdf(params: ExportJournalPdfParams): ExportResult {
  const {
    trades,
    accounts = [],
    cycles = [],
    reviews = [],
    editLogs = [],
    dailySummaries = [],
    studentProfiles = [],
    studentName,
    reportTitle = 'Trading Journal Report',
    scopeLabel = 'All Accounts',
    filterSummary = 'Complete Trade History',
    currency = 'USD',
    includeNotes = true,
    includeBreakdown = true,
    includeAuditTrail = true,
    fileName,
  } = params;

  if (!trades || trades.length === 0) {
    throw new Error('No trade records available to export.');
  }

  const accountMap = new Map<string, TradingAccount>();
  accounts.forEach((acc) => accountMap.set(acc.id, acc));

  const cycleMap = new Map<string, string>();
  cycles.forEach((cyc) => cycleMap.set(cyc.id, cyc.title));

  const profileMap = new Map<string, string>();
  studentProfiles.forEach((p) => profileMap.set(p.uid, p.fullName));

  const reviewsByTrade = new Map<string, TradeReview[]>();
  reviews.forEach((rev) => {
    const list = reviewsByTrade.get(rev.tradeId) || [];
    list.push(rev);
    reviewsByTrade.set(rev.tradeId, list);
  });

  const logsByTrade = new Map<string, TradeEditLog[]>();
  editLogs.forEach((log) => {
    const list = logsByTrade.get(log.tradeId) || [];
    list.push(log);
    logsByTrade.set(log.tradeId, list);
  });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const left = 36;
  const right = pageWidth - 36;
  const usableWidth = right - left; // 769.89pt

  // Header Banner
  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, pageWidth, 84, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(sanitizePdfText(reportTitle), left, 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfText(
      `Trader: ${studentName}   |   Scope: ${scopeLabel}   |   Generated: ${new Date().toLocaleString()}`
    ),
    left,
    53
  );
  doc.text(sanitizePdfText(`Dataset: ${filterSummary}`).slice(0, 140), left, 69);

  // Executive Summary Metrics
  const closedTrades = trades.filter((t) => t.status === 'closed' && typeof t.netPnl === 'number');
  const openCount = trades.filter((t) => t.status === 'open').length;
  const plannedCount = trades.filter((t) => t.status === 'planned').length;
  const draftCount = trades.filter((t) => t.status === 'draft').length;
  const winsCount = closedTrades.filter((t) => (t.netPnl ?? 0) > 0.005).length;
  const lossesCount = closedTrades.filter((t) => (t.netPnl ?? 0) < -0.005).length;
  const winRate = closedTrades.length > 0 ? round2((winsCount / closedTrades.length) * 100) : 0;

  const pnlByCurrency = new Map<string, number>();
  let grossProfit = 0;
  let grossLoss = 0;
  closedTrades.forEach((t) => {
    const curr = accountMap.get(t.accountId)?.currency || currency;
    const pnl = t.netPnl ?? 0;
    pnlByCurrency.set(curr, (pnlByCurrency.get(curr) || 0) + pnl);
    if (pnl > 0) grossProfit += pnl;
    else if (pnl < 0) grossLoss += Math.abs(pnl);
  });

  const profitFactor =
    pnlByCurrency.size <= 1
      ? grossLoss > 0
        ? round2(grossProfit / grossLoss).toFixed(2)
        : grossProfit > 0
        ? 'Inf'
        : '--'
      : 'Multi-CCY';

  const rTrades = closedTrades.filter((t) => typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple));
  const avgR =
    rTrades.length > 0
      ? round2(rTrades.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / rTrades.length)
      : null;

  const nonDraftTrades = trades.filter((t) => t.status !== 'draft');
  const planFollowedCount = nonDraftTrades.filter((t) => t.planFollowed).length;
  const planAdherence =
    nonDraftTrades.length > 0 ? round2((planFollowedCount / nonDraftTrades.length) * 100) : 100;
  const violationsCount = trades.filter((t) => t.riskViolation).length;

  let y = 100;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(left, y, usableWidth, 48, 4, 4, 'FD');

  const netPnlText =
    closedTrades.length > 0 ? formatMultiCurrencyTotals(pnlByCurrency, currency) : '--';

  const statCols = [
    {
      label: 'Records & Status',
      value: `${trades.length} (${closedTrades.length}C / ${openCount}O / ${plannedCount}P / ${draftCount}D)`,
      x: left + 12,
    },
    {
      label: 'Win Rate & PF',
      value:
        closedTrades.length > 0
          ? `${winRate}% (${winsCount}W-${lossesCount}L) · PF ${profitFactor}`
          : '--',
      x: left + 178,
    },
    {
      label: 'Net Realized P/L',
      value: netPnlText.slice(0, 28),
      x: left + 365,
    },
    {
      label: 'Avg R-Multiple',
      value: avgR !== null ? `${avgR >= 0 ? '+' : ''}${avgR}R` : '--',
      x: left + 528,
    },
    {
      label: 'Discipline',
      value: `${planAdherence}% Plan · ${violationsCount} Breach${violationsCount === 1 ? '' : 'es'}`,
      x: left + 615,
    },
  ];

  statCols.forEach((stat) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(stat.label), stat.x, y + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(stat.value), stat.x, y + 33);
  });

  y += 64;

  // Section 1: Trade Execution Ledger
  const colDefs = [
    { title: 'Date', x: left, w: 62 },
    { title: studentProfiles.length > 0 ? 'Trader / Acct' : 'Account', x: left + 62, w: 72 },
    { title: 'Pair', x: left + 134, w: 54 },
    { title: 'Dir', x: left + 188, w: 30 },
    { title: 'Status', x: left + 218, w: 44 },
    { title: 'Lots', x: left + 262, w: 32 },
    { title: 'Entry', x: left + 294, w: 48 },
    { title: 'SL', x: left + 342, w: 48 },
    { title: 'TP', x: left + 390, w: 48 },
    { title: 'Exit', x: left + 438, w: 48 },
    { title: 'Risk%', x: left + 486, w: 34 },
    { title: 'R-Mult', x: left + 520, w: 40 },
    { title: 'Net P/L', x: left + 560, w: 74 },
    { title: 'Strategy', x: left + 634, w: 135 },
  ];

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(left, topY - 12, usableWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    for (const c of colDefs) {
      doc.text(c.title, c.x + 2, topY);
    }
    return topY + 14;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Trade Execution Ledger', left, y);
  y += 18;
  y = drawTableHeader(y);

  const sortedTrades = [...trades].sort(
    (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
  );

  doc.setFontSize(7.8);
  sortedTrades.forEach((t, idx) => {
    if (y > pageHeight - 46) {
      doc.addPage();
      y = 42;
      y = drawTableHeader(y);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(249, 250, 251);
      doc.rect(left, y - 10, usableWidth, 15, 'F');
    }

    const acc = accountMap.get(t.accountId);
    const tradeCurr = acc?.currency || currency;
    const ownerPrefix =
      studentProfiles.length > 0 ? `${profileMap.get(t.userId) || 'Student'} / ` : '';
    const accLabel = sanitizePdfText(`${ownerPrefix}${acc?.name || t.accountId || 'Account'}`).slice(
      0,
      14
    );

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(formatFirestoreDate(t.openedAt)).slice(0, 12), colDefs[0].x + 2, y);
    doc.text(accLabel, colDefs[1].x + 2, y);

    doc.setFont('helvetica', 'bold');
    const pairText = sanitizePdfText(t.riskViolation ? `${t.instrument} !` : t.instrument).slice(
      0,
      10
    );
    doc.text(pairText, colDefs[2].x + 2, y);

    doc.setFont('helvetica', 'normal');
    if (t.direction === 'BUY') doc.setTextColor(5, 150, 105);
    else doc.setTextColor(220, 38, 38);
    doc.text(t.direction, colDefs[3].x + 2, y);

    doc.setTextColor(51, 65, 85);
    doc.text(t.status, colDefs[4].x + 2, y);
    doc.text(t.lotSize.toFixed(2), colDefs[5].x + 2, y);
    doc.text(formatPriceCell(t.entryPrice, 8), colDefs[6].x + 2, y);
    doc.text(formatPriceCell(t.stopLoss, 8), colDefs[7].x + 2, y);
    doc.text(formatPriceCell(t.takeProfit, 8), colDefs[8].x + 2, y);
    doc.text(formatPriceCell(t.exitPrice, 8), colDefs[9].x + 2, y);
    doc.text(`${t.plannedRiskPercent.toFixed(1)}%`, colDefs[10].x + 2, y);
    doc.text(t.rMultiple !== undefined ? `${t.rMultiple}R` : '--', colDefs[11].x + 2, y);

    if (t.netPnl === undefined) {
      doc.setTextColor(100, 116, 139);
      doc.text('--', colDefs[12].x + 2, y);
    } else {
      if (t.netPnl >= 0) doc.setTextColor(5, 150, 105);
      else doc.setTextColor(220, 38, 38);
      doc.setFont('helvetica', 'bold');
      doc.text(
        sanitizePdfText(formatCurrency(t.netPnl, tradeCurr)).slice(0, 14),
        colDefs[12].x + 2,
        y
      );
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const stratDisplay = [t.strategy, t.setupGrade ? `[${t.setupGrade}]` : null]
      .filter(Boolean)
      .join(' ');
    doc.text(sanitizePdfText(stratDisplay).slice(0, 26), colDefs[13].x + 2, y);

    y += 15;
  });

  // Section 2: Performance Breakdown by Instrument & Strategy
  if (includeBreakdown && closedTrades.length > 0) {
    type BucketStats = {
      name: string;
      count: number;
      wins: number;
      rSum: number;
      rCount: number;
      pnlByCurr: Map<string, number>;
    };

    const buildBuckets = (keyFn: (t: TradeRecord) => string): BucketStats[] => {
      const map = new Map<string, BucketStats>();
      closedTrades.forEach((t) => {
        const key = keyFn(t) || 'Unspecified';
        const entry = map.get(key) || {
          name: key,
          count: 0,
          wins: 0,
          rSum: 0,
          rCount: 0,
          pnlByCurr: new Map<string, number>(),
        };
        entry.count += 1;
        if ((t.netPnl ?? 0) > 0.005) entry.wins += 1;
        if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
          entry.rSum += t.rMultiple;
          entry.rCount += 1;
        }
        const curr = accountMap.get(t.accountId)?.currency || currency;
        entry.pnlByCurr.set(curr, (entry.pnlByCurr.get(curr) || 0) + (t.netPnl ?? 0));
        map.set(key, entry);
      });
      return Array.from(map.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);
    };

    const instrumentBuckets = buildBuckets((t) => t.instrument);
    const strategyBuckets = buildBuckets((t) => t.strategy);

    if (y > pageHeight - 170) {
      doc.addPage();
      y = 44;
    } else {
      y += 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Instrument & Strategy Breakdown (Closed Trades)', left, y);
    y += 16;

    const halfW = (usableWidth - 20) / 2;
    const drawMiniTable = (
      title: string,
      buckets: BucketStats[],
      startX: number,
      startY: number
    ): number => {
      let curY = startY;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(title, startX, curY);
      curY += 12;

      doc.setFillColor(241, 245, 249);
      doc.rect(startX, curY - 10, halfW, 15, 'F');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Label', startX + 4, curY);
      doc.text('Trades', startX + 145, curY);
      doc.text('Win %', startX + 190, curY);
      doc.text('Avg R', startX + 235, curY);
      doc.text('Net P/L', startX + 280, curY);
      curY += 14;

      buckets.forEach((b, idx) => {
        if (idx % 2 === 1) {
          doc.setFillColor(249, 250, 251);
          doc.rect(startX, curY - 9, halfW, 13, 'F');
        }
        const wr = b.count > 0 ? round2((b.wins / b.count) * 100) : 0;
        const avg = b.rCount > 0 ? `${round2(b.rSum / b.rCount)}R` : '--';
        const pnlStr = formatMultiCurrencyTotals(b.pnlByCurr, currency).slice(0, 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(15, 23, 42);
        doc.text(sanitizePdfText(b.name).slice(0, 24), startX + 4, curY);
        doc.text(String(b.count), startX + 145, curY);
        doc.text(`${wr}%`, startX + 190, curY);
        doc.text(avg, startX + 235, curY);
        doc.setFont('helvetica', 'bold');
        doc.text(pnlStr, startX + 280, curY);
        curY += 13;
      });
      return curY;
    };

    const leftEnd = drawMiniTable('By Instrument', instrumentBuckets, left, y);
    const rightEnd = drawMiniTable('By Strategy', strategyBuckets, left + halfW + 20, y);
    y = Math.max(leftEnd, rightEnd) + 8;
  }

  // Section 3: Detailed Trade Notes, Psychology, Mentor Critiques & Audit Trail
  if (includeNotes) {
    const detailedTrades = sortedTrades.filter((t) => {
      const hasNotes =
        t.entryJustification?.trim() ||
        t.exitJustification?.trim() ||
        t.observations?.trim() ||
        t.lessonsLearned?.trim() ||
        t.partialCloseNotes?.trim() ||
        (t.mistakeTags && t.mistakeTags.length > 0);
      const hasReviews = (reviewsByTrade.get(t.id)?.length ?? 0) > 0;
      const hasLogs = includeAuditTrail && (logsByTrade.get(t.id)?.length ?? 0) > 0;
      return Boolean(hasNotes || hasReviews || hasLogs);
    });

    if (detailedTrades.length > 0) {
      if (y > pageHeight - 130) {
        doc.addPage();
        y = 44;
      } else {
        y += 14;
      }

      const sectionNum = includeBreakdown && closedTrades.length > 0 ? 3 : 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`${sectionNum}. Detailed Trade Notes, Psychology & Mentor Critiques`, left, y);
      y += 18;

      for (const t of detailedTrades) {
        const acc = accountMap.get(t.accountId);
        const tradeCurr = acc?.currency || currency;
        const noteEntries: Array<[string, string]> = [];

        const metaTags = [
          `Session: ${t.session}`,
          t.timeframe ? `TF: ${t.timeframe}` : null,
          t.setupGrade ? `Grade: ${t.setupGrade}` : null,
          t.emotionTag ? `Emotion: ${t.emotionTag}` : null,
          t.marketCondition ? `Market: ${t.marketCondition}` : null,
          t.challengeCycleId ? `Cycle: ${cycleMap.get(t.challengeCycleId) || t.challengeCycleId}` : null,
          `Plan Followed: ${t.planFollowed ? 'Yes' : 'No'}`,
          t.riskViolation ? 'RISK VIOLATION' : null,
        ].filter(Boolean);
        noteEntries.push(['Context', metaTags.join(' | ')]);

        if (t.grossPnl !== undefined || t.commission || t.swap) {
          noteEntries.push([
            'Financials',
            `Gross: ${t.grossPnl !== undefined ? formatCurrency(t.grossPnl, tradeCurr) : '--'} | Comm: ${formatCurrency(
              t.commission ?? 0,
              tradeCurr
            )} | Swap: ${formatCurrency(t.swap ?? 0, tradeCurr)} | Net: ${
              t.netPnl !== undefined ? formatCurrency(t.netPnl, tradeCurr) : '--'
            }`,
          ]);
        }

        if (t.entryJustification?.trim()) noteEntries.push(['Entry Note', t.entryJustification.trim()]);
        if (t.exitJustification?.trim()) noteEntries.push(['Exit Note', t.exitJustification.trim()]);
        if (t.partialCloseNotes?.trim()) noteEntries.push(['Scaling', t.partialCloseNotes.trim()]);
        if (t.observations?.trim()) noteEntries.push(['Observations', t.observations.trim()]);
        if (t.lessonsLearned?.trim()) noteEntries.push(['Lessons', t.lessonsLearned.trim()]);
        if (t.mistakeTags?.length) noteEntries.push(['Mistakes', t.mistakeTags.join(', ')]);

        const tradeRevs = reviewsByTrade.get(t.id) || [];
        tradeRevs.forEach((rev) => {
          noteEntries.push([
            `Mentor Critique (${rev.mentorName} · ${rev.rating}/5)`,
            `${rev.assessment.replace('_', ' ').toUpperCase()}: ${rev.comment}${
              rev.recommendations ? ` | Next: ${rev.recommendations}` : ''
            }`,
          ]);
        });

        if (includeAuditTrail) {
          const tradeLogs = logsByTrade.get(t.id) || [];
          if (tradeLogs.length > 0) {
            const logText = tradeLogs
              .map((l) => `${formatFirestoreDate(l.createdAt)}: ${l.summary}`)
              .join(' ; ');
            noteEntries.push([`Audit Trail (${tradeLogs.length})`, logText]);
          }
        }

        if (y > pageHeight - 85) {
          doc.addPage();
          y = 44;
        }

        doc.setDrawColor(226, 232, 240);
        doc.line(left, y - 6, right, y - 6);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        const ownerLabel =
          studentProfiles.length > 0 ? `${profileMap.get(t.userId) || 'Student'} · ` : '';
        const pnlText =
          t.netPnl !== undefined ? ` · Net ${formatCurrency(t.netPnl, tradeCurr)}` : '';
        doc.text(
          sanitizePdfText(
            `${ownerLabel}${formatFirestoreDate(t.openedAt)} · ${t.instrument} ${t.direction} (${t.status}) · ${t.strategy}${pnlText}`
          ),
          left,
          y + 6
        );
        y += 18;

        doc.setFontSize(8.2);
        for (const [label, body] of noteEntries) {
          const lineText = sanitizePdfText(`${label}: ${body}`);
          const wrapped = doc.splitTextToSize(lineText, usableWidth - 12);
          if (y + wrapped.length * 10.5 > pageHeight - 40) {
            doc.addPage();
            y = 44;
          }
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(51, 65, 85);
          doc.text(wrapped, left + 6, y);
          y += wrapped.length * 10.5 + 3;
        }
        y += 6;
      }
    }
  }

  // Optional Section 4: Daily Trading Summary Logs
  if (dailySummaries.length > 0) {
    if (y > pageHeight - 130) {
      doc.addPage();
      y = 44;
    } else {
      y += 14;
    }

    const baseSectionNum =
      1 +
      (includeBreakdown && closedTrades.length > 0 ? 1 : 0) +
      (includeNotes ? 1 : 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${baseSectionNum}. Daily Trading Summary Logs (${dailySummaries.length})`, left, y);
    y += 18;

    const drawSummaryHeader = (topY: number) => {
      doc.setFillColor(241, 245, 249);
      doc.rect(left, topY - 12, usableWidth, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text('Date', left + 4, topY);
      doc.text('Pair', left + 82, topY);
      doc.text('Outcome', left + 150, topY);
      doc.text('Net P/L', left + 218, topY);
      doc.text('Session Notes', left + 305, topY);
      return topY + 14;
    };

    y = drawSummaryHeader(y);
    const sortedSummaries = [...dailySummaries].sort((a, b) =>
      b.summaryDate.localeCompare(a.summaryDate)
    );

    for (const s of sortedSummaries) {
      const wrappedNotes = doc.splitTextToSize(sanitizePdfText(s.notes), usableWidth - 310);
      const rowHeight = Math.max(15, wrappedNotes.length * 10.5 + 4);
      if (y + rowHeight > pageHeight - 40) {
        doc.addPage();
        y = 44;
        y = drawSummaryHeader(y);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(s.summaryDate), left + 4, y);
      doc.setFont('helvetica', 'bold');
      doc.text(sanitizePdfText(s.pair).slice(0, 12), left + 82, y);

      doc.setFont('helvetica', 'normal');
      if (s.pnl > 0) doc.setTextColor(5, 150, 105);
      else if (s.pnl < 0) doc.setTextColor(220, 38, 38);
      else doc.setTextColor(100, 116, 139);
      doc.text(s.pnl === 0 ? 'Breakeven' : s.pnl > 0 ? 'Profit' : 'Loss', left + 150, y);

      doc.setFont('helvetica', 'bold');
      doc.text(sanitizePdfText(formatCurrency(s.pnl, s.currency)).slice(0, 16), left + 218, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(wrappedNotes, left + 305, y);

      doc.setDrawColor(241, 245, 249);
      doc.line(left, y + rowHeight - 11, right, y + rowHeight - 11);
      y += rowHeight;
    }
  }

  // Stamp footer & page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(left, pageHeight - 28, right, pageHeight - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(`Forex Mentorship · ${reportTitle}`), left, pageHeight - 15);
    doc.text(`Page ${i} of ${totalPages}`, right - 54, pageHeight - 15);
  }

  const targetName =
    (fileName || `trading-journal-report-${getLocalStamp()}.pdf`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120) || 'trading-journal-report.pdf';
  doc.save(targetName);
  return { count: trades.length, fileName: targetName };
}

export function exportDailySummariesPdf(params: ExportDailyPdfParams): ExportResult {
  const {
    summaries,
    accounts = [],
    studentName,
    scopeLabel = 'All Daily Entries',
    filterSummary = 'Daily Trading Summary Logs',
    fileName,
  } = params;

  if (!summaries || summaries.length === 0) {
    throw new Error('No daily summary logs available to export.');
  }

  const accountMap = new Map<string, TradingAccount>();
  accounts.forEach((acc) => accountMap.set(acc.id, acc));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const left = 40;
  const right = pageWidth - 40;
  const usableWidth = right - left;

  // Header
  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, pageWidth, 86, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Daily Trading Summary Report', left, 35);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfText(`Trader: ${studentName}   |   Scope: ${scopeLabel}`),
    left,
    54
  );
  doc.text(
    sanitizePdfText(`Dataset: ${filterSummary}   |   Generated: ${new Date().toLocaleDateString()}`),
    left,
    69
  );

  // Totals by currency
  const netByCurr = new Map<string, number>();
  let wins = 0;
  let losses = 0;
  summaries.forEach((s) => {
    netByCurr.set(s.currency, (netByCurr.get(s.currency) || 0) + s.pnl);
    if (s.pnl > 0) wins += 1;
    else if (s.pnl < 0) losses += 1;
  });

  let y = 104;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(left, y, usableWidth, 44, 4, 4, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Entries Logged', left + 14, y + 16);
  doc.text('Profit / Loss Days', left + 165, y + 16);
  doc.text('Cumulative Net P/L', left + 335, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${summaries.length}`, left + 14, y + 32);
  doc.text(`${wins} Profit · ${losses} Loss`, left + 165, y + 32);
  doc.text(formatMultiCurrencyTotals(netByCurr, 'USD').slice(0, 32), left + 335, y + 32);

  y += 64;

  const drawHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(left, topY - 12, usableWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Date', left + 4, topY);
    doc.text('Pair', left + 74, topY);
    doc.text('Account', left + 132, topY);
    doc.text('Net P/L', left + 215, topY);
    doc.text('Trade Notes', left + 295, topY);
    return topY + 15;
  };

  y = drawHeader(y);
  const sorted = [...summaries].sort((a, b) => b.summaryDate.localeCompare(a.summaryDate));

  for (const s of sorted) {
    const accName = s.accountId ? accountMap.get(s.accountId)?.name || 'Account' : 'Primary';
    const wrapped = doc.splitTextToSize(sanitizePdfText(s.notes), usableWidth - 300);
    const rowHeight = Math.max(16, wrapped.length * 11 + 5);

    if (y + rowHeight > pageHeight - 44) {
      doc.addPage();
      y = 44;
      y = drawHeader(y);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(s.summaryDate), left + 4, y);
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(s.pair).slice(0, 10), left + 74, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfText(accName).slice(0, 14), left + 132, y);

    if (s.pnl > 0) doc.setTextColor(5, 150, 105);
    else if (s.pnl < 0) doc.setTextColor(220, 38, 38);
    else doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(formatCurrency(s.pnl, s.currency)).slice(0, 15), left + 215, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(wrapped, left + 295, y);

    doc.setDrawColor(241, 245, 249);
    doc.line(left, y + rowHeight - 11, right, y + rowHeight - 11);
    y += rowHeight;
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(left, pageHeight - 30, right, pageHeight - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Forex Mentorship · Daily Trading Summary Logs', left, pageHeight - 16);
    doc.text(`Page ${i} of ${totalPages}`, right - 54, pageHeight - 16);
  }

  const targetName =
    (fileName || `daily-trading-summaries-${getLocalStamp()}.pdf`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120) || 'daily-trading-summaries.pdf';
  doc.save(targetName);
  return { count: summaries.length, fileName: targetName };
}

export function exportPerformanceReportPdf(params: {
  studentName: string;
  periodLabel: string;
  metrics: PortfolioMetrics;
  currency?: string;
  review?: Partial<MentorReview>;
  trades?: TradeRecord[];
}): ExportResult {
  const { studentName, periodLabel, metrics, currency = 'USD', review, trades } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  let y = 48;
  const left = 44;
  const right = 550;

  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, 595, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Forex Mentorship -- Performance Report', left, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfText(
      `Student: ${studentName}   |   Period: ${periodLabel}   |   Generated: ${new Date().toLocaleDateString()}`
    ),
    left,
    66
  );

  y = 122;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Performance & Risk Summary', left, y);
  y += 18;

  const summaryRows: Array<[string, string, string, string]> = [
    [
      'Net Profit / Loss',
      sanitizePdfText(formatCurrency(metrics.netPnl, currency)),
      'Account Growth',
      `${metrics.accountGrowthPercent >= 0 ? '+' : ''}${metrics.accountGrowthPercent}%`,
    ],
    [
      'Total Closed Trades',
      `${metrics.closedTradesCount} (${metrics.winningTrades}W / ${metrics.losingTrades}L)`,
      'Win Rate',
      `${metrics.winRate}%`,
    ],
    [
      'Profit Factor',
      metrics.profitFactor !== null ? String(metrics.profitFactor) : 'N/A',
      'Expectancy / Trade',
      sanitizePdfText(formatCurrency(metrics.expectancy, currency)),
    ],
    [
      'Average R-Multiple',
      metrics.avgRMultiple !== null ? `${metrics.avgRMultiple}R` : 'N/A',
      'Max / Current Drawdown',
      `${metrics.maxDrawdownPercent}% / ${metrics.currentDrawdownPercent}%`,
    ],
    [
      'Risk Compliance',
      `${metrics.riskComplianceRate}%`,
      'Avg Risk / Trade',
      `${metrics.avgRiskPercent}%`,
    ],
    [
      'Last 30d vs Prior 30d',
      sanitizePdfText(
        `${formatCurrency(metrics.periodComparison.current30d.netPnl, currency)} vs ${formatCurrency(
          metrics.periodComparison.prior30d.netPnl,
          currency
        )}`
      ),
      'Best / Weakest Pair',
      sanitizePdfText(`${metrics.bestInstrument || 'N/A'} / ${metrics.weakestInstrument || 'N/A'}`),
    ],
  ];

  doc.setFontSize(9.5);
  for (const [k1, v1, k2, v2] of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(k1, left, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(v1, left + 115, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(k2, left + 260, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(v2, left + 380, y);
    y += 18;
  }

  y += 10;
  doc.setDrawColor(226, 232, 240);
  doc.line(left, y, right, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Evaluation Pillars (Weighted Methodology)', left, y);
  y += 18;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Risk Management (30%): ${metrics.scores.riskManagement}/100   |   Discipline (25%): ${metrics.scores.discipline}/100   |   Consistency (20%): ${metrics.scores.consistency}/100`,
    left,
    y
  );
  y += 16;
  doc.text(
    `Profitability (15%): ${metrics.scores.profitability}/100   |   Journal Completion (10%): ${metrics.scores.journalCompletion}/100   |   Overall Score: ${metrics.scores.overall}/100`,
    left,
    y
  );
  y += 22;

  if (review) {
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y, right, y);
    y += 22;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('3. Mentor Evaluation & Recommendations', left, y);
    y += 18;

    const blocks: Array<[string, string | undefined]> = [
      ['Common Mistakes Identified', review.commonMistakes],
      ['Psychology Observations', review.psychologyObservations],
      ['Areas Requiring Improvement', review.improvementsRequired],
      ['Mentor Recommendations', review.mentorRecommendations],
    ];

    doc.setFontSize(9.5);
    for (const [heading, text] of blocks) {
      if (!text) continue;
      if (y > 740) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text(heading, left, y);
      y += 14;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      const wrapped = doc.splitTextToSize(sanitizePdfText(text), right - left);
      doc.text(wrapped, left, y);
      y += wrapped.length * 13 + 10;
    }
  }

  if (trades && trades.length > 0) {
    if (y > 680) {
      doc.addPage();
      y = 48;
    } else {
      y += 8;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('4. Closed Trades Ledger', left, y);
    y += 18;

    const drawClosedHeader = (topY: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Date', left, topY);
      doc.text('Pair', left + 85, topY);
      doc.text('Dir', left + 150, topY);
      doc.text('Lots', left + 195, topY);
      doc.text('Risk %', left + 240, topY);
      doc.text('R-Mult', left + 295, topY);
      doc.text('Net P/L', left + 355, topY);
      doc.text('Strategy', left + 430, topY);
      return topY + 14;
    };

    y = drawClosedHeader(y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    for (const t of trades) {
      if (y > 760) {
        doc.addPage();
        y = 48;
        y = drawClosedHeader(y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
      }
      doc.text(sanitizePdfText(formatFirestoreDate(t.closedAt || t.openedAt)), left, y);
      doc.text(sanitizePdfText(t.instrument), left + 85, y);
      doc.text(t.direction, left + 150, y);
      doc.text(t.lotSize.toFixed(2), left + 195, y);
      doc.text(`${t.plannedRiskPercent}%`, left + 240, y);
      doc.text(t.rMultiple !== undefined ? `${t.rMultiple}R` : '--', left + 295, y);
      doc.text(sanitizePdfText(formatPlainCurrency(t.netPnl, currency)), left + 355, y);
      doc.text(sanitizePdfText(t.strategy).slice(0, 20), left + 430, y);
      y += 14;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i} of ${totalPages}`, right - 46, 820);
  }

  const safeSlug = `${studentName}-${periodLabel}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const targetName = `forex-mentorship-report-${safeSlug}.pdf`;
  doc.save(targetName);
  return { count: trades?.length ?? 0, fileName: targetName };
}

function downloadBlob(content: string, fileName: string, mimeType: string): string {
  const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'export.csv';
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer ObjectURL revocation so Safari and mobile browsers finish reading the Blob safely
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return safeFileName;
}
