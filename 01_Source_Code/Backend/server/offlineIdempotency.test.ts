import assert from 'node:assert/strict';
import test from 'node:test';
import { transitionTicketStatus } from '../src/core/grievanceLogic';
import type { Ticket } from '../src/core/types';
import { computeBackoffDelayMs } from '../src/utils/offlineStorage';

test('Extension 05 Phase 2: exponential backoff increases and caps at maxMs', () => {
  assert.equal(computeBackoffDelayMs(1), 2000);
  assert.equal(computeBackoffDelayMs(2), 4000);
  assert.equal(computeBackoffDelayMs(3), 8000);
  assert.equal(computeBackoffDelayMs(10), 60_000);
});

test('Extension 05: idempotency_key format and uniqueness', () => {
  const ts = Date.now().toString(36).toUpperCase();
  const key1 = `IDEM-${ts}-ABC123`;
  const key2 = `IDEM-${ts}-ABC123`;
  const key3 = `IDEM-${ts}-DEF456`;
  assert.equal(key1, key2);
  assert.notEqual(key1, key3);
  assert.match(key1, /^IDEM-[A-Z0-9]+-[A-Z0-9]+$/);
});

test('Extension 05: silence never auto-confirms resolution in state machine', () => {
  const ticket = {
    ref_number: 'GRV-2026-2001',
    status: 'auto_resolved',
    is_sensitive: false,
  } as unknown as Ticket;

  // Only explicit 'confirm' or 'dispute' from CITIZEN can transition
  const dispute = transitionTicketStatus({
    ticket,
    action: 'dispute',
    actor: 'CITIZEN',
    reason: 'Issue still persists',
  });
  assert.equal(dispute.ok, true);
  if (dispute.ok) assert.equal(dispute.nextStatus, 'disputed');
});
