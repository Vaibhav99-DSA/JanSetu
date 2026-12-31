import dotenv from 'dotenv';
dotenv.config({ override: true });
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { transitionTicketStatus } from './src/core/grievanceLogic';
import type { DraftComplaint, SupportedLanguage } from './src/core/types';
import {
  CITIZEN_COOKIE_NAME,
  createCitizenSession,
  createOfficerSession,
  revokeCitizenSession,
  revokeOfficerSession,
  verifyCitizenSession,
  verifyOfficerSession,
} from './server/auth';
import {
  generateCitizenAckMessage,
  generateEmbeddingVector,
  isGeminiConfigured,
  runIntakeAgent,
  transcribeVoiceAudio,
} from './server/gemini';
import { classifyGeminiError, runFallbackIntakeAnalysis } from './server/fallbackAnalyzer';
import { applyEscalationTransition } from './server/escalationEngine';
import { GrievanceStore } from './server/store';
import { createJanSetuContextAdapter } from './server/ai-chatbot/jansetuContextAdapter';
import { runChatConversation } from './server/ai-chatbot/conversationService';
import { runVoiceConversation } from './server/ai-chatbot/voiceService';
import type { ChatMessageInput } from './server/ai-chatbot/types';
import { jansetuGeminiAdapter } from './server/ai-chatbot/jansetuGeminiAdapter';
import { createJanSetuLiveSession } from './server/ai-chatbot/liveService';

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);
const store = new GrievanceStore();
const getJanSetuChatContext = createJanSetuContextAdapter(store);

interface RateLimitBucket {
  timestamps: number[];
}

function createRateLimiter(options: { windowMs: number; max: number; label: string }) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';

    // Periodic cleanup to keep memory bounded
    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        b.timestamps = b.timestamps.filter((ts) => ts > cutoff);
        if (b.timestamps.length === 0) buckets.delete(k);
      }
    }

    const bucket = buckets.get(ip) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.max) {
      const oldest = bucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many requests for ${options.label}. Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);
    next();
  };
}

const intakeLimiter = createRateLimiter({ windowMs: 60_000, max: 12, label: 'complaint analysis' });
const transcribeLimiter = createRateLimiter({ windowMs: 60_000, max: 12, label: 'voice transcription' });
const confirmLimiter = createRateLimiter({ windowMs: 60_000, max: 10, label: 'complaint submission' });
const trackLimiter = createRateLimiter({ windowMs: 60_000, max: 20, label: 'complaint tracking' });
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 10, label: 'officer sign-in' });
const chatbotLimiter = createRateLimiter({ windowMs: 60_000, max: 15, label: 'JanSetu AI chat' });
const chatbotVoiceLimiter = createRateLimiter({ windowMs: 60_000, max: 5, label: 'JanSetu AI voice' });
const chatbotLiveLimiter = createRateLimiter({ windowMs: 60_000, max: 8, label: 'JanSetu AI live session' });

const ChatHistorySchema = z.array(z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().min(1).max(3000),
})).max(12);
const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: ChatHistorySchema.default([]),
});
const ChatVoiceRequestSchema = z.object({
  audioBase64: z.string().min(20).max(3_000_000).regex(/^[A-Za-z0-9+/]*={0,2}$/),
  audioMimeType: z.string().min(3).max(120).regex(/^audio\/(?:webm|ogg|wav|mpeg|mp4)(?:;[^\r\n]{0,80})?$/i),
  history: ChatHistorySchema.default([]),
});

function requireOfficerAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const session = verifyOfficerSession(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Officer sign-in required.' });
    return;
  }
  res.locals.officerEmail = session.email;
  next();
}

function requireCitizenAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const session = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Citizen sign-in required.' });
    return;
  }
  res.locals.citizenId = session.citizenId;
  res.locals.citizenEmail = session.email;
  next();
}

function setCitizenCookie(res: express.Response, token: string, maxAgeSec: number) {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = isProd ? 'SameSite=None; Secure' : 'SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${CITIZEN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; ${sameSite}; Max-Age=${maxAgeSec}`,
  );
}

function clearCitizenCookie(res: express.Response) {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = isProd ? 'SameSite=None; Secure' : 'SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${CITIZEN_COOKIE_NAME}=; Path=/; HttpOnly; ${sameSite}; Max-Age=0`,
  );
}

const CORS_ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean),
);
const ALLOW_VERCEL_PREVIEWS =
  (process.env.ALLOW_VERCEL_PREVIEWS ?? '').trim().toLowerCase() === 'true';

function isAllowedCorsOrigin(origin: string): boolean {
  const normalized = origin.trim().replace(/\/$/, '');
  if (CORS_ALLOWED_ORIGINS.has(normalized)) return true;
  if (ALLOW_VERCEL_PREVIEWS) {
    try {
      const parsed = new URL(normalized);
      return parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app');
    } catch {
      return false;
    }
  }
  return false;
}

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');

  if (typeof origin === 'string' && isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    if (typeof origin === 'string' && !isAllowedCorsOrigin(origin)) {
      res.status(403).end();
      return;
    }
    res.status(204).end();
    return;
  }

  next();
});

app.use(express.json({ limit: '20mb' }));

const IntakeSchema = z.object({
  text: z.string().max(4000).optional(),
  audioBase64: z.string().max(10_000_000).optional(),
  audioMimeType: z.string().max(120).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'mr']).optional(),
  citizenName: z.string().max(120).optional(),
  citizenContact: z.string().max(80).optional(),
});

const ConfirmDraftSchema = z.object({
  draft: z.object({
    draft_id: z.string().min(1),
    language: z.enum(['en', 'hi', 'mr']),
    raw_text: z.string().min(3),
    transcript: z.string().optional(),
    input_mode: z.enum(['text', 'voice']),
    category_id: z.string(),
    category_name: z.string(),
    subcategory: z.string(),
    description: z.string().min(3),
    taluka: z.string(),
    locality: z.string().min(1),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    urgency: z.enum(['low', 'medium', 'high', 'critical']),
    sentiment: z.enum(['calm', 'frustrated', 'urgent', 'distressed']),
    confidence: z.number().min(0).max(1),
    missing_details: z.array(z.string()),
    follow_up_question: z.string().optional(),
    ai_summary: z.string().min(1),
    citizen_name: z.string().optional(),
    citizen_contact: z.string().optional(),
    category_unknown: z.boolean().optional(),
    taluka_unknown: z.boolean().optional(),
    extra_fields: z.record(z.string(), z.string()).optional(),
    ai_recommended_category_id: z.string().optional(),
    ai_recommended_category_name: z.string().optional(),
    ai_recommended_subcategory: z.string().optional(),
    idempotency_key: z.string().min(4).max(128).optional(),
  }),
});

const CitizenActionSchema = z.object({
  action: z.enum(['confirm', 'dispute']),
  tracking_code: z.string().min(4).max(64).optional(),
  reason: z.string().max(1000).optional(),
  citizenName: z.string().max(120).optional(),
});

const TrackTicketSchema = z.object({
  ref_number: z.string().min(3).max(64),
  tracking_code: z.string().min(4).max(64),
});

const OfficerLoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(200),
});

const OfficerSetupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(200),
});

const OfficerActionSchema = z.object({
  action: z.enum(['in_progress', 'resolve', 'escalate', 'reopen']),
  note: z.string().max(1000).optional(),
  officerName: z.string().max(120).optional(),
});

app.get('/api/health', (_req, res) => {
  const database = store.getStorageBackend();
  const databaseError = store.getStorageError();
  const isProdJsonFallback = process.env.NODE_ENV === 'production' && database === 'json_file';
  res.json({
    ok: true,
    database,
    ...(databaseError ? { database_error: databaseError } : {}),
    ...(isProdJsonFallback
      ? {
          warning:
            'Running in production with local JSON storage. Attach PostgreSQL via DATABASE_URL so tickets persist across restarts and redeploys.',
        }
      : {}),
    gemini_configured: isGeminiConfigured(),
    historical_records: store.history.length,
    officer_auth: store.getOfficerAuthStatus(),
  });
});

app.get('/api/public/bootstrap', (_req, res) => {
  res.json(store.getPublicBootstrap());
});

app.get('/api/policies/active', (_req, res) => {
  res.json({ policy: store.getActivePolicy() });
});

app.get('/api/policies/history', requireOfficerAuth, (_req, res) => {
  res.json({
    active: store.getActivePolicy(),
    history: store.getPolicyHistory(),
  });
});

import { validateAndBuildSnapshot, validateFieldAnswers, type PolicySnapshot } from './server/policySnapshotLoader';

const ImportSnapshotSchema = z.object({
  version: z.number().int().min(2).max(100),
  department_csv: z.string().min(10),
  category_csv: z.string().min(10),
  local_rules_csv: z.string().min(10),
  fields_csv: z.string().min(10),
});

app.post('/api/policies/import-snapshot', requireOfficerAuth, async (req, res) => {
  const parsed = ImportSnapshotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid policy snapshot payload.' });
    return;
  }
  const result = validateAndBuildSnapshot({
    version: parsed.data.version,
    departmentCsv: parsed.data.department_csv,
    categoryCsv: parsed.data.category_csv,
    localRulesCsv: parsed.data.local_rules_csv,
    fieldsCsv: parsed.data.fields_csv,
  });
  if (!result.ok) {
    res.status(400).json({
      error: `Validation failed in ${result.file} (row ${result.row}): ${result.error}`,
      file: result.file,
      row: result.row,
    });
    return;
  }
  try {
    const imported = await store.importPolicySnapshot(
      result.snapshot,
      res.locals.officerEmail || 'officer',
    );
    res.status(imported.idempotent ? 200 : 201).json({
      ok: true,
      idempotent: imported.idempotent,
      policy: imported.policy,
      version: result.snapshot.version,
      counts: {
        departments: result.snapshot.departments.length,
        categories: result.snapshot.categories.length,
        local_rules: result.snapshot.local_rules.length,
        fields: result.snapshot.fields.length,
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to persist policy snapshot.',
    });
  }
});

app.post('/api/policies/:version/activate', requireOfficerAuth, async (req, res) => {
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) {
    res.status(400).json({ error: 'Invalid policy version number.' });
    return;
  }
  const result = await store.activatePolicyVersion(version, res.locals.officerEmail || 'officer');
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, policy: result.policy, history: store.getPolicyHistory() });
});

app.post('/api/policies/apply', requireOfficerAuth, async (req, res) => {
  try {
    const result = await store.applyPolicyUpdate(req.body, res.locals.officerEmail || 'officer');
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({
      policy: result.policy,
      idempotent: result.idempotent ?? false,
      recalculated_tickets: result.recalculated_tickets ?? 0,
      history: store.getPolicyHistory(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to apply policy update.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/auth/setup-officer', authLimiter, async (req, res) => {
  const parsed = OfficerSetupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and a password of at least 8 characters.' });
    return;
  }
  try {
    const claimed = await store.claimInitialOfficerAuth(parsed.data.email, parsed.data.password);
    const session = createOfficerSession(claimed.email);
    res.status(201).json({
      token: session.token,
      expires_at: session.expiresAt,
      email: claimed.email,
      officer_auth: store.getOfficerAuthStatus(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not set up officer account.';
    const status = /already/i.test(message) ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const parsed = OfficerLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }
  const authStatus = store.getOfficerAuthStatus();
  if (authStatus.needs_setup) {
    res.status(409).json({
      error: 'No officer account has been configured yet. Complete first-time setup first.',
      needs_setup: true,
    });
    return;
  }
  const result = store.verifyOfficerLogin(parsed.data.email, parsed.data.password);
  if (!result.ok || !result.email) {
    res.status(401).json({ error: 'Invalid officer email or password.' });
    return;
  }
  const session = createOfficerSession(result.email);
  res.json({
    token: session.token,
    expires_at: session.expiresAt,
    email: result.email,
  });
});

app.post('/api/auth/logout', (req, res) => {
  revokeOfficerSession(req.headers.authorization);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireOfficerAuth, (_req, res) => {
  res.json({
    authenticated: true,
    email: res.locals.officerEmail,
  });
});

const CitizenRegisterSchema = z.object({
  full_name: z.string().min(2).max(120),
  mobile: z.string().min(10).max(15),
  email: z.string().email().max(160),
  password: z.string().min(8).max(200),
  address: z.string().min(3).max(300),
  district: z.string().min(2).max(100),
  taluka: z.string().min(2).max(100),
  ward_number: z.string().max(40).optional(),
});

const CitizenLoginSchema = z.object({
  identifier: z.string().min(3).max(160),
  password: z.string().min(1).max(200),
});

app.post('/api/citizen/auth/register', authLimiter, async (req, res) => {
  const parsed = CitizenRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please fill in all required registration fields (password min 8 chars).' });
    return;
  }
  const result = await store.registerCitizen(parsed.data);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  const session = createCitizenSession(result.citizen.citizen_id, result.citizen.email);
  setCitizenCookie(res, session.token, session.maxAgeSec);
  res.status(201).json({ citizen: result.citizen, token: session.token, expires_at: session.expiresAt });
});

app.post('/api/citizen/auth/login', authLimiter, (req, res) => {
  const parsed = CitizenLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your email/mobile and password.' });
    return;
  }
  const result = store.loginCitizen(parsed.data.identifier, parsed.data.password);
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }
  const session = createCitizenSession(result.citizen.citizen_id, result.citizen.email);
  setCitizenCookie(res, session.token, session.maxAgeSec);
  res.json({ citizen: result.citizen, token: session.token, expires_at: session.expiresAt });
});

app.post('/api/citizen/auth/logout', (req, res) => {
  revokeCitizenSession(req.headers.cookie, req.headers.authorization);
  clearCitizenCookie(res);
  res.json({ ok: true });
});

app.get('/api/citizen/auth/me', requireCitizenAuth, (_req, res) => {
  const profile = store.getCitizenProfile(res.locals.citizenId);
  if (!profile) {
    res.status(401).json({ error: 'Citizen session invalid.' });
    return;
  }
  res.json({ authenticated: true, citizen: profile });
});

app.get('/api/citizen/tickets', requireCitizenAuth, (_req, res) => {
  res.json({ tickets: store.getCitizenTickets(res.locals.citizenId) });
});

app.get('/api/citizen/drafts', requireCitizenAuth, (_req, res) => {
  res.json({ drafts: store.listCitizenDrafts(res.locals.citizenId) });
});

app.get('/api/citizen/drafts/:draftId', requireCitizenAuth, (req, res) => {
  const record = store.getCitizenDraft(res.locals.citizenId, req.params.draftId);
  if (!record) {
    res.status(404).json({ error: 'Draft not found.' });
    return;
  }
  res.json({ draft: record });
});

app.post('/api/citizen/drafts', requireCitizenAuth, async (req, res) => {
  const parsed = ConfirmDraftSchema.safeParse({ draft: req.body?.draft ?? req.body });
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid draft payload.' });
    return;
  }
  const result = await store.saveCitizenDraft(res.locals.citizenId, parsed.data.draft as DraftComplaint);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ draft: result.record, drafts: store.listCitizenDrafts(res.locals.citizenId) });
});

app.delete('/api/citizen/drafts/:draftId', requireCitizenAuth, async (req, res) => {
  const result = await store.deleteCitizenDraft(res.locals.citizenId, req.params.draftId);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, drafts: store.listCitizenDrafts(res.locals.citizenId) });
});

app.get('/api/citizen/notifications', requireCitizenAuth, (_req, res) => {
  res.json(store.getCitizenNotifications(res.locals.citizenId));
});

app.post('/api/citizen/notifications/:id/read', requireCitizenAuth, async (req, res) => {
  const ok = await store.markCitizenNotificationRead(res.locals.citizenId, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/citizen/notifications/read-all', requireCitizenAuth, async (_req, res) => {
  const updated = await store.markAllCitizenNotificationsRead(res.locals.citizenId);
  res.json({ ok: true, updated });
});

function requireCentralOrSuperAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  requireOfficerAuth(req, res, () => {
    const email = String(res.locals.officerEmail ?? '');
    const ctx = store.getOfficerContext(email);
    if (ctx.role !== 'central_admin' && ctx.role !== 'super_admin') {
      res.status(403).json({ error: 'Forbidden: Central or Super Admin role required.' });
      return;
    }
    next();
  });
}

function requireAdminRole(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  requireOfficerAuth(req, res, () => {
    const email = String(res.locals.officerEmail ?? '');
    const ctx = store.getOfficerContext(email);
    if (ctx.role === 'department_officer' || ctx.role === 'citizen') {
      res.status(403).json({ error: 'Forbidden: Administrator role required.' });
      return;
    }
    next();
  });
}

app.get('/api/departments', requireAdminRole, (_req, res) => {
  const email = String(res.locals.officerEmail ?? '');
  const ctx = store.getOfficerContext(email);
  const all = store.listDepartments();
  const filtered = ctx.role === 'department_admin' && ctx.department_id
    ? all.filter((d) => d.department_id === ctx.department_id)
    : all;
  res.json({ departments: filtered });
});

app.post('/api/departments', requireCentralOrSuperAdmin, (req, res) => {
  try {
    const { department_id, department_name, description, head_officer } = req.body ?? {};
    if (!department_id || !department_name) {
      res.status(400).json({ error: 'department_id and department_name are required.' });
      return;
    }
    const dept = store.createDepartment({
      department_id: String(department_id).trim(),
      department_name: String(department_name).trim(),
      description: description ? String(description) : undefined,
      head_officer: head_officer ? String(head_officer) : undefined,
    });
    res.status(201).json({ department: dept });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create department.' });
  }
});

app.patch('/api/departments/:departmentId', requireCentralOrSuperAdmin, (req, res) => {
  try {
    const dept = store.updateDepartment(String(req.params.departmentId), req.body ?? {});
    res.json({ department: dept });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Department not found.' });
  }
});

app.get('/api/officers', requireAdminRole, (req, res) => {
  const email = String(res.locals.officerEmail ?? '');
  const ctx = store.getOfficerContext(email);
  const requestedDept = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
  if (ctx.role === 'department_admin' && requestedDept && requestedDept !== ctx.department_id) {
    res.status(403).json({ error: 'Forbidden: Cannot access another department officers.' });
    return;
  }
  const deptFilter = ctx.role === 'department_admin' ? (ctx.department_id ?? undefined) : requestedDept;
  res.json({ officers: store.listDepartmentOfficers(deptFilter) });
});

app.post('/api/officers', requireAdminRole, (req, res) => {
  try {
    const { name, email, department_id, role, password, wards } = req.body ?? {};
    if (!name || !email || !department_id) {
      res.status(400).json({ error: 'name, email, and department_id are required.' });
      return;
    }
    const actorEmail = String(res.locals.officerEmail ?? '');
    const ctx = store.getOfficerContext(actorEmail);
    if (ctx.role === 'department_admin' && String(department_id).trim() !== ctx.department_id) {
      res.status(403).json({ error: 'Forbidden: Department Admin can only add officers to their own department.' });
      return;
    }
    const officer = store.createDepartmentOfficer({
      name: String(name).trim(),
      email: String(email).trim(),
      department_id: String(department_id).trim(),
      role: role === 'department_admin' ? 'department_admin' : 'department_officer',
      password: typeof password === 'string' ? password : undefined,
      wards: Array.isArray(wards) ? wards.map(String) : [],
    });
    res.status(201).json({ officer });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create officer.' });
  }
});

app.patch('/api/officers/:officerId', requireAdminRole, (req, res) => {
  try {
    const officer = store.updateDepartmentOfficer(String(req.params.officerId), req.body ?? {});
    res.json({ officer });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update officer.' });
  }
});

app.post('/api/tickets/:ref/assign', requireAdminRole, (req, res) => {
  try {
    const { department_id, officer_id } = req.body ?? {};
    if (!department_id || !officer_id) {
      res.status(400).json({ error: 'department_id and officer_id are required.' });
      return;
    }
    const actorEmail = String(res.locals.officerEmail ?? 'officer@jansetu.gov.in');
    const ctx = store.getOfficerContext(actorEmail);
    if (ctx.role === 'department_admin' && String(department_id) !== ctx.department_id) {
      res.status(403).json({ error: 'Forbidden: Department Admin cannot assign to another department.' });
      return;
    }
    const ticket = store.assignTicketToDepartmentAndOfficer(
      String(req.params.ref),
      String(department_id),
      String(officer_id),
      actorEmail,
    );
    res.json({ ticket });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Assignment failed.' });
  }
});

app.get('/api/departments/:departmentId/dashboard', requireOfficerAuth, (req, res) => {
  const departmentId = String(req.params.departmentId || '').trim();
  if (!departmentId) {
    res.status(400).json({ error: 'departmentId is required.' });
    return;
  }
  res.json(store.getDepartmentDashboardStats(departmentId));
});

app.get('/api/central/dashboard', requireCentralOrSuperAdmin, (_req, res) => {
  res.json(store.getCentralDashboardStats());
});

app.get('/api/admin/notifications/stats', requireCentralOrSuperAdmin, async (_req, res) => {
  const { getNotificationDeliveryStats } = await import('./server/externalNotifier');
  res.json(getNotificationDeliveryStats());
});

app.get('/api/state', requireOfficerAuth, (_req, res) => {
  const email = String(res.locals.officerEmail ?? '');
  const state = store.getAppState();
  const ctx = store.getOfficerContext(email);
  if (ctx.role === 'central_admin' || ctx.role === 'super_admin') {
    res.json(state);
    return;
  }
  res.json({
    ...state,
    tickets: state.tickets.filter((t) => store.canOfficerAccessTicket(email, t)),
  });
});

app.get('/api/history', requireOfficerAuth, (req, res) => {
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const category = String(req.query.category ?? '').trim();
  const taluka = String(req.query.taluka ?? '').trim();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 40)));
  const offset = Math.max(0, Number(req.query.offset ?? 0));

  let rows = store.history;
  if (category && category !== 'all') {
    rows = rows.filter((r) => r.category_id === category);
  }
  if (taluka && taluka !== 'all') {
    rows = rows.filter((r) => r.taluka === taluka);
  }
  if (search) {
    rows = rows.filter(
      (r) =>
        r.case_id.toLowerCase().includes(search) ||
        r.complaint_text.toLowerCase().includes(search) ||
        r.resolution_summary.toLowerCase().includes(search) ||
        r.taluka.toLowerCase().includes(search),
    );
  }

  res.json({
    total: rows.length,
    offset,
    limit,
    items: rows.slice(offset, offset + limit),
  });
});

app.get('/api/datasets/:name', (req, res) => {
  const requested = req.params.name;
  if (requested === 'history' || requested === 'mock_grievance_history.csv') {
    const session = verifyOfficerSession(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Officer sign-in required to download historical case records.' });
      return;
    }
  }
  const result = store.getCsvContent(requested);
  if (!result) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
  res.send(result.content);
});

app.post('/api/intake/draft', intakeLimiter, async (req, res) => {
  const parsed = IntakeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid intake request payload.', details: parsed.error.flatten() });
    return;
  }

  const { text, audioBase64, audioMimeType, preferredLanguage, citizenName, citizenContact } =
    parsed.data;

  if (!text?.trim() && !audioBase64) {
    res.status(400).json({ error: 'Please provide a text complaint or a voice recording.' });
    return;
  }

  if (!isGeminiConfigured()) {
    const fallback = runFallbackIntakeAnalysis({
      text,
      preferredLanguage: preferredLanguage as SupportedLanguage | undefined,
      categories: store.getEffectiveCategories(),
      citizenName,
      citizenContact,
      fallbackReason: 'gemini_not_configured',
    });
    res.json(fallback);
    return;
  }

  try {
    const result = await runIntakeAgent({
      text,
      audioBase64,
      audioMimeType,
      preferredLanguage: preferredLanguage as SupportedLanguage | undefined,
      categories: store.getEffectiveCategories(),
      requiredFields: store.getActivePolicy().schema_config?.required_fields ?? [],
      citizenName,
      citizenContact,
    });
    result.draft.analysis_provider = 'gemini';
    result.draft.analysis_status =
      result.draft.category_unknown || result.draft.taluka_unknown ? 'needs_review' : 'completed';
    result.draft.analyzed_at = new Date().toISOString();
    res.json(result);
  } catch (err) {
    const classified = classifyGeminiError(err);
    console.warn('[POST /api/intake/draft] Gemini failed, activating fallback:', classified.reason);
    const fallback = runFallbackIntakeAnalysis({
      text,
      preferredLanguage: preferredLanguage as SupportedLanguage | undefined,
      categories: store.getEffectiveCategories(),
      citizenName,
      citizenContact,
      fallbackReason: classified.reason,
    });
    res.json(fallback);
  }
});

app.post('/api/intake/transcribe', transcribeLimiter, async (req, res) => {
  const TranscribeSchema = z.object({
    audioBase64: z.string().min(10).max(10_000_000),
    audioMimeType: z.string().min(3).max(120),
    preferredLanguage: z.enum(['en', 'hi', 'mr']).optional(),
  });
  const parsed = TranscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice recording payload.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured for server-side voice transcription.',
      code: 'GEMINI_NOT_CONFIGURED',
    });
    return;
  }
  try {
    const result = await transcribeVoiceAudio({
      audioBase64: parsed.data.audioBase64,
      audioMimeType: parsed.data.audioMimeType,
      preferredLanguage: parsed.data.preferredLanguage as SupportedLanguage | undefined,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to transcribe voice note.';
    console.error('[POST /api/intake/transcribe]', message);
    res.status(502).json({ error: message });
  }
});

function resolveChatIdentity(req: express.Request, message: string) {
  const officer = verifyOfficerSession(req.headers.authorization);
  if (officer) return { role: 'officer' as const, message };
  const citizen = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
  if (citizen) return { role: 'citizen' as const, citizenId: citizen.citizenId, message };
  return { role: 'guest' as const, message };
}

app.post('/api/ai/chat', chatbotLimiter, async (req, res) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid JanSetu AI chat request.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: 'JanSetu AI is unavailable because Gemini is not configured.' });
    return;
  }
  const identity = resolveChatIdentity(req, parsed.data.message);
  const context = getJanSetuChatContext(identity);
  try {
    const answer = await runChatConversation({
      message: parsed.data.message,
      history: parsed.data.history as ChatMessageInput[],
      context,
      generate: jansetuGeminiAdapter.generateChatReply,
    });
    res.json({ language: answer.language, reply: answer.text, model: answer.model });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'JanSetu AI could not answer right now.';
    console.error('[POST /api/ai/chat]', message);
    res.status(502).json({ error: 'JanSetu AI could not answer right now. Please try again shortly.' });
  }
});

app.post('/api/ai/chat/voice', chatbotVoiceLimiter, async (req, res) => {
  const parsed = ChatVoiceRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice message. Use a short supported audio recording.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: 'Voice chat is unavailable because Gemini is not configured.' });
    return;
  }
  const identity = resolveChatIdentity(req, '');
  try {
    const result = await runVoiceConversation({
      audioBase64: parsed.data.audioBase64,
      audioMimeType: parsed.data.audioMimeType,
      history: parsed.data.history as ChatMessageInput[],
      context: (transcript) => getJanSetuChatContext({ ...identity, message: transcript }),
      ai: jansetuGeminiAdapter,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Voice chat could not be completed.';
    console.error('[POST /api/ai/chat/voice]', message);
    res.status(502).json({ error: 'Voice chat could not be completed. You can type your message instead.' });
  }
});

app.post('/api/ai/live-token', chatbotLiveLimiter, async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: 'JanSetu Live is unavailable because Gemini is not configured.' });
    return;
  }
  const identity = resolveChatIdentity(req, '');
  const context = getJanSetuChatContext(identity);
  try {
    const credential = await createJanSetuLiveSession(context);
    res.json(credential);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Live session setup failed.';
    console.warn('[POST /api/ai/live-token]', message);
    res.status(502).json({ error: 'Live voice could not connect. Try a recorded voice message or text instead.' });
  }
});

app.post('/api/tickets/track', trackLimiter, (req, res) => {
  const parsed = TrackTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter both your reference number and private tracking code.' });
    return;
  }
  const view = store.trackCitizenTicket(parsed.data.ref_number, parsed.data.tracking_code);
  if (!view) {
    res.status(404).json({
      error: 'No matching complaint found for that reference number and tracking code.',
    });
    return;
  }
  res.json({ ticket: view });
});

async function handleConfirmDraft(
  req: express.Request,
  res: express.Response,
  options: { citizenId?: string; submissionMode: 'registered' | 'anonymous' },
) {
  try {
    const parsed = ConfirmDraftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid draft payload.', details: parsed.error.flatten() });
      return;
    }

    const rawDraft = parsed.data.draft as DraftComplaint;
    const isAnonymous = options.submissionMode === 'anonymous';
    const draft: DraftComplaint = isAnonymous
      ? {
          ...rawDraft,
          citizen_name: undefined,
          citizen_contact: undefined,
        }
      : rawDraft;
    if (isAnonymous) {
      delete (draft as unknown as Record<string, unknown>).citizen_id;
      delete (draft as unknown as Record<string, unknown>).citizenId;
    }

  const effectiveCats = store.getEffectiveCategories();
  if (draft.category_id) {
    const matched = effectiveCats.find((c) => c.category_id === draft.category_id);
    if (!matched) {
      res.status(400).json({ error: `Invalid category_id "${draft.category_id}".` });
      return;
    }
    if (draft.subcategory && matched.subcategory !== draft.subcategory) {
      res.status(400).json({
        error: `Subcategory "${draft.subcategory}" does not belong to category "${matched.category_name}".`,
      });
      return;
    }
  }

  // Validate any dynamically required fields from the active policy
  const activePolicy = store.getActivePolicy();
  const requiredFields = activePolicy.schema_config?.required_fields ?? [];
  for (const field of requiredFields) {
    if (!field.required) continue;
    if (
      field.applies_to_categories &&
      field.applies_to_categories.length > 0 &&
      !field.applies_to_categories.includes(draft.category_id)
    ) {
      continue;
    }
    const val = draft.extra_fields?.[field.key]?.trim();
    if (!val) {
      res.status(400).json({
        error: `Missing required policy field "${field.label}": ${field.question}`,
        missing_field: field.key,
      });
      return;
    }
  }

  // Validate snapshot-defined required fields (text, integer, boolean, enum) for the active policy
  const activeSnap = activePolicy.snapshot as PolicySnapshot | undefined;
  if (activeSnap?.categories && activeSnap?.fields) {
    const snapCat = activeSnap.categories.find((c) => c.category_id === draft.category_id);
    if (snapCat?.required_fields && snapCat.required_fields.length > 0) {
      const fieldMap = new Map(activeSnap.fields.map((f) => [f.field_id, f]));
      const coercedAnswers: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(draft.extra_fields ?? {})) {
        const def = fieldMap.get(k);
        if (def?.type === 'integer' && typeof v === 'string' && v.trim() !== '') {
          const n = Number(v);
          coercedAnswers[k] = Number.isInteger(n) ? n : v;
        } else if (def?.type === 'boolean' && typeof v === 'string') {
          if (v.toLowerCase() === 'true') coercedAnswers[k] = true;
          else if (v.toLowerCase() === 'false') coercedAnswers[k] = false;
          else coercedAnswers[k] = v;
        } else {
          coercedAnswers[k] = v;
        }
      }
      const fieldCheck = validateFieldAnswers(snapCat.required_fields, activeSnap.fields, coercedAnswers);
      if (!fieldCheck.ok) {
        res.status(400).json({
          error: `Missing or invalid required policy fields: ${fieldCheck.missingOrInvalid.join(', ')}`,
          missing_or_invalid_fields: fieldCheck.missingOrInvalid,
        });
        return;
      }
    }
  }

  // Bounded 2.5s embedding call so submission never stalls on upstream embedding latency
  const embedding = await generateEmbeddingVector(
    `${draft.raw_text} ${draft.description} ${draft.taluka} ${draft.locality}`,
    2500,
  );

  const cat = store.categories.find((c) => c.category_id === draft.category_id) ?? store.categories[0];
  const dept = store.departments.find((d) => d.department_id === cat.department_id) ?? store.departments[0];
  const intakeModel = isGeminiConfigured()
    ? draft.input_mode === 'voice'
      ? 'gemini-helium'
      : 'gemini-3.5-flash-lite'
    : 'deterministic-policy';

  const { ticket, trace, ackMessage, trackingCode } = await store.insertTicketFromDraft(draft, {
    embedding,
    modelName: intakeModel,
    deferLangfuseSync: true,
    citizenId: isAnonymous ? undefined : options.citizenId,
    submissionMode: options.submissionMode,
  });

  // Return ONLY the citizen's own sanitized receipt view and private tracking code (never full app state)
  res.status(201).json({
    ticket: store.toCitizenTicketView(ticket),
    tracking_code: trackingCode,
    ack_message: ackMessage,
  });

  const bgTasks: Array<Promise<unknown>> = [
    store.syncTraceToLangfuse(trace.trace_id).catch((err) => {
      console.warn('[Langfuse background sync]', err instanceof Error ? err.message : err);
    }),
  ];

  if (isGeminiConfigured()) {
    bgTasks.push(
      generateCitizenAckMessage({
        language: ticket.language,
        refNumber: ticket.ref_number,
        departmentName: dept.department_name,
        status: ticket.status,
        slaDays: cat.sla_days,
        isSensitive: ticket.is_sensitive,
        identityHidden: ticket.identity_hidden,
        ragEvidence: ticket.rag_evidence,
      })
        .then((ack) => store.updateNotificationMessage(ticket.ref_number, 'whatsapp', ack.message))
        .catch((err) => {
          console.warn(
            '[gemini-3.5-flash-lite] Background ack skipped:',
            err instanceof Error ? err.message : err,
          );
        }),
    );
  }

  void Promise.allSettled(bgTasks);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to confirm grievance.';
    console.error(`[POST /api/tickets/${options.submissionMode === 'anonymous' ? 'anonymous' : 'confirm'}]`, err);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
}

app.post('/api/tickets/confirm', requireCitizenAuth, confirmLimiter, async (req, res) => {
  await handleConfirmDraft(req, res, {
    citizenId: res.locals.citizenId,
    submissionMode: 'registered',
  });
});

app.post('/api/tickets/anonymous', confirmLimiter, async (req, res) => {
  await handleConfirmDraft(req, res, {
    citizenId: undefined,
    submissionMode: 'anonymous',
  });
});

app.get('/api/tickets/:ref', requireOfficerAuth, (req, res) => {
  const ticket = store.getTicket(req.params.ref);
  if (!ticket) {
    res.status(404).json({ error: `No grievance found with reference ${req.params.ref}.` });
    return;
  }
  const officerEmail = String(res.locals.officerEmail ?? '');
  if (!store.canOfficerAccessTicket(officerEmail, ticket)) {
    res.status(403).json({ error: 'Forbidden: You do not have permission to access this grievance.' });
    return;
  }
  const state = store.getAppState();
  res.json({
    ticket: store.sanitizeTicketForOfficer(ticket),
    trace: state.traces.find((t) => t.trace_id === ticket.trace_id) ?? null,
    audits: state.audit_logs.filter((a) => a.ticket_ref === ticket.ref_number),
    notifications: state.notifications.filter((n) => n.ticket_ref === ticket.ref_number),
  });
});

app.post('/api/tickets/:ref/citizen-action', trackLimiter, async (req, res) => {
  const parsed = CitizenActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid citizen action payload.' });
    return;
  }
  const baseTicket = store.getTicket(req.params.ref);
  if (!baseTicket) {
    res.status(404).json({ error: `Ticket ${req.params.ref} not found.` });
    return;
  }
  const citizenSession = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
  const ownsBySession = Boolean(
    citizenSession && baseTicket.citizen_id && baseTicket.citizen_id === citizenSession.citizenId,
  );
  const ownsByTrackingCode = Boolean(
    parsed.data.tracking_code &&
      store.verifyCitizenOwnership(req.params.ref, parsed.data.tracking_code),
  );
  if (!ownsBySession && !ownsByTrackingCode) {
    res.status(403).json({
      error: 'Unauthorized: sign in as the grievance owner or provide your private tracking code.',
    });
    return;
  }
  const ticket = baseTicket;

  const transition = transitionTicketStatus({
    ticket,
    action: parsed.data.action,
    actor: 'CITIZEN',
    reason: parsed.data.reason,
  });

  if (!transition.ok) {
    res.status(400).json({ error: transition.error });
    return;
  }

  try {
    const updated = store.recordOfficerOrCitizenAction({
      refNumber: ticket.ref_number,
      actor: 'CITIZEN',
      actorName:
        ticket.submission_mode === 'anonymous'
          ? 'Anonymous Citizen'
          : ticket.policy_gate.masked_citizen_id || 'Citizen',
      nextStatus: transition.nextStatus,
      summary: transition.summary,
      note: parsed.data.reason,
      isDispute: parsed.data.action === 'dispute',
      isConfirm: parsed.data.action === 'confirm',
    });
    await store.flushPendingSaves();
    res.json({ ticket: store.toCitizenTicketView(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to persist citizen action.';
    console.error('[POST /api/tickets/:ref/citizen-action]', message);
    res.status(500).json({ error: 'Failed to save ticket update to database.' });
  }
});

const WorkStatusSchema = z.object({
  work_status: z.enum(['working_in_progress', 'delayed', 'completed']),
  remarks: z.string().max(1000).optional(),
});

const CreateTaskSchema = z.object({
  title: z.string().min(3).max(200),
  department_id: z.string().min(1),
  owner: z.string().max(120).optional(),
  deadline_at: z.string().optional(),
  depends_on_task_id: z.string().optional(),
});

const TransitionTaskSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'completed']),
});

const HandoffTaskSchema = z.object({
  to_department_id: z.string().min(1),
  reason: z.string().min(3).max(500),
});

const UploadEvidenceSchema = z.object({
  phase: z.enum(['before', 'after']),
  image_data_url: z.string().min(20).max(15_000_000),
  tracking_code: z.string().min(4).max(64).optional(),
  exif_timestamp: z.string().max(64).optional(),
  exif_gps: z.object({ lat: z.number(), lng: z.number() }).optional(),
});

const ReviewEvidenceSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'needs_more_evidence']),
  reason: z.string().max(500).optional(),
});

app.get('/api/tickets/:ref/evidence', (req, res) => {
  const ticket = store.getTicket(req.params.ref);
  if (!ticket) {
    res.status(404).json({ error: `Ticket ${req.params.ref} not found.` });
    return;
  }
  const officer = verifyOfficerSession(req.headers.authorization);
  if (officer) {
    if (!store.canOfficerAccessTicket(officer.email, ticket)) {
      res.status(403).json({ error: 'Forbidden: You do not have permission to view evidence for this grievance.' });
      return;
    }
    res.json({ items: store.getEvidenceForTicket(req.params.ref) });
    return;
  }
  const citizen = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
  const trackingCode = typeof req.query.tracking_code === 'string' ? req.query.tracking_code : undefined;
  const ownsBySession = Boolean(citizen && ticket.citizen_id && ticket.citizen_id === citizen.citizenId);
  const ownsByCode = Boolean(trackingCode && store.verifyCitizenOwnership(req.params.ref, trackingCode));
  if (!ownsBySession && !ownsByCode) {
    res.status(403).json({ error: 'Unauthorized to view evidence for this grievance.' });
    return;
  }
  // Omit sensitive EXIF GPS and officer identity for citizen view
  const safeItems = store.getEvidenceForTicket(req.params.ref).map(({ exif_gps: _g, reviewed_by: _r, ...rest }) => rest);
  res.json({ items: safeItems });
});

app.post('/api/tickets/:ref/evidence', confirmLimiter, async (req, res) => {
  const parsed = UploadEvidenceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid evidence upload payload.' });
    return;
  }
  const ticket = store.getTicket(req.params.ref);
  if (!ticket) {
    res.status(404).json({ error: `Ticket ${req.params.ref} not found.` });
    return;
  }
  const officer = verifyOfficerSession(req.headers.authorization);
  const citizen = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
  const ownsBySession = Boolean(citizen && ticket.citizen_id && ticket.citizen_id === citizen.citizenId);
  const ownsByCode = Boolean(
    parsed.data.tracking_code && store.verifyCitizenOwnership(req.params.ref, parsed.data.tracking_code),
  );
  if (!officer && !ownsBySession && !ownsByCode) {
    res.status(403).json({ error: 'Unauthorized to upload evidence for this grievance.' });
    return;
  }

  const result = await store.addTicketEvidence({
    ticketRef: req.params.ref,
    phase: parsed.data.phase,
    imageDataUrl: parsed.data.image_data_url,
    exifTimestamp: parsed.data.exif_timestamp ?? null,
    exifGps: parsed.data.exif_gps ?? null,
    actorName: officer?.email || citizen?.email || 'Citizen',
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ item: result.item, items: store.getEvidenceForTicket(req.params.ref) });
});

app.post('/api/evidence/:evidenceId/review', requireOfficerAuth, async (req, res) => {
  const parsed = ReviewEvidenceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid evidence review payload.' });
    return;
  }
  const result = await store.reviewTicketEvidence({
    evidenceId: req.params.evidenceId,
    decision: parsed.data.decision,
    reason: parsed.data.reason,
    officerEmail: res.locals.officerEmail || 'officer',
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ item: result.item, items: store.getEvidenceForTicket(result.item.ticket_ref) });
});

app.get('/api/tickets/:ref/tasks', requireOfficerAuth, (req, res) => {
  const existingTicket = store.getTicket(req.params.ref);
  if (existingTicket && !store.canOfficerAccessTicket(String(res.locals.officerEmail ?? ''), existingTicket)) {
    res.status(403).json({ error: 'Forbidden: Cannot access tasks for a grievance outside your authorized scope.' });
    return;
  }
  const ticket = store.getTicket(req.params.ref);
  if (!ticket) {
    res.status(404).json({ error: `Ticket ${req.params.ref} not found.` });
    return;
  }
  res.json(store.getTasksForTicket(req.params.ref));
});

app.post('/api/tickets/:ref/tasks', requireOfficerAuth, async (req, res) => {
  const parsed = CreateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task creation payload.' });
    return;
  }
  const result = await store.createTicketTask({
    ticketRef: req.params.ref,
    title: parsed.data.title,
    departmentId: parsed.data.department_id,
    owner: parsed.data.owner,
    deadlineAt: parsed.data.deadline_at,
    dependsOnTaskId: parsed.data.depends_on_task_id,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ task: result.task, ...store.getTasksForTicket(req.params.ref) });
});

app.post('/api/tasks/:taskId/transition', requireOfficerAuth, async (req, res) => {
  const parsed = TransitionTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task transition payload.' });
    return;
  }
  const result = await store.transitionTicketTask({
    taskId: req.params.taskId,
    nextStatus: parsed.data.status,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ task: result.task, ...store.getTasksForTicket(result.task.ticket_ref) });
});

app.post('/api/tasks/:taskId/handoff', requireOfficerAuth, async (req, res) => {
  const parsed = HandoffTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task handoff payload.' });
    return;
  }
  const result = await store.handoffTicketTask({
    taskId: req.params.taskId,
    toDepartmentId: parsed.data.to_department_id,
    reason: parsed.data.reason,
    officerEmail: res.locals.officerEmail || 'officer',
  });
  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      loop_detected: result.loopDetected,
      task: result.task,
      handoff: result.handoff,
    });
    return;
  }
  res.json({ task: result.task, handoff: result.handoff });
});

app.post('/api/tickets/:ref/work-status', requireOfficerAuth, async (req, res) => {
  const existingTicket = store.getTicket(req.params.ref);
  if (existingTicket && !store.canOfficerAccessTicket(String(res.locals.officerEmail ?? ''), existingTicket)) {
    res.status(403).json({ error: 'Forbidden: Cannot update grievance outside your authorized scope.' });
    return;
  }
  const parsed = WorkStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid work status payload.' });
    return;
  }
  const result = await store.updateTicketWorkStatus({
    refNumber: req.params.ref,
    workStatus: parsed.data.work_status,
    remarks: parsed.data.remarks,
    officerEmail: res.locals.officerEmail || 'officer',
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({
    ticket: store.sanitizeTicketForOfficer(result.ticket),
    state: store.getAppState(),
  });
});

app.post('/api/tickets/:ref/officer-action', requireOfficerAuth, async (req, res) => {
  const existingTicket = store.getTicket(req.params.ref);
  if (existingTicket && !store.canOfficerAccessTicket(String(res.locals.officerEmail ?? ''), existingTicket)) {
    res.status(403).json({ error: 'Forbidden: Cannot perform action on grievance outside your authorized scope.' });
    return;
  }
  const parsed = OfficerActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid officer action payload.' });
    return;
  }
  const ticket = store.getTicket(req.params.ref);
  if (!ticket) {
    res.status(404).json({ error: `Ticket ${req.params.ref} not found.` });
    return;
  }

  if (parsed.data.action === 'resolve') {
    const resolveCheck = store.canResolveTicket(ticket.ref_number);
    if (!resolveCheck.allowed) {
      res.status(409).json({
        error: `Cannot resolve ${ticket.ref_number}: ${resolveCheck.incompleteTasks.length} linked department task(s) are still incomplete (${resolveCheck.incompleteTasks.map((t) => t.task_id).join(', ')}).`,
      });
      return;
    }
  }

  const transition = transitionTicketStatus({
    ticket,
    action: parsed.data.action,
    actor: 'HUMAN_OFFICER',
    reason: parsed.data.note,
  });

  if (!transition.ok) {
    res.status(400).json({ error: transition.error });
    return;
  }

  try {
    if (parsed.data.action === 'escalate') {
      const dept = store.departments.find((d) => d.department_id === ticket.department_id);
      const currentTier = (ticket.escalation_level ?? 1) as 1 | 2 | 3;
      applyEscalationTransition({
        ticket,
        department: dept,
        existingEvents: [],
        triggerKey: `manual:${ticket.ref_number}:t${currentTier}:${Date.now()}`,
        reason: parsed.data.note || 'Manual escalation by duty officer.',
      });
    }
    const updated = store.recordOfficerOrCitizenAction({
      refNumber: ticket.ref_number,
      actor: 'HUMAN_OFFICER',
      actorName: parsed.data.officerName || res.locals.officerEmail || ticket.assigned_officer,
      nextStatus: transition.nextStatus,
      summary: transition.summary,
      note: parsed.data.note,
    });
    await store.flushPendingSaves();
    res.json({ ticket: store.sanitizeTicketForOfficer(updated), state: store.getAppState() });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to persist officer action.';
    console.error('[POST /api/tickets/:ref/officer-action]', message);
    res.status(500).json({ error: 'Failed to save officer action to database.' });
  }
});

app.post('/api/traces/:traceId/sync-langfuse', requireOfficerAuth, async (req, res) => {
  try {
    const trace = await store.syncTraceToLangfuse(req.params.traceId);
    res.json({ trace, state: store.getAppState() });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sync trace to Langfuse.';
    const status = /not found/i.test(message) ? 404 : /not set|must start with/i.test(message) ? 400 : 502;
    res.status(status).json({ error: message });
  }
});

app.get('/api/analytics/hotspots', requireOfficerAuth, (req, res) => {
  const windowDays = req.query.window_days ? Number(req.query.window_days) : 90;
  const taluka = typeof req.query.taluka === 'string' ? req.query.taluka : undefined;
  const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : undefined;
  const hotspots = store.getRecurringHotspots({
    windowDays: Number.isFinite(windowDays) ? windowDays : 90,
    taluka,
    categoryId,
  });
  res.json({ hotspots });
});

const HotspotReviewSchema = z.object({
  decision: z.enum(['approved_inspection', 'dismissed']),
  remarks: z.string().max(500).optional(),
});

app.post('/api/analytics/hotspots/:hotspotId/review', requireOfficerAuth, async (req, res) => {
  const parsed = HotspotReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hotspot review payload.' });
    return;
  }
  const review = await store.reviewHotspot({
    hotspotId: req.params.hotspotId,
    decision: parsed.data.decision,
    remarks: parsed.data.remarks,
    officerEmail: res.locals.officerEmail || 'officer',
  });
  res.json({ review });
});

app.post('/api/escalations/check', requireOfficerAuth, async (_req, res) => {
  try {
    const result = await store.processEscalationChecks();
    res.json({ ...result, state: store.getAppState() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Escalation check failed.' });
  }
});

app.post('/api/reset-demo', requireOfficerAuth, async (_req, res) => {
  try {
    res.json(await store.resetDemoState());
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to reset demo data.';
    console.error('[POST /api/reset-demo]', message);
    res.status(500).json({ error: 'Failed to reset database state.' });
  }
});

async function startServer() {
  await store.init();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`JanSetu server listening on http://localhost:${PORT}`);
  });

  const silentCheckTimer = setInterval(() => {
    void store.processSilentCitizenChecks().catch((err) => {
      console.warn('[SilentCitizenCheck]', err instanceof Error ? err.message : err);
    });
    void store.processEscalationChecks().catch((err) => {
      console.warn('[EscalationCheck]', err instanceof Error ? err.message : err);
    });
  }, 15 * 60_000);

  const notificationRetryTimer = setInterval(() => {
    void import('./server/externalNotifier')
      .then(({ processNotificationRetries }) => processNotificationRetries())
      .catch((err) => {
        console.warn('[NotificationRetry]', err instanceof Error ? err.message : err);
      });
  }, 5_000);

  const shutdown = async () => {
    clearInterval(silentCheckTimer);
    clearInterval(notificationRetryTimer);
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

void startServer();
