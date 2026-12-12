import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { calculatePositionSizing, computePortfolioMetrics } from './src/lib/forexCalculations.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_ADMIN_EMAILS = new Set(['keptonokoth@gmail.com', 'keptonotieno@gmail.com']);
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
}

const firebaseConfig: FirebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
);

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  isAdmin: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

const JWT_FORMAT_REGEX = /^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/;
const SAFE_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizePromptText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function resolveSafeUploadPath(targetUid: string, filename: string): string | null {
  if (!SAFE_UID_REGEX.test(targetUid)) return null;
  const safeFile = path.basename(filename);
  if (!safeFile || safeFile !== filename || !/^[a-zA-Z0-9_.-]+\.(png|jpg|webp)$/.test(safeFile)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, targetUid, safeFile);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

// Bounded in-memory sliding window rate limiter with periodic stale bucket cleanup
const rateBuckets = new Map<string, number[]>();
const MAX_RATE_BUCKETS = 5000;
let lastPruneAt = Date.now();

function pruneRateBuckets(now: number, maxAgeMs = 120_000) {
  if (rateBuckets.size < MAX_RATE_BUCKETS && now - lastPruneAt < 60_000) {
    return;
  }
  lastPruneAt = now;
  for (const [bucketKey, timestamps] of rateBuckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < maxAgeMs);
    if (active.length === 0) {
      rateBuckets.delete(bucketKey);
    } else {
      rateBuckets.set(bucketKey, active);
    }
  }
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    const excess = rateBuckets.size - MAX_RATE_BUCKETS;
    let deleted = 0;
    for (const bucketKey of rateBuckets.keys()) {
      rateBuckets.delete(bucketKey);
      deleted++;
      if (deleted >= excess) break;
    }
  }
}

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const uidPart = req.user?.uid ? `:${req.user.uid}` : '';
    const key = `${ip}${uidPart}:${req.path}`;
    const now = Date.now();
    pruneRateBuckets(now, Math.max(windowMs, 120_000));
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ error: 'Rate limit exceeded. Please retry shortly.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}

function isAllowedBrowserOrigin(originHeader: string, hostHeader?: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const normalizedRequestHost = (hostHeader || '').split(':')[0].toLowerCase();
  if (normalizedRequestHost && host === normalizedRequestHost) {
    return true;
  }
  if (host === 'tradenova.keptonokoth.workers.dev') {
    return true;
  }
  if (host === 'localhost' || host === '127.0.0.1') {
    return true;
  }
  if (host.endsWith('.run.app') || host.endsWith('.aistudio.google.com')) {
    return true;
  }
  const extraOrigin = process.env.ALLOWED_ORIGIN;
  if (extraOrigin && originHeader === extraOrigin) {
    return true;
  }
  return false;
}

// Verify Firebase ID token via Google Identity Toolkit
async function verifyFirebaseToken(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192 || !JWT_FORMAT_REGEX.test(idToken)) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!resp.ok) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    const data = (await resp.json()) as {
      users?: Array<{
        localId: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        disabled?: boolean;
      }>;
    };

    const userRecord = data.users?.[0];
    if (!userRecord || !userRecord.localId || userRecord.disabled === true) {
      res.status(401).json({ error: 'Unable to verify account identity.' });
      return;
    }

    const email = (userRecord.email || '').toLowerCase();
    const emailVerified = Boolean(userRecord.emailVerified);
    const isAdmin = emailVerified && ALLOWED_ADMIN_EMAILS.has(email);

    req.user = {
      uid: userRecord.localId,
      email,
      emailVerified,
      displayName: userRecord.displayName,
      isAdmin,
    };
    next();
  } catch (err) {
    console.error('[AuthMiddleware] Token verification error:', err);
    res.status(500).json({ error: 'Authentication verification service unavailable.' });
  }
}

function validateImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline HTTP security headers (iframe-compatible for AI Studio preview & popup-safe for Google OAuth)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  // Origin enforcement, CORS, no-store cache headers, and clean path logging for /api routes
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (originHeader) {
      if (!isAllowedBrowserOrigin(originHeader, req.headers.host)) {
        res.status(403).json({ error: 'Cross-origin request denied.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    console.log(`[API] ${new Date().toISOString()} ${req.method} ${req.path}`);
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'forex-mentorship-api', timestamp: new Date().toISOString() });
  });

  // Server-side authoritative admin verification check
  app.get('/api/auth/verify-admin', rateLimit(30, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    if (!req.user?.isAdmin) {
      res.status(403).json({
        authorized: false,
        message: 'Administrator access requires a verified Mentor account.',
      });
      return;
    }
    res.json({ authorized: true, uid: req.user.uid, email: req.user.email });
  });

  const FX_CACHE_TTL_MS = 5 * 60_000;
  const FX_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'] as const;
  interface CachedFxRates {
    base: 'USD';
    rates: Record<string, number>;
    provider: string;
    asOfDate: string;
    fetchedAt: string;
    expiresAt: number;
  }
  let fxRatesCache: CachedFxRates | null = null;

  function validateFxRateMap(rawRates: Record<string, unknown>): Record<string, number> | null {
    const normalized: Record<string, number> = { USD: 1 };
    for (const ccy of FX_CURRENCIES) {
      if (ccy === 'USD') continue;
      const val = Number(rawRates[ccy]);
      if (!Number.isFinite(val) || val <= 0 || val > 100_000) {
        return null;
      }
      normalized[ccy] = val;
    }
    return normalized;
  }

  async function fetchLiveFxRates(): Promise<Omit<CachedFxRates, 'expiresAt'>> {
    const targetList = FX_CURRENCIES.filter((c) => c !== 'USD').join(',');
    const providers: Array<() => Promise<Omit<CachedFxRates, 'expiresAt'>>> = [
      async () => {
        const resp = await fetch(
          `https://api.frankfurter.app/latest?from=USD&to=${encodeURIComponent(targetList)}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (!resp.ok) throw new Error(`Frankfurter HTTP ${resp.status}`);
        const payload = (await resp.json()) as {
          date?: string;
          rates?: Record<string, unknown>;
        };
        if (!payload.rates) throw new Error('Frankfurter returned empty rates');
        const validated = validateFxRateMap(payload.rates);
        if (!validated) throw new Error('Frankfurter returned incomplete currency rates');
        return {
          base: 'USD',
          rates: validated,
          provider: 'Frankfurter (ECB)',
          asOfDate: typeof payload.date === 'string' ? payload.date : new Date().toISOString().slice(0, 10),
          fetchedAt: new Date().toISOString(),
        };
      },
      async () => {
        const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
          signal: AbortSignal.timeout(6000),
        });
        if (!resp.ok) throw new Error(`ExchangeRate-API HTTP ${resp.status}`);
        const payload = (await resp.json()) as {
          result?: string;
          time_last_update_utc?: string;
          rates?: Record<string, unknown>;
        };
        if (payload.result !== 'success' || !payload.rates) {
          throw new Error('ExchangeRate-API did not succeed');
        }
        const validated = validateFxRateMap(payload.rates);
        if (!validated) throw new Error('ExchangeRate-API returned incomplete currency rates');
        const parsedDate = payload.time_last_update_utc
          ? new Date(payload.time_last_update_utc)
          : new Date();
        return {
          base: 'USD',
          rates: validated,
          provider: 'ExchangeRate-API',
          asOfDate: Number.isNaN(parsedDate.getTime())
            ? new Date().toISOString().slice(0, 10)
            : parsedDate.toISOString().slice(0, 10),
          fetchedAt: new Date().toISOString(),
        };
      },
    ];

    let lastError: unknown = null;
    for (const attempt of providers) {
      try {
        return await attempt();
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('All live FX providers failed.');
  }

  // Live currency conversion rates endpoints (no hardcoded fallback rates)
  async function handleGetFxRates(req: Request, res: Response) {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const now = Date.now();
    if (!forceRefresh && fxRatesCache && fxRatesCache.expiresAt > now) {
      res.json({
        base: fxRatesCache.base,
        rates: fxRatesCache.rates,
        provider: fxRatesCache.provider,
        asOfDate: fxRatesCache.asOfDate,
        fetchedAt: fxRatesCache.fetchedAt,
        cached: true,
      });
      return;
    }

    try {
      const fresh = await fetchLiveFxRates();
      fxRatesCache = {
        ...fresh,
        expiresAt: now + FX_CACHE_TTL_MS,
      };
      res.json({
        ...fresh,
        cached: false,
      });
    } catch (err) {
      console.error('[FXRates] Live feed error:', err);
      res.status(503).json({
        error: 'Live currency conversion feed is currently unavailable. Enter a custom conversion rate or retry.',
      });
    }
  }

  app.get('/api/public/fx-rates', rateLimit(60, 60_000), (req, res) => {
    void handleGetFxRates(req, res);
  });

  app.get('/api/fx/rates', rateLimit(60, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    void handleGetFxRates(req, res);
  });

  // Server-side position sizing & risk calculation endpoint
  app.post('/api/calculations/position-size', rateLimit(60, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    const body = req.body || {};
    const instrument = String(body.instrument || '');
    const direction = body.direction === 'SELL' ? 'SELL' : 'BUY';
    const accountBalance = Number(body.accountBalance);
    const riskPercent = Number(body.riskPercent);
    const stopLossMode = body.stopLossMode === 'pips' ? 'pips' : 'price';
    const entryPrice = body.entryPrice !== undefined ? Number(body.entryPrice) : 0;
    const stopLoss = body.stopLoss !== undefined ? Number(body.stopLoss) : 0;
    const stopLossPips = body.stopLossPips !== undefined ? Number(body.stopLossPips) : undefined;
    const takeProfit = body.takeProfit !== undefined ? Number(body.takeProfit) : undefined;
    const takeProfitPips = body.takeProfitPips !== undefined ? Number(body.takeProfitPips) : undefined;
    const rawLotOverride =
      body.lotSizeOverride !== undefined && body.lotSizeOverride !== null && body.lotSizeOverride !== ''
        ? Number(body.lotSizeOverride)
        : undefined;
    const lotSizeOverride =
      rawLotOverride !== undefined && Number.isFinite(rawLotOverride) && rawLotOverride > 0
        ? rawLotOverride
        : undefined;

    const accountCurrency =
      typeof body.accountCurrency === 'string' && body.accountCurrency.trim()
        ? body.accountCurrency.trim().toUpperCase().slice(0, 6)
        : undefined;
    const accountType = typeof body.accountType === 'string' ? body.accountType : undefined;
    const rawScale = body.customContractScale !== undefined ? Number(body.customContractScale) : undefined;
    const customContractScale =
      rawScale !== undefined && Number.isFinite(rawScale) && rawScale > 0 && rawScale <= 100
        ? rawScale
        : undefined;
    const rawLeverage = body.leverage !== undefined ? Number(body.leverage) : undefined;
    const leverage =
      rawLeverage !== undefined && Number.isFinite(rawLeverage) && rawLeverage >= 1 && rawLeverage <= 5000
        ? rawLeverage
        : undefined;
    const rawMaxMargin =
      body.maxMarginUtilizationPercent !== undefined ? Number(body.maxMarginUtilizationPercent) : undefined;
    const maxMarginUtilizationPercent =
      rawMaxMargin !== undefined && Number.isFinite(rawMaxMargin) && rawMaxMargin > 0 && rawMaxMargin <= 100
        ? rawMaxMargin
        : undefined;
    const rawRateOverride =
      body.quoteToAccountRateOverride !== undefined ? Number(body.quoteToAccountRateOverride) : undefined;
    const quoteToAccountRateOverride =
      rawRateOverride !== undefined && Number.isFinite(rawRateOverride) && rawRateOverride > 0
        ? rawRateOverride
        : undefined;

    const fxRates =
      body.fxRates && typeof body.fxRates === 'object' && !Array.isArray(body.fxRates)
        ? (body.fxRates as Record<string, number>)
        : undefined;

    const validPriceInputs =
      stopLossMode === 'price' &&
      Number.isFinite(entryPrice) &&
      entryPrice > 0 &&
      Number.isFinite(stopLoss) &&
      stopLoss > 0;
    const validPipInputs =
      stopLossMode === 'pips' &&
      stopLossPips !== undefined &&
      Number.isFinite(stopLossPips) &&
      stopLossPips > 0;

    if (
      !instrument ||
      instrument.length > 20 ||
      !Number.isFinite(accountBalance) ||
      accountBalance <= 0 ||
      accountBalance > 100_000_000 ||
      !Number.isFinite(riskPercent) ||
      riskPercent < 0 ||
      riskPercent > 100 ||
      (!validPriceInputs && !validPipInputs)
    ) {
      res.status(400).json({ error: 'Invalid calculation inputs.' });
      return;
    }

    const result = calculatePositionSizing({
      instrument,
      direction,
      accountBalance,
      riskPercent,
      entryPrice: Number.isFinite(entryPrice) ? entryPrice : 0,
      stopLoss: Number.isFinite(stopLoss) ? stopLoss : 0,
      stopLossMode,
      stopLossPips,
      takeProfit,
      takeProfitPips,
      lotSizeOverride,
      accountCurrency,
      accountType: accountType as never,
      customContractScale,
      fxRates,
      quoteToAccountRateOverride,
      leverage,
      maxMarginUtilizationPercent,
    });
    res.json(result);
  });

  // Server-side portfolio metrics verification endpoint
  app.post('/api/calculations/portfolio', rateLimit(40, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    const body = req.body || {};
    if (!Array.isArray(body.trades) || !Array.isArray(body.accounts)) {
      res.status(400).json({ error: 'trades and accounts arrays are required.' });
      return;
    }
    const transactions = Array.isArray(body.transactions) ? body.transactions : [];
    const violations = Array.isArray(body.violations) ? body.violations : [];
    const assessments = Array.isArray(body.assessments) ? body.assessments : [];
    if (
      body.trades.length > 2000 ||
      body.accounts.length > 100 ||
      transactions.length > 2000 ||
      violations.length > 1000 ||
      assessments.length > 1000
    ) {
      res.status(400).json({ error: 'Dataset size exceeds supported limits.' });
      return;
    }
    const settings =
      body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)
        ? body.settings
        : undefined;
    const metrics = computePortfolioMetrics({
      trades: body.trades,
      accounts: body.accounts,
      transactions,
      violations,
      assessments,
      settings,
    });
    res.json(metrics);
  });

  // Server-side Gemini AI Trading Pattern Recognition endpoint (analyzes actual logged trades & psychology)
  app.post('/api/ai/pattern-recognition', rateLimit(15, 60_000), verifyFirebaseToken, async (req: AuthedRequest, res) => {
    const user = req.user;
    if (!user || !user.emailVerified) {
      res.status(403).json({ error: 'Verified account required for AI pattern recognition.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini AI service is not configured on the server.' });
      return;
    }

    const body = req.body || {};
    const rawTrades = Array.isArray(body.trades) ? body.trades : [];
    const rawAssessments = Array.isArray(body.assessments) ? body.assessments : [];
    const rawViolations = Array.isArray(body.violations) ? body.violations : [];
    const studentName = sanitizePromptText(body.studentName, 80) || 'Student';

    const sanitizedTrades = rawTrades
      .filter((t: Record<string, unknown>) => t && typeof t === 'object' && t.status !== 'draft')
      .slice(0, 120)
      .map((t: Record<string, unknown>) => ({
        instrument: sanitizePromptText(t.instrument, 20),
        direction: t.direction === 'SELL' ? 'SELL' : 'BUY',
        status: sanitizePromptText(t.status, 20),
        session: sanitizePromptText(t.session, 20),
        timeframe: sanitizePromptText(t.timeframe, 20),
        strategy: sanitizePromptText(t.strategy, 80),
        setupGrade: sanitizePromptText(t.setupGrade, 4),
        emotionTag: sanitizePromptText(t.emotionTag, 24),
        mistakeTags: Array.isArray(t.mistakeTags)
          ? t.mistakeTags.slice(0, 8).map((m) => sanitizePromptText(m, 40)).filter(Boolean)
          : [],
        plannedRiskPercent: typeof t.plannedRiskPercent === 'number' && Number.isFinite(t.plannedRiskPercent) ? t.plannedRiskPercent : undefined,
        riskRewardRatio: typeof t.riskRewardRatio === 'number' && Number.isFinite(t.riskRewardRatio) ? t.riskRewardRatio : undefined,
        netPnl: typeof t.netPnl === 'number' && Number.isFinite(t.netPnl) ? t.netPnl : undefined,
        rMultiple: typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple) ? t.rMultiple : undefined,
        planFollowed: typeof t.planFollowed === 'boolean' ? t.planFollowed : undefined,
        riskViolation: typeof t.riskViolation === 'boolean' ? t.riskViolation : undefined,
        marketCondition: sanitizePromptText(t.marketCondition, 60),
        entryJustification: sanitizePromptText(t.entryJustification, 180),
        exitJustification: sanitizePromptText(t.exitJustification, 160),
        observations: sanitizePromptText(t.observations, 160),
        lessonsLearned: sanitizePromptText(t.lessonsLearned, 160),
        openedAt: sanitizePromptText(t.openedAt, 40),
        closedAt: sanitizePromptText(t.closedAt, 40),
      }));

    if (sanitizedTrades.length === 0) {
      res.status(400).json({
        error: 'Record at least one planned, open, or closed trade before running pattern and prediction diagnostics.',
      });
      return;
    }

    const sanitizedAssessments = rawAssessments
      .filter((a: unknown) => a && typeof a === 'object')
      .slice(0, 40)
      .map((a: Record<string, unknown>) => ({
        phase: sanitizePromptText(a.phase, 20),
        emotionalState: sanitizePromptText(a.emotionalState, 24),
        confidenceLevel: typeof a.confidenceLevel === 'number' && Number.isFinite(a.confidenceLevel) ? a.confidenceLevel : undefined,
        fomoLevel: typeof a.fomoLevel === 'number' && Number.isFinite(a.fomoLevel) ? a.fomoLevel : undefined,
        revengeTendency: typeof a.revengeTendency === 'boolean' ? a.revengeTendency : undefined,
        followsStrategy: typeof a.followsStrategy === 'boolean' ? a.followsStrategy : undefined,
        overtradingOccurred: typeof a.overtradingOccurred === 'boolean' ? a.overtradingOccurred : undefined,
        closedEmotionally: typeof a.closedEmotionally === 'boolean' ? a.closedEmotionally : undefined,
        createdAt: sanitizePromptText(a.createdAt, 40),
      }));

    const sanitizedViolations = rawViolations
      .filter((v: unknown) => v && typeof v === 'object')
      .slice(0, 30)
      .map((v: Record<string, unknown>) => ({
        policyRule: sanitizePromptText(v.policyRule, 120),
        severity: sanitizePromptText(v.severity, 20),
        thresholdValue: typeof v.thresholdValue === 'number' && Number.isFinite(v.thresholdValue) ? v.thresholdValue : undefined,
        actualValue: typeof v.actualValue === 'number' && Number.isFinite(v.actualValue) ? v.actualValue : undefined,
      }));

    const rawMetrics =
      body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics)
        ? (body.metrics as Record<string, unknown>)
        : undefined;
    const metricsSnapshot = rawMetrics
      ? {
          netPnl: typeof rawMetrics.netPnl === 'number' ? rawMetrics.netPnl : undefined,
          winRate: typeof rawMetrics.winRate === 'number' ? rawMetrics.winRate : undefined,
          profitFactor: typeof rawMetrics.profitFactor === 'number' ? rawMetrics.profitFactor : undefined,
          expectancy: typeof rawMetrics.expectancy === 'number' ? rawMetrics.expectancy : undefined,
          avgRMultiple: typeof rawMetrics.avgRMultiple === 'number' ? rawMetrics.avgRMultiple : undefined,
          maxDrawdownPercent: typeof rawMetrics.maxDrawdownPercent === 'number' ? rawMetrics.maxDrawdownPercent : undefined,
          riskComplianceRate: typeof rawMetrics.riskComplianceRate === 'number' ? rawMetrics.riskComplianceRate : undefined,
          closedTradesCount: typeof rawMetrics.closedTradesCount === 'number' ? rawMetrics.closedTradesCount : undefined,
        }
      : undefined;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = [
        `Read and understand how ${studentName} enters their manual Forex trading records, psychology check-ins, and notes below.`,
        `Strictly reference ONLY the numbers, pairs, sessions, strategies, justifications, mistake tags, and behavioural assessments provided below.`,
        `Do NOT invent trades, live market prices, or broker calls.`,
        `1) Identify recurring execution, timing, risk/drawdown, strategy, and psychological patterns with concrete evidence.`,
        `2) Provide data-grounded forward predictions helping the trader prepare their next setups: which setup profile (pair/direction/session/strategy/timeframe) shows the highest predicted edge in their records, expected win-rate range if discipline holds, early drawdown/mistake watch triggers, and how to improve their manual record-keeping.`,
        ``,
        `SUMMARY METRICS: ${JSON.stringify(metricsSnapshot ?? {})}`,
        `MANUAL TRADES (${sanitizedTrades.length}): ${JSON.stringify(sanitizedTrades)}`,
        `PSYCHOLOGY ASSESSMENTS (${sanitizedAssessments.length}): ${JSON.stringify(sanitizedAssessments)}`,
        `RISK VIOLATIONS (${sanitizedViolations.length}): ${JSON.stringify(sanitizedViolations)}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a disciplined senior Forex risk & performance analyst. Read how the trader records their manual journal entries, detect behavioural and statistical patterns, and provide forward-looking setup & outcome probability guidance strictly derived from their own recorded history. Never invent live market quotes or broker advice.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              predictions: {
                type: Type.OBJECT,
                properties: {
                  nextTradeOutlook: { type: Type.STRING },
                  recommendedSetupFocus: { type: Type.STRING },
                  projectedWinRateRange: { type: Type.STRING },
                  riskWatchTrigger: { type: Type.STRING },
                  recordQualityFeedback: { type: Type.STRING },
                },
                required: [
                  'nextTradeOutlook',
                  'recommendedSetupFocus',
                  'projectedWinRateRange',
                  'riskWatchTrigger',
                  'recordQualityFeedback',
                ],
              },
              strengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              patterns: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      enum: ['execution', 'risk', 'timing', 'psychology', 'strategy'],
                    },
                    severity: {
                      type: Type.STRING,
                      enum: ['positive', 'caution', 'critical'],
                    },
                    evidence: { type: Type.STRING },
                    recommendation: { type: Type.STRING },
                  },
                  required: ['title', 'category', 'severity', 'evidence', 'recommendation'],
                },
              },
              psychologyInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              actionPlan: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'summary',
              'predictions',
              'strengths',
              'patterns',
              'psychologyInsights',
              'actionPlan',
            ],
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        res.status(502).json({ error: 'AI pattern analyzer returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        generatedAt: new Date().toISOString(),
        tradesAnalyzed: sanitizedTrades.length,
        analysis: parsed,
      });
    } catch (err) {
      console.error('[AI Pattern Recognition] Error:', err);
      res.status(502).json({ error: 'AI pattern analysis service is temporarily unavailable.' });
    }
  });

  // Secure validated chart screenshot upload
  app.post('/api/uploads/screenshot', rateLimit(25, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    const user = req.user;
    if (!user || !user.emailVerified) {
      res.status(403).json({ error: 'Verified email account required to upload screenshots.' });
      return;
    }

    const { dataUrl, fileName, mimeType } = req.body || {};
    const allowedMimes = ['image/png', 'image/jpeg', 'image/webp'];
    if (typeof mimeType !== 'string' || !allowedMimes.includes(mimeType)) {
      res.status(400).json({ error: 'Only PNG, JPEG, and WEBP chart screenshots are permitted.' });
      return;
    }

    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(`data:${mimeType};base64,`)) {
      res.status(400).json({ error: 'Invalid image payload format.' });
      return;
    }

    const base64Part = dataUrl.slice(`data:${mimeType};base64,`.length);
    if (!base64Part) {
      res.status(400).json({ error: 'Empty image payload.' });
      return;
    }

    const buffer = Buffer.from(base64Part, 'base64');
    const MAX_BYTES = 5 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      res.status(400).json({ error: 'Image size must be between 1 byte and 5 MB.' });
      return;
    }

    if (!validateImageMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'File signature does not match declared image MIME type.' });
      return;
    }

    const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, '');
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const storedName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = resolveSafeUploadPath(safeUid, storedName);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    const userDir = path.dirname(targetPath);
    if (!fs.existsSync(userDir)) {
      fs.mkdirSync(userDir, { recursive: true });
    }
    fs.writeFileSync(targetPath, buffer);

    const safeOriginalName = String(fileName || `chart.${ext}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 140);

    res.status(201).json({
      imageUrl: `/api/screenshots/${safeUid}/${storedName}`,
      fileName: safeOriginalName,
      mimeType,
      fileSize: buffer.length,
    });
  });

  // Protected screenshot download (only owner or verified mentor/admin)
  app.get('/api/screenshots/:uid/:filename', rateLimit(120, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const targetUid = String(req.params.uid || '');
    const filename = String(req.params.filename || '');

    if (!SAFE_UID_REGEX.test(targetUid) || !/^[a-zA-Z0-9_.-]+\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid screenshot reference.' });
      return;
    }

    if (user.uid !== targetUid && !user.isAdmin) {
      res.status(403).json({ error: 'Access denied to another student’s chart screenshot.' });
      return;
    }

    const filePath = resolveSafeUploadPath(targetUid, filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Screenshot not found.' });
      return;
    }

    const ext = filename.split('.').pop();
    res.setHeader('Content-Type', ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(filename)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(filePath);
  });

  // Protected screenshot deletion (only owner or verified mentor/admin)
  app.delete('/api/screenshots/:uid/:filename', rateLimit(40, 60_000), verifyFirebaseToken, (req: AuthedRequest, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const targetUid = String(req.params.uid || '');
    const filename = String(req.params.filename || '');

    if (!SAFE_UID_REGEX.test(targetUid) || !/^[a-zA-Z0-9_.-]+\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid screenshot reference.' });
      return;
    }

    if (user.uid !== targetUid && !user.isAdmin) {
      res.status(403).json({ error: 'Access denied to delete another student’s chart screenshot.' });
      return;
    }

    const filePath = resolveSafeUploadPath(targetUid, filename);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ deleted: true });
  });

  // Server-side multimodal Gemini chart screenshot & setup review
  app.post('/api/ai/chart-review', rateLimit(15, 60_000), verifyFirebaseToken, async (req: AuthedRequest, res) => {
    const user = req.user;
    if (!user || !user.emailVerified) {
      res.status(403).json({ error: 'Verified account required for chart analysis.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini AI service is not configured on the server.' });
      return;
    }

    const body = req.body || {};
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    let mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/jpeg';
    let imageBuffer: Buffer;

    const localMatch = imageUrl.match(
      /^\/api\/screenshots\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+\.(png|jpg|webp))$/
    );

    if (localMatch) {
      const targetUid = localMatch[1];
      const filename = localMatch[2];
      const ext = localMatch[3];
      if (user.uid !== targetUid && !user.isAdmin) {
        res.status(403).json({ error: 'Access denied to another student’s chart screenshot.' });
        return;
      }

      const filePath = resolveSafeUploadPath(targetUid, filename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Screenshot file not found on server.' });
        return;
      }

      mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      imageBuffer = fs.readFileSync(filePath);
    } else {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(imageUrl);
      } catch {
        res.status(400).json({ error: 'Valid uploaded screenshot URL is required for chart review.' });
        return;
      }

      const allowedBuckets = new Set(
        [
          firebaseConfig.storageBucket,
          `${firebaseConfig.projectId}.firebasestorage.app`,
          `${firebaseConfig.projectId}.appspot.com`,
        ].filter(Boolean)
      );
      const storageMatch = parsedUrl.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/);
      if (
        parsedUrl.protocol !== 'https:' ||
        parsedUrl.hostname !== 'firebasestorage.googleapis.com' ||
        Boolean(parsedUrl.username || parsedUrl.password || parsedUrl.hash) ||
        !storageMatch ||
        !allowedBuckets.has(storageMatch[1])
      ) {
        res.status(400).json({ error: 'Valid uploaded screenshot URL is required for chart review.' });
        return;
      }

      let objectPath = '';
      try {
        objectPath = decodeURIComponent(storageMatch[2]);
      } catch {
        res.status(400).json({ error: 'Invalid Firebase Storage screenshot path.' });
        return;
      }
      const pathMatch = objectPath.match(/^screenshots\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+\.(png|jpg|webp))$/);
      if (!pathMatch) {
        res.status(400).json({ error: 'Invalid Firebase Storage screenshot path.' });
        return;
      }

      const targetUid = pathMatch[1];
      const ext = pathMatch[3];
      if (user.uid !== targetUid && !user.isAdmin) {
        res.status(403).json({ error: 'Access denied to another student’s chart screenshot.' });
        return;
      }

      let imgResp: globalThis.Response;
      try {
        imgResp = await fetch(parsedUrl.toString(), {
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        res.status(502).json({ error: 'Unable to fetch screenshot from Firebase Storage.' });
        return;
      }
      if (!imgResp.ok) {
        res.status(404).json({ error: 'Screenshot object could not be retrieved from Firebase Storage.' });
        return;
      }
      const arrBuf = await imgResp.arrayBuffer();
      imageBuffer = Buffer.from(arrBuf);
      mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      if (imageBuffer.length === 0 || imageBuffer.length > 5 * 1024 * 1024 || !validateImageMagicBytes(imageBuffer, mimeType)) {
        res.status(400).json({ error: 'Stored screenshot file is invalid or exceeds 5 MB.' });
        return;
      }
    }

    const base64Image = imageBuffer.toString('base64');

    const trade = body.trade && typeof body.trade === 'object' ? body.trade : {};
    const screenshotMeta = body.screenshot && typeof body.screenshot === 'object' ? body.screenshot : {};

    const tradeContext = {
      instrument: sanitizePromptText(trade.instrument, 20),
      direction: trade.direction === 'SELL' ? 'SELL' : 'BUY',
      status: sanitizePromptText(trade.status, 20),
      session: sanitizePromptText(trade.session, 20),
      timeframe: sanitizePromptText(trade.timeframe, 20),
      strategy: sanitizePromptText(trade.strategy, 80),
      setupGrade: sanitizePromptText(trade.setupGrade, 4),
      entryPrice: typeof trade.entryPrice === 'number' && Number.isFinite(trade.entryPrice) ? trade.entryPrice : undefined,
      stopLoss: typeof trade.stopLoss === 'number' && Number.isFinite(trade.stopLoss) ? trade.stopLoss : undefined,
      takeProfit: typeof trade.takeProfit === 'number' && Number.isFinite(trade.takeProfit) ? trade.takeProfit : undefined,
      exitPrice: typeof trade.exitPrice === 'number' && Number.isFinite(trade.exitPrice) ? trade.exitPrice : undefined,
      plannedRiskPercent: typeof trade.plannedRiskPercent === 'number' && Number.isFinite(trade.plannedRiskPercent) ? trade.plannedRiskPercent : undefined,
      riskRewardRatio: typeof trade.riskRewardRatio === 'number' && Number.isFinite(trade.riskRewardRatio) ? trade.riskRewardRatio : undefined,
      netPnl: typeof trade.netPnl === 'number' && Number.isFinite(trade.netPnl) ? trade.netPnl : undefined,
      rMultiple: typeof trade.rMultiple === 'number' && Number.isFinite(trade.rMultiple) ? trade.rMultiple : undefined,
      planFollowed: typeof trade.planFollowed === 'boolean' ? trade.planFollowed : undefined,
      entryJustification: sanitizePromptText(trade.entryJustification, 500),
      lessonsLearned: sanitizePromptText(trade.lessonsLearned, 400),
    };

    const chartContext = {
      stage: sanitizePromptText(screenshotMeta.stage, 40),
      caption: sanitizePromptText(screenshotMeta.caption, 400) || '',
      marketStructureNotes: sanitizePromptText(screenshotMeta.marketStructureNotes, 1500) || '',
    };

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const textPrompt = [
        'Inspect this manually uploaded Forex chart screenshot alongside the trader’s recorded trade parameters and market structure notes.',
        'Evaluate how clearly the chart markup and notes align with the logged setup (direction, entry, stop-loss placement, take-profit target, risk-to-reward, and stage).',
        'Do NOT invent live price feeds, broker quotes, or signals—only evaluate what is visible in the chart screenshot and stated in the manual trade log.',
        '',
        `LOGGED TRADE RECORD: ${JSON.stringify(tradeContext)}`,
        `CHART STAGE & NOTES: ${JSON.stringify(chartContext)}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Image,
              },
            },
            { text: textPrompt },
          ],
        },
        config: {
          systemInstruction:
            'You are a senior Forex mentorship chart analyst. Review the trader’s chart screenshot, markups, and recorded trade plan strictly for technical clarity, structural invalidation logic, risk discipline, and documentation quality.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              structureAlignment: {
                type: Type.STRING,
                enum: ['aligned', 'mixed', 'unclear'],
              },
              chartObservations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              riskAndLevelCheck: { type: Type.STRING },
              strengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              watchItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              mentorPrepSummary: { type: Type.STRING },
            },
            required: [
              'structureAlignment',
              'chartObservations',
              'riskAndLevelCheck',
              'strengths',
              'watchItems',
              'mentorPrepSummary',
            ],
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        res.status(502).json({ error: 'Chart analyzer returned an empty response.' });
        return;
      }

      const review = JSON.parse(rawText);
      res.json({
        generatedAt: new Date().toISOString(),
        review,
      });
    } catch (err) {
      console.error('[AI Chart Review] Error:', err);
      res.status(502).json({ error: 'Chart review service is temporarily unavailable.' });
    }
  });

  // Production static vs Dev Vite middlewares
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Serve a clean no-WebSocket client shim when HMR is disabled so browsers
    // never attempt failing ws://:24678 connections or emit unhandled rejections.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
const BaseEl = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseEl {}
`);
    });

    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forex Mentorship server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
