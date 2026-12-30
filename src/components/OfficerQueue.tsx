import { ArrowUpRight, Lock, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AuditLogEntry, EvidenceItem, GrievanceTask, IncidentGroup, OverviewMetrics, TaskHandoff, Ticket } from '../core/types';
import {
  ApiError,
  createTicketTask,
  fetchOfficerTicketByRef,
  fetchTicketEvidence,
  fetchTicketTasks,
  handoffTicketTask,
  reviewTicketEvidence,
  submitOfficerAction,
  transitionTicketTask,
  updateOfficerWorkStatus,
  uploadTicketEvidence,
} from '../utils/api';
import {
  formatRelativeAge,
  formatStatusLabel,
  formatTimestamp,
  languageLabel,
  slaRiskLabel,
  slaRiskTextColor,
  statusTextColor,
} from '../utils/format';

interface OfficerQueueProps {
  tickets: Ticket[];
  incidentGroups: IncidentGroup[];
  auditLogs: AuditLogEntry[];
  metrics: OverviewMetrics;
  initialSelectedRef?: string;
  onRefreshState: () => Promise<void>;
  onOpenTrace: (traceId: string) => void;
}

type QueueFilter = 'all' | 'human_review' | 'sla_alerts' | 'duplicates' | 'resolved';

export function OfficerQueue({
  tickets,
  incidentGroups,
  auditLogs,
  metrics,
  initialSelectedRef,
  onRefreshState,
  onOpenTrace,
}: OfficerQueueProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedRef, setSelectedRef] = useState<string>(
    initialSelectedRef || tickets[0]?.ref_number || '',
  );
  const [actionNote, setActionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [workStatusInput, setWorkStatusInput] = useState<'working_in_progress' | 'delayed' | 'completed'>('working_in_progress');
  const [workRemarks, setWorkRemarks] = useState('');
  const [workBusy, setWorkBusy] = useState(false);
  const [workFeedback, setWorkFeedback] = useState('');
  const [linkedTasks, setLinkedTasks] = useState<GrievanceTask[]>([]);
  const [taskHandoffs, setTaskHandoffs] = useState<TaskHandoff[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskBusy, setTaskBusy] = useState(false);
  const [taskError, setTaskError] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDept, setNewTaskDept] = useState('DEPT-01');
  const [newTaskPrereq, setNewTaskPrereq] = useState('');
  const [handoffTarget, setHandoffTarget] = useState<Record<string, string>>({});
  const [handoffReason, setHandoffReason] = useState<Record<string, string>>({});
  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([]);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const handleUpdateWorkStatus = async () => {
    if (!selectedTicket || workBusy) return;
    setWorkBusy(true);
    setWorkFeedback('');
    try {
      await updateOfficerWorkStatus(selectedTicket.ref_number, {
        work_status: workStatusInput,
        remarks: workRemarks,
      });
      setWorkRemarks('');
      setWorkFeedback(`Work status updated to ${workStatusInput.replace(/_/g, ' ')}.`);
      await onRefreshState();
    } catch (err) {
      setWorkFeedback(err instanceof Error ? err.message : 'Unable to update work status.');
    } finally {
      setWorkBusy(false);
    }
  };
  const [trackIdInput, setTrackIdInput] = useState('');
  const [activeTrackIdFilter, setActiveTrackIdFilter] = useState<string | null>(null);
  const [trackSearching, setTrackSearching] = useState(false);
  const [trackError, setTrackError] = useState('');
  const trackSeqRef = useRef(0);

  const handleTrackIdSearch = async () => {
    if (trackSearching) return;
    const query = trackIdInput.trim();
    if (!query) {
      setTrackError('Enter a grievance Track ID (e.g. GRV-2026-1001).');
      return;
    }
    const seq = ++trackSeqRef.current;
    setTrackSearching(true);
    setTrackError('');
    try {
      const res = await fetchOfficerTicketByRef(query);
      if (seq !== trackSeqRef.current) return; // Ignore stale response
      if (!tickets.some((t) => t.ref_number === res.ticket.ref_number)) {
        await onRefreshState();
      }
      if (seq !== trackSeqRef.current) return;
      setFilter('all');
      setSearch('');
      setActiveTrackIdFilter(res.ticket.ref_number);
      setSelectedRef(res.ticket.ref_number);
    } catch (err) {
      if (seq !== trackSeqRef.current) return;
      setActiveTrackIdFilter(query);
      if (err instanceof ApiError && err.status === 401) {
        setTrackError('Session expired or unauthorized. Please sign in again.');
      } else if (err instanceof ApiError && err.status === 404) {
        setTrackError(`No grievance found with Track ID "${query}".`);
      } else {
        setTrackError(err instanceof Error ? err.message : 'Network error while searching.');
      }
    } finally {
      if (seq === trackSeqRef.current) setTrackSearching(false);
    }
  };

  useEffect(() => {
    if (initialSelectedRef) {
      setSelectedRef(initialSelectedRef);
    }
  }, [initialSelectedRef]);

  const filteredTickets = tickets.filter((t) => {
    if (activeTrackIdFilter !== null) {
      return t.ref_number.toLowerCase() === activeTrackIdFilter.toLowerCase();
    }
    if (filter === 'human_review') {
      if (t.status !== 'human_review_hold' && t.status !== 'disputed' && t.status !== 'escalated') {
        return false;
      }
    } else if (filter === 'sla_alerts') {
      if (t.sla_prediction.risk_level === 'nominal') return false;
    } else if (filter === 'duplicates') {
      if (!t.root_incident_id) return false;
    } else if (filter === 'resolved') {
      if (t.status !== 'resolved' && t.status !== 'auto_resolved') return false;
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        t.ref_number.toLowerCase().includes(q) ||
        t.taluka.toLowerCase().includes(q) ||
        t.department_name.toLowerCase().includes(q) ||
        t.subcategory.toLowerCase().includes(q) ||
        t.ai_summary.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedTicket =
    tickets.find((t) => t.ref_number === selectedRef) ?? filteredTickets[0] ?? null;

  useEffect(() => {
    if (!selectedTicket) {
      setLinkedTasks([]);
      setTaskHandoffs([]);
      return;
    }
    let cancelled = false;
    setTasksLoading(true);
    setTaskError('');
    void fetchTicketTasks(selectedTicket.ref_number)
      .then((res) => {
        if (!cancelled) {
          setLinkedTasks(res.tasks);
          setTaskHandoffs(res.handoffs);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setTasksLoading(false);
      });
    void fetchTicketEvidence(selectedTicket.ref_number)
      .then((res) => {
        if (!cancelled) setEvidenceItems(res.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selectedTicket?.ref_number]);

  const ticketAudits = selectedTicket
    ? auditLogs.filter((a) => a.ticket_ref === selectedTicket.ref_number)
    : [];

  const linkedGroup = selectedTicket?.root_incident_id
    ? incidentGroups.find((g) => g.incident_id === selectedTicket.root_incident_id)
    : undefined;

  const handleAction = async (action: 'in_progress' | 'resolve' | 'escalate' | 'reopen') => {
    if (!selectedTicket || busy) return;
    if (action === 'resolve' && actionNote.trim().length < 3) {
      setFeedback('Enter a brief resolution note before closing this ticket.');
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      await submitOfficerAction({
        refNumber: selectedTicket.ref_number,
        action,
        note: actionNote.trim() || undefined,
      });
      await onRefreshState();
      setActionNote('');
      setFeedback(`Updated ${selectedTicket.ref_number} to ${action.replace(/_/g, ' ')}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Officer & Admin Triage Queue
        </h1>
        <p className="text-sm text-slate-600">
          Review AI summaries, confidence scores, policy-gate holds, duplicate clusters, RAG precedents, and SLA warnings.
        </p>
      </div>

      {/* Flat KPI Row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: 'Total Tickets', value: metrics.total_tickets, note: 'All active & closed' },
          {
            label: 'Human Review Hold',
            value: metrics.human_review_count + metrics.disputed_count,
            note: `${metrics.disputed_count} disputed`,
            accent: metrics.human_review_count + metrics.disputed_count > 0 ? 'text-red-700' : 'text-slate-900',
          },
          {
            label: 'SLA Breach Alerts',
            value: metrics.sla_alert_count,
            note: 'At risk or imminent',
            accent: metrics.sla_alert_count > 0 ? 'text-amber-700' : 'text-slate-900',
          },
          {
            label: 'Duplicate Groups',
            value: metrics.duplicate_group_count,
            note: 'Zero silent drops',
          },
          {
            label: 'Dispatched',
            value: metrics.auto_resolved_count,
            note: 'Work order sent; pending confirmation',
            accent: 'text-emerald-700',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
          >
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${kpi.accent ?? 'text-slate-900'}`}>
              {kpi.value}
            </div>
            <div className="mt-0.5 text-xs text-slate-400">{kpi.note}</div>
          </div>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1" role="tablist" aria-label="Filter queue">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'human_review', label: 'Human Review' },
              { id: 'sla_alerts', label: 'SLA Alerts' },
              { id: 'duplicates', label: 'Duplicates' },
              { id: 'resolved', label: 'Dispatched / Resolved' },
            ] as Array<{ id: QueueFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <label htmlFor="queue-search" className="sr-only">Search officer queue</label>
          <div className="flex items-center gap-2 mb-2">
            <input
              type="text"
              value={trackIdInput}
              onChange={(e) => {
                setTrackIdInput(e.target.value);
                if (trackError) setTrackError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleTrackIdSearch();
                }
              }}
              placeholder="Direct Track ID (e.g. GRV-2026-1001)"
              aria-label="Direct Track ID search"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleTrackIdSearch()}
              disabled={trackSearching}
              className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {trackSearching ? 'Searching…' : 'Search ID'}
            </button>
            {(activeTrackIdFilter !== null || trackIdInput.trim().length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setTrackIdInput('');
                  setActiveTrackIdFilter(null);
                  setTrackError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Clear Search
              </button>
            )}
          </div>
          {trackError && (
            <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
              {trackError}
            </div>
          )}

          <input
            id="queue-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter ref, taluka, department…"
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
        </div>
      </div>

      {/* Table + Inspector Split */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] items-start">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Reference</th>
                  <th className="px-3.5 py-2.5 font-semibold">Grievance & Taluka</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Status</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">SLA Risk</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">Conf.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTickets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No grievances match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredTickets.map((t) => {
                    const active = selectedTicket?.ref_number === t.ref_number;
                    return (
                      <tr
                        key={t.ref_number}
                        onClick={() => {
                          setSelectedRef(t.ref_number);
                          setFeedback('');
                        }}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3.5 py-2.5 align-top whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {t.ref_number}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            {formatRelativeAge(t.created_at)}
                            {t.root_incident_id ? ` · ${t.root_incident_id.slice(-3)}` : ''}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 align-top max-w-[190px]">
                          <div className="font-medium text-slate-900 truncate">
                            {t.subcategory}
                            {t.is_sensitive ? ' (Sensitive)' : ''}
                          </div>
                          <div className="mt-0.5 text-slate-500 truncate">
                            {t.taluka} · {t.department_name}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 align-top whitespace-nowrap">
                          <span className={`font-semibold ${statusTextColor(t.status)}`}>
                            {formatStatusLabel(t.status)}
                          </span>
                          <div className="mt-0.5 text-[11px] text-slate-400 capitalize">
                            {t.sentiment}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 align-top whitespace-nowrap">
                          <span className={`font-semibold ${slaRiskTextColor(t.sla_prediction.risk_level)}`}>
                            {slaRiskLabel(t.sla_prediction.risk_level)}
                          </span>
                          <div className="mt-0.5 text-[11px] font-mono text-slate-400 tabular-nums">
                            {t.sla_prediction.elapsed_hours}h / {t.sla_prediction.sla_hours}h
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right align-top font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {Math.round(t.confidence * 100)}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Ticket Inspector */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          {selectedTicket ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {selectedTicket.ref_number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${statusTextColor(selectedTicket.status)}`}>
                      {formatStatusLabel(selectedTicket.status)}
                    </span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-900">
                    {selectedTicket.category_name}: {selectedTicket.subcategory}
                  </h2>
                  <div className="mt-1 text-xs text-slate-500">
                    {selectedTicket.taluka} · {selectedTicket.locality} ·{' '}
                    {languageLabel(selectedTicket.language).split(' ')[0]} · {selectedTicket.input_mode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTrace(selectedTicket.trace_id)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <span>Trace</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* AI Summary & Citizen Privacy */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">AI Summary & Original Input</div>
                <p className="text-sm text-slate-800 leading-relaxed">{selectedTicket.ai_summary}</p>
                <p className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-600 leading-relaxed">
                  “{selectedTicket.raw_text}”
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>
                    Citizen:{' '}
                    <strong className="font-medium text-slate-800">
                      {selectedTicket.citizen_display_name}
                    </strong>
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      selectedTicket.submission_mode === 'anonymous'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {selectedTicket.submission_mode === 'anonymous' ? 'Anonymous' : 'Registered'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Sentiment: {selectedTicket.sentiment}</span>
                  <span aria-hidden="true">·</span>
                  <span>Urgency: {selectedTicket.urgency}</span>
                </div>
              </div>

              {/* Policy Gate Reasoning */}
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Policy Gatekeeper</span>
                  <span className="text-xs font-mono text-slate-500">
                    {selectedTicket.policy_gate.action}
                  </span>
                </div>
                {selectedTicket.is_sensitive && (
                  <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Sensitive case: auto-close/auto-reject strictly prohibited.</span>
                  </div>
                )}
                <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {selectedTicket.policy_gate.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {/* Predictive SLA & Duplicate Link */}
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                    Tier {selectedTicket.escalation_level ?? 1}:{' '}
                    {selectedTicket.escalation_level === 3
                      ? 'Senior Officer'
                      : selectedTicket.escalation_level === 2
                        ? 'Supervisor'
                        : 'Duty Officer'}
                  </span>
                  <span className="text-slate-600">Owner: {selectedTicket.assigned_officer}</span>
                  {selectedTicket.escalation_deadline_at && (
                    <span className="text-slate-500">
                      • Tier Deadline: {formatTimestamp(selectedTicket.escalation_deadline_at)}
                    </span>
                  )}
                </div>

                {/* Field Evidence & Verification (Extension 04) */}
                <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      Field Evidence & Verification ({evidenceItems.length})
                    </span>
                    <label className="cursor-pointer rounded bg-blue-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-800">
                      {evidenceBusy ? 'Uploading…' : 'Upload After/Repair Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={evidenceBusy}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                            if (!dataUrl) return;
                            setEvidenceBusy(true);
                            setEvidenceError('');
                            void uploadTicketEvidence(selectedTicket.ref_number, {
                              phase: 'after',
                              image_data_url: dataUrl,
                            })
                              .then((res) => setEvidenceItems(res.items))
                              .catch((err) =>
                                setEvidenceError(err instanceof Error ? err.message : 'Upload failed.'),
                              )
                              .finally(() => setEvidenceBusy(false));
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>
                  {evidenceError && (
                    <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                      {evidenceError}
                    </div>
                  )}
                  {evidenceItems.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No field evidence uploaded yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {evidenceItems.map((ev) => (
                        <div key={ev.evidence_id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold uppercase text-slate-800">
                              {ev.phase} · {ev.assessment} · EXIF: {ev.exif_status ?? 'missing'}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {ev.human_decision ? `Reviewed: ${ev.human_decision}` : 'Pending Human Review'}
                            </span>
                          </div>
                          {ev.similarity_warning && (
                            <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900">
                              {ev.similarity_warning}
                            </div>
                          )}
                          <img
                            src={ev.image_data_url}
                            alt={`${ev.phase} evidence`}
                            onClick={() => setPreviewImageUrl(ev.image_data_url)}
                            title="Click to enlarge"
                            className="h-24 w-auto cursor-pointer rounded border border-slate-200 object-cover hover:opacity-90"
                          />
                          <p className="text-[11px] text-slate-600">{ev.assessment_reason}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {(['approved', 'rejected', 'needs_more_evidence'] as const).map((dec) => (
                              <button
                                key={dec}
                                type="button"
                                disabled={evidenceBusy}
                                onClick={() => {
                                  setEvidenceBusy(true);
                                  void reviewTicketEvidence(ev.evidence_id, { decision: dec })
                                    .then((res) => setEvidenceItems(res.items))
                                    .catch((err) =>
                                      setEvidenceError(err instanceof Error ? err.message : 'Review failed.'),
                                    )
                                    .finally(() => setEvidenceBusy(false));
                                }}
                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium hover:bg-slate-100"
                              >
                                {dec.replace(/_/g, ' ')}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {selectedTicket.requires_human_intervention && (
                  <div className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
                    HUMAN INTERVENTION REQUIRED: Senior Officer missed the final escalation deadline.
                  </div>
                )}

                <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">Update Work Status</span>
                    <span className="font-mono text-[11px] uppercase text-blue-900">
                      Current: {(selectedTicket.work_status ?? 'not_started').replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={workStatusInput}
                      onChange={(e) =>
                        setWorkStatusInput(
                          e.target.value as 'working_in_progress' | 'delayed' | 'completed',
                        )
                      }
                      aria-label="Select work status"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="working_in_progress">Working In Progress</option>
                      <option value="delayed">Delayed</option>
                      <option value="completed">Completed</option>
                    </select>
                    <input
                      type="text"
                      value={workRemarks}
                      onChange={(e) => setWorkRemarks(e.target.value)}
                      placeholder="Remarks (required for Delayed / Completed)…"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={workBusy}
                      onClick={() => void handleUpdateWorkStatus()}
                      className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      {workBusy ? 'Saving…' : 'Save Work Status'}
                    </button>
                  </div>
                  {workFeedback && <div className="text-[11px] text-slate-700">{workFeedback}</div>}
                </div>

                {/* Linked Department Tasks (Extension 03) */}
                <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Linked Department Tasks ({linkedTasks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTasksLoading(true);
                        void fetchTicketTasks(selectedTicket.ref_number)
                          .then((res) => {
                            setLinkedTasks(res.tasks);
                            setTaskHandoffs(res.handoffs);
                          })
                          .catch(() => undefined)
                          .finally(() => setTasksLoading(false));
                      }}
                      className="text-[11px] font-medium text-blue-900 hover:underline"
                    >
                      {tasksLoading ? 'Loading…' : 'Refresh Tasks'}
                    </button>
                  </div>

                  {taskError && (
                    <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                      {taskError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="New task title…"
                      className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={newTaskDept}
                      onChange={(e) => setNewTaskDept(e.target.value)}
                      placeholder="DEPT-01"
                      className="w-24 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                    />
                    <select
                      value={newTaskPrereq}
                      onChange={(e) => setNewTaskPrereq(e.target.value)}
                      aria-label="Prerequisite task"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="">No prerequisite</option>
                      {linkedTasks.map((t) => (
                        <option key={t.task_id} value={t.task_id}>
                          Depends on: {t.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={taskBusy || !newTaskTitle.trim()}
                      onClick={() => {
                        setTaskBusy(true);
                        setTaskError('');
                        void createTicketTask(selectedTicket.ref_number, {
                          title: newTaskTitle.trim(),
                          department_id: newTaskDept.trim() || 'DEPT-01',
                          depends_on_task_id: newTaskPrereq || undefined,
                        })
                          .then((res) => {
                            setLinkedTasks(res.tasks);
                            setTaskHandoffs(res.handoffs);
                            setNewTaskTitle('');
                            setNewTaskPrereq('');
                          })
                          .catch((err) =>
                            setTaskError(err instanceof Error ? err.message : 'Failed to create task.'),
                          )
                          .finally(() => setTaskBusy(false));
                      }}
                      className="rounded bg-blue-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      Add Task
                    </button>
                  </div>

                  {linkedTasks.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No linked department tasks yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {linkedTasks.map((task) => {
                        const tHandoffs = taskHandoffs.filter((h) => h.task_id === task.task_id);
                        return (
                          <div key={task.task_id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{task.title}</span>
                              <span className="font-mono text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200">
                                {task.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {task.department_id} ({task.department_name}) · Owner: {task.owner}
                              {task.depends_on_task_id ? ` · Prereq: ${task.depends_on_task_id}` : ''}
                            </div>
                            {task.loop_detected && (
                              <div className="rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-900">
                                Circular hand-off loop detected — Senior Officer alerted.
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {task.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={taskBusy}
                                  onClick={() => {
                                    setTaskBusy(true);
                                    setTaskError('');
                                    void transitionTicketTask(task.task_id, 'in_progress')
                                      .then((res) => {
                                        setLinkedTasks(res.tasks);
                                        setTaskHandoffs(res.handoffs);
                                      })
                                      .catch((err) =>
                                        setTaskError(err instanceof Error ? err.message : 'Transition failed.'),
                                      )
                                      .finally(() => setTaskBusy(false));
                                  }}
                                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                                >
                                  Start
                                </button>
                              )}
                              {task.status === 'in_progress' && (
                                <button
                                  type="button"
                                  disabled={taskBusy}
                                  onClick={() => {
                                    setTaskBusy(true);
                                    setTaskError('');
                                    void transitionTicketTask(task.task_id, 'completed')
                                      .then((res) => {
                                        setLinkedTasks(res.tasks);
                                        setTaskHandoffs(res.handoffs);
                                      })
                                      .catch((err) =>
                                        setTaskError(err instanceof Error ? err.message : 'Transition failed.'),
                                      )
                                      .finally(() => setTaskBusy(false));
                                  }}
                                  className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                                >
                                  Complete
                                </button>
                              )}
                              <input
                                type="text"
                                value={handoffTarget[task.task_id] ?? ''}
                                onChange={(e) =>
                                  setHandoffTarget((p) => ({ ...p, [task.task_id]: e.target.value }))
                                }
                                placeholder="To DEPT-02"
                                className="w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-mono"
                              />
                              <input
                                type="text"
                                value={handoffReason[task.task_id] ?? ''}
                                onChange={(e) =>
                                  setHandoffReason((p) => ({ ...p, [task.task_id]: e.target.value }))
                                }
                                placeholder="Handoff reason…"
                                className="flex-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={taskBusy}
                                onClick={() => {
                                  setTaskBusy(true);
                                  setTaskError('');
                                  void handoffTicketTask(task.task_id, {
                                    to_department_id: (handoffTarget[task.task_id] ?? '').trim(),
                                    reason: (handoffReason[task.task_id] ?? '').trim(),
                                  })
                                    .then(() => fetchTicketTasks(selectedTicket.ref_number))
                                    .then((res) => {
                                      setLinkedTasks(res.tasks);
                                      setTaskHandoffs(res.handoffs);
                                    })
                                    .catch((err) => {
                                      setTaskError(err instanceof Error ? err.message : 'Handoff blocked.');
                                      void fetchTicketTasks(selectedTicket.ref_number).then((res) => {
                                        setLinkedTasks(res.tasks);
                                        setTaskHandoffs(res.handoffs);
                                      });
                                    })
                                    .finally(() => setTaskBusy(false));
                                }}
                                className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                              >
                                Handoff
                              </button>
                            </div>
                            {tHandoffs.length > 0 && (
                              <div className="pt-1 border-t border-slate-200 space-y-0.5 text-[10px] text-slate-600">
                                {tHandoffs.map((h) => (
                                  <div key={h.handoff_id}>
                                    {h.from_dept} → {h.to_dept}: {h.reason} {h.blocked ? '[BLOCKED LOOP]' : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Field Evidence & Verification (Extension 04) */}
                <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      Field Evidence & Verification ({evidenceItems.length})
                    </span>
                    <label className="cursor-pointer rounded bg-blue-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-800">
                      {evidenceBusy ? 'Uploading…' : 'Upload After/Repair Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={evidenceBusy}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                            if (!dataUrl) return;
                            setEvidenceBusy(true);
                            setEvidenceError('');
                            void uploadTicketEvidence(selectedTicket.ref_number, {
                              phase: 'after',
                              image_data_url: dataUrl,
                            })
                              .then((res) => setEvidenceItems(res.items))
                              .catch((err) =>
                                setEvidenceError(err instanceof Error ? err.message : 'Upload failed.'),
                              )
                              .finally(() => setEvidenceBusy(false));
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>
                  {evidenceError && (
                    <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                      {evidenceError}
                    </div>
                  )}
                  {evidenceItems.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No field evidence uploaded yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {evidenceItems.map((ev) => (
                        <div key={ev.evidence_id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold uppercase text-slate-800">
                              {ev.phase} · {ev.assessment} · EXIF: {ev.exif_status ?? 'missing'}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {ev.human_decision ? `Reviewed: ${ev.human_decision}` : 'Pending Human Review'}
                            </span>
                          </div>
                          {ev.similarity_warning && (
                            <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900">
                              {ev.similarity_warning}
                            </div>
                          )}
                          <img
                            src={ev.image_data_url}
                            alt={`${ev.phase} evidence`}
                            onClick={() => setPreviewImageUrl(ev.image_data_url)}
                            title="Click to enlarge"
                            className="h-24 w-auto cursor-pointer rounded border border-slate-200 object-cover hover:opacity-90"
                          />
                          <p className="text-[11px] text-slate-600">{ev.assessment_reason}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {(['approved', 'rejected', 'needs_more_evidence'] as const).map((dec) => (
                              <button
                                key={dec}
                                type="button"
                                disabled={evidenceBusy}
                                onClick={() => {
                                  setEvidenceBusy(true);
                                  void reviewTicketEvidence(ev.evidence_id, { decision: dec })
                                    .then((res) => setEvidenceItems(res.items))
                                    .catch((err) =>
                                      setEvidenceError(err instanceof Error ? err.message : 'Review failed.'),
                                    )
                                    .finally(() => setEvidenceBusy(false));
                                }}
                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium hover:bg-slate-100"
                              >
                                {dec.replace(/_/g, ' ')}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">SLA Prediction</span>
                  <span className={`font-semibold ${slaRiskTextColor(selectedTicket.sla_prediction.risk_level)}`}>
                    {slaRiskLabel(selectedTicket.sla_prediction.risk_level)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {selectedTicket.sla_prediction.alert_message}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-slate-500 tabular-nums">
                  <span>Elapsed: {selectedTicket.sla_prediction.elapsed_hours}h</span>
                  <span>Hist avg: {selectedTicket.sla_prediction.historical_avg_hours}h</span>
                  <span>P90: {selectedTicket.sla_prediction.historical_p90_hours}h</span>
                  <span>SLA: {selectedTicket.sla_prediction.sla_hours}h</span>
                </div>

                {linkedGroup && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <span className="font-semibold">Root Incident {linkedGroup.incident_id}:</span>{' '}
                    {linkedGroup.ticket_refs.length} linked tickets ({linkedGroup.ticket_refs.join(', ')})
                  </div>
                )}
              </div>

              {/* Top-k RAG Evidence */}
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    RAG Case Memory (Evidence Only)
                  </span>
                  <span className="text-[11px] text-slate-400">Top {selectedTicket.rag_evidence.length}</span>
                </div>
                <div className="space-y-2">
                  {selectedTicket.rag_evidence.map((ev) => (
                    <div
                      key={ev.case_id}
                      className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-slate-600">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {ev.case_id} · {ev.taluka}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          sim {ev.similarity.toFixed(2)} · {ev.resolution_hours}h
                        </span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">{ev.resolution_summary}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Officer Actions */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <label htmlFor="officer-note" className="block text-xs font-semibold text-slate-700">
                  Officer Resolution / Escalation Note
                </label>
                <textarea
                  id="officer-note"
                  rows={2}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Enter verification outcome, field dispatch ID, or escalation remark…"
                  className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleAction('in_progress')}
                    disabled={busy}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    Start Review
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction('resolve')}
                    disabled={busy}
                    className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    Mark Resolved
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction('escalate')}
                    disabled={busy}
                    className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    Escalate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction('reopen')}
                    disabled={busy}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    Reopen
                  </button>
                </div>
                {feedback && (
                  <p className="text-xs font-medium text-blue-900" role="status">
                    {feedback}
                  </p>
                )}
              </div>

              {/* Ticket Audit Trail */}
              {ticketAudits.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">Audit Trail</div>
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {ticketAudits.map((a) => (
                      <div key={a.audit_id} className="text-[11px] text-slate-600 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-800">
                            {a.actor} · {a.action}
                          </span>
                          <span className="tabular-nums text-slate-400">{formatTimestamp(a.timestamp)}</span>
                        </div>
                        <p className="leading-relaxed">{a.reasoning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Select a ticket from the queue to inspect AI analysis and take action.
            </div>
          )}
        </section>
      </div>
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div className="max-w-3xl max-h-[90vh] rounded-xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <img src={previewImageUrl} alt="Evidence full preview" className="max-h-[80vh] w-auto rounded-lg object-contain" />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
