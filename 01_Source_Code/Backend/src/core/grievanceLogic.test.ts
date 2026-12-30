import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEED_CATEGORIES,
  generateHistoricalGrievances,
  categoriesToCsv,
} from './csvSeed';
import {
  parseCsv,
  retrieveSimilarCases,
  evaluatePolicyGate,
  detectDuplicateGroup,
  predictSlaRisk,
  transitionTicketStatus,
} from './grievanceLogic';
import type { Ticket } from './types';

test('CSV serializer and parser roundtrip preserves quoted fields and 30 categories', () => {
  const csv = categoriesToCsv(SEED_CATEGORIES);
  const rows = parseCsv(csv);
  assert.equal(rows.length, 31); // header + 30 categories
  assert.equal(rows[1][0], 'CAT-01');
  assert.equal(rows[14][6], 'true'); // CAT-14 sensitive
  assert.equal(rows[14][7], 'true'); // CAT-14 identity hidden
});

test('Policy gate strictly blocks auto-close for sensitive cases and masks identity', () => {
  const briberyCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-16')!;
  const result = evaluatePolicyGate({
    category: briberyCat,
    confidence: 0.96,
    rawText: 'Clerk demanded bribe in Degloor office, keep my name hidden.',
    refSeed: 'GRV-2026-1099',
    citizenName: 'Sunita Rao',
  });
  assert.equal(result.allowed_auto_action, false);
  assert.equal(result.action, 'human_review_hold');
  assert.equal(result.is_sensitive, true);
  assert.equal(result.identity_hidden, true);
  assert.match(result.masked_citizen_id, /^ANON-\d+$/);
});

test('Policy gate allows auto-resolve only for high-confidence non-sensitive auto-allowed category', () => {
  const lightCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-01')!;
  const high = evaluatePolicyGate({
    category: lightCat,
    confidence: 0.89,
    rawText: 'LED streetlight pole 12 is off near Station Road Nanded.',
    refSeed: 'GRV-2026-1100',
    citizenName: 'Ramesh D',
  });
  assert.equal(high.allowed_auto_action, true);
  assert.equal(high.action, 'auto_resolve');

  const low = evaluatePolicyGate({
    category: lightCat,
    confidence: 0.62,
    rawText: 'Something dark near road.',
    refSeed: 'GRV-2026-1101',
  });
  assert.equal(low.allowed_auto_action, false);
  assert.equal(low.action, 'human_review_hold');
});

test('Policy gate catches sensitive keywords even when classifier picks a routine category', () => {
  const certCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-29')!;
  const result = evaluatePolicyGate({
    category: certCat,
    confidence: 0.92,
    rawText: 'ई-सेवा केंद्र में प्रमाण पत्र के लिए रिश्वत की मांग हुई, मेरा नाम गुप्त रखें',
    refSeed: 'GRV-2026-1102',
  });
  assert.equal(result.is_sensitive, true);
  assert.equal(result.action, 'human_review_hold');
  assert.equal(result.identity_hidden, true);
});

test('RAG retrieves top-k cross-lingual historical cases from 800-row archive', () => {
  const history = generateHistoricalGrievances(800);
  assert.equal(history.length, 800);

  const hits = retrieveSimilarCases({
    queryText: 'नांदेड मध्ये पिण्याच्या पाण्याची पाईपलाईन फुटली आहे',
    categoryId: 'CAT-03',
    taluka: 'Nanded',
    history,
    topK: 4,
  });
  assert.equal(hits.length, 4);
  assert.equal(hits[0].category_id, 'CAT-03');
  assert.ok(hits[0].similarity > 0.35);
});

test('Duplicate detection clusters matching complaint in same taluka and time window', () => {
  const existing: Ticket = {
    ref_number: 'GRV-2026-0901',
    created_at: '2026-12-26T08:00:00Z',
    updated_at: '2026-12-26T08:00:00Z',
    status: 'open',
    language: 'en',
    input_mode: 'text',
    raw_text: 'Major drinking water pipeline burst near Main Market Road in Nanded Ward 4.',
    description: 'Pipeline burst flooding Main Market Road.',
    ai_summary: 'Water pipe burst in Nanded Ward 4',
    category_id: 'CAT-03',
    category_name: 'Water Supply',
    subcategory: 'Pipeline Leakage',
    department_id: 'DEPT-02',
    department_name: 'Water Supply & Pipeline Board',
    assigned_officer: 'Junior Engineer (Water)',
    taluka: 'Nanded',
    locality: 'Ward 4 Main Market Road',
    urgency: 'high',
    sentiment: 'urgent',
    confidence: 0.91,
    citizen_display_name: 'Amit Joshi',
    citizen_contact_masked: '+91-*****-3301',
    is_sensitive: false,
    identity_hidden: false,
    root_incident_id: 'INC-2026-001',
    policy_gate: evaluatePolicyGate({
      category: SEED_CATEGORIES[2],
      confidence: 0.91,
      rawText: 'pipeline burst',
      refSeed: 'GRV-2026-0901',
    }),
    rag_evidence: [],
    sla_prediction: {
      sla_days: 2,
      sla_hours: 48,
      elapsed_hours: 2,
      historical_avg_hours: 34,
      historical_p90_hours: 52,
      remaining_hours: 46,
      predicted_total_hours: 34,
      risk_level: 'nominal',
      alert_message: 'ok',
    },
    trace_id: 'TRC-001',
    dispute_count: 0,
  };

  const sameMatch = detectDuplicateGroup({
    text: 'Drinking water pipeline leak flooding Main Market Road Nanded Ward 4',
    categoryId: 'CAT-03',
    taluka: 'Nanded',
    createdAtIso: '2026-12-26T14:00:00Z',
    existingTickets: [existing],
    existingGroups: [],
  });
  assert.equal(sameMatch.isDuplicate, true);
  assert.equal(sameMatch.matchedTicket?.ref_number, 'GRV-2026-0901');

  const diffTaluka = detectDuplicateGroup({
    text: 'Drinking water pipeline leak flooding Main Market Road',
    categoryId: 'CAT-03',
    taluka: 'Kinwat',
    createdAtIso: '2026-12-26T14:00:00Z',
    existingTickets: [existing],
    existingGroups: [],
  });
  assert.equal(diffTaluka.isDuplicate, false);
});

test('Predictive SLA escalates to breach_likely under duplicate surge or aging', () => {
  const history = generateHistoricalGrievances(800);
  const waterCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-03')!;

  const surge = predictSlaRisk({
    category: waterCat,
    taluka: 'Nanded',
    elapsedHours: 14,
    history,
    duplicateClusterSize: 3,
  });
  assert.equal(surge.risk_level, 'breach_likely');
  assert.match(surge.alert_message, /3 linked tickets/);

  const aged = predictSlaRisk({
    category: waterCat,
    taluka: 'Nanded',
    elapsedHours: 44,
    history,
    duplicateClusterSize: 1,
  });
  assert.equal(aged.risk_level, 'breach_likely');
});

test('Dispute state machine reopens resolved tickets and blocks AI auto-closing sensitive cases', () => {
  const sensitiveCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-14')!;
  const sensitiveTicket = {
    ref_number: 'GRV-2026-0950',
    status: 'human_review_hold',
    is_sensitive: true,
    category_id: sensitiveCat.category_id,
  } as Ticket;

  const blocked = transitionTicketStatus({
    ticket: sensitiveTicket,
    action: 'resolve',
    actor: 'AI_SYSTEM',
    reason: 'Auto close attempt',
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error ?? '', /never be auto-closed/i);

  const resolvedTicket = {
    ref_number: 'GRV-2026-0951',
    status: 'auto_resolved',
    is_sensitive: false,
  } as Ticket;

  const missingReason = transitionTicketStatus({
    ticket: resolvedTicket,
    action: 'dispute',
    actor: 'CITIZEN',
    reason: 'no',
  });
  assert.equal(missingReason.ok, false);

  const disputed = transitionTicketStatus({
    ticket: resolvedTicket,
    action: 'dispute',
    actor: 'CITIZEN',
    reason: 'The streetlight is still dark near pole 12 tonight.',
  });
  assert.equal(disputed.ok, true);
  assert.equal(disputed.nextStatus, 'disputed');
});

test('Policy gate catches Romanized Hindi and Marathi sensitive keywords even on routine categories', () => {
  const lightCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-01')!;
  const cases = [
    'Clerk ne rishwat maangi aur mera naam gupt rakho',
    'Talathi office madhe laach magitli',
    'Bus stand jawal chedchad hot aahe',
    'Officer dhamki de raha hai',
    'Dahej ke liye pareshan kar rahe hain',
  ];

  for (const [idx, rawText] of cases.entries()) {
    const res = evaluatePolicyGate({
      category: lightCat,
      confidence: 0.95,
      rawText,
      refSeed: `GRV-2026-120${idx}`,
    });
    assert.equal(res.is_sensitive, true, `Expected sensitive=true for: ${rawText}`);
    assert.equal(res.action, 'human_review_hold', `Expected hold for: ${rawText}`);
    assert.equal(res.allowed_auto_action, false);
  }
});

test('Identity-hidden flag triggers for Romanized confidentiality requests', () => {
  const lightCat = SEED_CATEGORIES.find((c) => c.category_id === 'CAT-01')!;
  const res = evaluatePolicyGate({
    category: lightCat,
    confidence: 0.92,
    rawText: 'Streetlight issue report, please keep my naam gupt',
    refSeed: 'GRV-2026-1299',
  });
  assert.equal(res.identity_hidden, true);
});

