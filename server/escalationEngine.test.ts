import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_DEPARTMENTS } from '../src/core/csvSeed';
import type { EscalationEvent, Ticket } from '../src/core/types';
import { applyEscalationTransition } from './escalationEngine';

test('Extension 07: Tier 1 -> Tier 2 -> Tier 3 -> Human Intervention with idempotency', () => {
  const ticket = {
    ref_number: 'GRV-2026-3001',
    department_id: 'DEPT-01',
    department_name: 'Water Supply',
    assigned_officer: 'Duty Officer A',
    status: 'disputed',
    sla_prediction: { sla_days: 3 },
  } as unknown as Ticket;

  const events: EscalationEvent[] = [];
  const dept = SEED_DEPARTMENTS[0];

  // Tier 1 assignment on dispute
  const t1 = applyEscalationTransition({
    ticket,
    department: dept,
    existingEvents: events,
    triggerKey: 'GRV-2026-3001:dispute_tier1',
    reason: 'Citizen disputed resolution',
    forceTier: 1,
  });
  assert.equal(t1.applied, true);
  assert.equal(ticket.escalation_level, 1);
  if (t1.event) events.push(t1.event);

  // Duplicate triggerKey must be ignored
  const dup = applyEscalationTransition({
    ticket,
    department: dept,
    existingEvents: events,
    triggerKey: 'GRV-2026-3001:dispute_tier1',
    reason: 'Duplicate',
    forceTier: 1,
  });
  assert.equal(dup.applied, false);

  // Tier 1 -> Tier 2 (Supervisor)
  const t2 = applyEscalationTransition({
    ticket,
    department: dept,
    existingEvents: events,
    triggerKey: 'GRV-2026-3001:sla_miss_tier_1',
    reason: 'Duty officer missed deadline',
  });
  assert.equal(t2.applied, true);
  assert.equal(ticket.escalation_level, 2);
  assert.equal(ticket.status, 'escalated');
  if (t2.event) events.push(t2.event);

  // Tier 2 -> Tier 3 (Senior Officer)
  const t3 = applyEscalationTransition({
    ticket,
    department: dept,
    existingEvents: events,
    triggerKey: 'GRV-2026-3001:sla_miss_tier_2',
    reason: 'Supervisor missed deadline',
  });
  assert.equal(t3.applied, true);
  assert.equal(ticket.escalation_level, 3);
  if (t3.event) events.push(t3.event);

  // Tier 3 missed deadline -> Human Intervention
  const t4 = applyEscalationTransition({
    ticket,
    department: dept,
    existingEvents: events,
    triggerKey: 'GRV-2026-3001:sla_miss_tier_3',
    reason: 'Senior officer missed deadline',
  });
  assert.equal(t4.applied, true);
  assert.equal(t4.humanInterventionTriggered, true);
  assert.equal(ticket.requires_human_intervention, true);
  assert.equal(ticket.status, 'human_review_hold');
});
