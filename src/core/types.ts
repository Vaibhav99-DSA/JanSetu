export type SupportedLanguage = 'en' | 'hi' | 'mr';

export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical';

export type SentimentLabel = 'calm' | 'frustrated' | 'urgent' | 'distressed';

export type TicketStatus =
  | 'draft'
  | 'open'
  | 'auto_resolved'
  | 'human_review_hold'
  | 'in_progress'
  | 'escalated'
  | 'resolved'
  | 'disputed';

export type SlaRiskLevel = 'nominal' | 'at_risk' | 'breach_likely';

export interface GrievanceCategory {
  category_id: string;
  category_name: string;
  subcategory: string;
  department_id: string;
  default_assignee: string;
  sla_days: number;
  is_sensitive: boolean;
  identity_hidden: boolean;
  auto_resolve_allowed: boolean;
  description: string;
}

export type UserRole =
  | 'citizen'
  | 'department_officer'
  | 'department_admin'
  | 'central_admin'
  | 'super_admin';

export interface DepartmentOfficerProfile {
  officer_id: string;
  name: string;
  email: string;
  department_id: string;
  role: Extract<UserRole, 'department_officer' | 'department_admin'>;
  wards: string[];
  expertise_categories: string[];
  available: boolean;
  active_workload: number;
}

export interface ComplaintIntelligenceResult {
  issueType: string;
  departmentId: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  confidence: number;
  requiresClarification: boolean;
  missingInformation: string[];
  summary: string;
  reason: string;
}

export interface Department {
  department_id: string;
  department_name: string;
  head_officer: string;
  talukas_covered: string[];
  contact_email: string;
  whatsapp_number: string;
  webhook_endpoint: string;
  escalation_tier: string;
}

export interface HistoricalGrievance {
  case_id: string;
  category_id: string;
  department_id: string;
  taluka: string;
  language: SupportedLanguage;
  complaint_text: string;
  resolution_summary: string;
  submitted_at: string;
  resolved_at: string;
  resolution_hours: number;
  status: 'resolved' | 'escalated' | 'reopened';
  satisfaction_score: number;
  citizen_feedback: string;
}

export interface DraftComplaint {
  latitude?: number | null;
  longitude?: number | null;
  ward?: string;
  draft_id: string;
  language: SupportedLanguage;
  raw_text: string;
  transcript?: string;
  input_mode: 'text' | 'voice';
  category_id: string;
  category_name: string;
  subcategory: string;
  description: string;
  taluka: string;
  locality: string;
  urgency: UrgencyLevel;
  sentiment: SentimentLabel;
  confidence: number;
  missing_details: string[];
  follow_up_question?: string;
  ai_summary: string;
  citizen_name?: string;
  citizen_contact?: string;
  category_unknown?: boolean;
  taluka_unknown?: boolean;
  extra_fields?: Record<string, string>;
  ai_recommended_category_id?: string;
  ai_recommended_category_name?: string;
  ai_recommended_subcategory?: string;
  idempotency_key?: string;
  analysis_provider?: 'gemini' | 'fallback';
  analysis_status?: 'completed' | 'needs_review';
  fallback_reason?: string;
  analyzed_at?: string;
}

export interface RagEvidence {
  case_id: string;
  category_id: string;
  taluka: string;
  similarity: number;
  resolution_hours: number;
  resolution_summary: string;
  complaint_excerpt: string;
  status: string;
  source: 'hybrid_embedding' | 'tfidf_vector';
}

export interface PolicyGateResult {
  allowed_auto_action: boolean;
  action: 'auto_resolve' | 'human_review_hold' | 'standard_route';
  is_sensitive: boolean;
  identity_hidden: boolean;
  masked_citizen_id: string;
  confidence_threshold: number;
  confidence_actual: number;
  reasons: string[];
  policy_source: string;
}

export interface SlaPrediction {
  sla_days: number;
  sla_hours: number;
  elapsed_hours: number;
  historical_avg_hours: number;
  historical_p90_hours: number;
  remaining_hours: number;
  predicted_total_hours: number;
  risk_level: SlaRiskLevel;
  alert_message: string;
}

export interface IncidentGroup {
  latitude?: number | null;
  longitude?: number | null;
  incident_id: string;
  title: string;
  category_id: string;
  department_id: string;
  taluka: string;
  window_hours: number;
  created_at: string;
  updated_at: string;
  ticket_refs: string[];
  status: 'active' | 'escalated' | 'resolved';
  severity: 'medium' | 'high' | 'critical';
  root_cause_note: string;
}

export type WorkStatus = 'not_started' | 'working_in_progress' | 'delayed' | 'completed';

export interface WorkStatusHistoryEntry {
  entry_id: string;
  previous_work_status: WorkStatus;
  new_work_status: WorkStatus;
  remarks: string;
  updated_by: string;
  timestamp: string;
}

export type GrievanceTaskStatus = 'pending' | 'in_progress' | 'completed' | 'blocked_loop';

export interface GrievanceTask {
  task_id: string;
  ticket_ref: string;
  title: string;
  department_id: string;
  department_name: string;
  owner: string;
  status: GrievanceTaskStatus;
  deadline_at: string;
  depends_on_task_id?: string;
  loop_detected: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskHandoff {
  handoff_id: string;
  task_id: string;
  ticket_ref: string;
  from_dept: string;
  to_dept: string;
  reason: string;
  blocked: boolean;
  created_at: string;
}

export type EvidencePhase = 'before' | 'after';
export type EvidenceAssessment = 'matched' | 'suspicious' | 'insufficient' | 'uncertain';
export type EvidenceHumanDecision = 'approved' | 'rejected' | 'needs_more_evidence';

export interface EvidenceItem {
  evidence_id: string;
  ticket_ref: string;
  phase: EvidencePhase;
  sha256: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  image_data_url: string;
  exif_timestamp?: string | null;
  exif_gps?: { lat: number; lng: number } | null;
  exif_status?: 'verified' | 'missing' | 'invalid';
  perceptual_hash?: string;
  hash_algorithm?: 'dct_phash_v1' | 'structural_v1';
  similarity_warning?: string;
  assessment: EvidenceAssessment;
  assessment_reason: string;
  human_decision?: EvidenceHumanDecision | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface EscalationEvent {
  event_id: string;
  ticket_ref: string;
  trigger_key: string;
  from_tier: 1 | 2 | 3;
  to_tier: 1 | 2 | 3;
  new_owner: string;
  new_deadline_at: string;
  reason: string;
  created_at: string;
}

export interface Ticket {
  latitude?: number | null;
  longitude?: number | null;
  ward?: string;
  ref_number: string;
  citizen_id?: string;
  submission_mode?: 'registered' | 'anonymous';
  idempotency_key?: string;
  escalation_level?: 1 | 2 | 3;
  escalation_deadline_at?: string;
  requires_human_intervention?: boolean;
  work_status?: WorkStatus;
  work_status_remarks?: string;
  work_status_updated_at?: string;
  work_status_history?: WorkStatusHistoryEntry[];
  escalation_history?: Array<
    Pick<EscalationEvent, 'event_id' | 'from_tier' | 'to_tier' | 'new_deadline_at' | 'reason' | 'created_at'>
  >;
  created_at: string;
  updated_at: string;
  status: TicketStatus;
  language: SupportedLanguage;
  input_mode: 'text' | 'voice';
  raw_text: string;
  description: string;
  ai_summary: string;
  category_id: string;
  category_name: string;
  subcategory: string;
  department_id: string;
  department_name: string;
  assigned_officer: string;
  taluka: string;
  locality: string;
  urgency: UrgencyLevel;
  sentiment: SentimentLabel;
  confidence: number;
  citizen_display_name: string;
  citizen_contact_masked: string;
  is_sensitive: boolean;
  identity_hidden: boolean;
  root_incident_id?: string;
  duplicate_similarity?: number;
  policy_gate: PolicyGateResult;
  rag_evidence: RagEvidence[];
  sla_prediction: SlaPrediction;
  trace_id: string;
  resolution_note?: string;
  dispute_reason?: string;
  dispute_count: number;
  citizen_confirmed?: boolean;
  embedding?: number[];
  /** SHA-256 hash of citizen's private tracking code. Stripped before API responses. */
  citizen_access_hash?: string;
}

export interface AuditLogEntry {
  audit_id: string;
  ticket_ref: string;
  actor: 'AI_SYSTEM' | 'HUMAN_OFFICER' | 'CITIZEN';
  actor_name: string;
  model?: string;
  confidence?: number;
  timestamp: string;
  action: string;
  reasoning: string;
  metadata?: Record<string, unknown>;
}

export interface TraceSpan {
  span_id: string;
  name: string;
  stage: 'intake' | 'rag' | 'duplicate' | 'policy' | 'sla' | 'action' | 'dispute';
  started_at: string;
  duration_ms: number;
  status: 'ok' | 'warning' | 'blocked';
  model?: string;
  input_summary: string;
  output_summary: string;
  metadata?: Record<string, unknown>;
}

export interface PipelineTrace {
  trace_id: string;
  ticket_ref: string;
  created_at: string;
  total_duration_ms: number;
  langfuse_url: string;
  langfuse_synced: boolean;
  langfuse_error?: string;
  langfuse_last_attempt_at?: string;
  spans: TraceSpan[];
}

export interface WebhookEvent {
  event_id: string;
  ticket_ref: string;
  department_id: string;
  endpoint: string;
  timestamp: string;
  status_code: number;
  event_type: string;
  payload: Record<string, unknown>;
}

export interface NotificationEvent {
  notification_id: string;
  ticket_ref: string;
  channel: 'whatsapp' | 'email' | 'sms';
  recipient: string;
  language: SupportedLanguage;
  timestamp: string;
  message: string;
  status: 'delivered' | 'queued';
}

export interface DemoScenario {
  id: string;
  label: string;
  subtitle: string;
  language: SupportedLanguage;
  text: string;
  citizen_name: string;
  citizen_contact: string;
  expected_outcome: string;
}

export interface OverviewMetrics {
  total_tickets: number;
  open_count: number;
  human_review_count: number;
  auto_resolved_count: number;
  disputed_count: number;
  sla_alert_count: number;
  duplicate_group_count: number;
  total_historical_cases: number;
  total_categories: number;
  total_departments: number;
  total_talukas: number;
}

export interface DatasetBundle {
  categories: GrievanceCategory[];
  departments: Department[];
  history: HistoricalGrievance[];
}

export interface AppStatePayload {
  tickets: Ticket[];
  incident_groups: IncidentGroup[];
  audit_logs: AuditLogEntry[];
  traces: PipelineTrace[];
  webhooks: WebhookEvent[];
  notifications: NotificationEvent[];
  categories: GrievanceCategory[];
  departments: Department[];
  talukas: string[];
  metrics: OverviewMetrics;
  demo_scenarios: DemoScenario[];
  langfuse_configured: boolean;
  langfuse_config_issue?: string;
  gemini_configured: boolean;
}

export interface CitizenTicketView {
  ref_number: string;
  citizen_id?: string;
  submission_mode?: 'registered' | 'anonymous';
  escalation_level?: 1 | 2 | 3;
  escalation_deadline_at?: string;
  requires_human_intervention?: boolean;
  work_status?: WorkStatus;
  work_status_remarks?: string;
  work_status_updated_at?: string;
  work_status_history?: WorkStatusHistoryEntry[];
  escalation_history?: Array<
    Pick<EscalationEvent, 'event_id' | 'from_tier' | 'to_tier' | 'new_deadline_at' | 'reason' | 'created_at'>
  >;
  created_at: string;
  updated_at: string;
  status: TicketStatus;
  language: SupportedLanguage;
  description: string;
  category_name: string;
  subcategory: string;
  department_name: string;
  taluka: string;
  locality: string;
  citizen_display_name: string;
  is_sensitive: boolean;
  identity_hidden: boolean;
  sla_days: number;
  resolution_note?: string;
  dispute_reason?: string;
  citizen_confirmed?: boolean;
}

export interface PublicDepartmentInfo {
  department_id: string;
  department_name: string;
  talukas_covered: string[];
}

export interface PublicBootstrapPayload {
  categories: Array<
    Pick<
      GrievanceCategory,
      'category_id' | 'category_name' | 'subcategory' | 'is_sensitive' | 'identity_hidden' | 'sla_days'
    >
  >;
  departments: PublicDepartmentInfo[];
  talukas: string[];
  demo_scenarios: DemoScenario[];
  gemini_configured: boolean;
  officer_auth: {
    needs_setup: boolean;
    env_configured: boolean;
  };
  active_policy?: PolicyVersionRecord;
}

export interface PolicyRequiredField {
  key: string;
  label: string;
  question: string;
  required: boolean;
  applies_to_categories?: string[];
}

export interface PolicyCategoryOverride {
  category_id: string;
  department_id?: string;
  sla_days?: number;
  auto_resolve_allowed?: boolean;
}

export interface PolicySchemaConfig {
  category_overrides: PolicyCategoryOverride[];
  required_fields: PolicyRequiredField[];
}

export interface PolicyVersionRecord {
  version: number;
  label: string;
  summary: string;
  status: 'active' | 'superseded' | 'rolled_back' | 'imported';
  applied_at: string;
  applied_by: string;
  idempotency_key: string;
  schema_config: PolicySchemaConfig;
  snapshot?: unknown;
  affected_tickets_count: number;
}

export interface CitizenAccount {
  citizen_id: string;
  full_name: string;
  mobile: string;
  email: string;
  password_hash: string;
  address: string;
  district: string;
  taluka: string;
  ward_number?: string;
  created_at: string;
}

export interface PublicCitizenProfile {
  citizen_id: string;
  full_name: string;
  mobile: string;
  email: string;
  address: string;
  district: string;
  taluka: string;
  ward_number?: string;
  created_at: string;
}

export type HotspotReviewDecision = 'approved_inspection' | 'dismissed';

export interface HotspotReviewRecord {
  hotspot_id: string;
  decision: HotspotReviewDecision;
  remarks?: string;
  reviewed_by: string;
  reviewed_at: string;
}

export interface RecurringHotspot {
  latitude?: number | null;
  longitude?: number | null;
  spatial_clustered?: boolean;
  radius_meters?: number;
  hotspot_id: string;
  taluka: string;
  locality: string;
  category_id: string;
  category_name: string;
  total_complaints: number;
  distinct_incident_count: number;
  live_case_ids: string[];
  historical_case_ids: string[];
  dates: string[];
  window_days: number;
  recurrence_explanation: string;
  uncertainty_note: string;
  root_cause_hypotheses: string[];
  suggested_inspection: string;
  review?: HotspotReviewRecord | null;
}

export interface CitizenDraftRecord {
  draft_id: string;
  citizen_id: string;
  draft: DraftComplaint;
  created_at: string;
  updated_at: string;
}

export interface CitizenNotification {
  notification_id: string;
  citizen_id: string;
  ticket_ref: string;
  title: string;
  status_update: string;
  explanation: string;
  created_at: string;
  read: boolean;
  event_key: string;
}
