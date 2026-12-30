import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFieldAnswers, evaluateLocalRule, type SnapshotFieldDef, type SnapshotLocalRule } from './policySnapshotLoader';
import { applyEscalationTransition, calculateTierDeadlineIso } from './escalationEngine';
import type { Ticket } from '../src/core/types';

test('Phase 6: validateFieldAnswers enforces text, integer, boolean, and enum rules', () => {
  const fields: SnapshotFieldDef[] = [
    { field_id: 'pole_no', prompt: 'Pole Number', type: 'text', constraint: 'non_empty' },
    { field_id: 'outage_hours', prompt: 'Outage Hours', type: 'integer', constraint: '1..72' },
    { field_id: 'hazard_present', prompt: 'Hazard Present', type: 'boolean', constraint: 'true|false' },
    { field_id: 'severity', prompt: 'Severity', type: 'enum', constraint: 'low|medium|high' },
  ];

  const missing = validateFieldAnswers(['pole_no', 'outage_hours'], fields, {});
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.deepEqual(missing.missingOrInvalid, ['pole_no', 'outage_hours']);

  const invalidType = validateFieldAnswers(['outage_hours', 'severity'], fields, {
    outage_hours: 99,
    severity: 'critical',
  });
  assert.equal(invalidType.ok, false);
  if (!invalidType.ok) assert.deepEqual(invalidType.missingOrInvalid, ['outage_hours', 'severity']);

  const valid = validateFieldAnswers(['pole_no', 'outage_hours', 'hazard_present', 'severity'], fields, {
    pole_no: 'PL-402',
    outage_hours: 12,
    hazard_present: true,
    severity: 'high',
  });
  assert.equal(valid.ok, true);
});

test('Phase 6: calculateTierDeadlineIso respects active snapshot escalation_hours', () => {
  const baseMs = Date.UTC(2026, 11, 30, 0, 0, 0);
  const t1 = new Date(calculateTierDeadlineIso(1, 3, baseMs, 48)).getTime();
  const t2 = new Date(calculateTierDeadlineIso(2, 3, baseMs, 48)).getTime();
  const t3 = new Date(calculateTierDeadlineIso(3, 3, baseMs, 48)).getTime();
  assert.equal((t1 - baseMs) / 3_600_000, 48);
  assert.equal((t2 - baseMs) / 3_600_000, 24);
  assert.equal((t3 - baseMs) / 3_600_000, 12);
});

test('Phase 6: evaluateLocalRule routes matching category and taluka', () => {
  const rules: SnapshotLocalRule[] = [
    { category_id: 'CAT-01', taluka: 'Alibag', department_id: 'DEPT-09', sla_days: 2, require_review: false },
  ];
  const matched = evaluateLocalRule('CAT-01', 'alibag', rules);
  assert.equal(matched?.department_id, 'DEPT-09');
  assert.equal(evaluateLocalRule('CAT-02', 'Alibag', rules), null);
});

test('Phase 6.1: applyEscalationTransition forwards category escalationHoursOverride and falls back safely', () => {
  const baseMs = Date.UTC(2026, 11, 30, 0, 0, 0);
  const makeTicket = (ref: string, catId: string): Ticket =>
    ({
      ref_number: ref,
      category_id: catId,
      department_id: 'DEPT-01',
      status: 'open',
      escalation_level: 1,
      sla_prediction: { sla_days: 3, breach_risk: 'low', elapsed_hours: 0 },
    }) as unknown as Ticket;

  const ticketA = makeTicket('GRV-A', 'CAT-01');
  const resA = applyEscalationTransition({
    ticket: ticketA,
    existingEvents: [],
    triggerKey: 'GRV-A:t2',
    reason: 'Missed Tier 1',
    nowMs: baseMs,
    escalationHoursOverride: 48,
  });
  assert.equal(resA.applied, true);
  assert.equal((Date.parse(ticketA.escalation_deadline_at!) - baseMs) / 3_600_000, 24);

  const ticketB = makeTicket('GRV-B', 'CAT-02');
  const resB = applyEscalationTransition({
    ticket: ticketB,
    existingEvents: [],
    triggerKey: 'GRV-B:t2',
    reason: 'Missed Tier 1',
    nowMs: baseMs,
    escalationHoursOverride: 72,
  });
  assert.equal(resB.applied, true);
  assert.equal((Date.parse(ticketB.escalation_deadline_at!) - baseMs) / 3_600_000, 36);

  const ticketFallback = makeTicket('GRV-FB', 'CAT-03');
  const resFb = applyEscalationTransition({
    ticket: ticketFallback,
    existingEvents: [],
    triggerKey: 'GRV-FB:t2',
    reason: 'Missed Tier 1',
    nowMs: baseMs,
    escalationHoursOverride: undefined,
  });
  assert.equal(resFb.applied, true);
  assert.equal((Date.parse(ticketFallback.escalation_deadline_at!) - baseMs) / 3_600_000, 48);
});
