import { AlertTriangle, Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AuditLogEntry,
  NotificationEvent,
  PipelineTrace,
  WebhookEvent,
} from '../core/types';
import { syncTraceToLangfuse } from '../utils/api';
import { formatTimestamp } from '../utils/format';

interface TracesAuditViewProps {
  traces: PipelineTrace[];
  auditLogs: AuditLogEntry[];
  webhooks: WebhookEvent[];
  notifications: NotificationEvent[];
  langfuseConfigured: boolean;
  langfuseConfigIssue?: string;
  initialTraceId?: string;
  onRefreshState: () => Promise<void>;
}

type TraceSubTab = 'traces' | 'audit' | 'webhooks' | 'notifications';

export function TracesAuditView({
  traces,
  auditLogs,
  webhooks,
  notifications,
  langfuseConfigured,
  langfuseConfigIssue,
  initialTraceId,
  onRefreshState,
}: TracesAuditViewProps) {
  const [subTab, setSubTab] = useState<TraceSubTab>('traces');
  const [selectedTraceId, setSelectedTraceId] = useState<string>(
    initialTraceId || traces[0]?.trace_id || '',
  );
  const [copied, setCopied] = useState(false);
  const [syncingTrace, setSyncingTrace] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (initialTraceId) {
      setSubTab('traces');
      setSelectedTraceId(initialTraceId);
    }
  }, [initialTraceId]);

  const activeTrace =
    traces.find((t) => t.trace_id === selectedTraceId) ?? traces[0] ?? null;

  const handleCopyJson = async () => {
    if (!activeTrace) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(activeTrace, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted sandbox
    }
  };

  const handleSyncToLangfuse = async () => {
    if (!activeTrace || syncingTrace) return;
    setSyncingTrace(true);
    setSyncMessage(null);
    try {
      await syncTraceToLangfuse(activeTrace.trace_id);
      await onRefreshState();
      setSyncMessage({
        kind: 'ok',
        text: `Synced ${activeTrace.trace_id} to Langfuse. Click Open Langfuse to view it.`,
      });
    } catch (err) {
      setSyncMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync trace to Langfuse.',
      });
      await onRefreshState();
    } finally {
      setSyncingTrace(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Observability Traces & Audit Log
          </h1>
          <p className="text-sm text-slate-600">
            Step-by-step execution traces (Intake → RAG → Duplicate → Policy → SLA → Action), immutable AI audit records, and mock webhook/notification outbox.
          </p>
        </div>
        <div className="text-xs text-slate-500">
          Langfuse:{' '}
          <span className={`font-medium ${langfuseConfigured ? 'text-emerald-700' : 'text-slate-800'}`}>
            {langfuseConfigured ? 'Keys valid & ready' : 'Local trace store'}
          </span>
        </div>
      </div>

      {!langfuseConfigured && langfuseConfigIssue && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-semibold">Langfuse sync not active</div>
            <p className="leading-relaxed text-amber-800">{langfuseConfigIssue}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit" role="tablist">
        {(
          [
            { id: 'traces', label: `Pipeline Traces (${traces.length})` },
            { id: 'audit', label: `Audit Log (${auditLogs.length})` },
            { id: 'webhooks', label: `Webhooks (${webhooks.length})` },
            { id: 'notifications', label: `Notifications (${notifications.length})` },
          ] as Array<{ id: TraceSubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
              subTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'traces' && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-4 space-y-2">
            {traces.map((tr) => {
              const active = activeTrace?.trace_id === tr.trace_id;
              return (
                <button
                  key={tr.trace_id}
                  type="button"
                  onClick={() => {
                    setSelectedTraceId(tr.trace_id);
                    setSyncMessage(null);
                  }}
                  className={`flex w-full flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-blue-700 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {tr.ticket_ref}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {tr.total_duration_ms}ms
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500 truncate w-full">
                    {tr.trace_id}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                    <span>{tr.spans.length} spans</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(tr.created_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={tr.langfuse_synced ? 'text-emerald-700 font-medium' : tr.langfuse_error ? 'text-amber-700 font-medium' : 'text-slate-400'}>
                      {tr.langfuse_synced ? 'Langfuse synced' : 'Local'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            {activeTrace ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{activeTrace.trace_id}</div>
                    <h2 className="mt-1 text-base font-semibold text-slate-900">
                      Execution Trace for {activeTrace.ticket_ref}
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      Total latency: {activeTrace.total_duration_ms}ms · {activeTrace.spans.length} agent spans
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copied ? 'Copied JSON' : 'Copy Trace JSON'}</span>
                    </button>
                    {activeTrace.langfuse_synced ? (
                      <a
                        href={activeTrace.langfuse_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        <span>Open Langfuse</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSyncToLangfuse}
                        disabled={syncingTrace}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncingTrace ? 'animate-spin' : ''}`} aria-hidden="true" />
                        <span>{syncingTrace ? 'Syncing…' : 'Sync to Langfuse'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {syncMessage && (
                  <div
                    className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                      syncMessage.kind === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                    role="status"
                  >
                    {syncMessage.text}
                  </div>
                )}

                {!syncMessage && !activeTrace.langfuse_synced && activeTrace.langfuse_error && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    Last Langfuse sync failed: {activeTrace.langfuse_error}
                  </div>
                )}

                <div className="space-y-3">
                  {activeTrace.spans.map((span) => {
                    const widthPct = Math.max(
                      6,
                      Math.min(100, Math.round((span.duration_ms / Math.max(1, activeTrace.total_duration_ms)) * 100)),
                    );
                    const statusColor =
                      span.status === 'blocked'
                        ? 'text-red-700'
                        : span.status === 'warning'
                          ? 'text-amber-700'
                          : 'text-emerald-700';
                    const barColor =
                      span.status === 'blocked'
                        ? 'bg-red-600'
                        : span.status === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-blue-800';

                    return (
                      <div
                        key={span.span_id}
                        className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="font-semibold text-slate-900">{span.name}</div>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            {span.model && <span className="text-slate-500">{span.model}</span>}
                            <span className={`font-semibold uppercase ${statusColor}`}>
                              {span.status}
                            </span>
                            <span className="text-slate-700">{span.duration_ms}ms</span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${widthPct}%` }} />
                        </div>
                        <div className="grid gap-1 text-xs text-slate-600">
                          <div>
                            <span className="font-medium text-slate-800">In:</span> {span.input_summary}
                          </div>
                          <div>
                            <span className="font-medium text-slate-800">Out:</span> {span.output_summary}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a trace to inspect its execution spans.
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                  <th className="px-4 py-3 font-semibold">Ticket</th>
                  <th className="px-4 py-3 font-semibold">Actor</th>
                  <th className="px-4 py-3 font-semibold">Model / Conf.</th>
                  <th className="px-4 py-3 font-semibold">Action & Reasoning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((a) => (
                  <tr key={a.audit_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap align-top">
                      {formatTimestamp(a.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top">
                      {a.ticket_ref}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap align-top">
                      <span className="font-mono font-semibold text-slate-800">{a.actor}</span>
                      <div className="text-[11px] text-slate-400">{a.actor_name}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap align-top">
                      {a.model ?? '—'}
                      {typeof a.confidence === 'number' ? ` · ${Math.round(a.confidence * 100)}%` : ''}
                    </td>
                    <td className="px-4 py-3 text-slate-700 align-top max-w-md">
                      <div className="font-medium text-slate-900">{a.action}</div>
                      <p className="mt-0.5 text-slate-600 leading-relaxed">{a.reasoning}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'webhooks' && (
        <div className="space-y-3">
          {webhooks.map((wh) => (
            <div key={wh.event_id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono font-semibold text-slate-900">
                  HTTP {wh.status_code} · {wh.event_type} · {wh.ticket_ref}
                </div>
                <div className="text-slate-500 tabular-nums">{formatTimestamp(wh.timestamp)}</div>
              </div>
              <div className="font-mono text-[11px] text-blue-900 break-all">{wh.endpoint}</div>
              <pre className="overflow-x-auto rounded-lg bg-slate-50 border border-slate-100 p-3 font-mono text-[11px] text-slate-700">
                {JSON.stringify(wh.payload, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      )}

      {subTab === 'notifications' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Time</th>
                  <th className="px-4 py-3 font-semibold">Channel</th>
                  <th className="px-4 py-3 font-semibold">Ticket</th>
                  <th className="px-4 py-3 font-semibold">Recipient</th>
                  <th className="px-4 py-3 font-semibold">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <tr key={n.notification_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap align-top">
                      {formatTimestamp(n.timestamp)}
                    </td>
                    <td className="px-4 py-3 uppercase font-semibold text-slate-700 whitespace-nowrap align-top">
                      {n.channel}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top">
                      {n.ticket_ref}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap align-top">
                      {n.recipient}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-lg leading-relaxed align-top">
                      {n.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
