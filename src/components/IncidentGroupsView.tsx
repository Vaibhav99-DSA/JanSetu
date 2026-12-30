import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { IncidentGroup, RecurringHotspot, Ticket } from '../core/types';
import { fetchRecurringHotspots, reviewRecurringHotspot } from '../utils/api';
import {
  formatTimestamp,
  slaRiskLabel,
  slaRiskTextColor,
} from '../utils/format';

interface IncidentGroupsViewProps {
  incidentGroups: IncidentGroup[];
  tickets: Ticket[];
  onOpenTicket: (refNumber: string) => void;
}

export function IncidentGroupsView({
  incidentGroups,
  tickets,
  onOpenTicket,
}: IncidentGroupsViewProps) {
  const [hotspots, setHotspots] = useState<RecurringHotspot[]>([]);
  const [hotspotWindow, setHotspotWindow] = useState<number>(90);
  const [hotspotTaluka, setHotspotTaluka] = useState<string>('all');
  const [hotspotCat, setHotspotCat] = useState<string>('all');
  const [hotspotsLoading, setHotspotsLoading] = useState(false);
  const [hotspotError, setHotspotError] = useState('');
  const [reviewRemarks, setReviewRemarks] = useState<Record<string, string>>({});
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);

  const loadHotspots = async () => {
    setHotspotsLoading(true);
    setHotspotError('');
    try {
      const res = await fetchRecurringHotspots({
        window_days: hotspotWindow,
        taluka: hotspotTaluka,
        category_id: hotspotCat,
      });
      setHotspots(res.hotspots);
    } catch (err) {
      setHotspotError(err instanceof Error ? err.message : 'Unable to load recurring hotspots.');
    } finally {
      setHotspotsLoading(false);
    }
  };

  useEffect(() => {
    void loadHotspots();
  }, [hotspotWindow, hotspotTaluka, hotspotCat]);

  const uniqueTalukas = Array.from(new Set(tickets.map((t) => t.taluka).filter(Boolean))).sort();
  const uniqueCategories = Array.from(
    new Map(tickets.map((t) => [t.category_id, t.category_name])).entries(),
  );
  const chartData = tickets
    .filter((t) => t.status !== 'resolved' && t.status !== 'auto_resolved')
    .slice(0, 8)
    .map((t) => ({
      name: t.ref_number.replace('GRV-2026-', '#'),
      Elapsed: t.sla_prediction.elapsed_hours,
      HistAvg: t.sla_prediction.historical_avg_hours,
      SLA: t.sla_prediction.sla_hours,
    }));

  const riskyTickets = tickets
    .filter((t) => t.sla_prediction.risk_level !== 'nominal')
    .sort((a, b) => b.sla_prediction.predicted_total_hours - a.sla_prediction.predicted_total_hours);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Duplicate Incident Groups & SLA Radar
        </h1>
        <p className="text-sm text-slate-600">
          Related grievances are grouped semantically within a 48-hour taluka window into shared root incidents. Every citizen keeps a unique reference number and receives updates.
        </p>
      </div>

      {/* Duplicate Root Incident Clusters */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Active Root Incident Clusters ({incidentGroups.length})
          </h2>
          <span className="text-xs text-slate-500">Zero silent drops guaranteed</span>
        </div>

        {incidentGroups.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No duplicate incident clusters detected yet. Try Scenario 3 in the Citizen Portal to trigger semantic clustering.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {incidentGroups.map((group) => (
              <div
                key={group.incident_id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {group.incident_id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-semibold text-amber-700">
                        {group.severity} severity
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{group.taluka}</span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900">{group.title}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {group.ticket_refs.length}
                    </div>
                    <div className="text-[11px] text-slate-500">linked tickets</div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{group.root_cause_note}</p>

                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="text-xs font-medium text-slate-500">
                    Individual Citizen References (each tracked separately)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.ticket_refs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenTicket(ref)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-medium text-blue-900 hover:border-blue-700 hover:bg-blue-50 transition-colors tabular-nums whitespace-nowrap"
                      >
                        <span>{ref}</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 tabular-nums">
                  Window: {group.window_hours}h · Updated {formatTimestamp(group.updated_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Predictive SLA Bar Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Open Aging vs Historical Average vs Department SLA (Hours)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Derived from the 800-row historical grievance archive and department master SLAs.
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              No active open tickets to plot.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Elapsed" fill="#DC2626" radius={[4, 4, 0, 0]} />
                <Bar dataKey="HistAvg" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="SLA" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Pre-emptive Alert Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Pre-emptive SLA Escalation Alerts ({riskyTickets.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Reference</th>
                <th className="px-5 py-3 font-semibold">Category & Taluka</th>
                <th className="px-5 py-3 font-semibold">Risk</th>
                <th className="px-5 py-3 text-right font-semibold">Elapsed</th>
                <th className="px-5 py-3 text-right font-semibold">Predicted</th>
                <th className="px-5 py-3 text-right font-semibold">SLA Target</th>
                <th className="px-5 py-3 font-semibold">Alert Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riskyTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    All tickets are currently tracking on schedule.
                  </td>
                </tr>
              ) : (
                riskyTickets.map((t) => (
                  <tr
                    key={t.ref_number}
                    onClick={() => onOpenTicket(t.ref_number)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="px-5 py-3 font-mono font-semibold text-blue-900 tabular-nums whitespace-nowrap">
                      {t.ref_number}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {t.subcategory} · {t.taluka}
                    </td>
                    <td className={`px-5 py-3 font-semibold whitespace-nowrap ${slaRiskTextColor(t.sla_prediction.risk_level)}`}>
                      {slaRiskLabel(t.sla_prediction.risk_level)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {t.sla_prediction.elapsed_hours}h
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {t.sla_prediction.predicted_total_hours}h
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {t.sla_prediction.sla_hours}h
                    </td>
                    <td className="px-5 py-3 text-slate-600 max-w-xs truncate">
                      {t.sla_prediction.alert_message}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recurring Hotspots & Possible Root Causes (Extension 06) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Recurring Hotspots & Possible Root Causes ({hotspots.length})
            </h2>
            <p className="text-xs text-slate-500">
              Distinguishes distinct recurring incidents from same-incident duplicates. Root causes are advisory hypotheses requiring officer review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={hotspotWindow}
              onChange={(e) => setHotspotWindow(Number(e.target.value))}
              aria-label="Hotspot time window"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value={30}>Last 30 days</option>
              <option value={60}>Last 60 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <select
              value={hotspotTaluka}
              onChange={(e) => setHotspotTaluka(e.target.value)}
              aria-label="Filter hotspots by taluka"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">All Talukas</option>
              {uniqueTalukas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={hotspotCat}
              onChange={(e) => setHotspotCat(e.target.value)}
              aria-label="Filter hotspots by category"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">All Categories</option>
              {uniqueCategories.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hotspotError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {hotspotError}
          </div>
        )}

        {hotspotsLoading && hotspots.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">Analyzing recurring hotspots…</div>
        ) : hotspots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            No recurring hotspots detected for the selected filters.
          </div>
        ) : (
          <div className="space-y-3">
            {hotspots.map((h) => (
              <div key={h.hotspot_id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-blue-900">{h.hotspot_id}</span>{' '}
                    <span className="font-semibold text-slate-900">
                      · {h.taluka} ({h.locality}) — {h.category_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-mono font-semibold text-amber-900">
                      {h.distinct_incident_count} distinct incidents ({h.total_complaints} reports)
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-semibold uppercase text-[10px] ${
                        h.review?.decision === 'approved_inspection'
                          ? 'bg-emerald-100 text-emerald-800'
                          : h.review?.decision === 'dismissed'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {h.review ? h.review.decision.replace(/_/g, ' ') : 'Pending Review'}
                    </span>
                  </div>
                </div>

                <p className="text-slate-700">{h.recurrence_explanation}</p>
                <div className="text-[11px] text-slate-600">
                  <span className="font-semibold">Live IDs:</span> {h.live_case_ids.join(', ') || 'None'}
                  {h.historical_case_ids.length > 0 && (
                    <> · <span className="font-semibold">Historical IDs:</span> {h.historical_case_ids.join(', ')}</>
                  )}
                  {' · '}
                  <span className="font-semibold">Dates:</span> {h.dates.join(', ')}
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1">
                  <div className="font-semibold text-amber-950">Possible Root Causes (Advisory / Unconfirmed)</div>
                  <ul className="list-disc pl-4 text-amber-900 space-y-0.5">
                    {h.root_cause_hypotheses.map((hyp, idx) => (
                      <li key={idx}>{hyp}</li>
                    ))}
                  </ul>
                  <div className="text-[11px] text-amber-800 italic">{h.uncertainty_note}</div>
                  <div className="text-[11px] font-medium text-slate-800 pt-1">
                    Suggested Action: {h.suggested_inspection}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={reviewRemarks[h.hotspot_id] ?? ''}
                    onChange={(e) =>
                      setReviewRemarks((p) => ({ ...p, [h.hotspot_id]: e.target.value }))
                    }
                    placeholder="Officer remarks (optional)…"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={reviewBusy === h.hotspot_id}
                    onClick={() => {
                      setReviewBusy(h.hotspot_id);
                      void reviewRecurringHotspot(h.hotspot_id, {
                        decision: 'approved_inspection',
                        remarks: reviewRemarks[h.hotspot_id],
                      })
                        .then((res) => {
                          setHotspots((prev) =>
                            prev.map((x) =>
                              x.hotspot_id === h.hotspot_id ? { ...x, review: res.review } : x,
                            ),
                          );
                        })
                        .catch((err) =>
                          setHotspotError(err instanceof Error ? err.message : 'Review failed.'),
                        )
                        .finally(() => setReviewBusy(null));
                    }}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Approve Inspection
                  </button>
                  <button
                    type="button"
                    disabled={reviewBusy === h.hotspot_id}
                    onClick={() => {
                      setReviewBusy(h.hotspot_id);
                      void reviewRecurringHotspot(h.hotspot_id, {
                        decision: 'dismissed',
                        remarks: reviewRemarks[h.hotspot_id],
                      })
                        .then((res) => {
                          setHotspots((prev) =>
                            prev.map((x) =>
                              x.hotspot_id === h.hotspot_id ? { ...x, review: res.review } : x,
                            ),
                          );
                        })
                        .catch((err) =>
                          setHotspotError(err instanceof Error ? err.message : 'Review failed.'),
                        )
                        .finally(() => setReviewBusy(null));
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
