import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { IncidentGroup, Ticket } from '../core/types';

interface GrievanceMapViewProps {
  tickets: Ticket[];
  incidentGroups: IncidentGroup[];
}

export function GrievanceMapView({ tickets, incidentGroups }: GrievanceMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  const locatedTickets = tickets.filter(
    (ticket) => Number.isFinite(ticket.latitude) && Number.isFinite(ticket.longitude),
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [19.15, 77.31],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(el);

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    for (const ticket of locatedTickets) {
      const lat = ticket.latitude as number;
      const lng = ticket.longitude as number;
      bounds.push([lat, lng]);

      const marker = L.circleMarker([lat, lng], {
        radius: 8,
        fillColor: '#17365d',
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });

      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4">
          <strong>${ticket.ref_number}</strong><br/>
          ${ticket.category_name} — ${ticket.subcategory}<br/>
          <span style="color:#64748b">${ticket.locality || ticket.taluka}</span>
        </div>`,
      );
      marker.addTo(layer);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  }, [locatedTickets]);

  return (
    <section className="space-y-4" aria-labelledby="grievance-map-title">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-800">
          Geographic overview
        </p>
        <h2 id="grievance-map-title" className="mt-1 font-display text-2xl font-bold text-slate-900">
          Grievance map
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {locatedTickets.length} geolocated grievances · {incidentGroups.length} grouped incidents
        </p>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        <div
          ref={containerRef}
          className="h-[min(60vh,560px)] min-h-[360px] w-full"
          aria-label="Interactive map of grievances with recorded coordinates"
        />
        {locatedTickets.length === 0 && (
          <p className="pointer-events-none absolute inset-0 z-[400] grid place-items-center bg-white/70 text-xs text-slate-700">
            Location markers appear when a grievance includes coordinates.
          </p>
        )}
      </div>
    </section>
  );
}
