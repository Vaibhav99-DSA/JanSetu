import assert from 'node:assert/strict';
import test from 'node:test';
import { provideChatContext } from './contextProvider';
import type { ChatContextSource } from './types';

function fakeStore() {
  return {
    getPublicContext: () => ({ features: ['Register and track grievances'], departments: [{ name: 'Water', talukas: ['A'] }], categories: [{ name: 'Water', subcategory: 'Supply', department: 'Water', slaDays: 4, sensitive: false }], activePolicy: { version: 2, summary: 'Active policy summary' } }),
    getCitizenComplaints: () => [{ reference: 'JS-AAAA-BBBB', status: 'open', category: 'Water' }],
    getOfficerComplaint: (reference: string) => reference.toUpperCase() === 'JS-CCCC-DDDD' ? { reference: 'JS-CCCC-DDDD', status: 'in_progress' } : undefined,
  } as unknown as ChatContextSource;
}

test('citizen context contains their own complaint summary only', () => {
  const context = provideChatContext(fakeStore(), { role: 'citizen', citizenId: 'citizen-1', message: 'status?' });
  const complaints = context.facts.ownComplaints as Array<Record<string, unknown>>;
  assert.deepEqual(complaints.map((item) => item.reference), ['JS-AAAA-BBBB']);
  assert.equal('requestedComplaint' in context.facts, false);
});

test('officer context only looks up an explicitly mentioned tracking reference', () => {
  const context = provideChatContext(fakeStore(), { role: 'officer', message: 'Please explain JS-CCCC-DDDD' });
  assert.equal((context.facts.requestedComplaint as { reference: string }).reference, 'JS-CCCC-DDDD');
});

test('guest context has no complaint records and a citizen reference is not exposed', () => {
  const context = provideChatContext(fakeStore(), { role: 'guest', message: 'Please look up JS-AAAA-BBBB' });
  assert.equal('ownComplaints' in context.facts, false);
  assert.equal('requestedComplaint' in context.facts, false);
});
