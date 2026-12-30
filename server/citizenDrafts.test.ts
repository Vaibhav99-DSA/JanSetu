import assert from 'node:assert/strict';
import test from 'node:test';
import type { DraftComplaint } from '../src/core/types';
import { createCitizenSession, verifyCitizenSession } from './auth';
import { GrievanceStore } from './store';

const makeDraft = (id: string, desc: string): DraftComplaint => ({
  draft_id: id,
  language: 'en',
  raw_text: desc,
  input_mode: 'text',
  category_id: 'CAT-01',
  category_name: 'Water Supply',
  subcategory: 'Pipeline Leakage',
  description: desc,
  taluka: 'Nanded',
  locality: 'Ward 4',
  urgency: 'medium',
  sentiment: 'calm',
  confidence: 0.9,
  missing_details: [],
  ai_summary: desc,
});

test('Extension 05 Phase 1: citizen drafts CRUD, upsert, and cross-citizen 403 isolation', async () => {
  const store = new GrievanceStore();
  const citizenA = 'CIT-A-1';
  const citizenB = 'CIT-B-2';

  // Unauthenticated session check
  assert.equal(verifyCitizenSession(undefined), null);
  const sessA = createCitizenSession(citizenA, 'a@example.com');
  assert.equal(verifyCitizenSession(`jansetu_citizen_session=${sessA.token}`)?.citizenId, citizenA);

  // Citizen A creates draft
  const d1 = makeDraft('DRF-TEST-1', 'Initial water leak');
  const created = await store.saveCitizenDraft(citizenA, d1);
  assert.equal(created.ok, true);
  assert.equal(store.listCitizenDrafts(citizenA).length, 1);

  // Citizen A updates same draft_id -> no duplicate
  const updated = await store.saveCitizenDraft(citizenA, makeDraft('DRF-TEST-1', 'Updated water leak'));
  assert.equal(updated.ok, true);
  assert.equal(store.listCitizenDrafts(citizenA).length, 1);
  assert.equal(store.getCitizenDraft(citizenA, 'DRF-TEST-1')?.draft.description, 'Updated water leak');

  // Citizen B cannot see, overwrite, or delete Citizen A's draft
  assert.equal(store.listCitizenDrafts(citizenB).length, 0);
  assert.equal(store.getCitizenDraft(citizenB, 'DRF-TEST-1'), null);

  const overwriteAttempt = await store.saveCitizenDraft(citizenB, makeDraft('DRF-TEST-1', 'Hijack'));
  assert.equal(overwriteAttempt.ok, false);
  if (!overwriteAttempt.ok) assert.equal(overwriteAttempt.status, 403);

  const deleteAttempt = await store.deleteCitizenDraft(citizenB, 'DRF-TEST-1');
  assert.equal(deleteAttempt.ok, false);
  assert.equal(deleteAttempt.status, 403);

  // Citizen A deletes own draft
  const delOk = await store.deleteCitizenDraft(citizenA, 'DRF-TEST-1');
  assert.equal(delOk.ok, true);
  assert.equal(store.listCitizenDrafts(citizenA).length, 0);
});
