import type { IncidentGroup, Ticket } from '../core/types';

interface GrievanceMapViewProps {
  tickets: Ticket[];
  incidentGroups: IncidentGroup[];
}

export function GrievanceMapView({ tickets, incidentGroups }: GrievanceMapViewProps) {
  const locatedTickets = tickets.filter(
    (ticket) => Number.isFinite(ticket.latitude) && Number.isFinite(ticket.longitude),
  );
  const latitudes = locatedTickets.map((ticket) => ticket.latitude as number);
  const longitudes = locatedTickets.map((ticket) => ticket.longitude as number);
  const minLatitude = (latitudes.length ? Math.min(...latitudes) : 19.0) - 0.08;
  const maxLatitude = (latitudes.length ? Math.max(...latitudes) : 19.3) + 0.08;
  const minLongitude = (longitudes.length ? Math.min(...longitudes) : 77.1) - 0.08;
  const maxLongitude = (longitudes.length ? Math.max(...longitudes) : 77.5) + 0.08;

  return (
    <section className="space-y-4" aria-labelledby="grievance-map-title">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-800">Geographic overview</p>
        <h2 id="grievance-map-title" className="mt-1 font-display text-2xl font-bold text-slate-900">Grievance map</h2>
        <p className="mt-1 text-xs text-slate-600">{locatedTickets.length} geolocated grievances · {incidentGroups.length} grouped incidents</p>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-[#f5f8fa]">
        <svg viewBox="0 0 1000 560" role="img" aria-label="Map of grievances with recorded coordinates" className="block h-[min(58vh,560px)] min-h-[300px] w-full">
          <rect width="1000" height="560" fill="#f5f8fa" />
          {[100, 220, 340, 460, 580, 700, 820, 940].map((x) => <path key={`v-${x}`} d={`M${x} 0V560`} stroke="#dbe5eb" strokeWidth="2" />)}
          {[80, 200, 320, 440].map((y) => <path key={`h-${y}`} d={`M0 ${y}H1000`} stroke="#dbe5eb" strokeWidth="2" />)}
          <path d="M90 430 C180 380 190 300 300 300 S410 390 500 335 S610 200 710 255 S830 350 940 180" fill="none" stroke="#cbd5e1" strokeWidth="20" strokeLinecap="round" />
          <path d="M90 430 C180 380 190 300 300 300 S410 390 500 335 S610 200 710 255 S830 350 940 180" fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
          {locatedTickets.map((ticket) => {
            const x = 40 + (((ticket.longitude as number) - minLongitude) / (maxLongitude - minLongitude || 1)) * 920;
            const y = 520 - (((ticket.latitude as number) - minLatitude) / (maxLatitude - minLatitude || 1)) * 480;
            return <g key={ticket.ref_number}><title>{`${ticket.ref_number}: ${ticket.category_name} in ${ticket.locality}`}</title><circle cx={x} cy={y} r="13" fill="#17365d" opacity="0.16" /><circle cx={x} cy={y} r="6" fill="#17365d" stroke="#ffffff" strokeWidth="2" /></g>;
          })}
        </svg>
        {locatedTickets.length === 0 && <p className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-slate-600">Location markers appear when a grievance includes coordinates.</p>}
      </div>
    </section>
  );
}
