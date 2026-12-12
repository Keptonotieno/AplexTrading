import { INSTRUMENT_SPECS, round2 } from './forexCalculations';
import type { TradeDirection, TradeSession } from '../types/domain';

export type CsvColumnKey =
  | 'instrument'
  | 'direction'
  | 'lotSize'
  | 'openedAt'
  | 'closedAt'
  | 'entryPrice'
  | 'stopLoss'
  | 'takeProfit'
  | 'exitPrice'
  | 'commission'
  | 'swap'
  | 'profit'
  | 'notes';

export type CsvColumnMapping = Partial<Record<CsvColumnKey, number>>;

export interface ParsedCsvGrid {
  headers: string[];
  rows: string[][];
  delimiter: string;
  detectedPlatform: string;
  mapping: CsvColumnMapping;
}

export interface ParsedBrokerTradeRow {
  rowIndex: number;
  instrument: string;
  direction: TradeDirection;
  lotSize: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit?: number;
  exitPrice?: number;
  openedAt: string;
  closedAt?: string;
  commission: number;
  swap: number;
  grossPnl?: number;
  session: TradeSession;
  notes?: string;
  isDuplicate: boolean;
  valid: boolean;
  reason?: string;
}

const HEADER_ALIASES: Record<CsvColumnKey, string[]> = {
  instrument: ['symbol', 'instrument', 'pair', 'asset', 'ticker', 'item', 'contract', 'market'],
  direction: ['type', 'side', 'direction', 'action', 'cmd', 'buy/sell', 'position'],
  lotSize: ['volume', 'lots', 'lot', 'size', 'qty', 'quantity', 'units', 'amount'],
  openedAt: ['open time', 'opened at', 'open date', 'entry time', 'time', 'date', 'created'],
  closedAt: ['close time', 'closed at', 'close date', 'exit time'],
  entryPrice: ['open price', 'entry price', 'entry', 'price', 'open'],
  stopLoss: ['s / l', 's/l', 'sl', 'stop loss', 'stoploss', 'stop'],
  takeProfit: ['t / p', 't/p', 'tp', 'take profit', 'takeprofit', 'target'],
  exitPrice: ['close price', 'exit price', 'exit', 'close'],
  commission: ['commission', 'comm', 'fee', 'fees'],
  swap: ['swap', 'swaps', 'rollover', 'financing'],
  profit: ['profit', 'net profit', 'pnl', 'p/l', 'net pnl', 'gross pnl', 'realized p&l', 'result'],
  notes: ['comment', 'notes', 'memo', 'strategy', 'tag', 'remarks'],
};

function detectDelimiter(sample: string): string {
  const firstLines = sample.split(/\r?\n/).slice(0, 5).join('\n');
  const counts: Array<[string, number]> = [
    [',', (firstLines.match(/,/g) || []).length],
    [';', (firstLines.match(/;/g) || []).length],
    ['\t', (firstLines.match(/\t/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

function parseCsvLines(text: string, delimiter: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function parseBrokerCsvText(text: string): ParsedCsvGrid {
  const delimiter = detectDelimiter(text);
  const matrix = parseCsvLines(text, delimiter);
  if (matrix.length < 2) {
    throw new Error('CSV file must include a header row and at least one trade row.');
  }

  // Find likely header row within first 6 rows (some MT5 statements have a title line first)
  let headerRowIdx = 0;
  let bestScore = -1;
  for (let r = 0; r < Math.min(6, matrix.length - 1); r++) {
    const normalized = matrix[r].map((h) => h.toLowerCase().trim());
    let score = 0;
    Object.values(HEADER_ALIASES).forEach((aliases) => {
      if (normalized.some((col) => aliases.some((a) => col === a || col.includes(a)))) {
        score += 1;
      }
    });
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
    }
  }

  const headers = matrix[headerRowIdx];
  const rows = matrix.slice(headerRowIdx + 1).filter((r) => r.length >= 3);
  if (rows.length === 0) {
    throw new Error('No trade data rows found below the CSV header.');
  }

  const lowerHeaders = headers.map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());
  const mapping: CsvColumnMapping = {};

  (Object.keys(HEADER_ALIASES) as CsvColumnKey[]).forEach((key) => {
    const aliases = HEADER_ALIASES[key];
    // Exact match pass first
    let found = lowerHeaders.findIndex((h) => aliases.includes(h));
    if (found === -1) {
      found = lowerHeaders.findIndex((h) => aliases.some((a) => h.includes(a)));
    }
    if (found !== -1 && !Object.values(mapping).includes(found)) {
      mapping[key] = found;
    }
  });

  let detectedPlatform = 'Standard CSV';
  if (lowerHeaders.includes('position') && lowerHeaders.includes('s / l')) {
    detectedPlatform = 'MetaTrader 5';
  } else if (lowerHeaders.includes('ticket') && lowerHeaders.includes('item')) {
    detectedPlatform = 'MetaTrader 4';
  } else if (lowerHeaders.some((h) => h.includes('closing direction') || h.includes('net eur') || h.includes('ctrader'))) {
    detectedPlatform = 'cTrader';
  } else if (lowerHeaders.some((h) => h.includes('tradingview') || h.includes('leverage'))) {
    detectedPlatform = 'TradingView / Broker Export';
  }

  return {
    headers,
    rows,
    delimiter,
    detectedPlatform,
    mapping,
  };
}

function normalizeSymbol(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/\.(PRO|RAW|ECN|M|C|STD|MINI|MICRO)$/i, '')
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('GOLD')) return 'XAUUSD';
  if (cleaned.startsWith('SILVER')) return 'XAGUSD';
  if (cleaned.startsWith('DJ30') || cleaned === 'DJI') return 'US30';
  if (cleaned.startsWith('NAS100') || cleaned === 'USTEC') return 'NAS100';
  if (cleaned.startsWith('SPX500') || cleaned === 'US500') return 'SPX500';
  return cleaned.slice(0, 20);
}

function parseNumberLoose(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[$,€£¥\s]/g, '').replace(/−/g, '-');
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

function normalizeDateTime(raw: string | undefined): string {
  if (!raw) return new Date().toISOString().slice(0, 16);
  const trimmed = raw.trim().replace(/\./g, '-').replace(/\//g, '-');
  // Handle YYYY-MM-DD HH:MM(:SS)
  const mtMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (mtMatch) return `${mtMatch[1]}T${mtMatch[2]}`;
  const parsed = new Date(raw.trim());
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 16);
  }
  return new Date().toISOString().slice(0, 16);
}

function inferSessionFromIso(iso: string): TradeSession {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'London';
  const h = d.getUTCHours();
  if (h >= 13 && h < 17) return 'Overlap';
  if (h >= 8 && h < 13) return 'London';
  if (h >= 17 && h < 22) return 'New York';
  if (h >= 0 && h < 8) return 'Tokyo';
  return 'Sydney';
}

export function buildBrokerImportPreview(params: {
  grid: ParsedCsvGrid;
  mapping: CsvColumnMapping;
  existingFingerprints: Set<string>;
}): ParsedBrokerTradeRow[] {
  const { grid, mapping, existingFingerprints } = params;

  return grid.rows.map((cells, idx) => {
    const get = (k: CsvColumnKey) =>
      mapping[k] !== undefined ? cells[mapping[k]!] : undefined;

    const rawSym = get('instrument') || '';
    const instrument = normalizeSymbol(rawSym);

    const rawDir = (get('direction') || '').toLowerCase();
    let direction: TradeDirection | null = null;
    if (rawDir.includes('buy') || rawDir.includes('long') || rawDir === 'b') {
      direction = 'BUY';
    } else if (rawDir.includes('sell') || rawDir.includes('short') || rawDir === 's') {
      direction = 'SELL';
    }

    const lotSize = parseNumberLoose(get('lotSize'));
    const entryPrice = parseNumberLoose(get('entryPrice'));
    const slRaw = parseNumberLoose(get('stopLoss'));
    const tpRaw = parseNumberLoose(get('takeProfit'));
    const exitRaw = parseNumberLoose(get('exitPrice'));
    const commission = parseNumberLoose(get('commission')) ?? 0;
    const swap = parseNumberLoose(get('swap')) ?? 0;
    const profit = parseNumberLoose(get('profit'));
    const openedAt = normalizeDateTime(get('openedAt'));
    const closedRaw = get('closedAt');
    const closedAt = closedRaw ? normalizeDateTime(closedRaw) : undefined;
    const notes = get('notes')?.slice(0, 500) || undefined;

    if (!instrument || instrument.length < 3) {
      return {
        rowIndex: idx + 1,
        instrument: rawSym || '?',
        direction: 'BUY',
        lotSize: 0.01,
        entryPrice: 0,
        stopLoss: 0,
        openedAt,
        commission,
        swap,
        session: inferSessionFromIso(openedAt),
        isDuplicate: false,
        valid: false,
        reason: 'Missing or invalid instrument symbol',
      };
    }

    if (!direction) {
      return {
        rowIndex: idx + 1,
        instrument,
        direction: 'BUY',
        lotSize: lotSize ?? 0.01,
        entryPrice: entryPrice ?? 0,
        stopLoss: slRaw ?? 0,
        openedAt,
        commission,
        swap,
        session: inferSessionFromIso(openedAt),
        isDuplicate: false,
        valid: false,
        reason: 'Row is not a Buy/Sell execution (e.g. balance/deposit row)',
      };
    }

    if (!entryPrice || entryPrice <= 0 || !lotSize || lotSize <= 0) {
      return {
        rowIndex: idx + 1,
        instrument,
        direction,
        lotSize: lotSize ?? 0,
        entryPrice: entryPrice ?? 0,
        stopLoss: slRaw ?? 0,
        openedAt,
        commission,
        swap,
        session: inferSessionFromIso(openedAt),
        isDuplicate: false,
        valid: false,
        reason: 'Missing valid Entry Price or Lot Size',
      };
    }

    // If broker statement omitted Stop Loss (0 or empty), synthesize a 25-pip fallback SL for valid rules storage and annotate it
    const spec = INSTRUMENT_SPECS[instrument];
    const pipStep = spec?.pipSize ?? (instrument.includes('JPY') ? 0.01 : 0.0001);
    const decimals = spec?.priceDecimals ?? (instrument.includes('JPY') ? 3 : 5);
    const hasExplicitSl = Boolean(slRaw && slRaw > 0 && Math.abs(slRaw - entryPrice) > 1e-8);
    const stopLoss = hasExplicitSl
      ? slRaw!
      : Number(
          (
            direction === 'BUY'
              ? Math.max(0.00001, entryPrice - 25 * pipStep)
              : entryPrice + 25 * pipStep
          ).toFixed(decimals)
        );

    const fingerprint = `${instrument}|${direction}|${openedAt.slice(0, 16)}|${round2(lotSize)}`;
    const isDuplicate = existingFingerprints.has(fingerprint);

    return {
      rowIndex: idx + 1,
      instrument,
      direction,
      lotSize: round2(lotSize),
      entryPrice,
      stopLoss,
      takeProfit: tpRaw && tpRaw > 0 ? tpRaw : undefined,
      exitPrice: exitRaw && exitRaw > 0 ? exitRaw : undefined,
      openedAt,
      closedAt: closedAt || (exitRaw && exitRaw > 0 ? openedAt : undefined),
      commission: round2(commission),
      swap: round2(swap),
      grossPnl: profit !== undefined ? round2(profit) : undefined,
      session: inferSessionFromIso(openedAt),
      notes: hasExplicitSl
        ? notes
        : [notes, 'Broker CSV omitted SL; placeholder 25-pip SL assigned for review.']
            .filter(Boolean)
            .join(' · '),
      isDuplicate,
      valid: true,
    };
  });
}
