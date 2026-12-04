import { jsPDF } from 'jspdf';
import type { MentorReview, TradeRecord, TradingAccount } from '../types/domain';
import { formatCurrency, formatPlainCurrency, round2, type PortfolioMetrics } from './forexCalculations';
import { formatFirestoreDate } from './firestore-helpers';

export interface ExportCsvOptions {
  fileName?: string;
  accounts?: TradingAccount[];
}

export interface ExportJournalPdfParams {
  trades: TradeRecord[];
  accounts?: TradingAccount[];
  studentName: string;
  scopeLabel?: string;
  filterSummary?: string;
  currency?: string;
  includeNotes?: boolean;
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

  const fileName = options.fileName || `trading-journal-backup-${getLocalStamp()}.csv`;
  const accountMap = new Map<string, TradingAccount>();
  (options.accounts || []).forEach((acc) => accountMap.set(acc.id, acc));

  const headers = [
    'ID',
    'Account',
    'Currency',
    'Opened At',
    'Closed At',
    'Instrument',
    'Direction',
    'Status',
    'Session',
    'Timeframe',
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
    'Partial Close Notes',
    'Entry Justification',
    'Exit Justification',
    'Observations',
    'Lessons Learned',
  ];

  const escapeCsv = (val: unknown) => {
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
  };

  const rows = trades.map((t) => {
    const acc = accountMap.get(t.accountId);
    return [
      t.id,
      acc?.name || t.accountId,
      acc?.currency || 'USD',
      t.openedAt,
      t.closedAt ?? '',
      t.instrument,
      t.direction,
      t.status,
      t.session,
      t.timeframe ?? '',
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
      t.partialCloseNotes ?? '',
      t.entryJustification ?? '',
      t.exitJustification ?? '',
      t.observations ?? '',
      t.lessonsLearned ?? '',
    ]
      .map(escapeCsv)
      .join(',');
  });

  // Prepend UTF-8 BOM so Excel and spreadsheet apps preserve currency symbols and formatting
  const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
  const safeFileName = downloadBlob(csvContent, fileName, 'text/csv;charset=utf-8;');
  return { count: trades.length, fileName: safeFileName };
}

export function exportTradingJournalPdf(params: ExportJournalPdfParams): ExportResult {
  const {
    trades,
    accounts = [],
    studentName,
    scopeLabel = 'All Accounts',
    filterSummary = 'Complete Trade History',
    currency = 'USD',
    includeNotes = true,
    fileName,
  } = params;

  if (!trades || trades.length === 0) {
    throw new Error('No trade records available to export.');
  }

  const accountMap = new Map<string, TradingAccount>();
  accounts.forEach((acc) => accountMap.set(acc.id, acc));

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const left = 36;
  const right = pageWidth - 36;
  const usableWidth = right - left;

  // Header Banner
  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, pageWidth, 82, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Trading Journal — Offline Backup', left, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Trader: ${studentName}   |   Scope: ${scopeLabel}   |   Generated: ${new Date().toLocaleString()}`,
    left,
    54
  );
  doc.text(`Dataset: ${filterSummary}`, left, 69);

  // Summary Metrics Strip
  const closedTrades = trades.filter((t) => t.status === 'closed' && typeof t.netPnl === 'number');
  const openCount = trades.filter((t) => t.status === 'open').length;
  const plannedCount = trades.filter((t) => t.status === 'planned').length;
  const draftCount = trades.filter((t) => t.status === 'draft').length;
  const winsCount = closedTrades.filter((t) => (t.netPnl ?? 0) > 0.005).length;
  const winRate = closedTrades.length > 0 ? round2((winsCount / closedTrades.length) * 100) : 0;
  const totalNetPnl = round2(closedTrades.reduce((s, t) => s + (t.netPnl ?? 0), 0));
  const rTrades = closedTrades.filter((t) => typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple));
  const avgR =
    rTrades.length > 0
      ? round2(rTrades.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / rTrades.length)
      : null;

  let y = 104;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(left, y, usableWidth, 42, 4, 4, 'FD');

  const statCols = [
    { label: 'Total Records', value: `${trades.length}` },
    {
      label: 'Breakdown',
      value: `${closedTrades.length} Closed · ${openCount} Open · ${plannedCount} Plan · ${draftCount} Draft`,
    },
    {
      label: 'Closed Win Rate',
      value: closedTrades.length > 0 ? `${winRate}% (${winsCount}/${closedTrades.length})` : '—',
    },
    {
      label: 'Net Realized P/L',
      value: closedTrades.length > 0 ? formatCurrency(totalNetPnl, currency) : '—',
    },
    {
      label: 'Avg R-Multiple',
      value: avgR !== null ? `${avgR >= 0 ? '+' : ''}${avgR}R` : '—',
    },
  ];

  const colPositions = [left + 12, left + 115, left + 355, left + 515, left + 655];
  statCols.forEach((stat, idx) => {
    const x = colPositions[idx];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(stat.label, x, y + 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(stat.value, x, y + 30);
  });

  y += 60;

  // Ledger Table Header Helper
  const colDefs = [
    { title: 'Date', x: left, w: 68 },
    { title: 'Account', x: left + 70, w: 72 },
    { title: 'Pair', x: left + 144, w: 50 },
    { title: 'Dir', x: left + 196, w: 32 },
    { title: 'Status', x: left + 230, w: 46 },
    { title: 'Lots', x: left + 278, w: 34 },
    { title: 'Entry', x: left + 314, w: 54 },
    { title: 'SL / TP', x: left + 370, w: 82 },
    { title: 'Exit', x: left + 454, w: 54 },
    { title: 'Risk', x: left + 510, w: 36 },
    { title: 'R-Mult', x: left + 548, w: 42 },
    { title: 'Net P/L', x: left + 592, w: 72 },
    { title: 'Strategy', x: left + 666, w: 104 },
  ];

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(left, topY - 12, usableWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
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

  doc.setFontSize(8);
  sortedTrades.forEach((t, idx) => {
    if (y > pageHeight - 48) {
      doc.addPage();
      y = 44;
      y = drawTableHeader(y);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(249, 250, 251);
      doc.rect(left, y - 10, usableWidth, 15, 'F');
    }

    const acc = accountMap.get(t.accountId);
    const tradeCurr = acc?.currency || currency;
    const accLabel = (acc?.name || t.accountId || 'Account').slice(0, 13);
    const slTp = `${t.stopLoss} / ${t.takeProfit ?? '—'}`.slice(0, 17);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(formatFirestoreDate(t.openedAt).slice(0, 12), colDefs[0].x + 2, y);
    doc.text(accLabel, colDefs[1].x + 2, y);

    doc.setFont('helvetica', 'bold');
    doc.text(t.instrument.slice(0, 9), colDefs[2].x + 2, y);

    doc.setFont('helvetica', 'normal');
    if (t.direction === 'BUY') doc.setTextColor(5, 150, 105);
    else doc.setTextColor(220, 38, 38);
    doc.text(t.direction, colDefs[3].x + 2, y);

    doc.setTextColor(51, 65, 85);
    doc.text(t.status, colDefs[4].x + 2, y);
    doc.text(t.lotSize.toFixed(2), colDefs[5].x + 2, y);
    doc.text(String(t.entryPrice).slice(0, 9), colDefs[6].x + 2, y);
    doc.text(slTp, colDefs[7].x + 2, y);
    doc.text(t.exitPrice !== undefined ? String(t.exitPrice).slice(0, 9) : '—', colDefs[8].x + 2, y);
    doc.text(`${t.plannedRiskPercent.toFixed(1)}%`, colDefs[9].x + 2, y);
    doc.text(t.rMultiple !== undefined ? `${t.rMultiple}R` : '—', colDefs[10].x + 2, y);

    if (t.netPnl === undefined) {
      doc.setTextColor(100, 116, 139);
      doc.text('—', colDefs[11].x + 2, y);
    } else {
      if (t.netPnl >= 0) doc.setTextColor(5, 150, 105);
      else doc.setTextColor(220, 38, 38);
      doc.setFont('helvetica', 'bold');
      doc.text(formatCurrency(t.netPnl, tradeCurr).slice(0, 14), colDefs[11].x + 2, y);
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text((t.strategy || '').slice(0, 20), colDefs[12].x + 2, y);

    y += 15;
  });

  // Optional Section 2: Qualitative Notes, Justifications & Lessons Learned
  if (includeNotes) {
    const notedTrades = sortedTrades.filter(
      (t) =>
        t.entryJustification?.trim() ||
        t.exitJustification?.trim() ||
        t.observations?.trim() ||
        t.lessonsLearned?.trim() ||
        t.partialCloseNotes?.trim() ||
        (t.mistakeTags && t.mistakeTags.length > 0)
    );

    if (notedTrades.length > 0) {
      if (y > pageHeight - 130) {
        doc.addPage();
        y = 44;
      } else {
        y += 16;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('2. Trade Notes, Justifications & Lessons Learned', left, y);
      y += 18;

      for (const t of notedTrades) {
        const acc = accountMap.get(t.accountId);
        const tradeCurr = acc?.currency || currency;
        const noteEntries: Array<[string, string]> = [];
        if (t.entryJustification?.trim()) noteEntries.push(['Entry', t.entryJustification.trim()]);
        if (t.exitJustification?.trim()) noteEntries.push(['Exit', t.exitJustification.trim()]);
        if (t.partialCloseNotes?.trim()) noteEntries.push(['Scaling', t.partialCloseNotes.trim()]);
        if (t.observations?.trim()) noteEntries.push(['Observations', t.observations.trim()]);
        if (t.lessonsLearned?.trim()) noteEntries.push(['Lessons', t.lessonsLearned.trim()]);
        if (t.mistakeTags?.length) noteEntries.push(['Mistakes', t.mistakeTags.join(', ')]);

        // Estimate height before printing block header
        if (y > pageHeight - 85) {
          doc.addPage();
          y = 44;
        }

        doc.setDrawColor(226, 232, 240);
        doc.line(left, y - 6, right, y - 6);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        const pnlText =
          t.netPnl !== undefined ? ` · Net ${formatCurrency(t.netPnl, tradeCurr)}` : '';
        doc.text(
          `${formatFirestoreDate(t.openedAt)} · ${t.instrument} ${t.direction} (${t.status}) · ${t.strategy}${pnlText}`,
          left,
          y + 6
        );
        y += 18;

        doc.setFontSize(8.5);
        for (const [label, body] of noteEntries) {
          const wrapped = doc.splitTextToSize(`${label}: ${body}`, usableWidth - 12);
          if (y + wrapped.length * 11 > pageHeight - 40) {
            doc.addPage();
            y = 44;
          }
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(51, 65, 85);
          doc.text(wrapped, left + 6, y);
          y += wrapped.length * 11 + 3;
        }
        y += 6;
      }
    }
  }

  // Stamp page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(left, pageHeight - 28, right, pageHeight - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Forex Mentorship · Offline Trading Journal Backup', left, pageHeight - 15);
    doc.text(`Page ${i} of ${totalPages}`, right - 54, pageHeight - 15);
  }

  const targetName =
    (fileName || `trading-journal-backup-${getLocalStamp()}.pdf`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120) || 'trading-journal-backup.pdf';
  doc.save(targetName);
  return { count: trades.length, fileName: targetName };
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
  doc.text('Forex Mentorship — Performance Report', left, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(`Student: ${studentName}   |   Period: ${periodLabel}   |   Generated: ${new Date().toLocaleDateString()}`, left, 66);

  y = 122;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Performance & Risk Summary', left, y);
  y += 18;

  const summaryRows: Array<[string, string, string, string]> = [
    [
      'Net Profit / Loss',
      formatCurrency(metrics.netPnl, currency),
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
      formatCurrency(metrics.expectancy, currency),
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
      `${formatCurrency(metrics.periodComparison.current30d.netPnl, currency)} vs ${formatCurrency(metrics.periodComparison.prior30d.netPnl, currency)}`,
      'Best / Weakest Pair',
      `${metrics.bestInstrument || 'N/A'} / ${metrics.weakestInstrument || 'N/A'}`,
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
      const wrapped = doc.splitTextToSize(text, right - left);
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
      doc.text(formatFirestoreDate(t.closedAt || t.openedAt), left, y);
      doc.text(t.instrument, left + 85, y);
      doc.text(t.direction, left + 150, y);
      doc.text(t.lotSize.toFixed(2), left + 195, y);
      doc.text(`${t.plannedRiskPercent}%`, left + 240, y);
      doc.text(t.rMultiple !== undefined ? `${t.rMultiple}R` : '—', left + 295, y);
      doc.text(formatPlainCurrency(t.netPnl, currency), left + 355, y);
      doc.text(t.strategy.slice(0, 20), left + 430, y);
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
