import type { Department, OverviewMetrics, Ticket } from '../core/types';

interface CentralAdminDashboardProps {
  tickets: Ticket[];
  departments: Department[];
  metrics: OverviewMetrics;
  onOpenDepartments: () => void;
  onOpenQueue: () => void;
}

export function CentralAdminDashboard({
  tickets,
  departments,
  metrics,
  onOpenDepartments,
  onOpenQueue,
}: CentralAdminDashboardProps) {
  const cards = [
    { label: 'Total grievances', value: metrics.total_tickets },
    { label: 'Open for action', value: metrics.open_count },
    { label: 'Human review', value: metrics.human_review_count },
    { label: 'Departments', value: departments.length },
  ];

  return (
    <section className="space-y-4" aria-labelledby="central-dashboard-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-800">Central administration</p>
          <h2 id="central-dashboard-title" className="mt-1 font-display text-2xl font-bold text-slate-900">Service overview</h2>
          <p className="mt-1 text-xs text-slate-600">A current view of grievance volume and department coverage.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onOpenDepartments} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">View departments</button>
          <button type="button" onClick={onOpenQueue} className="rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800">Open officer queue</button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900">{card.value}</p>
          </article>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Recent grievances</h3>
        {tickets.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No grievances have been submitted yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {tickets.slice(0, 5).map((ticket) => (
              <li key={ticket.ref_number} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                <span className="font-mono font-semibold text-blue-900">{ticket.ref_number}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{ticket.ai_summary || ticket.description}</span>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] capitalize text-slate-700">{ticket.status.replace(/_/g, ' ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
