import { Download, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  Department,
  GrievanceCategory,
  HistoricalGrievance,
  PolicyVersionRecord,
} from '../core/types';
import {
  apiUrl,
  applyPolicyUpdate,
  downloadProtectedDataset,
  fetchHistoryPage,
  fetchPolicyHistory,
} from '../utils/api';

interface MasterDataViewProps {
  categories: GrievanceCategory[];
  departments: Department[];
  talukas: string[];
  totalHistory: number;
}

type DataTab = 'categories' | 'departments' | 'history' | 'policies' | 'phases';

const BUILD_PHASES = [
  {
    phase: 'Phase 1',
    title: 'Data Schema & 3 CSV Datasets',
    detail: 'grievance_category_master.csv (30 rows), department_directory.csv (20 depts / 16 talukas), and mock_grievance_history.csv (800 rows) loaded with downloadable CSV endpoints.',
  },
  {
    phase: 'Phase 2',
    title: 'Vector Store (RAG) & Duplicate Helper',
    detail: 'Cross-lingual TF-IDF cosine retrieval over all 800 cases plus hybrid gemini-embedding-2 semantic similarity clustering inside a 48-hour taluka window.',
  },
  {
    phase: 'Phase 3',
    title: 'Multilingual Voice + Text Intake Agent',
    detail: 'Server-side gemini-helium multimodal intake extracting structured drafts in Marathi, Hindi, or English with microphone recording and citizen confirmation.',
  },
  {
    phase: 'Phase 4',
    title: 'Policy Gatekeeper, SLA Engine & Audit Logger',
    detail: 'Deterministic enforcement of Sensitive & Identity-Hiding flags (strictly blocking auto-close), P50/P90 historical SLA breach forecasting, and immutable AI audit records.',
  },
  {
    phase: 'Phase 5',
    title: 'Tool Execution & Langfuse Observability',
    detail: 'Mock HTTP webhook dispatcher, WhatsApp/Email outbox simulator, step-by-step trace spans, JSON trace export, and optional Langfuse cloud sync.',
  },
  {
    phase: 'Phase 6',
    title: 'Citizen Chat Portal & Officer Queue UI',
    detail: 'Citizen portal with voice input, editable draft confirmation, and Confirm/Dispute auto-reopen loop alongside the Officer triage queue and SLA radar.',
  },
  {
    phase: 'Phase 7',
    title: 'End-to-End Scenarios & Verification',
    detail: 'Unit tests for all domain rules plus live walkthroughs for (1) Routine Auto-Resolve, (2) Sensitive Human Review Hold, and (3) Duplicate Cluster & SLA Alert.',
  },
];

export function MasterDataView({
  categories,
  departments,
  talukas,
  totalHistory,
}: MasterDataViewProps) {
  const [tab, setTab] = useState<DataTab>('categories');
  const [search, setSearch] = useState('');
  const [talukaFilter, setTalukaFilter] = useState('all');
  const [historyRows, setHistoryRows] = useState<HistoricalGrievance[]>([]);
  const [historyTotal, setHistoryTotal] = useState(totalHistory);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [policyHistory, setPolicyHistory] = useState<PolicyVersionRecord[]>([]);
  const [activePolicy, setActivePolicy] = useState<PolicyVersionRecord | null>(null);
  const [policyJson, setPolicyJson] = useState<string>(
    JSON.stringify(
      {
        version: 2,
        label: 'V2 — Faster Water SLA & Dept Override',
        summary: 'Reduce Water Supply SLA to 2 days and route CAT-01 to DEPT-01.',
        idempotency_key: 'policy-v2-water-sla',
        category_overrides: [{ category_id: 'CAT-01', department_id: 'DEPT-01', sla_days: 2 }],
        required_fields: [],
      },
      null,
      2,
    ),
  );
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policyMessage, setPolicyMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (tab !== 'policies') return;
    let cancelled = false;
    void fetchPolicyHistory()
      .then((res) => {
        if (!cancelled) {
          setActivePolicy(res.active);
          setPolicyHistory(res.history);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPolicyMessage({
            kind: 'err',
            text: err instanceof Error ? err.message : 'Unable to load policy history.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const handleApplyPolicy = async () => {
    setPolicyBusy(true);
    setPolicyMessage(null);
    try {
      const parsed = JSON.parse(policyJson);
      const res = await applyPolicyUpdate(parsed);
      setActivePolicy(res.policy);
      setPolicyHistory(res.history);
      setPolicyMessage({
        kind: 'ok',
        text: res.idempotent
          ? `Idempotent replay: Policy V${res.policy.version} was already active (0 duplicate work orders).`
          : `Policy V${res.policy.version} activated! Recalculated SLA on ${res.recalculated_tickets} open ticket(s).`,
      });
    } catch (err) {
      setPolicyMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to apply policy update.',
      });
    } finally {
      setPolicyBusy(false);
    }
  };

  const handleDownloadHistory = async () => {
    setDownloadError('');
    try {
      await downloadProtectedDataset('history', 'mock_grievance_history.csv');
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Unable to download history CSV.');
    }
  };

  useEffect(() => {
    if (tab !== 'history') return;
    let cancelled = false;
    setHistoryLoading(true);
    void fetchHistoryPage({
      search: search.trim() || undefined,
      taluka: talukaFilter,
      limit: 50,
      offset: 0,
    })
      .then((res) => {
        if (!cancelled) {
          setHistoryRows(res.items);
          setHistoryTotal(res.total);
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, search, talukaFilter]);

  const filteredCats = categories.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.category_id.toLowerCase().includes(q) ||
      c.category_name.toLowerCase().includes(q) ||
      c.subcategory.toLowerCase().includes(q) ||
      c.default_assignee.toLowerCase().includes(q)
    );
  });

  const filteredDepts = departments.filter((d) => {
    if (talukaFilter !== 'all' && !d.talukas_covered.includes(talukaFilter)) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      d.department_id.toLowerCase().includes(q) ||
      d.department_name.toLowerCase().includes(q) ||
      d.head_officer.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Master Datasets & Build Blueprint
          </h1>
          <p className="text-sm text-slate-600">
            Browse and download the three synthetic CSV datasets powering JanSetu across {talukas.length} talukas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={apiUrl('/api/datasets/categories')}
            download="grievance_category_master.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Categories CSV</span>
          </a>
          <a
            href={apiUrl('/api/datasets/departments')}
            download="department_directory.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Departments CSV</span>
          </a>
          <button
            type="button"
            onClick={() => void handleDownloadHistory()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>800 History CSV</span>
          </button>
        </div>
      </div>
      {downloadError && (
        <p className="text-xs text-red-700" role="alert">
          {downloadError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1" role="tablist">
          {(
            [
              { id: 'categories', label: `Categories (${categories.length})` },
              { id: 'departments', label: `Departments (${departments.length})` },
              { id: 'history', label: `History (${totalHistory})` },
              { id: 'policies', label: 'Live Policies' },
              { id: 'phases', label: '7-Phase Plan' },
            ] as Array<{ id: DataTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => {
                setTab(item.id);
                setSearch('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab !== 'phases' && tab !== 'policies' && (
          <div className="flex flex-wrap items-center gap-2">
            {(tab === 'departments' || tab === 'history') && (
              <select
                aria-label="Filter by taluka"
                value={talukaFilter}
                onChange={(e) => setTalukaFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
              >
                <option value="all">All 16 Talukas</option>
                {talukas.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <label htmlFor="dataset-search" className="sr-only">Search dataset</label>
              <input
                id="dataset-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search records…"
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {tab === 'categories' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Category & Subcategory</th>
                  <th className="px-4 py-3 font-semibold">Dept</th>
                  <th className="px-4 py-3 text-right font-semibold">SLA</th>
                  <th className="px-4 py-3 font-semibold">Policy Flags</th>
                  <th className="px-4 py-3 font-semibold">Default Assignee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCats.map((c) => (
                  <tr key={c.category_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {c.category_id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{c.subcategory}</div>
                      <div className="text-[11px] text-slate-500">{c.category_name}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {c.department_id}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {c.sla_days}d
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {c.is_sensitive ? (
                        <span className="font-semibold text-red-700">
                          Sensitive{c.identity_hidden ? ' · Hide ID' : ''}
                        </span>
                      ) : c.auto_resolve_allowed ? (
                        <span className="font-medium text-emerald-700">Auto-dispatch OK</span>
                      ) : (
                        <span className="text-slate-600">Standard route</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{c.default_assignee}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Department & Head</th>
                  <th className="px-4 py-3 font-semibold">Talukas Covered</th>
                  <th className="px-4 py-3 font-semibold">Contact & Webhook</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDepts.map((d) => (
                  <tr key={d.department_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap align-top">
                      {d.department_id}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-slate-900">{d.department_name}</div>
                      <div className="text-[11px] text-slate-500">{d.head_officer}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs align-top">
                      {d.talukas_covered.length === 16 ? 'All 16 talukas' : d.talukas_covered.join(', ')}
                    </td>
                    <td className="px-4 py-3 align-top space-y-0.5">
                      <div className="text-slate-700">
                        {d.contact_email} · {d.whatsapp_number}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 break-all">
                        {d.webhook_endpoint}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-2">
          <div className="text-xs text-slate-500 tabular-nums">
            Showing first {historyRows.length} of {historyTotal} matching historical cases. Download full CSV above.
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Case ID</th>
                    <th className="px-4 py-3 font-semibold">Cat · Taluka · Lang</th>
                    <th className="px-4 py-3 font-semibold">Complaint & Resolution</th>
                    <th className="px-4 py-3 text-right font-semibold">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                        Loading historical cases…
                      </td>
                    </tr>
                  ) : (
                    historyRows.map((h) => (
                      <tr key={h.case_id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top">
                          {h.case_id}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap align-top text-slate-600">
                          {h.category_id} · {h.taluka} · {h.language.toUpperCase()}
                        </td>
                        <td className="px-4 py-3 max-w-xl align-top space-y-1">
                          <div className="text-slate-900 leading-relaxed">{h.complaint_text}</div>
                          <div className="text-[11px] text-slate-500 leading-relaxed">
                            Resolution: {h.resolution_summary}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap align-top text-slate-700">
                          {h.resolution_hours}h
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'policies' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Apply Live Policy Update (V2 / V3 / V4)</h2>
                <p className="text-xs text-slate-600">
                  Active Version: <span className="font-mono font-semibold text-blue-900">V{activePolicy?.version ?? 1}</span>{' '}
                  ({activePolicy?.label ?? 'Baseline'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleApplyPolicy()}
                disabled={policyBusy}
                className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {policyBusy ? 'Applying...' : 'Apply Policy'}
              </button>
            </div>
            <textarea
              value={policyJson}
              onChange={(e) => setPolicyJson(e.target.value)}
              rows={12}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800"
              aria-label="Policy JSON payload"
            />
            {policyMessage && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  policyMessage.kind === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {policyMessage.text}
              </div>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Policy Version History</h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {policyHistory.map((pv) => (
                <div key={pv.version} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">
                      V{pv.version} — {pv.label}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        pv.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pv.status}
                    </span>
                  </div>
                  <p className="text-slate-600">{pv.summary}</p>
                  <div className="text-[11px] text-slate-500">
                    Applied by {pv.applied_by} • Affected open tickets: {pv.affected_tickets_count}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'phases' && (
        <div className="grid gap-4 md:grid-cols-2">
          {BUILD_PHASES.map((item) => (
            <div key={item.phase} className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5">
              <div className="text-xs font-mono font-semibold text-blue-900">{item.phase}</div>
              <h2 className="text-sm font-semibold text-slate-900">{item.title}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
