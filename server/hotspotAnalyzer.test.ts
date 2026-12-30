import assert from 'node:assert/strict';
import test from 'node:test';
import type { Ticket } from '../src/core/types';
import { analyzeRecurringHotspots } from './hotspotAnalyzer';

const makeTicket = (ref: string, taluka: string, cat: string, createdAt: string, rootId?: string): Ticket =>
  ({
    ref_number: ref,
    taluka,
    locality: 'Ward 4',
    category_id: cat,
    category_name: 'Water Supply',
    created_at: createdAt,
    root_incident_id: rootId,
  }) as unknown as Ticket;

test('Extension 06: single-incident duplicates do NOT create a recurring hotspot', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const tickets = [
    makeTicket('GRV-1', 'Nanded', 'CAT-01', '2026-12-29T10:00:00Z', 'INC-2026-101'),
    makeTicket('GRV-2', 'Nanded', 'CAT-01', '2026-12-29T12:00:00Z', 'INC-2026-101'),
    makeTicket('GRV-3', 'Nanded', 'CAT-01', '2026-12-29T14:00:00Z', 'INC-2026-101'),
  ];
  const hotspots = analyzeRecurringHotspots({ tickets, nowMs: now });
  assert.equal(hotspots.length, 0);
});

test('Extension 06: distinct incidents across different months DO identify a recurring hotspot', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const tickets = [
    makeTicket('GRV-10', 'Nanded', 'CAT-01', '2026-10-15T10:00:00Z', 'INC-2026-010'),
    makeTicket('GRV-11', 'Nanded', 'CAT-01', '2026-11-20T10:00:00Z', 'INC-2026-020'),
    makeTicket('GRV-12', 'Nanded', 'CAT-01', '2026-12-28T10:00:00Z', 'INC-2026-030'),
  ];
  const hotspots = analyzeRecurringHotspots({ tickets, windowDays: 90, nowMs: now });
  assert.equal(hotspots.length, 1);
  assert.equal(hotspots[0].distinct_incident_count, 3);
  assert.equal(hotspots[0].live_case_ids.length, 3);
  assert.ok(hotspots[0].uncertainty_note.includes('advisory'));
});

test('Extension 06: different talukas or categories are not grouped together', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const tickets = [
    makeTicket('GRV-20', 'Nanded', 'CAT-01', '2026-11-01T10:00:00Z', 'INC-1'),
    makeTicket('GRV-21', 'Degloor', 'CAT-01', '2026-12-01T10:00:00Z', 'INC-2'),
    makeTicket('GRV-22', 'Nanded', 'CAT-02', '2026-12-15T10:00:00Z', 'INC-3'),
  ];
  const hotspots = analyzeRecurringHotspots({ tickets, windowDays: 90, nowMs: now });
  assert.equal(hotspots.length, 0);
});

test('Extension 06: missing category_id is excluded and 48h fallback does not chain indefinitely', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const missingCat = [
    makeTicket('GRV-30', 'Nanded', '', '2026-11-01T10:00:00Z'),
    makeTicket('GRV-31', 'Nanded', '', '2026-12-01T10:00:00Z'),
  ];
  assert.equal(analyzeRecurringHotspots({ tickets: missingCat, nowMs: now }).length, 0);

  // Sequential reports 30h apart: T0, T0+30h, T0+60h -> 2 distinct buckets (not chained into 1)
  const chained = [
    makeTicket('GRV-40', 'Nanded', 'CAT-01', '2026-12-20T00:00:00Z'),
    makeTicket('GRV-41', 'Nanded', 'CAT-01', '2026-12-21T06:00:00Z'),
    makeTicket('GRV-42', 'Nanded', 'CAT-01', '2026-12-22T12:00:00Z'),
  ];
  const res = analyzeRecurringHotspots({ tickets: chained, nowMs: now });
  assert.equal(res.length, 1);
  assert.equal(res[0].distinct_incident_count, 2);
});
