import type {
  AppStatePayload,
  CitizenDraftRecord,
  CitizenNotification,
  CitizenTicketView,
  DraftComplaint,
  EvidenceHumanDecision,
  EvidenceItem,
  EvidencePhase,
  GrievanceTask,
  HistoricalGrievance,
  HotspotReviewDecision,
  HotspotReviewRecord,
  PipelineTrace,
  PolicyVersionRecord,
  PublicBootstrapPayload,
  PublicCitizenProfile,
  RecurringHotspot,
  SupportedLanguage,
  TaskHandoff,
  Ticket,
} from '../core/types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

// Keep the officer session token strictly in JS memory (never localStorage/sessionStorage).
let officerToken: string | null = null;

export function setOfficerToken(token: string | null): void {
  officerToken = token;
}

export function getOfficerToken(): string | null {
  return officerToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (officerToken) {
    headers.Authorization = `Bearer ${officerToken}`;
  }
  return headers;
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export async function fetchPublicBootstrap(
  signal?: AbortSignal,
): Promise<PublicBootstrapPayload> {
  const res = await fetch(apiUrl('/api/public/bootstrap'), { signal });
  return handleJson<PublicBootstrapPayload>(res);
}

export async function setupOfficerAccount(payload: {
  email: string;
  password: string;
}): Promise<{
  token: string;
  expires_at: string;
  email: string;
  officer_auth: { needs_setup: boolean; env_configured: boolean };
}> {
  const res = await fetch(apiUrl('/api/auth/setup-officer'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function loginOfficer(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; expires_at: string; email: string }> {
  const res = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function logoutOfficer(): Promise<void> {
  await fetch(apiUrl('/api/auth/logout'), {
    method: 'POST',
    headers: authHeaders(),
  }).catch(() => undefined);
  setOfficerToken(null);
}

export async function fetchCurrentOfficer(): Promise<{
  authenticated: boolean;
  email: string;
}> {
  const res = await fetch(apiUrl('/api/auth/me'), {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function fetchAppState(signal?: AbortSignal): Promise<AppStatePayload> {
  const res = await fetch(apiUrl('/api/state'), {
    signal,
    headers: authHeaders(),
  });
  return handleJson<AppStatePayload>(res);
}

export async function fetchOfficerTicketByRef(refNumber: string): Promise<{
  ticket: Ticket;
}> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber.trim())}`), {
    headers: authHeaders(),
  });
  return handleJson<{ ticket: Ticket }>(res);
}

export async function submitIntakeDraft(payload: {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  preferredLanguage?: SupportedLanguage;
  citizenName?: string;
  citizenContact?: string;
}): Promise<{ draft: DraftComplaint; model: string; latencyMs: number }> {
  const res = await fetch(apiUrl('/api/intake/draft'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function transcribeVoiceNote(payload: {
  audioBase64: string;
  audioMimeType: string;
  preferredLanguage?: SupportedLanguage;
}): Promise<{ transcript: string; language: SupportedLanguage; model: string; latencyMs: number }> {
  const res = await fetch(apiUrl('/api/intake/transcribe'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function confirmGrievanceDraft(draft: DraftComplaint): Promise<{
  ticket: CitizenTicketView;
  tracking_code: string;
  ack_message?: string;
}> {
  const res = await fetch(apiUrl('/api/tickets/confirm'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft }),
  });
  return handleJson(res);
}

export async function confirmAnonymousGrievanceDraft(draft: DraftComplaint): Promise<{
  ticket: CitizenTicketView;
  tracking_code: string;
  ack_message?: string;
}> {
  const cleanDraft: DraftComplaint = {
    ...draft,
    citizen_name: undefined,
    citizen_contact: undefined,
  };
  const res = await fetch(apiUrl('/api/tickets/anonymous'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft: cleanDraft }),
  });
  return handleJson(res);
}

export async function trackCitizenTicket(payload: {
  refNumber: string;
  trackingCode: string;
}): Promise<{ ticket: CitizenTicketView }> {
  const res = await fetch(apiUrl('/api/tickets/track'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref_number: payload.refNumber.trim(),
      tracking_code: payload.trackingCode.trim(),
    }),
  });
  return handleJson(res);
}

export async function submitCitizenAction(params: {
  refNumber: string;
  trackingCode?: string;
  action: 'confirm' | 'dispute';
  reason?: string;
  citizenName?: string;
}): Promise<{ ticket: CitizenTicketView }> {
  const res = await fetch(
    apiUrl(`/api/tickets/${encodeURIComponent(params.refNumber)}/citizen-action`),
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: params.action,
        tracking_code: params.trackingCode?.trim() || undefined,
        reason: params.reason,
        citizenName: params.citizenName,
      }),
    },
  );
  return handleJson(res);
}

export async function submitOfficerAction(params: {
  refNumber: string;
  action: 'in_progress' | 'resolve' | 'escalate' | 'reopen';
  note?: string;
  officerName?: string;
}): Promise<{ ticket: Ticket; state: AppStatePayload }> {
  const res = await fetch(
    apiUrl(`/api/tickets/${encodeURIComponent(params.refNumber)}/officer-action`),
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        action: params.action,
        note: params.note,
        officerName: params.officerName,
      }),
    },
  );
  return handleJson(res);
}

export async function fetchHistoryPage(params: {
  search?: string;
  category?: string;
  taluka?: string;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; offset: number; limit: number; items: HistoricalGrievance[] }> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.category) qs.set('category', params.category);
  if (params.taluka) qs.set('taluka', params.taluka);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));
  const res = await fetch(apiUrl(`/api/history?${qs.toString()}`), {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function downloadProtectedDataset(
  name: 'history',
  filename: string,
): Promise<void> {
  const res = await fetch(apiUrl(`/api/datasets/${encodeURIComponent(name)}`), {
    headers: authHeaders(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Download failed with status ${res.status}`;
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function updateOfficerWorkStatus(
  refNumber: string,
  payload: { work_status: 'working_in_progress' | 'delayed' | 'completed'; remarks?: string },
): Promise<{ ticket: Ticket; state: AppStatePayload }> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/work-status`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchTicketTasks(refNumber: string): Promise<{
  tasks: GrievanceTask[];
  handoffs: TaskHandoff[];
}> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/tasks`), {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function createTicketTask(
  refNumber: string,
  payload: {
    title: string;
    department_id: string;
    owner?: string;
    depends_on_task_id?: string;
  },
): Promise<{ task: GrievanceTask; tasks: GrievanceTask[]; handoffs: TaskHandoff[] }> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/tasks`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function transitionTicketTask(
  taskId: string,
  status: 'pending' | 'in_progress' | 'completed',
): Promise<{ task: GrievanceTask; tasks: GrievanceTask[]; handoffs: TaskHandoff[] }> {
  const res = await fetch(apiUrl(`/api/tasks/${encodeURIComponent(taskId)}/transition`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return handleJson(res);
}

export async function handoffTicketTask(
  taskId: string,
  payload: { to_department_id: string; reason: string },
): Promise<{ task: GrievanceTask; handoff: TaskHandoff }> {
  const res = await fetch(apiUrl(`/api/tasks/${encodeURIComponent(taskId)}/handoff`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchTicketEvidence(
  refNumber: string,
  trackingCode?: string,
): Promise<{ items: EvidenceItem[] }> {
  const qs = trackingCode?.trim()
    ? `?tracking_code=${encodeURIComponent(trackingCode.trim())}`
    : '';
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/evidence${qs}`), {
    credentials: 'include',
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function uploadTicketEvidence(
  refNumber: string,
  payload: { phase: EvidencePhase; image_data_url: string; tracking_code?: string },
): Promise<{ item: EvidenceItem; items: EvidenceItem[] }> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/evidence`), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function reviewTicketEvidence(
  evidenceId: string,
  payload: { decision: EvidenceHumanDecision; reason?: string },
): Promise<{ item: EvidenceItem; items: EvidenceItem[] }> {
  const res = await fetch(apiUrl(`/api/evidence/${encodeURIComponent(evidenceId)}/review`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchRecurringHotspots(params?: {
  window_days?: number;
  taluka?: string;
  category_id?: string;
}): Promise<{ hotspots: RecurringHotspot[] }> {
  const qs = new URLSearchParams();
  if (params?.window_days) qs.set('window_days', String(params.window_days));
  if (params?.taluka && params.taluka !== 'all') qs.set('taluka', params.taluka);
  if (params?.category_id && params.category_id !== 'all') qs.set('category_id', params.category_id);
  const res = await fetch(apiUrl(`/api/analytics/hotspots?${qs.toString()}`), {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function reviewRecurringHotspot(
  hotspotId: string,
  payload: { decision: HotspotReviewDecision; remarks?: string },
): Promise<{ review: HotspotReviewRecord }> {
  const res = await fetch(apiUrl(`/api/analytics/hotspots/${encodeURIComponent(hotspotId)}/review`), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function resetDemoState(): Promise<AppStatePayload> {
  const res = await fetch(apiUrl('/api/reset-demo'), {
    method: 'POST',
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function syncTraceToLangfuse(traceId: string): Promise<{
  trace: PipelineTrace;
  state: AppStatePayload;
}> {
  const res = await fetch(apiUrl(`/api/traces/${encodeURIComponent(traceId)}/sync-langfuse`), {
    method: 'POST',
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function fetchActivePolicy(): Promise<{ policy: PolicyVersionRecord }> {
  const res = await fetch(apiUrl('/api/policies/active'));
  return handleJson(res);
}

export async function fetchPolicyHistory(): Promise<{
  active: PolicyVersionRecord;
  history: PolicyVersionRecord[];
}> {
  const res = await fetch(apiUrl('/api/policies/history'), {
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function applyPolicyUpdate(payload: unknown): Promise<{
  policy: PolicyVersionRecord;
  idempotent: boolean;
  recalculated_tickets: number;
  history: PolicyVersionRecord[];
}> {
  const res = await fetch(apiUrl('/api/policies/apply'), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function registerCitizenAccount(payload: {
  full_name: string;
  mobile: string;
  email: string;
  password: string;
  address: string;
  district: string;
  taluka: string;
  ward_number?: string;
}): Promise<{ citizen: PublicCitizenProfile; token: string; expires_at: string }> {
  const res = await fetch(apiUrl('/api/citizen/auth/register'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function loginCitizenAccount(payload: {
  identifier: string;
  password: string;
}): Promise<{ citizen: PublicCitizenProfile; token: string; expires_at: string }> {
  const res = await fetch(apiUrl('/api/citizen/auth/login'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function logoutCitizenAccount(): Promise<void> {
  await fetch(apiUrl('/api/citizen/auth/logout'), {
    method: 'POST',
    credentials: 'include',
  }).catch(() => undefined);
}

export async function fetchCurrentCitizen(): Promise<{
  authenticated: boolean;
  citizen: PublicCitizenProfile;
}> {
  const res = await fetch(apiUrl('/api/citizen/auth/me'), {
    credentials: 'include',
  });
  return handleJson(res);
}

export async function fetchMyCitizenTickets(): Promise<{ tickets: CitizenTicketView[] }> {
  const res = await fetch(apiUrl('/api/citizen/tickets'), {
    credentials: 'include',
  });
  return handleJson(res);
}

export async function fetchCitizenDrafts(): Promise<{ drafts: CitizenDraftRecord[] }> {
  const res = await fetch(apiUrl('/api/citizen/drafts'), {
    credentials: 'include',
  });
  return handleJson(res);
}

export async function saveCitizenDraftToServer(draft: DraftComplaint): Promise<{
  draft: CitizenDraftRecord;
  drafts: CitizenDraftRecord[];
}> {
  const res = await fetch(apiUrl('/api/citizen/drafts'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft }),
  });
  return handleJson(res);
}

export async function deleteCitizenDraftOnServer(draftId: string): Promise<{ ok: boolean }> {
  const res = await fetch(apiUrl(`/api/citizen/drafts/${encodeURIComponent(draftId)}`), {
    method: 'DELETE',
    credentials: 'include',
  });
  return handleJson(res);
}

export async function fetchCitizenNotifications(): Promise<{
  notifications: CitizenNotification[];
  unread_count: number;
}> {
  const res = await fetch(apiUrl('/api/citizen/notifications'), {
    credentials: 'include',
  });
  return handleJson(res);
}

export async function markCitizenNotificationRead(id: string): Promise<{ ok: boolean }> {
  const res = await fetch(apiUrl(`/api/citizen/notifications/${encodeURIComponent(id)}/read`), {
    method: 'POST',
    credentials: 'include',
  });
  return handleJson(res);
}

export async function markAllCitizenNotificationsRead(): Promise<{ ok: boolean; updated: number }> {
  const res = await fetch(apiUrl('/api/citizen/notifications/read-all'), {
    method: 'POST',
    credentials: 'include',
  });
  return handleJson(res);
}


export async function fetchDepartments(): Promise<{ departments: Array<Record<string, unknown>> }> {
  const res = await fetch(apiUrl('/api/departments'), { credentials: 'include', headers: authHeaders() });
  return handleJson(res);
}

export async function createDepartmentApi(payload: {
  department_id: string;
  department_name: string;
  description?: string;
  head_officer?: string;
}): Promise<{ department: Record<string, unknown> }> {
  const res = await fetch(apiUrl('/api/departments'), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateDepartmentApi(
  departmentId: string,
  patch: { active?: boolean; department_name?: string },
): Promise<{ department: Record<string, unknown> }> {
  const res = await fetch(apiUrl(`/api/departments/${encodeURIComponent(departmentId)}`), {
    method: 'PATCH',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  return handleJson(res);
}

export async function fetchDepartmentOfficers(
  departmentId?: string,
): Promise<{ officers: Array<Record<string, unknown>> }> {
  const qs = departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : '';
  const res = await fetch(apiUrl(`/api/officers${qs}`), { credentials: 'include', headers: authHeaders() });
  return handleJson(res);
}

export async function createDepartmentOfficerApi(payload: {
  name: string;
  email: string;
  department_id: string;
  role: 'department_officer' | 'department_admin';
}): Promise<{ officer: Record<string, unknown> }> {
  const res = await fetch(apiUrl('/api/officers'), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateDepartmentOfficerApi(
  officerId: string,
  patch: { available?: boolean; department_id?: string },
): Promise<{ officer: Record<string, unknown> }> {
  const res = await fetch(apiUrl(`/api/officers/${encodeURIComponent(officerId)}`), {
    method: 'PATCH',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  return handleJson(res);
}

export async function assignTicketApi(
  refNumber: string,
  payload: { department_id: string; officer_id: string },
): Promise<{ ticket: Ticket }> {
  const res = await fetch(apiUrl(`/api/tickets/${encodeURIComponent(refNumber)}/assign`), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}
