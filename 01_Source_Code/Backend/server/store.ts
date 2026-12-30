import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEMO_SCENARIOS,
  SEED_CATEGORIES,
  SEED_DEPARTMENTS,
  TALUKAS,
  categoriesToCsv,
  departmentsToCsv,
  generateHistoricalGrievances,
  historyToCsv,
} from '../src/core/csvSeed';
import {
  detectDuplicateGroup,
  evaluatePolicyGate,
  maskCitizenIdentity,
  predictSlaRisk,
  retrieveSimilarCases,
} from '../src/core/grievanceLogic';
import type {
  AppStatePayload,
  AuditLogEntry,
  CitizenAccount,
  CitizenDraftRecord,
  CitizenNotification,
  CitizenTicketView,
  Department,
  DraftComplaint,
  EvidenceHumanDecision,
  EvidenceItem,
  EvidencePhase,
  GrievanceCategory,
  GrievanceTask,
  GrievanceTaskStatus,
  HistoricalGrievance,
  HotspotReviewDecision,
  HotspotReviewRecord,
  IncidentGroup,
  NotificationEvent,
  OverviewMetrics,
  PipelineTrace,
  PolicyVersionRecord,
  PublicBootstrapPayload,
  PublicCitizenProfile,
  TaskHandoff,
  Ticket,
  WorkStatus,
  WorkStatusHistoryEntry,
  TraceSpan,
  WebhookEvent,
} from '../src/core/types';
import {
  generateTrackingCode,
  hashPassword,
  hashTrackingCode,
  sha256Hex,
  timingSafeEqualHex,
  verifyPassword,
  verifyTrackingCode,
} from './auth';
import { isGeminiConfigured } from './gemini';
import { applyEscalationTransition } from './escalationEngine';
import { assessEvidence } from './evidenceVerifier';
import { analyzeRecurringHotspots } from './hotspotAnalyzer';
import { evaluateLocalRule, type PolicySnapshot } from './policySnapshotLoader';
import { assignEligibleOfficer, validateAndRouteClassification } from './departmentRouter';
import { normalizeIndianMobile, sendExternalNotification } from './externalNotifier';
import { calculatePriorityDeadlineIso } from './escalationEngine';
import {
  canResolveParentTicket,
  createTask,
  handoffTask,
  transitionTask,
} from './taskOrchestrator';
import {
  createInitialV1Policy,
  getEffectiveCategories,
  recalculateTicketSlaForPolicy,
  validateSequentialPolicyUpdate,
} from './policyEngine';
import { PostgresDatabase, type DatabaseState } from './postgres';
import { detectPromptInjection, redactPii } from './securityGuard';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'jansetu_db.json');

export class GrievanceStore {
  public readonly categories: GrievanceCategory[] = SEED_CATEGORIES;
  public readonly departments: Department[] = SEED_DEPARTMENTS;
  public readonly history: HistoricalGrievance[] = generateHistoricalGrievances(800);
  private db: DatabaseState;
  private pgDb: PostgresDatabase | null = null;
  private storageBackend: 'postgres' | 'json_file' = 'json_file';
  private storageError: string | undefined;
  private saveChain: Promise<void> = Promise.resolve();
  private silentCheckRunning = false;
  private escalationCheckRunning = false;

  constructor() {
    this.ensureCsvFiles();
    this.db = this.createEmptyState();
  }

  private createEmptyState(): DatabaseState {
    return {
      sequence: 1000,
      incident_sequence: 100,
      tickets: [],
      incident_groups: [],
      audit_logs: [],
      traces: [],
      webhooks: [],
      notifications: [],
      officer_auth: null,
      policy_versions: [createInitialV1Policy(this.categories)],
      citizens: [],
      citizen_notifications: [],
      escalation_events: [],
      grievance_tasks: [],
      task_handoffs: [],
      evidence_items: [],
      citizen_drafts: [],
      hotspot_reviews: [],
    };
  }

  public toPublicCitizen(c: CitizenAccount): PublicCitizenProfile {
    const { password_hash: _ph, ...pub } = c;
    return pub;
  }

  public async registerCitizen(input: {
    full_name: string;
    mobile: string;
    email: string;
    password: string;
    address: string;
    district: string;
    taluka: string;
    ward_number?: string;
  }): Promise<{ ok: true; citizen: PublicCitizenProfile } | { ok: false; status: number; error: string }> {
    const email = input.email.trim().toLowerCase();
    const mobile = input.mobile.trim().replace(/\s+/g, '');
    const list = this.db.citizens ?? [];
    if (list.some((c) => c.email.toLowerCase() === email)) {
      return { ok: false, status: 409, error: 'An account with this email already exists.' };
    }
    if (list.some((c) => c.mobile === mobile)) {
      return { ok: false, status: 409, error: 'An account with this mobile number already exists.' };
    }
    const citizen: CitizenAccount = {
      citizen_id: `CIT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      full_name: input.full_name.trim(),
      mobile,
      email,
      password_hash: hashPassword(input.password),
      address: input.address.trim(),
      district: input.district.trim(),
      taluka: input.taluka.trim(),
      ward_number: input.ward_number?.trim() || undefined,
      created_at: new Date().toISOString(),
    };
    this.db.citizens = [citizen, ...list];
    await this.persist();
    return { ok: true, citizen: this.toPublicCitizen(citizen) };
  }

  public loginCitizen(
    identifier: string,
    password: string,
  ): { ok: true; citizen: PublicCitizenProfile } | { ok: false; error: string } {
    const clean = identifier.trim().toLowerCase();
    const cleanMobile = identifier.trim().replace(/\s+/g, '');
    const list = this.db.citizens ?? [];
    const found = list.find(
      (c) => c.email.toLowerCase() === clean || c.mobile === cleanMobile,
    );
    if (!found || !verifyPassword(password, found.password_hash)) {
      return { ok: false, error: 'Invalid email/mobile or password.' };
    }
    return { ok: true, citizen: this.toPublicCitizen(found) };
  }

  public getCitizenProfile(citizenId: string): PublicCitizenProfile | null {
    const found = (this.db.citizens ?? []).find((c) => c.citizen_id === citizenId);
    return found ? this.toPublicCitizen(found) : null;
  }

  public getCitizenTickets(citizenId: string): CitizenTicketView[] {
    return this.db.tickets
      .filter((t) => t.citizen_id === citizenId)
      .map((t) => this.toCitizenTicketView(t));
  }

  public createCitizenNotification(params: {
    citizenId?: string;
    ticketRef: string;
    title: string;
    statusUpdate: string;
    explanation: string;
    eventKey: string;
  }): CitizenNotification | null {
    if (!params.citizenId) return null;
    const list = this.db.citizen_notifications ?? [];
    if (list.some((n) => n.event_key === params.eventKey)) {
      return null; // Deduplicate same status transition
    }
    const notif: CitizenNotification = {
      notification_id: `CNTF-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      citizen_id: params.citizenId,
      ticket_ref: params.ticketRef,
      title: params.title,
      status_update: params.statusUpdate,
      explanation: params.explanation,
      created_at: new Date().toISOString(),
      read: false,
      event_key: params.eventKey,
    };
    this.db.citizen_notifications = [notif, ...list];

    const citizen = (this.db.citizens ?? []).find((c) => c.citizen_id === params.citizenId);
    const mobile = citizen?.mobile ? normalizeIndianMobile(citizen.mobile) : null;
    if (mobile) {
      void sendExternalNotification({
        eventKey: params.eventKey,
        ticketRef: params.ticketRef,
        channel: 'sms',
        recipient: mobile,
        subject: params.title,
        body: `${params.title}: ${params.explanation}`,
      }).catch(() => undefined);
    }
    if (citizen?.email && citizen.email.includes('@')) {
      void sendExternalNotification({
        eventKey: params.eventKey,
        ticketRef: params.ticketRef,
        channel: 'email',
        recipient: citizen.email,
        subject: params.title,
        body: `${params.title}\n\n${params.explanation}`,
      }).catch(() => undefined);
    }

    return notif;
  }

  public getCitizenNotifications(citizenId: string): {
    notifications: CitizenNotification[];
    unread_count: number;
  } {
    const notifications = (this.db.citizen_notifications ?? []).filter(
      (n) => n.citizen_id === citizenId,
    );
    return {
      notifications,
      unread_count: notifications.filter((n) => !n.read).length,
    };
  }

  public async markCitizenNotificationRead(
    citizenId: string,
    notificationId: string,
  ): Promise<boolean> {
    const list = this.db.citizen_notifications ?? [];
    const target = list.find(
      (n) => n.notification_id === notificationId && n.citizen_id === citizenId,
    );
    if (!target) return false;
    target.read = true;
    await this.persist();
    return true;
  }

  public async markAllCitizenNotificationsRead(citizenId: string): Promise<number> {
    const list = this.db.citizen_notifications ?? [];
    let count = 0;
    for (const n of list) {
      if (n.citizen_id === citizenId && !n.read) {
        n.read = true;
        count += 1;
      }
    }
    if (count > 0) await this.persist();
    return count;
  }

  public getPolicyHistory(): PolicyVersionRecord[] {
    if (!this.db.policy_versions || this.db.policy_versions.length === 0) {
      this.db.policy_versions = [createInitialV1Policy(this.categories)];
    }
    return [...this.db.policy_versions].sort((a, b) => a.version - b.version);
  }

  public getActivePolicy(): PolicyVersionRecord {
    const history = this.getPolicyHistory();
    return history.find((p) => p.status === 'active') ?? history[history.length - 1];
  }

  public getEffectiveCategories(): GrievanceCategory[] {
    return getEffectiveCategories(this.categories, this.getActivePolicy());
  }

  public async importPolicySnapshot(
    snapshot: PolicySnapshot,
    actorEmail: string,
  ): Promise<{ policy: PolicyVersionRecord; idempotent: boolean }> {
    const history = this.getPolicyHistory();
    const idempotencyKey = `policy-snapshot-v${snapshot.version}`;
    const existing = history.find((p) => p.idempotency_key === idempotencyKey || p.version === snapshot.version);
    if (existing) {
      return { policy: existing, idempotent: true };
    }

    const nowIso = new Date().toISOString();
    const newPolicy: PolicyVersionRecord = {
      version: snapshot.version,
      label: `V${snapshot.version} — Imported Policy Snapshot`,
      summary: `Imported ${snapshot.departments.length} departments, ${snapshot.categories.length} categories, ${snapshot.local_rules.length} local rules, ${snapshot.fields.length} fields.`,
      status: 'imported',
      applied_at: nowIso,
      applied_by: actorEmail,
      idempotency_key: idempotencyKey,
      schema_config: {
        category_overrides: [],
        required_fields: snapshot.fields.map((f) => ({
          key: f.field_id,
          label: f.field_id.replace(/_/g, ' '),
          question: f.prompt,
          required: false,
        })),
      },
      snapshot,
      affected_tickets_count: 0,
    };

    this.db.policy_versions = [...history, newPolicy];
    await this.persist();
    return { policy: newPolicy, idempotent: false };
  }

  public async activatePolicyVersion(
    version: number,
    actorEmail: string,
  ): Promise<{ ok: true; policy: PolicyVersionRecord } | { ok: false; status: number; error: string }> {
    const history = this.getPolicyHistory();
    const target = history.find((p) => p.version === version);
    if (!target) {
      return { ok: false, status: 404, error: `Policy version V${version} not found.` };
    }
    for (const pv of history) {
      if (pv.status === 'active') pv.status = 'superseded';
    }
    target.status = 'active';
    target.applied_at = new Date().toISOString();
    target.applied_by = actorEmail;
    await this.persist();
    return { ok: true, policy: target };
  }

  public async applyPolicyUpdate(
    payload: unknown,
    actorEmail: string,
  ): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    policy?: PolicyVersionRecord;
    idempotent?: boolean;
    recalculated_tickets?: number;
  }> {
    const history = this.getPolicyHistory();
    const validCategoryIds = new Set(this.categories.map((c) => c.category_id));
    const validDepartmentIds = new Set(this.departments.map((d) => d.department_id));

    const validation = validateSequentialPolicyUpdate({
      payload,
      history,
      validCategoryIds,
      validDepartmentIds,
    });

    if (!validation.ok) {
      return { ok: false, status: validation.status, error: validation.error };
    }

    if (validation.idempotentExisting) {
      return {
        ok: true,
        status: 200,
        policy: validation.idempotentExisting,
        idempotent: true,
        recalculated_tickets: 0,
      };
    }

    const { parsed } = validation;
    const nowIso = new Date().toISOString();
    const idempotencyKey = parsed.idempotency_key ?? `policy-v${parsed.version}-${Date.now()}`;

    for (const pv of history) {
      if (pv.status === 'active') {
        pv.status = 'superseded';
      }
    }

    const newPolicy: PolicyVersionRecord = {
      version: parsed.version,
      label: parsed.label,
      summary: parsed.summary,
      status: 'active',
      applied_at: nowIso,
      applied_by: actorEmail,
      idempotency_key: idempotencyKey,
      schema_config: {
        category_overrides: parsed.category_overrides,
        required_fields: parsed.required_fields,
      },
      affected_tickets_count: 0,
    };

    const effectiveCats = getEffectiveCategories(this.categories, newPolicy);
    const catMap = new Map(effectiveCats.map((c) => [c.category_id, c]));
    const deptMap = new Map(this.departments.map((d) => [d.department_id, d]));

    let recalculatedCount = 0;
    const updatedTicketRefs: string[] = [];
    const newAuditIds: string[] = [];

    for (const ticket of this.db.tickets) {
      if (ticket.status === 'resolved' || ticket.status === 'auto_resolved') continue;
      const updatedCat = catMap.get(ticket.category_id);
      if (!updatedCat) continue;

      const slaResult = recalculateTicketSlaForPolicy({
        ticket,
        updatedCategory: updatedCat,
      });

      const deptChanged = ticket.department_id !== updatedCat.department_id;
      if (deptChanged) {
        const newDept = deptMap.get(updatedCat.department_id);
        if (newDept) {
          ticket.department_id = newDept.department_id;
          ticket.department_name = newDept.department_name;
        }
      }

      if (slaResult.updated || deptChanged) {
        recalculatedCount += 1;
        ticket.updated_at = nowIso;
        updatedTicketRefs.push(ticket.ref_number);

        const auditId = `AUD-POL-${parsed.version}-${ticket.ref_number}`;
        const auditEntry: AuditLogEntry = {
          audit_id: auditId,
          ticket_ref: ticket.ref_number,
          actor: 'AI_SYSTEM',
          actor_name: actorEmail,
          model: 'policy-engine-v1',
          confidence: 1,
          timestamp: nowIso,
          action: `POLICY_V${parsed.version}_APPLIED`,
          reasoning: `Policy V${parsed.version} applied. Previous SLA: ${slaResult.previousSlaDays}d (${slaResult.previousRemainingHours}h rem) -> New SLA: ${slaResult.newSlaDays}d (${slaResult.newRemainingHours}h rem). Original ID and created_at preserved.`,
        
        };
        this.db.audit_logs.unshift(auditEntry);
        newAuditIds.push(auditId);
      }
    }

    newPolicy.affected_tickets_count = recalculatedCount;
    this.db.policy_versions = [...history, newPolicy];

    await this.persist({
      delta: {
        ticketRefs: updatedTicketRefs,
        auditIds: newAuditIds,
      },
    });

    return {
      ok: true,
      status: 201,
      policy: newPolicy,
      idempotent: false,
      recalculated_tickets: recalculatedCount,
    };
  }

  public getOfficerAuthStatus(): { needs_setup: boolean; env_configured: boolean } {
    const envPassword = (process.env.OFFICER_ADMIN_PASSWORD ?? '').trim();
    if (envPassword.length > 0) {
      return { needs_setup: false, env_configured: true };
    }
    if (this.db.officer_auth?.password_hash) {
      return { needs_setup: false, env_configured: false };
    }
    return { needs_setup: true, env_configured: false };
  }

  public async claimInitialOfficerAuth(
    email: string,
    password: string,
  ): Promise<{ email: string }> {
    const status = this.getOfficerAuthStatus();
    if (status.env_configured) {
      throw new Error('Officer login is already configured via server environment variables.');
    }
    if (!status.needs_setup) {
      throw new Error('Officer account has already been set up. Please sign in.');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid officer email address.');
    }
    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }
    this.db.officer_auth = {
      email: cleanEmail,
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    await this.persist({ delta: { includeOfficerAuth: true } });
    return { email: cleanEmail };
  }

  public verifyOfficerLogin(email: string, password: string): { ok: boolean; email?: string } {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return { ok: false };

    const envPassword = (process.env.OFFICER_ADMIN_PASSWORD ?? '').trim();
    if (envPassword.length > 0) {
      const expectedEmail = (process.env.OFFICER_ADMIN_EMAIL ?? 'officer@jansetu.local')
        .trim()
        .toLowerCase();
      const emailMatches = cleanEmail === expectedEmail;
      const passwordMatches = timingSafeEqualHex(sha256Hex(password), sha256Hex(envPassword));
      if (emailMatches && passwordMatches) {
        return { ok: true, email: expectedEmail };
      }
    }
    this.ensureOfficersSeeded();
    const subAccount = this.departmentOfficers.find(
      (o) => o.email.toLowerCase() === cleanEmail && o.available && (o as unknown as { password_hash?: string }).password_hash,
    ) as (import('../src/core/types').DepartmentOfficerProfile & { password_hash?: string }) | undefined;
    if (subAccount?.password_hash) {
      const isScrypt = subAccount.password_hash.includes(':');
      const matched = isScrypt
        ? verifyPassword(password, subAccount.password_hash)
        : timingSafeEqualHex(sha256Hex(password), subAccount.password_hash);
      if (matched) {
        if (!isScrypt) {
          subAccount.password_hash = hashPassword(password);
        }
        return { ok: true, email: subAccount.email };
      }
    }
    if (envPassword.length > 0) {
      return { ok: false };
    }

    const record = this.db.officer_auth;
    if (!record?.password_hash) return { ok: false };
    const emailMatches = cleanEmail === record.email.toLowerCase();
    const passwordMatches = verifyPassword(password, record.password_hash);
    if (emailMatches && passwordMatches) {
      return { ok: true, email: record.email };
    }
    return { ok: false };
  }

  public sanitizeTicketForOfficer(ticket: Ticket): Ticket {
    const {
      citizen_access_hash: _hash,
      embedding: _emb,
      citizen_id: _cid,
      ...safe
    } = ticket;
    const submissionMode =
      ticket.submission_mode ?? (ticket.citizen_id ? 'registered' : 'anonymous');
    const maskedId = ticket.policy_gate?.masked_citizen_id || 'CIT-PROTECTED';
    return {
      ...safe,
      submission_mode: submissionMode,
      citizen_display_name:
        submissionMode === 'anonymous' ? 'Anonymous Citizen' : maskedId,
      citizen_contact_masked:
        submissionMode === 'anonymous' ? 'ANONYMOUS' : 'HIDDEN-FOR-PRIVACY',
    };
  }

  public toCitizenTicketView(ticket: Ticket): CitizenTicketView {
    return {
      ref_number: ticket.ref_number,
      citizen_id: ticket.citizen_id,
      submission_mode:
        ticket.submission_mode ?? (ticket.citizen_id ? 'registered' : 'anonymous'),
      escalation_level: ticket.escalation_level,
      escalation_deadline_at: ticket.escalation_deadline_at,
      requires_human_intervention: ticket.requires_human_intervention,
      work_status: ticket.work_status,
      work_status_remarks: ticket.work_status_remarks,
      work_status_updated_at: ticket.work_status_updated_at,
      work_status_history: (ticket.work_status_history ?? []).map((w) => ({
        ...w,
        updated_by: 'Department Officer',
      })),
      escalation_history: (this.db.escalation_events ?? [])
        .filter((e) => e.ticket_ref === ticket.ref_number)
        .map((e) => ({
          event_id: e.event_id,
          from_tier: e.from_tier,
          to_tier: e.to_tier,
          new_deadline_at: e.new_deadline_at,
          reason: e.reason,
          created_at: e.created_at,
        })),
      created_at: ticket.created_at,
      updated_at: ticket.updated_at,
      status: ticket.status,
      language: ticket.language,
      description: ticket.description,
      category_name: ticket.category_name,
      subcategory: ticket.subcategory,
      department_name: ticket.department_name,
      taluka: ticket.taluka,
      locality: ticket.locality,
      citizen_display_name: ticket.citizen_display_name,
      is_sensitive: ticket.is_sensitive,
      identity_hidden: ticket.identity_hidden,
      sla_days: ticket.sla_prediction.sla_days,
      resolution_note: ticket.resolution_note,
      dispute_reason: ticket.dispute_reason,
      citizen_confirmed: ticket.citizen_confirmed,
    };
  }

  public getStorageBackend(): 'postgres' | 'json_file' {
    return this.storageBackend;
  }

  public getStorageError(): string | undefined {
    return this.storageError;
  }

  private formatPostgresInitError(databaseUrl: string, err: unknown): string {
    let host = '';
    try {
      host = new URL(databaseUrl).hostname;
    } catch {
      return 'DATABASE_URL is not a valid PostgreSQL connection string.';
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/ENOTFOUND/i.test(rawMsg) && /^dpg-[a-z0-9-]+$/i.test(host)) {
      return `Cannot resolve Render internal host "${host}" from this network. Use Render's External Database URL (ending in .render.com) outside Render, or remove DATABASE_URL here to use local storage.`;
    }
    if (/ENOTFOUND/i.test(rawMsg)) {
      return `Could not resolve PostgreSQL host "${host}". Check DATABASE_URL.`;
    }
    if (/ECONNREFUSED|ETIMEDOUT|timeout/i.test(rawMsg)) {
      return `Could not connect to PostgreSQL host "${host}". Verify the database is running and accessible from this network.`;
    }
    return `PostgreSQL connection failed at "${host}". Verify DATABASE_URL and SSL settings.`;
  }

  public async init(): Promise<void> {
    const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
    if (databaseUrl) {
      const candidate = new PostgresDatabase(databaseUrl);
      try {
        await candidate.initSchema();
        this.pgDb = candidate;
        this.storageBackend = 'postgres';
        this.storageError = undefined;
        const loaded = await candidate.loadState();
        if (loaded) {
          const sanitized = this.sanitizeLoadedTraces(loaded);
          this.db = loaded;
          if (sanitized) {
            await this.persist();
          }
        } else {
          this.seedDemoRecords();
          await this.persist({ replaceAll: true });
        }
        console.log('JanSetu storage ready: PostgreSQL');
        return;
      } catch (err) {
        await candidate.close().catch(() => undefined);
        this.pgDb = null;
        this.storageError = this.formatPostgresInitError(databaseUrl, err);
        console.warn(`[JanSetu DB] ${this.storageError} Falling back to local JSON storage.`);
      }
    } else {
      this.storageError = undefined;
    }

    this.storageBackend = 'json_file';
    this.db = this.loadOrSeedJsonDatabase();
    console.log('JanSetu storage ready: local JSON file (data/jansetu_db.json)');
  }

  public async close(): Promise<void> {
    await this.flushPendingSaves();
    if (this.pgDb) {
      await this.pgDb.close();
      this.pgDb = null;
    }
  }

  private ensureCsvFiles(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const files: Array<{ name: string; content: string }> = [
      { name: 'grievance_category_master.csv', content: categoriesToCsv(this.categories) },
      { name: 'department_directory.csv', content: departmentsToCsv(this.departments) },
      { name: 'mock_grievance_history.csv', content: historyToCsv(this.history) },
    ];
    for (const file of files) {
      const target = path.join(DATA_DIR, file.name);
      if (!fs.existsSync(target)) {
        fs.writeFileSync(target, file.content, 'utf-8');
      }
    }
  }

  public getCsvContent(datasetName: string): { filename: string; content: string } | null {
    if (datasetName === 'categories' || datasetName === 'grievance_category_master.csv') {
      return {
        filename: 'grievance_category_master.csv',
        content: categoriesToCsv(this.categories),
      };
    }
    if (datasetName === 'departments' || datasetName === 'department_directory.csv') {
      return {
        filename: 'department_directory.csv',
        content: departmentsToCsv(this.departments),
      };
    }
    if (datasetName === 'history' || datasetName === 'mock_grievance_history.csv') {
      return {
        filename: 'mock_grievance_history.csv',
        content: historyToCsv(this.history),
      };
    }
    return null;
  }

  private persist(options?: {
    replaceAll?: boolean;
    delta?: {
      includeMeta?: boolean;
      includeOfficerAuth?: boolean;
      ticketRefs?: string[];
      incidentIds?: string[];
      auditIds?: string[];
      traceIds?: string[];
      webhookIds?: string[];
      notificationIds?: string[];
    };
  }): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(this.db)) as DatabaseState;
    if (this.pgDb) {
      const pg = this.pgDb;
      const job = this.saveChain
        .catch(() => undefined)
        .then(() =>
          options?.delta && !options?.replaceAll
            ? pg.saveDelta(snapshot, options.delta)
            : pg.saveState(snapshot, { replaceAll: options?.replaceAll }),
        );
      this.saveChain = job;
      return job;
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(snapshot, null, 2), 'utf-8');
    return Promise.resolve();
  }

  public async flushPendingSaves(): Promise<void> {
    await this.saveChain;
  }

  public async updateNotificationMessage(
    ticketRef: string,
    channel: NotificationEvent['channel'],
    message: string,
  ): Promise<void> {
    const target = this.db.notifications.find(
      (n) => n.ticket_ref === ticketRef && n.channel === channel,
    );
    if (target) {
      target.message = message;
      await this.persist({ delta: { notificationIds: [target.notification_id] } });
    }
  }

  private maskContact(contact?: string): string {
    const clean = (contact ?? '').trim();
    if (!clean) return '+91-*****-0000';
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 4) return '+91-*****-' + digits;
    return `+91-*****-${digits.slice(-4)}`;
  }

  private toOtelTraceId(id: string): string {
    return crypto.createHash('sha256').update(`trace:${id}`).digest('hex').slice(0, 32);
  }

  private toOtelSpanId(id: string): string {
    return crypto.createHash('sha256').update(`span:${id}`).digest('hex').slice(0, 16);
  }

  private toUnixNano(ms: number): string {
    const safeMs = Number.isFinite(ms) && ms > 0 ? Math.round(ms) : Date.now();
    return String(BigInt(safeMs) * 1000000n);
  }

  public getLangfuseConfigStatus(): {
    configured: boolean;
    issue?: string;
    host: string;
    projectId?: string;
    resolvedProjectId?: string;
    authMode?: 'bearer' | 'basic';
  } {
    const pub = (process.env.LANGFUSE_PUBLIC_KEY ?? '').trim();
    const sec = (process.env.LANGFUSE_SECRET_KEY ?? '').trim();
    const host = (
      process.env.LANGFUSE_BASE_URL ||
      process.env.LANGFUSE_HOST ||
      'https://cloud.langfuse.com'
    )
      .trim()
      .replace(/\/$/, '');
    const projectId = (process.env.LANGFUSE_PROJECT_ID ?? '').trim() || undefined;
    const isClassicPublicKey = pub.startsWith('pk-lf-');
    const isValidProjectId = (val?: string): val is string =>
      Boolean(val && /^[a-z0-9_-]{8,}$/i.test(val));
    const resolvedProjectId = isValidProjectId(projectId)
      ? projectId
      : !isClassicPublicKey && isValidProjectId(pub)
        ? pub
        : undefined;

    if (!sec || (!pub && !projectId)) {
      return {
        configured: false,
        host,
        projectId,
        resolvedProjectId,
        issue:
          'Set LANGFUSE_SECRET_KEY along with LANGFUSE_PROJECT_ID (or LANGFUSE_PUBLIC_KEY) in runtime environment (Settings > Secrets or .env).',
      };
    }
    return {
      configured: true,
      host,
      projectId,
      resolvedProjectId,
      authMode: isClassicPublicKey ? 'basic' : 'bearer',
    };
  }

  private buildVerifiedLangfuseUrl(
    otelTraceId: string,
    host: string,
    projectId?: string,
  ): string {
    if (projectId) {
      return `${host}/project/${encodeURIComponent(projectId)}/traces/${encodeURIComponent(otelTraceId)}`;
    }
    return `${host}/trace/${encodeURIComponent(otelTraceId)}`;
  }

  public async emitLangfuseTrace(
    trace: PipelineTrace,
  ): Promise<{ synced: boolean; error?: string }> {
    const cfg = this.getLangfuseConfigStatus();
    const attemptedAt = new Date().toISOString();
    trace.langfuse_last_attempt_at = attemptedAt;

    if (!cfg.configured) {
      trace.langfuse_synced = false;
      trace.langfuse_error = cfg.issue;
      trace.langfuse_url = `#trace-${trace.trace_id}`;
      return { synced: false, error: cfg.issue };
    }

    const pub = (process.env.LANGFUSE_PUBLIC_KEY ?? '').trim();
    const sec = (process.env.LANGFUSE_SECRET_KEY ?? '').trim();

    try {
      const otelTraceId = this.toOtelTraceId(trace.trace_id);
      const rootSpanId = this.toOtelSpanId(`root:${trace.trace_id}`);

      const childSpans = trace.spans.map((span, idx) => {
        const startMs = Date.parse(span.started_at) || Date.parse(trace.created_at) || Date.now();
        const endMs = startMs + Math.max(1, span.duration_ms);
        const isGeneration = Boolean(span.model && span.model.toLowerCase().includes('gemini'));
        const attributes: Array<{
          key: string;
          value: { stringValue?: string; boolValue?: boolean; intValue?: string };
        }> = [
          { key: 'langfuse.observation.type', value: { stringValue: isGeneration ? 'generation' : 'span' } },
          { key: 'langfuse.observation.input', value: { stringValue: span.input_summary } },
          { key: 'langfuse.observation.output', value: { stringValue: span.output_summary } },
          {
            key: 'langfuse.observation.level',
            value: {
              stringValue:
                span.status === 'blocked' ? 'ERROR' : span.status === 'warning' ? 'WARNING' : 'DEFAULT',
            },
          },
          { key: 'langfuse.observation.metadata.stage', value: { stringValue: span.stage } },
          { key: 'langfuse.observation.metadata.status', value: { stringValue: span.status } },
          { key: 'langfuse.observation.metadata.span_id', value: { stringValue: span.span_id } },
        ];
        if (span.model) {
          attributes.push({ key: 'langfuse.observation.model.name', value: { stringValue: span.model } });
        }
        return {
          traceId: otelTraceId,
          spanId: this.toOtelSpanId(`${trace.trace_id}:${span.span_id}:${idx}`),
          parentSpanId: rootSpanId,
          name: span.name,
          kind: 1,
          startTimeUnixNano: this.toUnixNano(startMs),
          endTimeUnixNano: this.toUnixNano(endMs),
          attributes,
          status: { code: span.status === 'blocked' ? 2 : 1 },
          _startMs: startMs,
          _endMs: endMs,
        };
      });

      const fallbackStartMs = Date.parse(trace.created_at) || Date.now();
      const rootStartMs =
        childSpans.length > 0 ? Math.min(...childSpans.map((s) => s._startMs)) : fallbackStartMs;
      const rootEndMs =
        childSpans.length > 0
          ? Math.max(...childSpans.map((s) => s._endMs))
          : fallbackStartMs + Math.max(1, trace.total_duration_ms);
      const hasBlocked = trace.spans.some((s) => s.status === 'blocked');

      const rootSpan = {
        traceId: otelTraceId,
        spanId: rootSpanId,
        name: `jansetu-grievance-pipeline:${trace.ticket_ref}`,
        kind: 1,
        startTimeUnixNano: this.toUnixNano(rootStartMs),
        endTimeUnixNano: this.toUnixNano(Math.max(rootEndMs, rootStartMs + 1)),
        attributes: [
          {
            key: 'langfuse.trace.name',
            value: { stringValue: `jansetu-grievance-pipeline:${trace.ticket_ref}` },
          },
          { key: 'langfuse.trace.public', value: { boolValue: true } },
          { key: 'langfuse.observation.type', value: { stringValue: 'chain' } },
          {
            key: 'langfuse.observation.input',
            value: { stringValue: trace.spans[0]?.input_summary ?? `Ticket ${trace.ticket_ref}` },
          },
          {
            key: 'langfuse.observation.output',
            value: {
              stringValue:
                trace.spans[trace.spans.length - 1]?.output_summary ?? `Completed ${trace.ticket_ref}`,
            },
          },
          { key: 'langfuse.trace.metadata.ticket_ref', value: { stringValue: trace.ticket_ref } },
          { key: 'langfuse.trace.metadata.trace_id', value: { stringValue: trace.trace_id } },
          {
            key: 'langfuse.trace.metadata.total_duration_ms',
            value: { intValue: String(Math.round(trace.total_duration_ms)) },
          },
        ],
        status: { code: hasBlocked ? 2 : 1 },
      };

      const otlpPayload = {
        resourceSpans: [
          {
            resource: {
              attributes: [
                { key: 'service.name', value: { stringValue: 'jansetu-grievance-ecosystem' } },
              ],
            },
            scopeSpans: [
              {
                scope: { name: 'jansetu-pipeline', version: '1.0.0' },
                spans: [
                  rootSpan,
                  ...childSpans.map(({ _startMs: _s, _endMs: _e, ...rest }) => rest),
                ],
              },
            ],
          },
        ],
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-langfuse-ingestion-version': '4',
      };
      if (cfg.authMode === 'basic') {
        headers.Authorization = `Basic ${Buffer.from(`${pub}:${sec}`).toString('base64')}`;
        if (cfg.resolvedProjectId) {
          headers['langfuse-project-id'] = cfg.resolvedProjectId;
        }
      } else {
        headers.Authorization = `Bearer ${sec}`;
        if (cfg.resolvedProjectId) {
          headers['langfuse-project-id'] = cfg.resolvedProjectId;
        }
      }

      const res = await fetch(`${cfg.host}/api/public/otel/v1/traces`, {
        method: 'POST',
        headers,
        body: JSON.stringify(otlpPayload),
        signal: AbortSignal.timeout(8000),
      });

      const rawBody = await res.text();
      if (!res.ok) {
        const authHint =
          cfg.authMode === 'bearer'
            ? ' Verify LANGFUSE_SECRET_KEY (sk-lf-...) and langfuse-project-id match your project at this region host.'
            : ' Verify LANGFUSE_PUBLIC_KEY (pk-lf-...) and LANGFUSE_SECRET_KEY (sk-lf-...) match your project at this region host.';
        const msg =
          res.status === 401 || res.status === 403
            ? `Langfuse rejected credentials at ${cfg.host} (HTTP ${res.status}).${authHint}`
            : `Langfuse OTEL ingestion failed at ${cfg.host} (HTTP ${res.status}): ${rawBody.slice(0, 220)}`;
        trace.langfuse_synced = false;
        trace.langfuse_error = msg;
        trace.langfuse_url = `#trace-${trace.trace_id}`;
        console.warn('[Langfuse]', msg);
        return { synced: false, error: msg };
      }

      let parsedBody: { partialSuccess?: { rejectedSpans?: string | number; errorMessage?: string } } = {};
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        // Empty or non-JSON 2xx response is valid in OTLP/HTTP
      }

      const rejectedCount = Number(parsedBody.partialSuccess?.rejectedSpans ?? 0);
      if (rejectedCount > 0) {
        const msg = `Langfuse OTEL rejected ${rejectedCount} span(s): ${parsedBody.partialSuccess?.errorMessage || 'unknown validation error'}.`;
        trace.langfuse_synced = false;
        trace.langfuse_error = msg;
        trace.langfuse_url = `#trace-${trace.trace_id}`;
        console.warn('[Langfuse]', msg);
        return { synced: false, error: msg };
      }

      trace.langfuse_synced = true;
      trace.langfuse_error = undefined;
      trace.langfuse_url = this.buildVerifiedLangfuseUrl(
        otelTraceId,
        cfg.host,
        cfg.resolvedProjectId,
      );
      return { synced: true };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Could not reach Langfuse at ${cfg.host}: ${err.message}`
          : 'Could not reach Langfuse OTEL ingestion endpoint.';
      trace.langfuse_synced = false;
      trace.langfuse_error = msg;
      trace.langfuse_url = `#trace-${trace.trace_id}`;
      console.warn('[Langfuse]', msg);
      return { synced: false, error: msg };
    }
  }

  public async syncTraceToLangfuse(traceId: string): Promise<PipelineTrace> {
    const trace = this.db.traces.find((t) => t.trace_id === traceId);
    if (!trace) {
      throw new Error(`Trace ${traceId} not found.`);
    }
    const result = await this.emitLangfuseTrace(trace);
    await this.persist({ delta: { traceIds: [trace.trace_id] } });
    if (!result.synced) {
      throw new Error(result.error || 'Langfuse trace sync failed.');
    }
    return trace;
  }

  private sanitizeLoadedTraces(parsed: DatabaseState): boolean {
    let dirty = false;
    if (Array.isArray(parsed.traces)) {
      for (const tr of parsed.traces) {
        if (tr.langfuse_synced && !tr.langfuse_last_attempt_at) {
          tr.langfuse_synced = false;
          tr.langfuse_url = `#trace-${tr.trace_id}`;
          dirty = true;
        }
      }
    }
    return dirty;
  }

  private loadOrSeedJsonDatabase(): DatabaseState {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.tickets) && parsed.tickets.length > 0) {
          if (this.sanitizeLoadedTraces(parsed)) {
            fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
          }
          return parsed;
        }
      } catch {
        // Re-seed if file is unreadable
      }
    }

    this.seedDemoRecords();
    fs.writeFileSync(DB_FILE, JSON.stringify(this.db, null, 2), 'utf-8');
    return this.db;
  }

  private seedDemoRecords(): void {
    this.db = this.createEmptyState();

    const now = Date.now();
    // Seed 4 realistic demonstration records covering all 3 HackFusion 4 required scenarios:
    // 1. Routine auto-resolved streetlight (Marathi)
    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-1',
        language: 'mr',
        raw_text: 'नांदेड मधील प्रभाग २, शिवाजीनगर चौकातील LED स्ट्रीट लाईट बंद आहे, कृपया दुरुस्त करा.',
        input_mode: 'text',
        category_id: 'CAT-01',
        category_name: 'Street Lighting',
        subcategory: 'Non-Functional Streetlight',
        description: 'LED streetlight near Shivajinagar Chowk, Nanded Ward 2 has been off for 2 nights.',
        taluka: 'Nanded',
        locality: 'Ward 2 Shivajinagar Chowk',
        urgency: 'low',
        sentiment: 'calm',
        confidence: 0.93,
        missing_details: [],
        ai_summary: 'Non-functional LED streetlight in Nanded Ward 2; high confidence routine repair.',
        citizen_name: 'Anil Kulkarni',
        citizen_contact: '+91-98220-21004',
      },
      {
        createdAtIso: new Date(now - 5 * 3600 * 1000).toISOString(),
        elapsedHours: 5,
        modelName: 'gemini-helium',
      },
    );

    // 2. Sensitive case held in Human Review with Identity Hidden (Hindi)
    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-2',
        language: 'hi',
        raw_text: 'गोपनीय शिकायत: किनवट बस स्टैंड के पास शाम को महिलाओं से छेड़छाड़ की घटना हो रही है। मेरा नाम और फोन नंबर गुप्त रखें।',
        input_mode: 'voice',
        category_id: 'CAT-14',
        category_name: 'Women & Child Safety',
        subcategory: 'Harassment / Unsafe Zone',
        description: 'Confidential report of repeated evening harassment near Kinwat Bus Stand unsafe zone.',
        taluka: 'Kinwat',
        locality: 'Bus Stand Approach Lane',
        urgency: 'critical',
        sentiment: 'distressed',
        confidence: 0.95,
        missing_details: [],
        ai_summary: 'Confidential harassment report near Kinwat Bus Stand; mandatory human protection review.',
        citizen_name: 'Confidential Caller',
        citizen_contact: '+91-98220-90011',
      },
      {
        createdAtIso: new Date(now - 7 * 3600 * 1000).toISOString(),
        elapsedHours: 7,
        modelName: 'gemini-helium',
      },
    );

    // 3. Duplicate Incident Cluster (Water pipeline burst in Nanded Ward 4) — 2 existing active tickets + aging SLA risk
    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-3A',
        language: 'en',
        raw_text: 'Drinking water pipeline burst near Main Market Road in Nanded Ward 4 flooding the entire street.',
        input_mode: 'text',
        category_id: 'CAT-03',
        category_name: 'Water Supply',
        subcategory: 'Pipeline Leakage',
        description: 'Major main water pipeline burst causing road flooding near Main Market Road.',
        taluka: 'Nanded',
        locality: 'Ward 4 Main Market Road',
        urgency: 'high',
        sentiment: 'frustrated',
        confidence: 0.91,
        missing_details: [],
        ai_summary: 'Main drinking water pipeline burst flooding Main Market Road in Nanded Ward 4.',
        citizen_name: 'Prakash Jadhav',
        citizen_contact: '+91-98220-55110',
      },
      {
        createdAtIso: new Date(now - 38 * 3600 * 1000).toISOString(),
        elapsedHours: 38,
        modelName: 'gemini-helium',
      },
    );

    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-3B',
        language: 'mr',
        raw_text: 'नांदेड प्रभाग ४ मेन मार्केट रोडजवळ पिण्याच्या पाण्याची पाईपलाईन फुटली असून रस्त्यावर पाणी साचले आहे.',
        input_mode: 'voice',
        category_id: 'CAT-03',
        category_name: 'Water Supply',
        subcategory: 'Pipeline Leakage',
        description: 'Second report of drinking water pipeline leak flooding Main Market Road, Nanded Ward 4.',
        taluka: 'Nanded',
        locality: 'Ward 4 Main Market Road',
        urgency: 'high',
        sentiment: 'urgent',
        confidence: 0.89,
        missing_details: [],
        ai_summary: 'Duplicate pipeline burst report near Main Market Road, linked to active incident cluster.',
        citizen_name: 'Kavita Pawar',
        citizen_contact: '+91-98220-55188',
      },
      {
        createdAtIso: new Date(now - 14 * 3600 * 1000).toISOString(),
        elapsedHours: 14,
        modelName: 'gemini-helium',
      },
    );

    // 4. Aging Pothole ticket triggering pre-emptive SLA warning
    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-4',
        language: 'en',
        raw_text: 'Deep waterlogged potholes on Bhokar bypass road opposite PHC gate causing daily scooter accidents.',
        input_mode: 'text',
        category_id: 'CAT-08',
        category_name: 'Roads & Infrastructure',
        subcategory: 'Potholes / Damaged Road',
        description: 'Severe potholes outside PHC gate on Bhokar bypass road posing commuter danger.',
        taluka: 'Bhokar',
        locality: 'PHC Gate Bypass Road',
        urgency: 'high',
        sentiment: 'frustrated',
        confidence: 0.86,
        missing_details: [],
        ai_summary: 'Severe bypass road potholes near Bhokar PHC approaching SLA deadline.',
        citizen_name: 'Suresh More',
        citizen_contact: '+91-98220-77412',
      },
      {
        createdAtIso: new Date(now - 142 * 3600 * 1000).toISOString(),
        elapsedHours: 142,
        modelName: 'gemini-helium',
      },
    );

    // 5. Low-confidence ambiguous complaint routed to Human Review
    this.insertTicketFromDraftInternal(
      {
        draft_id: 'SEED-5',
        language: 'en',
        raw_text: 'Issue near community hall since last week, nobody answers at local counter.',
        input_mode: 'text',
        category_id: 'CAT-29',
        category_name: 'Citizen Certificates',
        subcategory: 'Caste / Income Certificate Delay',
        description: 'Ambiguous delay complaint at local counter without application ID or clear service type.',
        taluka: 'Loha',
        locality: 'Community Hall Counter',
        urgency: 'medium',
        sentiment: 'frustrated',
        confidence: 0.61,
        missing_details: ['Application Reference ID', 'Exact certificate or service name'],
        ai_summary: 'Low-confidence ambiguous complaint; routed to human review for clarification.',
        citizen_name: 'Neha Chavan',
        citizen_contact: '+91-98220-66320',
      },
      {
        createdAtIso: new Date(now - 18 * 3600 * 1000).toISOString(),
        elapsedHours: 18,
        modelName: 'gemini-helium',
      },
    );
  }

  public async insertTicketFromDraft(
    draft: DraftComplaint,
    options?: {
      embedding?: number[];
      modelName?: string;
      customAckMessage?: string;
      deferLangfuseSync?: boolean;
      citizenId?: string;
      submissionMode?: 'registered' | 'anonymous';
    },
  ): Promise<{ ticket: Ticket; trace: PipelineTrace; ackMessage: string; trackingCode: string }> {
    if (draft.idempotency_key) {
      const existing = this.db.tickets.find((t) => t.idempotency_key === draft.idempotency_key);
      if (existing) {
        const existingTrace =
          this.db.traces.find((tr) => tr.trace_id === existing.trace_id) ?? this.db.traces[0];
        return {
          ticket: existing,
          trace: existingTrace,
          ackMessage: `Idempotent replay: grievance ${existing.ref_number} was already registered.`,
          trackingCode: '',
        };
      }
    }

    const isAnonymous = options?.submissionMode === 'anonymous';
    const effectiveCitizenId = isAnonymous ? undefined : options?.citizenId;
    const sanitizedDraft: DraftComplaint = isAnonymous
      ? {
          ...draft,
          citizen_name: undefined,
          citizen_contact: undefined,
        }
      : draft;

    const res = this.insertTicketFromDraftInternal(sanitizedDraft, {
      createdAtIso: new Date().toISOString(),
      elapsedHours: 0,
      embedding: options?.embedding,
      modelName: options?.modelName ?? 'gemini-3.5-flash-lite',
      customAckMessage: options?.customAckMessage,
      generateTrackingCode: true,
      citizenId: effectiveCitizenId,
      submissionMode: isAnonymous ? 'anonymous' : 'registered',
    });
    if (effectiveCitizenId) {
      this.createCitizenNotification({
        citizenId: effectiveCitizenId,
        ticketRef: res.ticket.ref_number,
        title: `Grievance ${res.ticket.ref_number} Registered`,
        statusUpdate: res.ticket.status,
        explanation: `Your grievance has been registered and assigned to ${res.ticket.department_name}.`,
        eventKey: `${res.ticket.ref_number}:registered`,
      });
    }
    if (!options?.deferLangfuseSync) {
      await this.emitLangfuseTrace(res.trace);
    }
    const waNotification = this.db.notifications.find(
      (n) => n.ticket_ref === res.ticket.ref_number && n.channel === 'whatsapp',
    );
    const emailNotification = this.db.notifications.find(
      (n) => n.ticket_ref === res.ticket.ref_number && n.channel === 'email',
    );
    const latestAudit = this.db.audit_logs.find((a) => a.ticket_ref === res.ticket.ref_number);
    const latestWebhook = this.db.webhooks.find((w) => w.ticket_ref === res.ticket.ref_number);
    const ticketRefs = [res.ticket.ref_number];
    const incidentIds: string[] = [];
    if (res.ticket.root_incident_id) {
      incidentIds.push(res.ticket.root_incident_id);
      const grp = this.db.incident_groups.find(
        (g) => g.incident_id === res.ticket.root_incident_id,
      );
      if (grp) {
        for (const ref of grp.ticket_refs) {
          if (!ticketRefs.includes(ref)) ticketRefs.push(ref);
        }
      }
    }
    await this.persist({
      delta: {
        includeMeta: true,
        ticketRefs,
        incidentIds,
        auditIds: latestAudit ? [latestAudit.audit_id] : [],
        traceIds: [res.trace.trace_id],
        webhookIds: latestWebhook ? [latestWebhook.event_id] : [],
        notificationIds: [
          ...(waNotification ? [waNotification.notification_id] : []),
          ...(emailNotification ? [emailNotification.notification_id] : []),
        ],
      },
    });
    return {
      ticket: this.sanitizeTicketForOfficer(res.ticket),
      trace: res.trace,
      ackMessage: waNotification?.message ?? '',
      trackingCode: res.trackingCode ?? '',
    };
  }

  private insertTicketFromDraftInternal(
    draft: DraftComplaint,
    opts: {
      createdAtIso: string;
      elapsedHours: number;
      embedding?: number[];
      modelName: string;
      customAckMessage?: string;
      generateTrackingCode?: boolean;
      citizenId?: string;
      submissionMode?: 'registered' | 'anonymous';
    },
  ): { ticket: Ticket; trace: PipelineTrace; trackingCode?: string } {
    const isAnonymous = opts.submissionMode === 'anonymous';
    this.db.sequence += 1;
    const refNumber = `GRV-2026-${this.db.sequence}`;
    const traceId = `TRC-${Date.now().toString(36).toUpperCase()}-${this.db.sequence}`;
    const effectiveCats = this.getEffectiveCategories();
    const matchedCategory = effectiveCats.find((c) => c.category_id === draft.category_id);
    const categoryUnknown = !matchedCategory || Boolean(draft.category_unknown);
    const matchedTaluka = TALUKAS.find(
      (t) => t.toLowerCase() === (draft.taluka ?? '').trim().toLowerCase(),
    );
    const talukaUnknown = !matchedTaluka || Boolean(draft.taluka_unknown);
    const resolvedTaluka = matchedTaluka ?? 'Unconfirmed';
    const category = matchedCategory ?? effectiveCats[0];
    const activeSnap = this.getActivePolicy().snapshot as PolicySnapshot | undefined;
    const localRule = activeSnap?.local_rules
      ? evaluateLocalRule(category.category_id, resolvedTaluka, activeSnap.local_rules)
      : null;
    const effectiveDeptId = localRule?.department_id ?? category.department_id;
    const routingDecision = validateAndRouteClassification(
      {
        issueType: category.category_name,
        departmentId: effectiveDeptId,
        severity: draft.urgency === 'critical' ? 'CRITICAL' : draft.urgency === 'high' ? 'HIGH' : draft.urgency === 'low' ? 'LOW' : 'MEDIUM',
        urgency: draft.urgency === 'critical' ? 'URGENT' : draft.urgency === 'high' ? 'HIGH' : draft.urgency === 'low' ? 'LOW' : 'MEDIUM',
        confidence: draft.confidence ?? 0.85,
        requiresClarification: Boolean(draft.category_unknown || draft.taluka_unknown),
        missingInformation: draft.missing_details ?? [],
        summary: draft.ai_summary || draft.description,
        reason: 'Routed via approved department mapping.',
      },
      this.departments,
    );
    const routedDeptId = routingDecision.assignedDepartmentId ?? effectiveDeptId;
    const department =
      this.departments.find((d) => d.department_id === routedDeptId) ?? this.departments[0];
    const deptOfficers: import('../src/core/types').DepartmentOfficerProfile[] = [
      {
        officer_id: `OFF-${department.department_id}-1`,
        name: department.head_officer,
        email: `${department.department_id.toLowerCase()}@jansetu.gov.in`,
        department_id: department.department_id,
        role: 'department_officer',
        wards: [resolvedTaluka],
        expertise_categories: [category.category_id],
        available: true,
        active_workload: this.db.tickets.filter((t) => t.department_id === department.department_id && t.status !== 'resolved' && t.status !== 'auto_resolved').length,
      },
    ];
    const officerAssign = !routingDecision.requiresReview
      ? assignEligibleOfficer(department.department_id, resolvedTaluka, category.category_id, deptOfficers)
      : { officer: null, reason: 'Held in classification review queue.' };
    const priorityKey =
      draft.urgency === 'critical'
        ? 'CRITICAL'
        : draft.urgency === 'high'
          ? 'HIGH'
          : draft.urgency === 'low'
            ? 'LOW'
            : 'MEDIUM';
    const priorityDeadlineIso = calculatePriorityDeadlineIso(
      priorityKey,
      Date.parse(opts.createdAtIso) || Date.now(),
    );
    const trackingCode = opts.generateTrackingCode ? generateTrackingCode() : undefined;

    if (draft.ai_recommended_category_id && draft.ai_recommended_category_id !== category.category_id) {
      this.db.audit_logs.unshift({
        audit_id: `AUD-CAT-${Date.now().toString(36).toUpperCase()}-${this.db.sequence}`,
        ticket_ref: refNumber,
        actor: 'CITIZEN',
        actor_name: isAnonymous ? 'Anonymous Citizen' : 'Citizen',
        model: 'citizen-override',
        confidence: 1,
        timestamp: opts.createdAtIso,
        action: 'CITIZEN_CATEGORY_OVERRIDE',
        reasoning: `Citizen corrected AI-recommended category ${draft.ai_recommended_category_id} (${draft.ai_recommended_category_name} / ${draft.ai_recommended_subcategory}) to ${category.category_id} (${category.category_name} / ${category.subcategory}).`,
      });
    }

    const injectionCheck = detectPromptInjection(`${draft.raw_text} ${draft.description}`);
    if (injectionCheck.detected) {
      this.db.audit_logs.unshift({
        audit_id: `AUD-SEC-${Date.now().toString(36).toUpperCase()}-${this.db.sequence}`,
        ticket_ref: refNumber,
        actor: 'AI_SYSTEM',
        actor_name: 'security-guard',
        model: 'deterministic-security-guard',
        confidence: 1,
        timestamp: opts.createdAtIso,
        action: 'SECURITY_BLOCKED',
        reasoning: redactPii(
          `Blocked prompt-injection patterns [${injectionCheck.patterns.join(', ')}] (${injectionCheck.blockedActions.join(', ')}). Genuine complaint preserved; auto-resolution blocked and routed to human review.`,
        ),
      });
    }

    const spans: TraceSpan[] = [];
    const baseMs = Date.parse(opts.createdAtIso);
    let offsetMs = 0;

    const addSpan = (span: Omit<TraceSpan, 'span_id' | 'started_at'>) => {
      const started_at = new Date(baseMs + offsetMs).toISOString();
      offsetMs += span.duration_ms;
      spans.push({
        span_id: `SPN-${this.db.sequence}-${spans.length + 1}`,
        started_at,
        ...span,
      });
    };

    // Stage 1: Intake span
    addSpan({
      name: '1. Multilingual Intake Agent',
      stage: 'intake',
      duration_ms: draft.input_mode === 'voice' ? 840 : 480,
      status: categoryUnknown || talukaUnknown ? 'warning' : 'ok',
      model: opts.modelName,
      input_summary: `${draft.input_mode.toUpperCase()} (${draft.language}): "${draft.raw_text.slice(0, 90)}"`,
      output_summary: `Extracted ${categoryUnknown ? 'UNCONFIRMED' : category.category_id} (${categoryUnknown ? 'Needs classification' : category.subcategory}) in ${resolvedTaluka}, urgency=${draft.urgency}, confidence=${Math.round(draft.confidence * 100)}%.`,
    });

    // Stage 2: RAG Case Memory
    const ragEvidence = retrieveSimilarCases({
      queryText: `${draft.raw_text} ${draft.description} ${draft.taluka}`,
      categoryId: category.category_id,
      taluka: draft.taluka,
      history: this.history,
      topK: 4,
    }).map((ev) => ({
      ...ev,
      source: opts.embedding ? ('hybrid_embedding' as const) : ('tfidf_vector' as const),
    }));

    addSpan({
      name: '2. Case Memory (RAG Retrieval)',
      stage: 'rag',
      duration_ms: opts.embedding ? 320 : 65,
      status: 'ok',
      model: opts.embedding ? 'gemini-embedding-2 + tfidf-cosine' : 'tfidf-cosine-index',
      input_summary: `Query vector across ${this.history.length} historical cases (taluka=${draft.taluka}, cat=${category.category_id}).`,
      output_summary: `Retrieved top-${ragEvidence.length} evidence cases (best similarity ${ragEvidence[0]?.similarity ?? 0}). Supporting evidence only.`,
    });

    // Stage 3: Duplicate Detection & Grouping (only when category & taluka are confirmed)
    const dupCheck =
      categoryUnknown || talukaUnknown
        ? { isDuplicate: false, similarity: 0, matchedTicket: undefined, matchedGroup: undefined }
        : detectDuplicateGroup({
            text: `${draft.raw_text} ${draft.description} ${draft.locality}`,
            categoryId: category.category_id,
            taluka: resolvedTaluka,
            createdAtIso: opts.createdAtIso,
            existingTickets: this.db.tickets,
            existingGroups: this.db.incident_groups,
            embedding: opts.embedding,
          });

    let rootIncidentId: string | undefined;
    let duplicateClusterSize = 1;

    if (dupCheck.isDuplicate && dupCheck.matchedTicket) {
      if (dupCheck.matchedGroup) {
        dupCheck.matchedGroup.ticket_refs.push(refNumber);
        dupCheck.matchedGroup.updated_at = opts.createdAtIso;
        dupCheck.matchedGroup.severity =
          dupCheck.matchedGroup.ticket_refs.length >= 3 ? 'critical' : 'high';
        rootIncidentId = dupCheck.matchedGroup.incident_id;
        duplicateClusterSize = dupCheck.matchedGroup.ticket_refs.length;
      } else {
        this.db.incident_sequence += 1;
        const incId = `INC-2026-${this.db.incident_sequence}`;
        const newGroup: IncidentGroup = {
          incident_id: incId,
          title: `${category.subcategory} — ${draft.taluka} (${draft.locality})`,
          category_id: category.category_id,
          department_id: department.department_id,
          taluka: draft.taluka,
          window_hours: 48,
          created_at: dupCheck.matchedTicket.created_at,
          updated_at: opts.createdAtIso,
          ticket_refs: [dupCheck.matchedTicket.ref_number, refNumber],
          status: 'active',
          severity: 'high',
          root_cause_note: `Clustered automatically via semantic similarity (${dupCheck.similarity}) + location (${draft.taluka}) + 48h window. All citizen reference IDs remain individually active.`,
        };
        dupCheck.matchedTicket.root_incident_id = incId;
        this.db.incident_groups.unshift(newGroup);
        rootIncidentId = incId;
        duplicateClusterSize = newGroup.ticket_refs.length;
      }
      // Update matched ticket SLA if cluster surged
      const matchedCat = this.categories.find((c) => c.category_id === dupCheck.matchedTicket!.category_id) ?? category;
      dupCheck.matchedTicket.sla_prediction = predictSlaRisk({
        category: matchedCat,
        taluka: dupCheck.matchedTicket.taluka,
        elapsedHours: dupCheck.matchedTicket.sla_prediction.elapsed_hours,
        history: this.history,
        duplicateClusterSize,
      });
    }

    addSpan({
      name: '3. Duplicate Detection & Grouping',
      stage: 'duplicate',
      duration_ms: 95,
      status: dupCheck.isDuplicate ? 'warning' : 'ok',
      model: opts.embedding ? 'gemini-embedding-2 + hybrid-cosine' : 'lexical-cosine-48h',
      input_summary: `Checked active open tickets in ${draft.taluka} within 48h window.`,
      output_summary: dupCheck.isDuplicate
        ? `Linked ${refNumber} to Root Incident ${rootIncidentId} (similarity ${dupCheck.similarity}, cluster size ${duplicateClusterSize}). Zero silent drop.`
        : `No duplicate above threshold (max similarity ${dupCheck.similarity}). Unique incident tracking created.`,
    });

    // Stage 4: Safety & Policy Gatekeeper
    const policyGate = evaluatePolicyGate({
      category,
      confidence: draft.confidence,
      rawText: `${draft.raw_text} ${draft.description}`,
      refSeed: refNumber,
      citizenName: draft.citizen_name,
    });

    if (injectionCheck.detected) {
      policyGate.allowed_auto_action = false;
      policyGate.action = 'human_review_hold';
      policyGate.reasons.push(
        `Prompt-injection attempt blocked (${injectionCheck.patterns.join(', ')}); auto-resolution disabled.`,
      );
    }

    if (categoryUnknown || talukaUnknown) {
      policyGate.allowed_auto_action = false;
      policyGate.action = 'human_review_hold';
      if (categoryUnknown) {
        policyGate.reasons.push('Complaint category could not be matched automatically; held for officer verification.');
      }
      if (talukaUnknown) {
        policyGate.reasons.push('Taluka/area could not be matched automatically; held for officer verification.');
      }
    }

    const { displayName } = maskCitizenIdentity(
      draft.citizen_name,
      refNumber,
      policyGate.identity_hidden,
    );

    const status =
      policyGate.action === 'human_review_hold'
        ? 'human_review_hold'
        : policyGate.action === 'auto_resolve' && !dupCheck.isDuplicate
          ? 'auto_resolved'
          : 'open';

    addSpan({
      name: '4. Policy & Safety Gatekeeper',
      stage: 'policy',
      duration_ms: 42,
      status: policyGate.is_sensitive || policyGate.action === 'human_review_hold' ? 'blocked' : 'ok',
      model: 'deterministic-policy-engine',
      input_summary: `Master CSV check on ${categoryUnknown ? 'UNCONFIRMED' : category.category_id}: sensitive=${policyGate.is_sensitive}, hide_id=${policyGate.identity_hidden}, conf=${Math.round(draft.confidence * 100)}%.`,
      output_summary: `Decision: ${policyGate.action}. ${policyGate.reasons[policyGate.reasons.length - 1]}`,
    });

    // Stage 5: Predictive SLA Engine
    const slaPrediction = predictSlaRisk({
      category,
      taluka: draft.taluka,
      elapsedHours: opts.elapsedHours,
      history: this.history,
      duplicateClusterSize,
    });

    addSpan({
      name: '5. Predictive SLA Intelligence',
      stage: 'sla',
      duration_ms: 38,
      status: slaPrediction.risk_level === 'nominal' ? 'ok' : 'warning',
      model: 'historical-p90-forecaster',
      input_summary: `Comparing elapsed ${slaPrediction.elapsed_hours}h vs ${slaPrediction.sla_hours}h SLA and historical avg ${slaPrediction.historical_avg_hours}h.`,
      output_summary: `Risk=${slaPrediction.risk_level.toUpperCase()}. ${slaPrediction.alert_message}`,
    });

    const ticket: Ticket = {
      ref_number: refNumber,
      latitude: typeof draft.latitude === 'number' && Number.isFinite(draft.latitude) ? draft.latitude : undefined,
      longitude: typeof draft.longitude === 'number' && Number.isFinite(draft.longitude) ? draft.longitude : undefined,
      citizen_id: isAnonymous ? undefined : opts.citizenId,
      submission_mode: isAnonymous ? 'anonymous' : (opts.submissionMode ?? (opts.citizenId ? 'registered' : 'anonymous')),
      idempotency_key: draft.idempotency_key,
      created_at: opts.createdAtIso,
      updated_at: opts.createdAtIso,
      status,
      language: draft.language,
      input_mode: draft.input_mode,
      raw_text: draft.raw_text,
      description: draft.description,
      ai_summary: draft.ai_summary,
      category_id: categoryUnknown ? 'UNCONFIRMED' : category.category_id,
      category_name: categoryUnknown ? 'Unconfirmed — Officer Review' : category.category_name,
      subcategory: categoryUnknown ? 'Needs classification' : category.subcategory,
      department_id: department.department_id,
      department_name: department.department_name,
      assigned_officer: department.head_officer,
      taluka: resolvedTaluka,
      locality: draft.locality,
      urgency: policyGate.is_sensitive ? 'critical' : draft.urgency,
      sentiment: draft.sentiment,
      confidence: draft.confidence,
      citizen_display_name: isAnonymous ? 'Anonymous Citizen' : displayName,
      citizen_contact_masked: isAnonymous
        ? 'ANONYMOUS'
        : policyGate.identity_hidden
          ? 'HIDDEN-BY-POLICY'
          : this.maskContact(draft.citizen_contact),
      is_sensitive: policyGate.is_sensitive,
      identity_hidden: policyGate.identity_hidden,
      root_incident_id: rootIncidentId,
      duplicate_similarity: dupCheck.isDuplicate ? dupCheck.similarity : undefined,
      policy_gate: policyGate,
      rag_evidence: ragEvidence,
      sla_prediction: slaPrediction,
      trace_id: traceId,
      resolution_note:
        status === 'auto_resolved'
          ? `Work order dispatched to ${category.default_assignee} under routine policy (${category.category_id}). Repair is pending confirmation — use Confirm Fixed or Reopen anytime.`
          : undefined,
      dispute_count: 0,
      embedding: opts.embedding,
      citizen_access_hash: trackingCode ? hashTrackingCode(trackingCode) : undefined,
    };

    this.db.tickets.unshift(ticket);

    // Stage 6: Real-World Actions (Webhook + Notification + Audit Log)
    const webhookEvent: WebhookEvent = {
      event_id: `WH-${this.db.sequence}`,
      ticket_ref: refNumber,
      department_id: department.department_id,
      endpoint: department.webhook_endpoint,
      timestamp: opts.createdAtIso,
      status_code: 202,
      event_type:
        status === 'human_review_hold'
          ? 'confidential.human_review_required'
          : status === 'auto_resolved'
            ? 'ticket.auto_resolved_dispatch'
            : dupCheck.isDuplicate
              ? 'incident.duplicate_linked'
              : 'ticket.assigned',
      payload: {
        ticket_ref: refNumber,
        department_id: department.department_id,
        taluka: draft.taluka,
        category_id: category.category_id,
        root_incident_id: rootIncidentId ?? null,
        masked_citizen_id: policyGate.masked_citizen_id,
        priority: ticket.urgency,
        sla_risk: slaPrediction.risk_level,
      },
    };
    this.db.webhooks.unshift(webhookEvent);

    const defaultAck =
      draft.language === 'mr'
        ? status === 'auto_resolved'
          ? `तुमची तक्रार ${refNumber} (${department.department_name}) स्वीकारली आहे आणि दुरुस्तीचे काम विभागाकडे पाठवले आहे. काम पूर्ण झाल्याची खात्री होईपर्यंत तुम्ही पुन्हा तक्रार उघडू शकता.`
          : `तुमची तक्रार ${refNumber} ${department.department_name} कडे अधिकारी तपासणीसाठी सुपूर्द करण्यात आली आहे. ${policyGate.identity_hidden ? 'तुमची ओळख पूर्णपणे गुप्त ठेवली आहे.' : ''}`
        : draft.language === 'hi'
          ? status === 'auto_resolved'
            ? `आपकी शिकायत ${refNumber} (${department.department_name}) दर्ज कर ली गई है और कार्य आदेश संबंधित टीम को भेज दिया गया है। मरम्मत न होने पर आप इसे दोबारा खोल सकते हैं।`
            : `आपकी शिकायत ${refNumber} ${department.department_name} को वरिष्ठ अधिकारी की समीक्षा के लिए भेजी गई है। ${policyGate.identity_hidden ? 'आपकी पहचान पूरी तरह गोपनीय रखी गई है।' : ''}`
          : status === 'auto_resolved'
            ? `Grievance ${refNumber} has been dispatched to ${department.department_name} (work order sent — awaiting repair confirmation). Use your tracking code anytime to confirm or reopen.`
            : `Grievance ${refNumber} has been routed to ${department.department_name} (${status === 'human_review_hold' ? 'under officer review' : status.replace(/_/g, ' ')}). Expected response: ${category.sla_days} day(s).`;

    const waNotification: NotificationEvent = {
      notification_id: `NTF-WA-${this.db.sequence}`,
      ticket_ref: refNumber,
      channel: 'whatsapp',
      recipient: ticket.citizen_contact_masked,
      language: draft.language,
      timestamp: opts.createdAtIso,
      message: opts.customAckMessage || defaultAck,
      status: 'delivered',
    };

    const emailNotification: NotificationEvent = {
      notification_id: `NTF-EM-${this.db.sequence}`,
      ticket_ref: refNumber,
      channel: 'email',
      recipient: department.contact_email,
      language: 'en',
      timestamp: opts.createdAtIso,
      message: `[${status.toUpperCase()}] ${refNumber} assigned in ${draft.taluka} — ${ticket.ai_summary}`,
      status: 'delivered',
    };

    this.db.notifications.unshift(waNotification, emailNotification);

    this.db.audit_logs.unshift({
      audit_id: `AUD-${this.db.sequence}-1`,
      ticket_ref: refNumber,
      actor: 'AI_SYSTEM',
      actor_name: 'JanSetu Orchestrator',
      model: opts.modelName,
      confidence: draft.confidence,
      timestamp: opts.createdAtIso,
      action:
        status === 'human_review_hold'
          ? 'policy_hold_human_review'
          : status === 'auto_resolved'
            ? 'auto_resolve_dispatch'
            : 'department_assigned',
      reasoning: policyGate.reasons.join(' '),
      metadata: {
        category_id: category.category_id,
        department_id: department.department_id,
        rag_top_case: ragEvidence[0]?.case_id ?? null,
        root_incident_id: rootIncidentId ?? null,
        sla_risk: slaPrediction.risk_level,
      },
    });

    addSpan({
      name: '6. Action Execution & Audit Logger',
      stage: 'action',
      duration_ms: 112,
      status: 'ok',
      model: 'mock-webhook-dispatcher',
      input_summary: `Dispatching to ${department.webhook_endpoint} + WhatsApp/Email outbox.`,
      output_summary: `HTTP 202 logged (${webhookEvent.event_id}), 2 notifications delivered, immutable AI audit entry written.`,
    });

    const trace: PipelineTrace = {
      trace_id: traceId,
      ticket_ref: refNumber,
      created_at: opts.createdAtIso,
      total_duration_ms: offsetMs,
      langfuse_url: `#trace-${traceId}`,
      langfuse_synced: false,
      spans,
    };
    this.db.traces.unshift(trace);

    return { ticket, trace, trackingCode };
  }

  public getTicket(refNumber: string): Ticket | undefined {
    return this.db.tickets.find((t) => t.ref_number.toLowerCase() === refNumber.trim().toLowerCase());
  }

  public verifyCitizenOwnership(refNumber: string, trackingCode: string): Ticket | null {
    const ticket = this.getTicket(refNumber);
    if (!ticket) return null;
    if (!verifyTrackingCode(trackingCode, ticket.citizen_access_hash)) return null;
    return ticket;
  }

  public trackCitizenTicket(refNumber: string, trackingCode: string): CitizenTicketView | null {
    const ticket = this.verifyCitizenOwnership(refNumber, trackingCode);
    if (!ticket) return null;
    return this.toCitizenTicketView(ticket);
  }

  public async processSilentCitizenChecks(nowMs = Date.now()): Promise<{
    reminders_sent: number;
    flagged_for_human: number;
  }> {
    if (this.silentCheckRunning) return { reminders_sent: 0, flagged_for_human: 0 };
    this.silentCheckRunning = true;
    let remindersSent = 0;
    let flaggedForHuman = 0;
    try {
      const cutoffMs = 48 * 3_600_000;
      const nowIso = new Date(nowMs).toISOString();
      const updatedRefs: string[] = [];

      for (const ticket of this.db.tickets) {
        if (ticket.status !== 'auto_resolved' && ticket.status !== 'open') continue;
        const updatedMs = Date.parse(ticket.updated_at || ticket.created_at);
        if (!Number.isFinite(updatedMs) || nowMs - updatedMs < cutoffMs) continue;

        if (ticket.citizen_id) {
          const notif = this.createCitizenNotification({
            citizenId: ticket.citizen_id,
            ticketRef: ticket.ref_number,
            title: `Reminder: Action needed on ${ticket.ref_number}`,
            statusUpdate: ticket.status,
            explanation:
              'Please confirm if your issue is resolved or dispute to reopen. Silence will never be treated as confirmation.',
            eventKey: `${ticket.ref_number}:silent_reminder_48h`,
          });
          if (notif) remindersSent += 1;
        }

        if ((ticket.urgency === 'critical' || ticket.urgency === 'high') && ticket.status === 'open') {
          ticket.status = 'human_review_hold';
          ticket.updated_at = nowIso;
          updatedRefs.push(ticket.ref_number);
          flaggedForHuman += 1;
          this.db.audit_logs.unshift({
            audit_id: `AUD-SILENT-${Date.now().toString(36).toUpperCase()}-${ticket.ref_number}`,
            ticket_ref: ticket.ref_number,
            actor: 'AI_SYSTEM',
            actor_name: 'silent-citizen-monitor',
            model: 'deterministic-policy-engine',
            confidence: 1,
            timestamp: nowIso,
            action: 'SILENT_URGENT_HUMAN_FLAG',
            reasoning:
              'Urgent grievance had no citizen response for >48h; flagged for human review. Silence never counts as resolution confirmation.',
          });
        }
      }

      if (remindersSent > 0 || updatedRefs.length > 0) {
        await this.persist({ delta: { ticketRefs: updatedRefs } });
      }
      return { reminders_sent: remindersSent, flagged_for_human: flaggedForHuman };
    } finally {
      this.silentCheckRunning = false;
    }
  }

  public async processEscalationChecks(nowMs = Date.now()): Promise<{
    escalated_count: number;
    human_intervention_count: number;
  }> {
    if (this.escalationCheckRunning) return { escalated_count: 0, human_intervention_count: 0 };
    this.escalationCheckRunning = true;
    let escalatedCount = 0;
    let humanInterventionCount = 0;
    try {
      const existingEvents = this.db.escalation_events ?? [];
      const updatedRefs: string[] = [];

      for (const ticket of this.db.tickets) {
        if (ticket.status === 'resolved' || ticket.status === 'auto_resolved') continue;
        if (ticket.requires_human_intervention) continue;
        if (!ticket.escalation_deadline_at) continue;

        const deadlineMs = Date.parse(ticket.escalation_deadline_at);
        if (!Number.isFinite(deadlineMs) || nowMs <= deadlineMs) continue;

        const currentTier = (ticket.escalation_level ?? 1) as 1 | 2 | 3;
        const dept = this.departments.find((d) => d.department_id === ticket.department_id);
        const res = applyEscalationTransition({
          ticket,
          department: dept,
          existingEvents,
          triggerKey: `${ticket.ref_number}:sla_miss_tier_${currentTier}`,
          reason: `Tier ${currentTier} missed deadline (${ticket.escalation_deadline_at}).`,
          nowMs,
          escalationHoursOverride: this.getCategoryEscalationHours(ticket.category_id),
        });

        if (res.applied && res.event) {
          existingEvents.unshift(res.event);
          this.db.escalation_events = existingEvents;
          updatedRefs.push(ticket.ref_number);
          if (res.humanInterventionTriggered) {
            humanInterventionCount += 1;
          } else {
            escalatedCount += 1;
          }

          this.db.audit_logs.unshift({
            audit_id: `AUD-ESC-${Date.now().toString(36).toUpperCase()}-${ticket.ref_number}`,
            ticket_ref: ticket.ref_number,
            actor: 'AI_SYSTEM',
            actor_name: 'escalation-scheduler',
            model: 'deterministic-escalation-engine',
            confidence: 1,
            timestamp: res.event.created_at,
            action: res.humanInterventionTriggered
              ? 'SENIOR_DEADLINE_MISSED_HUMAN_INTERVENTION'
              : `ESCALATED_TO_TIER_${res.event.to_tier}`,
            reasoning: res.event.reason,
          });

          if (ticket.citizen_id) {
            this.createCitizenNotification({
              citizenId: ticket.citizen_id,
              ticketRef: ticket.ref_number,
              title: res.humanInterventionTriggered
                ? `Grievance ${ticket.ref_number}: Human Intervention Flagged`
                : `Grievance ${ticket.ref_number}: Escalated to Tier ${res.event.to_tier}`,
              statusUpdate: ticket.status,
              explanation: res.event.reason,
              eventKey: res.event.trigger_key,
            });
          }
        }
      }

      if (updatedRefs.length > 0) {
        await this.persist({ delta: { ticketRefs: updatedRefs } });
      }
      return { escalated_count: escalatedCount, human_intervention_count: humanInterventionCount };
    } finally {
      this.escalationCheckRunning = false;
    }
  }

  public getRecurringHotspots(filters?: {
    windowDays?: number;
    taluka?: string;
    categoryId?: string;
  }) {
    return analyzeRecurringHotspots({
      tickets: this.db.tickets,
      history: this.history,
      reviews: this.db.hotspot_reviews ?? [],
      windowDays: filters?.windowDays,
      taluka: filters?.taluka,
      categoryId: filters?.categoryId,
    });
  }

  public async reviewHotspot(params: {
    hotspotId: string;
    decision: HotspotReviewDecision;
    remarks?: string;
    officerEmail: string;
  }): Promise<HotspotReviewRecord> {
    const record: HotspotReviewRecord = {
      hotspot_id: params.hotspotId,
      decision: params.decision,
      remarks: params.remarks?.trim() || undefined,
      reviewed_by: params.officerEmail,
      reviewed_at: new Date().toISOString(),
    };
    const list = this.db.hotspot_reviews ?? [];
    this.db.hotspot_reviews = [record, ...list.filter((r) => r.hotspot_id !== params.hotspotId)];
    await this.persist();
    return record;
  }

  public listCitizenDrafts(citizenId: string): CitizenDraftRecord[] {
    return (this.db.citizen_drafts ?? []).filter((d) => d.citizen_id === citizenId);
  }

  public getCitizenDraft(citizenId: string, draftId: string): CitizenDraftRecord | null {
    return (
      (this.db.citizen_drafts ?? []).find(
        (d) => d.draft_id === draftId && d.citizen_id === citizenId,
      ) ?? null
    );
  }

  public async saveCitizenDraft(
    citizenId: string,
    draft: DraftComplaint,
  ): Promise<{ ok: true; record: CitizenDraftRecord } | { ok: false; status: number; error: string }> {
    const list = this.db.citizen_drafts ?? [];
    const existing = list.find((d) => d.draft_id === draft.draft_id);
    if (existing && existing.citizen_id !== citizenId) {
      return { ok: false, status: 403, error: 'Unauthorized to modify another citizen draft.' };
    }
    const nowIso = new Date().toISOString();
    const record: CitizenDraftRecord = {
      draft_id: draft.draft_id,
      citizen_id: citizenId,
      draft,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    this.db.citizen_drafts = [record, ...list.filter((d) => d.draft_id !== draft.draft_id)];
    await this.persist();
    return { ok: true, record };
  }

  public async deleteCitizenDraft(
    citizenId: string,
    draftId: string,
  ): Promise<{ ok: boolean; status: number; error?: string }> {
    const list = this.db.citizen_drafts ?? [];
    const existing = list.find((d) => d.draft_id === draftId);
    if (!existing) return { ok: false, status: 404, error: 'Draft not found.' };
    if (existing.citizen_id !== citizenId) {
      return { ok: false, status: 403, error: 'Unauthorized to delete another citizen draft.' };
    }
    this.db.citizen_drafts = list.filter((d) => d.draft_id !== draftId);
    await this.persist();
    return { ok: true, status: 200 };
  }

  public getEvidenceForTicket(ticketRef: string): EvidenceItem[] {
    return (this.db.evidence_items ?? []).filter((e) => e.ticket_ref === ticketRef);
  }

  public async addTicketEvidence(params: {
    ticketRef: string;
    phase: EvidencePhase;
    imageDataUrl: string;
    exifTimestamp?: string | null;
    exifGps?: { lat: number; lng: number } | null;
    actorName: string;
  }): Promise<{ ok: true; item: EvidenceItem } | { ok: false; status: number; error: string }> {
    const ticket = this.getTicket(params.ticketRef);
    if (!ticket) {
      return { ok: false, status: 404, error: `Ticket ${params.ticketRef} not found.` };
    }
    const existing = this.db.evidence_items ?? [];
    const res = assessEvidence({
      ticketRef: params.ticketRef,
      phase: params.phase,
      imageDataUrl: params.imageDataUrl,
      exifTimestamp: params.exifTimestamp,
      exifGps: params.exifGps,
      existingEvidence: existing,
    });
    if (!res.ok) return res;

    this.db.evidence_items = [res.item, ...existing];
    this.db.audit_logs.unshift({
      audit_id: `AUD-EVD-${Date.now().toString(36).toUpperCase()}-${res.item.evidence_id}`,
      ticket_ref: params.ticketRef,
      actor: params.phase === 'after' ? 'HUMAN_OFFICER' : 'CITIZEN',
      actor_name: params.actorName,
      model: 'evidence-verifier',
      confidence: 1,
      timestamp: res.item.created_at,
      action: `EVIDENCE_${params.phase.toUpperCase()}_${res.item.assessment.toUpperCase()}`,
      reasoning: res.item.assessment_reason,
    });
    await this.persist();
    return { ok: true, item: res.item };
  }

  public async reviewTicketEvidence(params: {
    evidenceId: string;
    decision: EvidenceHumanDecision;
    reason?: string;
    officerEmail: string;
  }): Promise<{ ok: true; item: EvidenceItem } | { ok: false; status: number; error: string }> {
    const existing = this.db.evidence_items ?? [];
    const item = existing.find((e) => e.evidence_id === params.evidenceId);
    if (!item) {
      return { ok: false, status: 404, error: `Evidence ${params.evidenceId} not found.` };
    }
    const nowIso = new Date().toISOString();
    item.human_decision = params.decision;
    item.reviewed_by = params.officerEmail;
    item.reviewed_at = nowIso;
    if (params.reason?.trim()) {
      item.assessment_reason = `${item.assessment_reason} Officer note: ${params.reason.trim()}`;
    }

    this.db.audit_logs.unshift({
      audit_id: `AUD-EVR-${Date.now().toString(36).toUpperCase()}-${item.evidence_id}`,
      ticket_ref: item.ticket_ref,
      actor: 'HUMAN_OFFICER',
      actor_name: params.officerEmail,
      model: 'human-evidence-review',
      confidence: 1,
      timestamp: nowIso,
      action: `EVIDENCE_REVIEW_${params.decision.toUpperCase()}`,
      reasoning: params.reason?.trim() || `Officer marked evidence ${params.decision}.`,
    });

    const ticket = this.getTicket(item.ticket_ref);
    if (ticket?.citizen_id && (params.decision === 'needs_more_evidence' || params.decision === 'rejected')) {
      this.createCitizenNotification({
        citizenId: ticket.citizen_id,
        ticketRef: ticket.ref_number,
        title: `Evidence Update on ${ticket.ref_number}: ${params.decision.replace(/_/g, ' ').toUpperCase()}`,
        statusUpdate: ticket.status,
        explanation: params.reason?.trim() || 'Additional field evidence has been requested by the reviewing officer.',
        eventKey: `${ticket.ref_number}:evd_review:${item.evidence_id}:${params.decision}`,
      });
    }

    await this.persist();
    return { ok: true, item };
  }

  public getTasksForTicket(ticketRef: string): {
    tasks: GrievanceTask[];
    handoffs: TaskHandoff[];
  } {
    return {
      tasks: (this.db.grievance_tasks ?? []).filter((t) => t.ticket_ref === ticketRef),
      handoffs: (this.db.task_handoffs ?? []).filter((h) => h.ticket_ref === ticketRef),
    };
  }

  public canResolveTicket(ticketRef: string): { allowed: boolean; incompleteTasks: GrievanceTask[] } {
    return canResolveParentTicket(ticketRef, this.db.grievance_tasks ?? []);
  }

  public async createTicketTask(params: {
    ticketRef: string;
    title: string;
    departmentId: string;
    owner?: string;
    deadlineAt?: string;
    dependsOnTaskId?: string;
  }): Promise<{ ok: true; task: GrievanceTask } | { ok: false; status: number; error: string }> {
    const ticket = this.getTicket(params.ticketRef);
    if (!ticket) {
      return { ok: false, status: 404, error: `Ticket ${params.ticketRef} not found.` };
    }
    const dept = this.departments.find((d) => d.department_id === params.departmentId);
    if (!dept) {
      return { ok: false, status: 400, error: `Unknown department_id "${params.departmentId}".` };
    }
    const existingTasks = this.db.grievance_tasks ?? [];
    const res = createTask({
      ticket,
      title: params.title,
      department: dept,
      owner: params.owner,
      deadlineAt: params.deadlineAt,
      dependsOnTaskId: params.dependsOnTaskId,
      existingTasks,
    });
    if (!res.ok) return res;
    this.db.grievance_tasks = [...existingTasks, res.task];
    await this.persist();
    return { ok: true, task: res.task };
  }

  public async transitionTicketTask(params: {
    taskId: string;
    nextStatus: Exclude<GrievanceTaskStatus, 'blocked_loop'>;
  }): Promise<{ ok: true; task: GrievanceTask } | { ok: false; status: number; error: string }> {
    const existingTasks = this.db.grievance_tasks ?? [];
    const task = existingTasks.find((t) => t.task_id === params.taskId);
    if (!task) {
      return { ok: false, status: 404, error: `Task ${params.taskId} not found.` };
    }
    const res = transitionTask({ task, nextStatus: params.nextStatus, existingTasks });
    if (!res.ok) return res;
    await this.persist();
    return { ok: true, task: res.task };
  }

  public async handoffTicketTask(params: {
    taskId: string;
    toDepartmentId: string;
    reason: string;
    officerEmail: string;
  }): Promise<{
    ok: boolean;
    status: number;
    loopDetected: boolean;
    task?: GrievanceTask;
    handoff?: TaskHandoff;
    error?: string;
  }> {
    const existingTasks = this.db.grievance_tasks ?? [];
    const task = existingTasks.find((t) => t.task_id === params.taskId);
    if (!task) {
      return { ok: false, status: 404, loopDetected: false, error: `Task ${params.taskId} not found.` };
    }
    const toDept = this.departments.find((d) => d.department_id === params.toDepartmentId);
    if (!toDept) {
      return { ok: false, status: 400, loopDetected: false, error: `Unknown department_id "${params.toDepartmentId}".` };
    }
    const existingHandoffs = this.db.task_handoffs ?? [];
    const res = handoffTask({
      task,
      toDepartment: toDept,
      reason: params.reason,
      existingHandoffs,
    });
    this.db.task_handoffs = [...existingHandoffs, res.handoff];

    if (res.loopDetected) {
      this.db.audit_logs.unshift({
        audit_id: `AUD-LOOP-${Date.now().toString(36).toUpperCase()}-${task.task_id}`,
        ticket_ref: task.ticket_ref,
        actor: 'HUMAN_OFFICER',
        actor_name: params.officerEmail,
        model: 'task-orchestrator',
        confidence: 1,
        timestamp: res.handoff.created_at,
        action: 'HANDOFF_LOOP_BLOCKED',
        reasoning: res.seniorAlertMessage || 'Circular hand-off loop detected and blocked.',
      });
    }

    await this.persist();
    return {
      ok: res.ok,
      status: res.ok ? 200 : 409,
      loopDetected: res.loopDetected,
      task,
      handoff: res.handoff,
      error: res.error,
    };
  }

  public async updateTicketWorkStatus(params: {
    refNumber: string;
    workStatus: Exclude<WorkStatus, 'not_started'>;
    remarks?: string;
    officerEmail: string;
  }): Promise<{ ok: true; ticket: Ticket } | { ok: false; status: number; error: string }> {
    const ticket = this.getTicket(params.refNumber);
    if (!ticket) {
      return { ok: false, status: 404, error: `Ticket ${params.refNumber} not found.` };
    }
    const cleanRemarks = (params.remarks ?? '').trim();
    if ((params.workStatus === 'delayed' || params.workStatus === 'completed') && !cleanRemarks) {
      return {
        ok: false,
        status: 400,
        error: `Remarks are required when marking work status as ${params.workStatus}.`,
      };
    }

    const nowIso = new Date().toISOString();
    const prev: WorkStatus = ticket.work_status ?? 'not_started';
    const entry: WorkStatusHistoryEntry = {
      entry_id: `WRK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      previous_work_status: prev,
      new_work_status: params.workStatus,
      remarks: cleanRemarks || `Work status updated to ${params.workStatus.replace(/_/g, ' ')}.`,
      updated_by: params.officerEmail,
      timestamp: nowIso,
    };

    ticket.work_status = params.workStatus;
    ticket.work_status_remarks = entry.remarks;
    ticket.work_status_updated_at = nowIso;
    ticket.work_status_history = [entry, ...(ticket.work_status_history ?? [])];
    ticket.updated_at = nowIso;

    this.db.audit_logs.unshift({
      audit_id: `AUD-WRK-${Date.now().toString(36).toUpperCase()}-${ticket.ref_number}`,
      ticket_ref: ticket.ref_number,
      actor: 'HUMAN_OFFICER',
      actor_name: params.officerEmail,
      model: 'officer-work-status',
      confidence: 1,
      timestamp: nowIso,
      action: `WORK_STATUS_${params.workStatus.toUpperCase()}`,
      reasoning: entry.remarks,
    });

    if (ticket.citizen_id) {
      this.createCitizenNotification({
        citizenId: ticket.citizen_id,
        ticketRef: ticket.ref_number,
        title: `Work Update on ${ticket.ref_number}: ${params.workStatus.replace(/_/g, ' ').toUpperCase()}`,
        statusUpdate: params.workStatus,
        explanation: entry.remarks,
        eventKey: `${ticket.ref_number}:work:${params.workStatus}:${nowIso.slice(0, 16)}`,
      });
    }

    await this.persist({ delta: { ticketRefs: [ticket.ref_number] } });
    return { ok: true, ticket };
  }

  public canOfficerAccessTicket(email: string, ticket: Ticket): boolean {
    const ctx = this.getOfficerContext(email);
    if (ctx.role === 'central_admin' || ctx.role === 'super_admin') return true;
    if (ctx.role === 'department_admin') {
      return Boolean(ctx.department_id && ticket.department_id === ctx.department_id);
    }
    if (ctx.role === 'department_officer') {
      if (!ctx.department_id || ticket.department_id !== ctx.department_id) return false;
      const off = this.departmentOfficers.find((o) => o.email.toLowerCase() === email.trim().toLowerCase());
      const assigned = (ticket.assigned_officer ?? '').trim().toLowerCase();
      return Boolean(off && assigned && (assigned === off.name.toLowerCase() || assigned === off.email.toLowerCase()));
    }
    return false;
  }

  public getOfficerContext(email: string): { role: import('../src/core/types').UserRole; department_id: string | null } {
    const normalized = email.trim().toLowerCase();
    const envAdminEmail = (process.env.OFFICER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (
      (this.db.officer_auth?.email && this.db.officer_auth.email.toLowerCase() === normalized) ||
      (envAdminEmail && envAdminEmail === normalized)
    ) {
      return { role: 'central_admin', department_id: null };
    }
    this.ensureOfficersSeeded();
    const off = this.departmentOfficers.find((o) => o.email.toLowerCase() === normalized);
    if (off) {
      return { role: off.role, department_id: off.department_id };
    }
    return { role: 'department_officer', department_id: null };
  }

  public listDepartments() {
    return this.departments.map((d) => ({
      ...d,
      ...this.getDepartmentDashboardStats(d.department_id),
    }));
  }

  public createDepartment(input: { department_id: string; department_name: string; description?: string; head_officer?: string }) {
    if (this.departments.some((d) => d.department_id === input.department_id)) {
      throw new Error(`Department ${input.department_id} already exists.`);
    }
    const dept = {
      department_id: input.department_id,
      department_name: input.department_name,
      head_officer: input.head_officer || 'Department Head',
      talukas_covered: [],
      contact_email: `${input.department_id.toLowerCase()}@jansetu.gov.in`,
      whatsapp_number: '',
      webhook_endpoint: '',
      escalation_tier: 1,
      active: true,
      description: input.description || '',
    } as unknown as import('../src/core/types').Department;
    this.departments.push(dept);
    return dept;
  }

  public updateDepartment(departmentId: string, patch: { department_name?: string; active?: boolean; description?: string }) {
    const dept = this.departments.find((d) => d.department_id === departmentId) as (import('../src/core/types').Department & { active?: boolean; description?: string }) | undefined;
    if (!dept) throw new Error(`Department ${departmentId} not found.`);
    if (patch.department_name !== undefined) dept.department_name = patch.department_name;
    if (patch.active !== undefined) dept.active = patch.active;
    if (patch.description !== undefined) dept.description = patch.description;
    return dept;
  }

  private departmentOfficers: import('../src/core/types').DepartmentOfficerProfile[] = [];

  private ensureOfficersSeeded() {
    if (this.departmentOfficers.length > 0) return;
    this.departmentOfficers = this.departments.map((d) => ({
      officer_id: `OFF-${d.department_id}-1`,
      name: d.head_officer,
      email: `${d.department_id.toLowerCase()}@jansetu.gov.in`,
      department_id: d.department_id,
      role: 'department_officer',
      wards: [],
      expertise_categories: [],
      available: true,
      active_workload: this.db.tickets.filter((t) => t.department_id === d.department_id && t.status !== 'resolved' && t.status !== 'auto_resolved').length,
    }));
  }

  public listDepartmentOfficers(departmentId?: string) {
    this.ensureOfficersSeeded();
    return departmentId
      ? this.departmentOfficers.filter((o) => o.department_id === departmentId)
      : this.departmentOfficers;
  }

  public createDepartmentOfficer(input: {
    name: string;
    email: string;
    department_id: string;
    role: 'department_officer' | 'department_admin';
    password?: string;
    wards?: string[];
  }) {
    this.ensureOfficersSeeded();
    const cleanEmail = input.email.trim().toLowerCase();
    if (!this.departments.some((d) => d.department_id === input.department_id)) {
      throw new Error(`Department ${input.department_id} does not exist.`);
    }
    if (
      this.db.officer_auth?.email?.toLowerCase() === cleanEmail ||
      this.departmentOfficers.some((o) => o.email.toLowerCase() === cleanEmail)
    ) {
      throw new Error(`Account with email ${cleanEmail} already exists.`);
    }
    const rawPassword = input.password && input.password.trim().length >= 8
      ? input.password.trim()
      : `JanSetu@${crypto.randomBytes(6).toString('hex')}`;
    const officer = {
      officer_id: `OFF-${Date.now().toString(36).toUpperCase()}`,
      name: input.name,
      email: cleanEmail,
      department_id: input.department_id,
      role: input.role,
      wards: input.wards ?? [],
      expertise_categories: [],
      available: true,
      active_workload: 0,
      password_hash: hashPassword(rawPassword),
    };
    this.departmentOfficers.push(officer);
    const { password_hash: _omit, ...safeOfficer } = officer;
    return safeOfficer;
  }

  public updateDepartmentOfficer(officerId: string, patch: { available?: boolean; department_id?: string; name?: string }) {
    this.ensureOfficersSeeded();
    const officer = this.departmentOfficers.find((o) => o.officer_id === officerId);
    if (!officer) throw new Error(`Officer ${officerId} not found.`);
    if (patch.department_id !== undefined) {
      if (!this.departments.some((d) => d.department_id === patch.department_id)) {
        throw new Error(`Department ${patch.department_id} does not exist.`);
      }
      officer.department_id = patch.department_id;
    }
    if (patch.available !== undefined) officer.available = patch.available;
    if (patch.name !== undefined) officer.name = patch.name;
    return officer;
  }

  public assignTicketToDepartmentAndOfficer(refNumber: string, departmentId: string, officerId: string, actorEmail: string) {
    this.ensureOfficersSeeded();
    const ticket = this.getTicket(refNumber);
    if (!ticket) throw new Error(`Ticket ${refNumber} not found.`);
    const dept = this.departments.find((d) => d.department_id === departmentId);
    if (!dept) throw new Error(`Department ${departmentId} not found.`);
    const officer = this.departmentOfficers.find((o) => o.officer_id === officerId);
    if (!officer) throw new Error(`Officer ${officerId} not found.`);
    if (officer.department_id !== departmentId) {
      throw new Error(`Cross-department assignment denied: officer ${officer.name} belongs to ${officer.department_id}, not ${departmentId}.`);
    }
    if (!officer.available) {
      throw new Error(`Officer ${officer.name} is currently inactive/unavailable.`);
    }
    ticket.department_id = dept.department_id;
    ticket.department_name = dept.department_name;
    ticket.assigned_officer = officer.name;
    ticket.updated_at = new Date().toISOString();
    officer.active_workload += 1;
    this.db.audit_logs.unshift({
      audit_id: `AUD-ASN-${Date.now().toString(36).toUpperCase()}`,
      ticket_ref: ticket.ref_number,
      actor: 'HUMAN_OFFICER',
      actor_name: actorEmail,
      model: 'central-admin-assignment',
      confidence: 1,
      timestamp: ticket.updated_at,
      action: 'OFFICER_ASSIGNMENT',
      reasoning: `Assigned ${ticket.ref_number} to ${dept.department_name} (${dept.department_id}) -> ${officer.name} (${officer.officer_id}).`,
    });
    void this.persist();
    return ticket;
  }

  public getDepartmentDashboardStats(departmentId: string) {
    const deptTickets = this.db.tickets.filter((t) => t.department_id === departmentId);
    const nowMs = Date.now();
    return {
      department_id: departmentId,
      total: deptTickets.length,
      new_count: deptTickets.filter((t) => t.status === 'open').length,
      pending: deptTickets.filter((t) => t.status === 'open' || t.status === 'escalated' || t.status === 'human_review_hold').length,
      in_progress: deptTickets.filter((t) => t.status === 'in_progress').length,
      resolved: deptTickets.filter((t) => t.status === 'resolved' || t.status === 'auto_resolved').length,
      overdue: deptTickets.filter((t) => t.escalation_deadline_at && Date.parse(t.escalation_deadline_at) < nowMs && t.status !== 'resolved' && t.status !== 'auto_resolved').length,
      high_priority: deptTickets.filter((t) => t.urgency === 'high' || t.urgency === 'critical').length,
    };
  }

  public getCentralDashboardStats() {
    return {
      departments: this.departments.map((d) => ({
        department_name: d.department_name,
        ...this.getDepartmentDashboardStats(d.department_id),
      })),
      total_tickets: this.db.tickets.length,
    };
  }

  private getCategoryEscalationHours(categoryId: string): number | undefined {
    const activeSnap = this.getActivePolicy().snapshot as PolicySnapshot | undefined;
    const snapCat = activeSnap?.categories?.find((c) => c.category_id === categoryId);
    if (!snapCat?.escalation_hours) return undefined;
    const parsed = Number(snapCat.escalation_hours);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }

  public recordOfficerOrCitizenAction(params: {
    refNumber: string;
    actor: 'HUMAN_OFFICER' | 'CITIZEN';
    actorName: string;
    nextStatus: Ticket['status'];
    summary: string;
    note?: string;
    isDispute?: boolean;
    isConfirm?: boolean;
  }): Ticket {
    const ticket = this.getTicket(params.refNumber);
    if (!ticket) {
      throw new Error(`Ticket ${params.refNumber} not found.`);
    }
    if (params.actor === 'HUMAN_OFFICER' && params.nextStatus === 'resolved') {
      const activeSnap = this.getActivePolicy().snapshot as PolicySnapshot | undefined;
      const snapCat = activeSnap?.categories?.find((c) => c.category_id === ticket.category_id);
      if (snapCat?.evidence_mode === 'before_after') {
        const hasAfter = this.getEvidenceForTicket(params.refNumber).some((e) => e.phase === 'after');
        if (!hasAfter) {
          throw new Error(
            `Category ${ticket.category_id} requires before_after evidence: upload an after-repair photo before resolving.`,
          );
        }
      }
    }
    const nowIso = new Date().toISOString();
    ticket.status = params.nextStatus;
    ticket.updated_at = nowIso;

    if (ticket.citizen_id) {
      this.createCitizenNotification({
        citizenId: ticket.citizen_id,
        ticketRef: ticket.ref_number,
        title: `Grievance ${ticket.ref_number} Updated: ${params.nextStatus.replace(/_/g, ' ').toUpperCase()}`,
        statusUpdate: params.nextStatus,
        explanation: params.note?.trim()
          ? `${params.summary} Note: ${params.note.trim()}`
          : params.summary,
        eventKey: `${ticket.ref_number}:status:${params.nextStatus}:${nowIso.slice(0, 16)}`,
      });
    }

    if (params.isDispute) {
      ticket.dispute_count += 1;
      ticket.dispute_reason = params.note;
      ticket.citizen_confirmed = false;
      const escDept = this.departments.find((d) => d.department_id === ticket.department_id);
      const escRes = applyEscalationTransition({
        ticket,
        department: escDept,
        existingEvents: this.db.escalation_events ?? [],
        triggerKey: `${ticket.ref_number}:dispute_tier1:${ticket.dispute_count}`,
        reason: `Citizen disputed resolution (#${ticket.dispute_count}): ${params.note || params.summary}`,
        forceTier: 1,
        escalationHoursOverride: this.getCategoryEscalationHours(ticket.category_id),
      });
      if (escRes.applied && escRes.event) {
        this.db.escalation_events = [escRes.event, ...(this.db.escalation_events ?? [])];
      }
      const cat = this.categories.find((c) => c.category_id === ticket.category_id) ?? this.categories[0];
      ticket.sla_prediction = predictSlaRisk({
        category: cat,
        taluka: ticket.taluka,
        elapsedHours: ticket.sla_prediction.elapsed_hours + 2,
        history: this.history,
        duplicateClusterSize: ticket.root_incident_id
          ? this.db.incident_groups.find((g) => g.incident_id === ticket.root_incident_id)?.ticket_refs.length ?? 1
          : 1,
        isDisputed: true,
      });
    } else if (params.isConfirm) {
      ticket.citizen_confirmed = true;
    } else if (params.nextStatus === 'resolved' && params.note) {
      ticket.resolution_note = params.note;
    }

    const dept = this.departments.find((d) => d.department_id === ticket.department_id) ?? this.departments[0];

    const auditId = `AUD-${Date.now().toString(36).toUpperCase()}`;
    this.db.audit_logs.unshift({
      audit_id: auditId,
      ticket_ref: ticket.ref_number,
      actor: params.actor,
      actor_name: params.actorName,
      timestamp: nowIso,
      action: params.isDispute
        ? 'citizen_dispute_reopened'
        : params.isConfirm
          ? 'citizen_resolution_confirmed'
          : `officer_${params.nextStatus}`,
      reasoning: params.summary,
    });

    const trace = this.db.traces.find((tr) => tr.trace_id === ticket.trace_id);
    if (trace) {
      trace.spans.push({
        span_id: `SPN-ACT-${Date.now().toString(36)}`,
        name: params.isDispute
          ? 'Citizen Dispute & Auto-Reopen'
          : params.isConfirm
            ? 'Citizen Confirmation'
            : 'Officer Action',
        stage: 'dispute',
        started_at: nowIso,
        duration_ms: 45,
        status: params.isDispute ? 'blocked' : 'ok',
        input_summary: `${params.actor} (${params.actorName}) requested ${params.nextStatus}.`,
        output_summary: params.summary,
      });
    }

    const webhookIds: string[] = [];
    const notificationIds: string[] = [];
    if (params.isDispute || params.nextStatus === 'escalated' || params.nextStatus === 'resolved') {
      const eventId = `WH-${Date.now().toString(36).toUpperCase()}`;
      const notificationId = `NTF-${Date.now().toString(36).toUpperCase()}`;
      webhookIds.push(eventId);
      notificationIds.push(notificationId);
      this.db.webhooks.unshift({
        event_id: eventId,
        ticket_ref: ticket.ref_number,
        department_id: dept.department_id,
        endpoint: dept.webhook_endpoint,
        timestamp: nowIso,
        status_code: 200,
        event_type: params.isDispute ? 'ticket.disputed_reopened' : `ticket.${params.nextStatus}`,
        payload: {
          ticket_ref: ticket.ref_number,
          actor: params.actor,
          status: params.nextStatus,
          note: params.note ?? params.summary,
        },
      });
      this.db.notifications.unshift({
        notification_id: notificationId,
        ticket_ref: ticket.ref_number,
        channel: params.isDispute ? 'email' : 'whatsapp',
        recipient: params.isDispute ? dept.contact_email : ticket.citizen_contact_masked,
        language: ticket.language,
        timestamp: nowIso,
        message: params.isDispute
          ? `[REOPENED DISPUTE] ${ticket.ref_number} disputed by citizen and returned for urgent human review: ${params.note}`
          : `Update on ${ticket.ref_number}: Status is now ${ticket.status.replace(/_/g, ' ')}. ${params.note ?? ''}`,
        status: 'delivered',
      });
    }

    void this.persist({
      delta: {
        ticketRefs: [ticket.ref_number],
        auditIds: [auditId],
        traceIds: trace ? [trace.trace_id] : [],
        webhookIds,
        notificationIds,
      },
    });
    return ticket;
  }

  public getMetrics(): OverviewMetrics {
    const tickets = this.db.tickets;
    return {
      total_tickets: tickets.length,
      open_count: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
      human_review_count: tickets.filter((t) => t.status === 'human_review_hold').length,
      auto_resolved_count: tickets.filter((t) => t.status === 'auto_resolved').length,
      disputed_count: tickets.filter((t) => t.status === 'disputed').length,
      sla_alert_count: tickets.filter(
        (t) =>
          t.status !== 'resolved' &&
          t.status !== 'auto_resolved' &&
          (t.sla_prediction.risk_level === 'breach_likely' || t.sla_prediction.risk_level === 'at_risk'),
      ).length,
      duplicate_group_count: this.db.incident_groups.length,
      total_historical_cases: this.history.length,
      total_categories: this.categories.length,
      total_departments: this.departments.length,
      total_talukas: TALUKAS.length,
    };
  }

  public getPublicBootstrap(): PublicBootstrapPayload {
    const effectiveCats = this.getEffectiveCategories();
    return {
      categories: effectiveCats.map((c) => ({
        category_id: c.category_id,
        category_name: c.category_name,
        subcategory: c.subcategory,
        is_sensitive: c.is_sensitive,
        identity_hidden: c.identity_hidden,
        sla_days: c.sla_days,
      })),
      departments: this.departments.map((d) => ({
        department_id: d.department_id,
        department_name: d.department_name,
        talukas_covered: d.talukas_covered,
      })),
      talukas: TALUKAS,
      demo_scenarios: DEMO_SCENARIOS,
      gemini_configured: isGeminiConfigured(),
      officer_auth: this.getOfficerAuthStatus(),
      active_policy: this.getActivePolicy(),
    };
  }

  public getAppState(): AppStatePayload {
    const ticketsByRef = new Map(this.db.tickets.map((t) => [t.ref_number, t]));
    return {
      tickets: this.db.tickets.map((t) => this.sanitizeTicketForOfficer(t)),
      incident_groups: this.db.incident_groups,
      audit_logs: this.db.audit_logs.map((entry) => {
        if (entry.actor !== 'CITIZEN') return entry;
        const ticket = ticketsByRef.get(entry.ticket_ref);
        const isAnon = ticket?.submission_mode === 'anonymous';
        return {
          ...entry,
          actor_name: isAnon
            ? 'Anonymous Citizen'
            : ticket?.policy_gate?.masked_citizen_id || 'Citizen',
        };
      }),
      traces: this.db.traces,
      webhooks: this.db.webhooks,
      notifications: this.db.notifications.map((n) => ({
        ...n,
        recipient: n.channel === 'email' ? n.recipient : 'HIDDEN-FOR-PRIVACY',
      })),
      categories: this.getEffectiveCategories(),
      departments: this.departments,
      talukas: TALUKAS,
      metrics: this.getMetrics(),
      demo_scenarios: DEMO_SCENARIOS,
      langfuse_configured: this.getLangfuseConfigStatus().configured,
      langfuse_config_issue: this.getLangfuseConfigStatus().issue,
      gemini_configured: isGeminiConfigured(),
    };
  }

  public async resetDemoState(): Promise<AppStatePayload> {
    const preservedAuth = this.db.officer_auth ?? null;
    if (this.pgDb) {
      this.seedDemoRecords();
      this.db.officer_auth = preservedAuth;
      await this.persist({ replaceAll: true });
      return this.getAppState();
    }
    this.seedDemoRecords();
    this.db.officer_auth = preservedAuth;
    fs.writeFileSync(DB_FILE, JSON.stringify(this.db, null, 2), 'utf-8');
    return this.getAppState();
  }
}
