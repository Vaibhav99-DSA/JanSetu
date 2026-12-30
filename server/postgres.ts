import { Pool, type PoolConfig } from 'pg';
import type {
  AuditLogEntry,
  CitizenAccount,
  CitizenDraftRecord,
  CitizenNotification,
  EscalationEvent,
  EvidenceItem,
  GrievanceTask,
  HotspotReviewRecord,
  IncidentGroup,
  NotificationEvent,
  PipelineTrace,
  PolicyVersionRecord,
  TaskHandoff,
  Ticket,
  WebhookEvent,
} from '../src/core/types';

import type { OfficerCredentialRecord } from './auth';

export interface DatabaseState {
  sequence: number;
  incident_sequence: number;
  tickets: Ticket[];
  incident_groups: IncidentGroup[];
  audit_logs: AuditLogEntry[];
  traces: PipelineTrace[];
  webhooks: WebhookEvent[];
  notifications: NotificationEvent[];
  officer_auth?: OfficerCredentialRecord | null;
  policy_versions?: PolicyVersionRecord[];
  citizens?: CitizenAccount[];
  citizen_notifications?: CitizenNotification[];
  escalation_events?: EscalationEvent[];
  grievance_tasks?: GrievanceTask[];
  task_handoffs?: TaskHandoff[];
  evidence_items?: EvidenceItem[];
  citizen_drafts?: CitizenDraftRecord[];
  hotspot_reviews?: HotspotReviewRecord[];
}

function resolveSslConfig(connectionString: string): PoolConfig['ssl'] {
  if (process.env.DATABASE_SSL?.trim().toLowerCase() === 'false') {
    return false;
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslMode === 'disable' || host === 'localhost' || host === '127.0.0.1') {
      return false;
    }
  } catch {
    // Fall through to TLS default for managed cloud Postgres URLs
  }
  return { rejectUnauthorized: false };
}

function safeIso(value?: string): string {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date().toISOString();
}

let activePgPool: Pool | null = null;
export function getActivePgPool(): Pool | null {
  return activePgPool;
}

export class PostgresDatabase {
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ssl: resolveSslConfig(connectionString),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  public async initSchema(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS app_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        sequence INTEGER NOT NULL,
        incident_sequence INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tickets (
        ref_number TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        category_id TEXT NOT NULL,
        department_id TEXT NOT NULL,
        taluka TEXT NOT NULL,
        is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
        root_incident_id TEXT,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incident_groups (
        incident_id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL,
        taluka TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        audit_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        actor TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS traces (
        trace_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        langfuse_synced BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhooks (
        event_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        department_id TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        notification_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        channel TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS officer_auth (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        email TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS policy_versions (
        version INTEGER PRIMARY KEY,
        status TEXT NOT NULL,
        idempotency_key TEXT UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS citizens (
        citizen_id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        mobile TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS citizen_notifications (
        notification_id TEXT PRIMARY KEY,
        citizen_id TEXT NOT NULL,
        ticket_ref TEXT NOT NULL,
        event_key TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_citizen_notif_cid ON citizen_notifications (citizen_id);

      CREATE TABLE IF NOT EXISTS escalation_events (
        event_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        trigger_key TEXT UNIQUE NOT NULL,
        from_tier INTEGER NOT NULL,
        to_tier INTEGER NOT NULL,
        new_owner TEXT NOT NULL,
        new_deadline_at TIMESTAMPTZ NOT NULL,
        reason TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_escalation_ticket_ref ON escalation_events (ticket_ref);

      CREATE TABLE IF NOT EXISTS grievance_tasks (
        task_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        department_id TEXT NOT NULL,
        status TEXT NOT NULL,
        depends_on_task_id TEXT,
        loop_detected BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_ticket_ref ON grievance_tasks (ticket_ref);

      CREATE TABLE IF NOT EXISTS task_handoffs (
        handoff_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        ticket_ref TEXT NOT NULL,
        from_dept TEXT NOT NULL,
        to_dept TEXT NOT NULL,
        blocked BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_handoffs_task_id ON task_handoffs (task_id);

      CREATE TABLE IF NOT EXISTS evidence_items (
        evidence_id TEXT PRIMARY KEY,
        ticket_ref TEXT NOT NULL,
        phase TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        assessment TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_evidence_ticket_ref ON evidence_items (ticket_ref);
      CREATE INDEX IF NOT EXISTS idx_evidence_sha256 ON evidence_items (sha256);

      CREATE TABLE IF NOT EXISTS citizen_drafts (
        draft_id TEXT PRIMARY KEY,
        citizen_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_citizen_drafts_cid ON citizen_drafts (citizen_id);

      CREATE TABLE IF NOT EXISTS hotspot_reviews (
        hotspot_id TEXT PRIMARY KEY,
        decision TEXT NOT NULL,
        reviewed_by TEXT NOT NULL,
        reviewed_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_deliveries (
        delivery_id TEXT PRIMARY KEY,
        event_key TEXT NOT NULL UNIQUE,
        channel TEXT NOT NULL,
        recipient_masked TEXT NOT NULL,
        ticket_ref TEXT NOT NULL,
        status TEXT NOT NULL,
        reason TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_retry_at TIMESTAMPTZ,
        claimed_by TEXT,
        claimed_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_due ON notification_deliveries (status, next_retry_at);

      CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status);
      CREATE INDEX IF NOT EXISTS idx_tickets_taluka ON tickets (taluka);
      ALTER TABLE tickets ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_idempotency_key ON tickets (idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_audit_logs_ticket_ref ON audit_logs (ticket_ref);
      CREATE INDEX IF NOT EXISTS idx_traces_ticket_ref ON traces (ticket_ref);
      CREATE INDEX IF NOT EXISTS idx_notifications_ticket_ref ON notifications (ticket_ref);
    `);
  }

  public async loadState(): Promise<DatabaseState | null> {
    const metaRes = await this.pool.query<{ sequence: number; incident_sequence: number }>(
      'SELECT sequence, incident_sequence FROM app_meta WHERE id = 1',
    );
    const ticketsRes = await this.pool.query<{ data: Ticket }>(
      'SELECT data FROM tickets ORDER BY created_at DESC',
    );

    if (metaRes.rowCount === 0 || ticketsRes.rows.length === 0) {
      return null;
    }

    const [groupsRes, auditsRes, tracesRes, webhooksRes, notificationsRes, authRes, policyRes, citizensRes, citizenNotifsRes, escalationsRes, tasksRes, handoffsRes, evidenceRes, draftsRes, hotspotReviewsRes] = await Promise.all([
      this.pool.query<{ data: IncidentGroup }>(
        'SELECT data FROM incident_groups ORDER BY updated_at DESC',
      ),
      this.pool.query<{ data: AuditLogEntry }>(
        'SELECT data FROM audit_logs ORDER BY timestamp DESC',
      ),
      this.pool.query<{ data: PipelineTrace }>(
        'SELECT data FROM traces ORDER BY created_at DESC',
      ),
      this.pool.query<{ data: WebhookEvent }>(
        'SELECT data FROM webhooks ORDER BY timestamp DESC',
      ),
      this.pool.query<{ data: NotificationEvent }>(
        'SELECT data FROM notifications ORDER BY timestamp DESC',
      ),
      this.pool.query<{ email: string; password_hash: string; created_at: string }>(
        'SELECT email, password_hash, created_at FROM officer_auth WHERE id = 1',
      ),
      this.pool.query<{ data: PolicyVersionRecord }>(
        'SELECT data FROM policy_versions ORDER BY version ASC',
      ),
      this.pool.query<{ data: CitizenAccount }>(
        'SELECT data FROM citizens ORDER BY created_at DESC',
      ),
      this.pool.query<{ data: CitizenNotification }>(
        'SELECT data FROM citizen_notifications ORDER BY created_at DESC',
      ),
      this.pool.query<{ data: EscalationEvent }>(
        'SELECT data FROM escalation_events ORDER BY created_at DESC',
      ),
      this.pool.query<{ data: GrievanceTask }>(
        'SELECT data FROM grievance_tasks ORDER BY created_at ASC',
      ),
      this.pool.query<{ data: TaskHandoff }>(
        'SELECT data FROM task_handoffs ORDER BY created_at ASC',
      ),
      this.pool.query<{ data: EvidenceItem }>(
        'SELECT data FROM evidence_items ORDER BY created_at ASC',
      ),
      this.pool.query<{ data: CitizenDraftRecord }>(
        'SELECT data FROM citizen_drafts ORDER BY updated_at DESC',
      ),
      this.pool.query<{ data: HotspotReviewRecord }>(
        'SELECT data FROM hotspot_reviews ORDER BY reviewed_at DESC',
      ),
    ]);

    const authRow = authRes.rows[0];
    return {
      sequence: Number(metaRes.rows[0].sequence),
      incident_sequence: Number(metaRes.rows[0].incident_sequence),
      tickets: ticketsRes.rows.map((r) => r.data),
      incident_groups: groupsRes.rows.map((r) => r.data),
      audit_logs: auditsRes.rows.map((r) => r.data),
      traces: tracesRes.rows.map((r) => r.data),
      webhooks: webhooksRes.rows.map((r) => r.data),
      notifications: notificationsRes.rows.map((r) => r.data),
      officer_auth: authRow
        ? {
            email: authRow.email,
            password_hash: authRow.password_hash,
            created_at: new Date(authRow.created_at).toISOString(),
          }
        : null,
      policy_versions: policyRes.rows.map((r) => r.data),
      citizens: citizensRes.rows.map((r) => r.data),
      citizen_notifications: citizenNotifsRes.rows.map((r) => r.data),
      escalation_events: escalationsRes.rows.map((r) => r.data),
      grievance_tasks: tasksRes.rows.map((r) => r.data),
      task_handoffs: handoffsRes.rows.map((r) => r.data),
      evidence_items: evidenceRes.rows.map((r) => r.data),
      citizen_drafts: draftsRes.rows.map((r) => r.data),
      hotspot_reviews: hotspotReviewsRes.rows.map((r) => r.data),
    };
  }

  public async saveState(state: DatabaseState, options?: { replaceAll?: boolean }): Promise<void> {
    await this.saveDelta(
      state,
      {
        includeMeta: true,
        includeOfficerAuth: Boolean(state.officer_auth),
        ticketRefs: state.tickets.map((t) => t.ref_number),
        incidentIds: state.incident_groups.map((g) => g.incident_id),
        auditIds: state.audit_logs.map((a) => a.audit_id),
        traceIds: state.traces.map((t) => t.trace_id),
        webhookIds: state.webhooks.map((w) => w.event_id),
        notificationIds: state.notifications.map((n) => n.notification_id),
      },
      options,
    );
  }

  public async saveDelta(
    state: DatabaseState,
    delta: {
      includeMeta?: boolean;
      includeOfficerAuth?: boolean;
      ticketRefs?: string[];
      incidentIds?: string[];
      auditIds?: string[];
      traceIds?: string[];
      webhookIds?: string[];
      notificationIds?: string[];
    },
    options?: { replaceAll?: boolean },
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      if (options?.replaceAll) {
        // Note: officer_auth is intentionally preserved across demo resets
        await client.query(
          'TRUNCATE TABLE notifications, webhooks, traces, audit_logs, incident_groups, tickets, app_meta',
        );
      }

      if (delta.includeMeta) {
        await client.query(
          `INSERT INTO app_meta (id, sequence, incident_sequence, updated_at)
           VALUES (1, $1, $2, NOW())
           ON CONFLICT (id) DO UPDATE SET
             sequence = EXCLUDED.sequence,
             incident_sequence = EXCLUDED.incident_sequence,
             updated_at = NOW()`,
          [state.sequence, state.incident_sequence],
        );
      }

      if (delta.includeOfficerAuth && state.officer_auth) {
        await client.query(
          `INSERT INTO officer_auth (id, email, password_hash, created_at)
           VALUES (1, $1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET
             email = EXCLUDED.email,
             password_hash = EXCLUDED.password_hash`,
          [
            state.officer_auth.email,
            state.officer_auth.password_hash,
            safeIso(state.officer_auth.created_at),
          ],
        );
      }

      if (state.policy_versions && state.policy_versions.length > 0) {
        for (const pv of state.policy_versions) {
          await client.query(
            `INSERT INTO policy_versions (version, status, idempotency_key, applied_at, data)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (version) DO UPDATE SET
               status = EXCLUDED.status,
               idempotency_key = EXCLUDED.idempotency_key,
               applied_at = EXCLUDED.applied_at,
               data = EXCLUDED.data`,
            [pv.version, pv.status, pv.idempotency_key, safeIso(pv.applied_at), JSON.stringify(pv)],
          );
        }
      }

      if (state.hotspot_reviews && state.hotspot_reviews.length > 0) {
        for (const hr of state.hotspot_reviews) {
          await client.query(
            `INSERT INTO hotspot_reviews (hotspot_id, decision, reviewed_by, reviewed_at, data)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (hotspot_id) DO UPDATE SET
               decision = EXCLUDED.decision,
               reviewed_by = EXCLUDED.reviewed_by,
               reviewed_at = EXCLUDED.reviewed_at,
               data = EXCLUDED.data`,
            [hr.hotspot_id, hr.decision, hr.reviewed_by, safeIso(hr.reviewed_at), JSON.stringify(hr)],
          );
        }
      }

      if (state.citizens && state.citizens.length > 0) {
        for (const c of state.citizens) {
          await client.query(
            `INSERT INTO citizens (citizen_id, email, mobile, created_at, data)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (citizen_id) DO UPDATE SET
               email = EXCLUDED.email,
               mobile = EXCLUDED.mobile,
               data = EXCLUDED.data`,
            [c.citizen_id, c.email, c.mobile, safeIso(c.created_at), JSON.stringify(c)],
          );
        }
      }

      if (state.citizen_notifications && state.citizen_notifications.length > 0) {
        for (const n of state.citizen_notifications) {
          await client.query(
            `INSERT INTO citizen_notifications (notification_id, citizen_id, ticket_ref, event_key, created_at, data)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)
             ON CONFLICT (notification_id) DO UPDATE SET
               data = EXCLUDED.data`,
            [n.notification_id, n.citizen_id, n.ticket_ref, n.event_key, safeIso(n.created_at), JSON.stringify(n)],
          );
        }
      }

      const ticketSet = new Set(delta.ticketRefs ?? []);
      const incidentSet = new Set(delta.incidentIds ?? []);
      const auditSet = new Set(delta.auditIds ?? []);
      const traceSet = new Set(delta.traceIds ?? []);
      const webhookSet = new Set(delta.webhookIds ?? []);
      const notificationSet = new Set(delta.notificationIds ?? []);

      for (const ticket of state.tickets) {
        if (!ticketSet.has(ticket.ref_number)) continue;
        await client.query(
          `INSERT INTO tickets (
             ref_number, status, category_id, department_id, taluka,
             is_sensitive, root_incident_id, created_at, updated_at, data
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
           ON CONFLICT (ref_number) DO UPDATE SET
             status = EXCLUDED.status,
             category_id = EXCLUDED.category_id,
             department_id = EXCLUDED.department_id,
             taluka = EXCLUDED.taluka,
             is_sensitive = EXCLUDED.is_sensitive,
             root_incident_id = EXCLUDED.root_incident_id,
             updated_at = EXCLUDED.updated_at,
             data = EXCLUDED.data`,
          [
            ticket.ref_number,
            ticket.status,
            ticket.category_id,
            ticket.department_id,
            ticket.taluka,
            Boolean(ticket.is_sensitive),
            ticket.root_incident_id ?? null,
            safeIso(ticket.created_at),
            safeIso(ticket.updated_at),
            JSON.stringify(ticket),
          ],
        );
      }

      for (const group of state.incident_groups) {
        if (!incidentSet.has(group.incident_id)) continue;
        await client.query(
          `INSERT INTO incident_groups (incident_id, category_id, taluka, status, updated_at, data)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           ON CONFLICT (incident_id) DO UPDATE SET
             category_id = EXCLUDED.category_id,
             taluka = EXCLUDED.taluka,
             status = EXCLUDED.status,
             updated_at = EXCLUDED.updated_at,
             data = EXCLUDED.data`,
          [
            group.incident_id,
            group.category_id,
            group.taluka,
            group.status,
            safeIso(group.updated_at),
            JSON.stringify(group),
          ],
        );
      }

      for (const audit of state.audit_logs) {
        if (!auditSet.has(audit.audit_id)) continue;
        await client.query(
          `INSERT INTO audit_logs (audit_id, ticket_ref, actor, timestamp, data)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (audit_id) DO UPDATE SET
             ticket_ref = EXCLUDED.ticket_ref,
             actor = EXCLUDED.actor,
             timestamp = EXCLUDED.timestamp,
             data = EXCLUDED.data`,
          [
            audit.audit_id,
            audit.ticket_ref,
            audit.actor,
            safeIso(audit.timestamp),
            JSON.stringify(audit),
          ],
        );
      }

      for (const trace of state.traces) {
        if (!traceSet.has(trace.trace_id)) continue;
        await client.query(
          `INSERT INTO traces (trace_id, ticket_ref, langfuse_synced, created_at, data)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (trace_id) DO UPDATE SET
             ticket_ref = EXCLUDED.ticket_ref,
             langfuse_synced = EXCLUDED.langfuse_synced,
             data = EXCLUDED.data`,
          [
            trace.trace_id,
            trace.ticket_ref,
            Boolean(trace.langfuse_synced),
            safeIso(trace.created_at),
            JSON.stringify(trace),
          ],
        );
      }

      for (const wh of state.webhooks) {
        if (!webhookSet.has(wh.event_id)) continue;
        await client.query(
          `INSERT INTO webhooks (event_id, ticket_ref, department_id, timestamp, data)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (event_id) DO UPDATE SET
             ticket_ref = EXCLUDED.ticket_ref,
             department_id = EXCLUDED.department_id,
             timestamp = EXCLUDED.timestamp,
             data = EXCLUDED.data`,
          [
            wh.event_id,
            wh.ticket_ref,
            wh.department_id,
            safeIso(wh.timestamp),
            JSON.stringify(wh),
          ],
        );
      }

      for (const ntf of state.notifications) {
        if (!notificationSet.has(ntf.notification_id)) continue;
        await client.query(
          `INSERT INTO notifications (notification_id, ticket_ref, channel, timestamp, data)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (notification_id) DO UPDATE SET
             ticket_ref = EXCLUDED.ticket_ref,
             channel = EXCLUDED.channel,
             timestamp = EXCLUDED.timestamp,
             data = EXCLUDED.data`,
          [
            ntf.notification_id,
            ntf.ticket_ref,
            ntf.channel,
            safeIso(ntf.timestamp),
            JSON.stringify(ntf),
          ],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
