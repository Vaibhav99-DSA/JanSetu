import assert from 'node:assert/strict';
import test from 'node:test';
import { GrievanceStore } from './store';
import type { DraftComplaint } from '../src/core/types';

function makeDraft(overrides?: Partial<DraftComplaint>): DraftComplaint {
  return {
    draft_id: `DRF-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    language: 'en',
    raw_text: 'Streetlight not working near Main Chowk for 4 days.',
    input_mode: 'text',
    category_id: 'CAT-STLIGHT',
    category_name: 'Street Lighting',
    subcategory: 'Non-functional pole',
    description: 'Streetlight not working near Main Chowk for 4 days.',
    taluka: 'Pune City',
    locality: 'Main Chowk',
    urgency: 'medium',
    sentiment: 'calm',
    confidence: 0.9,
    missing_details: [],
    ai_summary: 'Non-functional streetlight near Main Chowk.',
    citizen_name: 'Supplied Secret Name',
    citizen_contact: '+91-99999-88888',
    ...overrides,
  };
}

test('Anonymous submission strips PII, has no citizen_id, and supports tracking-code lookup', async () => {
  const store = new GrievanceStore();
  await store.init();

  try {
    const { ticket, trackingCode } = await store.insertTicketFromDraft(makeDraft(), {
      submissionMode: 'anonymous',
      citizenId: 'CIT-SHOULD-BE-DROPPED',
      modelName: 'deterministic-policy',
      deferLangfuseSync: true,
    });

    // Returned ticket must be sanitized.
    assert.equal(ticket.submission_mode, 'anonymous');
    assert.equal(ticket.citizen_id, undefined);
    assert.equal(ticket.citizen_display_name, 'Anonymous Citizen');
    assert.equal(ticket.citizen_contact_masked, 'ANONYMOUS');
    assert.equal(
      (ticket as { citizen_access_hash?: string }).citizen_access_hash,
      undefined,
    );

    // Internal record must have no citizen ID but must have a tracking hash.
    const internalTicket = store.getTicket(ticket.ref_number);
    assert.ok(internalTicket);
    assert.equal(internalTicket.submission_mode, 'anonymous');
    assert.equal(internalTicket.citizen_id, undefined);
    assert.equal(internalTicket.citizen_display_name, 'Anonymous Citizen');
    assert.equal(internalTicket.citizen_contact_masked, 'ANONYMOUS');

    assert.ok(trackingCode.startsWith('JS-'));
    assert.ok(internalTicket.citizen_access_hash);
    assert.notEqual(internalTicket.citizen_access_hash, trackingCode);

    // Valid tracking code retrieves the complaint.
    const tracked = store.trackCitizenTicket(ticket.ref_number, trackingCode);
    assert.ok(tracked);
    assert.equal(tracked?.ref_number
, ticket.ref_number);
    assert.equal(tracked?.submission_mode, 'anonymous');
    assert.equal(tracked?.citizen_id, undefined);

    const invalidTracked = store.trackCitizenTicket(
      ticket.ref_number,
      'JS-0000-0000',
    );
    assert.equal(invalidTracked, null);

    const state = store.getAppState();
    const stateTicket = state.tickets.find(
      (t) => t.ref_number === ticket.ref_number,
    );
    assert.ok(stateTicket);
    assert.equal(
      (stateTicket as { citizen_access_hash?: string }).citizen_access_hash,
      undefined,
    );
    assert.equal(
      (stateTicket as { citizen_id?: string }).citizen_id,
      undefined,
    );
  } finally {
    await store.close();
  }
});

test('Registered submission stays linked internally while officer view hides identity', async () => {
  const store = new GrievanceStore();
  await store.init();

  try {
    const { ticket } = await store.insertTicketFromDraft(
      makeDraft({
        citizen_name: 'Ramesh Patil',
        citizen_contact: '+91-98220-12345',
      }),
      {
        submissionMode: 'registered',
        citizenId: 'CIT-OWNER-1',
        modelName: 'deterministic-policy',
        deferLangfuseSync: true,
      },
    );

    const internalTicket = store.getTicket(ticket.ref_number);
    assert.ok(internalTicket);
    assert.equal(internalTicket.submission_mode, 'registered');
    assert.equal(internalTicket.citizen_id, 'CIT-OWNER-1');

    const citizenTickets = store.getCitizenTickets('CIT-OWNER-1');
    assert.ok(
      citizenTickets.some((t) => t.ref_number === ticket.ref_number),
    );

    assert.equal(ticket.submission_mode, 'registered');
    assert.equal(ticket.citizen_id, undefined);
    assert.equal(
      (ticket as { citizen_access_hash?: string }).citizen_access_hash,
      undefined,
    );
    assert.notEqual(ticket.citizen_display_name, 'Ramesh Patil');
    assert.equal(ticket.citizen_contact_masked, 'HIDDEN-FOR-PRIVACY');

    const officerTicket = store.sanitizeTicketForOfficer(internalTicket);
    assert.equal(officerTicket.citizen_id, undefined);
    assert.equal(
      (officerTicket as { citizen_access_hash?: string }).citizen_access_hash,
      undefined,
    );
    assert.notEqual(officerTicket.citizen_display_name, 'Ramesh Patil');
    assert.equal(officerTicket.citizen_contact_masked, 'HIDDEN-FOR-PRIVACY');

    const state = store.getAppState();
    const stateTicket = state.tickets.find(
      (t) => t.ref_number === ticket.ref_number,
    );
    assert.ok(stateTicket);
    assert.equal(stateTicket.citizen_id, undefined);
    assert.equal(
      (stateTicket as { citizen_access_hash?: string }).citizen_access_hash,
      undefined,
    );
    assert.notEqual(stateTicket.citizen_display_name, 'Ramesh Patil');

    const waNotif = state.notifications.find(
      (n) =>
        n.ticket_ref === ticket.ref_number && n.channel === 'whatsapp',
    );
    if (waNotif) {
      assert.equal(waNotif.recipient, 'HIDDEN-FOR-PRIVACY');
    }
  } finally {
    await store.close();
  }
});
