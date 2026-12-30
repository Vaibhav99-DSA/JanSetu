import type {
  HistoricalGrievance,
  HotspotReviewRecord,
  RecurringHotspot,
  Ticket,
} from '../src/core/types';

function inferRootCauseHypotheses(categoryName: string, distinctCount: number): {
  hypotheses: string[];
  inspection: string;
} {
  const lower = categoryName.toLowerCase();
  if (/water|pipe|supply/i.test(lower)) {
    return {
      hypotheses: [
        `Possible aging pipeline or recurring pressure surges across ${distinctCount} distinct incidents (unconfirmed hypothesis).`,
      ],
      inspection: 'Schedule preventive water-main pressure and valve integrity inspection.',
    };
  }
  if (/drain|sewage|sanitation|garbage/i.test(lower)) {
    return {
      hypotheses: [
        `Possible recurring blockage or collection capacity gap across ${distinctCount} distinct incidents (unconfirmed hypothesis).`,
      ],
      inspection: 'Schedule preventive desilting and sanitation route audit.',
    };
  }
  if (/road|pothole|street|light/i.test(lower)) {
    return {
      hypotheses: [
        `Possible recurring surface wear or electrical feeder instability across ${distinctCount} distinct incidents (unconfirmed hypothesis).`,
      ],
      inspection: 'Schedule preventive civil/electrical infrastructure inspection.',
    };
  }
  return {
    hypotheses: [
      `Recurring service pattern observed across ${distinctCount} distinct incidents; root cause requires field verification.`,
    ],
    inspection: 'Schedule preventive departmental field inspection.',
  };
}

export function analyzeRecurringHotspots(params: {
  tickets: Ticket[];
  history?: HistoricalGrievance[];
  reviews?: HotspotReviewRecord[];
  windowDays?: number;
  taluka?: string;
  categoryId?: string;
  nowMs?: number;
}): RecurringHotspot[] {
  const windowDays = Math.max(7, Math.min(365, params.windowDays ?? 90));
  const nowMs = params.nowMs ?? Date.now();
  const cutoffMs = nowMs - windowDays * 24 * 3_600_000;

  type GroupBucket = {
    taluka: string;
    localities: Set<string>;
    category_id: string;
    category_name: string;
    liveTickets: Ticket[];
    histCases: HistoricalGrievance[];
  };

  const buckets = new Map<string, GroupBucket>();

  for (const t of params.tickets) {
    if (!t.category_id || !t.category_id.trim()) continue;
    const ms = Date.parse(t.created_at);
    if (!Number.isFinite(ms) || ms < cutoffMs) continue;
    if (params.taluka && params.taluka !== 'all' && t.taluka !== params.taluka) continue;
    if (params.categoryId && params.categoryId !== 'all' && t.category_id !== params.categoryId) continue;

    const tal = (t.taluka || 'Unspecified').trim();
    const key = `${tal.toLowerCase()}::${t.category_id}`;
    const b = buckets.get(key) ?? {
      taluka: tal,
      localities: new Set<string>(),
      category_id: t.category_id,
      category_name: t.category_name,
      liveTickets: [],
      histCases: [],
    };
    if (t.locality) b.localities.add(t.locality);
    b.liveTickets.push(t);
    buckets.set(key, b);
  }

  for (const h of params.history ?? []) {
    const ms = Date.parse(h.submitted_at);
    if (!Number.isFinite(ms) || ms < cutoffMs) continue;
    if (params.taluka && params.taluka !== 'all' && h.taluka !== params.taluka) continue;
    if (params.categoryId && params.categoryId !== 'all' && h.category_id !== params.categoryId) continue;

    const tal = (h.taluka || 'Unspecified').trim();
    const key = `${tal.toLowerCase()}::${h.category_id}`;
    const b = buckets.get(key);
    if (b) {
      b.histCases.push(h);
    }
  }

  const results: RecurringHotspot[] = [];
  const reviewMap = new Map((params.reviews ?? []).map((r) => [r.hotspot_id, r]));

  for (const b of buckets.values()) {
    // Count distinct incidents: tickets sharing root_incident_id count as 1 incident
    const incidentKeys = new Set<string>();
    const sortedLive = [...b.liveTickets].sort(
      (a, b2) => Date.parse(a.created_at) - Date.parse(b2.created_at),
    );
    let bucketStartMs = -Infinity;
    let fallbackIdx = 0;
    for (const t of sortedLive) {
      if (t.root_incident_id) {
        incidentKeys.add(t.root_incident_id);
      } else {
        const ms = Date.parse(t.created_at);
        if (ms - bucketStartMs > 48 * 3_600_000) {
          fallbackIdx += 1;
          bucketStartMs = ms;
        }
        incidentKeys.add(`FALLBACK-${fallbackIdx}`);
      }
    }

    const distinctCount = incidentKeys.size + (b.histCases.length > 0 ? 1 : 0);
    if (distinctCount < 2) continue; // Single-incident duplicates are NOT a recurring hotspot

    const hotspotId = `HSP-${b.taluka.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}-${b.category_id}`;
    const { hypotheses, inspection } = inferRootCauseHypotheses(b.category_name, distinctCount);
    const dates = [
      ...sortedLive.map((t) => t.created_at.slice(0, 10)),
      ...b.histCases.slice(0, 5).map((h) => h.submitted_at.slice(0, 10)),
    ];

    results.push({
      hotspot_id: hotspotId,
      taluka: b.taluka,
      locality: Array.from(b.localities).slice(0, 3).join(', ') || 'Multiple localities',
      category_id: b.category_id,
      category_name: b.category_name,
      total_complaints: b.liveTickets.length + b.histCases.length,
      distinct_incident_count: distinctCount,
      live_case_ids: sortedLive.map((t) => t.ref_number),
      historical_case_ids: b.histCases.slice(0, 5).map((h) => h.case_id),
      dates: Array.from(new Set(dates)),
      window_days: windowDays,
      recurrence_explanation: `${distinctCount} distinct ${b.category_name} incidents detected in ${b.taluka} over the last ${windowDays} days (excluding same-incident duplicates).`,
      uncertainty_note:
        'AI-assisted pattern analysis is advisory only; missing locality/historical data may affect counts and root causes are unconfirmed hypotheses.',
      root_cause_hypotheses: hypotheses,
      suggested_inspection: inspection,
      review: reviewMap.get(hotspotId) ?? null,
    });
  }

  return results.sort((a, b) => b.distinct_incident_count - a.distinct_incident_count);
}
