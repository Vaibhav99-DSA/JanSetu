import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CATEGORIES, SEED_DEPARTMENTS } from '../src/core/csvSeed';
import type { Ticket } from '../src/core/types';
import {
  createInitialV1Policy,
  getEffectiveCategories,
  getRequiredFieldsForCategory,
  recalculateTicketSlaForPolicy,
  validateSequentialPolicyUpdate,
} from './policyEngine';

const validCategoryIds = new Set(SEED_CATEGORIES.map((c) => c.category_id));
const validDepartmentIds = new Set(SEED_DEPARTMENTS.map((d) => d.department_id));

test('Extension 01: sequential V2 -> V3 -> V4 validation and invalid rejection', () => {
  const v1 = createInitialV1Policy(SEED_CATEGORIES);
  const history = [v1];

  // Skipped version V3 should be rejected
  const skipRes = validateSequentialPolicyUpdate({
    payload: { version: 3, label: 'V3', summary: 'Skip V2', category_overrides: [], required_fields: [] },
    history,
    validCategoryIds,
    validDepartmentIds,
  });
  assert.equal(skipRes.ok, false);
  if (!skipRes.ok) assert.equal(skipRes.status, 409);

  // Valid V2
  const v2Res = validateSequentialPolicyUpdate({
    payload: {
      version: 2,
      label: 'V2',
      summary: 'Update CAT-01 SLA',
      idempotency_key: 'v2-key',
      category_overrides: [{ category_id: 'CAT-01', sla_days: 2 }],
      required_fields: [],
    },
    history,
    validCategoryIds,
    validDepartmentIds,
  });
  assert.equal(v2Res.ok, true);

  // Idempotent replay of V2
  const v2Record = {
    ...v1,
    version: 2,
    status: 'active' as const,
    idempotency_key: 'v2-key',
  };
  const replayRes = validateSequentialPolicyUpdate({
    payload: {
      version: 2,
      label: 'V2',
      summary: 'Update CAT-01 SLA',
      idempotency_key: 'v2-key',
      category_overrides: [{ category_id: 'CAT-01', sla_days: 2 }],
      required_fields: [],
    },
    history: [{ ...v1, status: 'superseded' }, v2Record],
    validCategoryIds,
    validDepartmentIds,
  });
  assert.equal(replayRes.ok, true);
  if (replayRes.ok) assert.ok(replayRes.idempotentExisting);
});

test('Extension 01: SLA recalculation preserves ref_number and created_at', () => {
  const baseTicket = {
    ref_number: 'GRV-2026-1001',
    created_at: '2026-12-28T00:00:00.000Z',
    sla_prediction: {
      sla_days: 7,
      sla_hours: 168,
      elapsed_hours: 24,
      historical_avg_hours: 48,
      historical_p90_hours: 96,
      remaining_hours: 144,
      predicted_total_hours: 48,
      risk_level: 'nominal',
      alert_message: 'Nominal',
    },
  } as unknown as Ticket;

  const updatedCat = { ...SEED_CATEGORIES[0], sla_days: 2 };
  const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
  const res = recalculateTicketSlaForPolicy({ ticket: baseTicket, updatedCategory: updatedCat, nowMs });

  assert.equal(res.updated, true);
  assert.equal(baseTicket.ref_number, 'GRV-2026-1001');
  assert.equal(baseTicket.created_at, '2026-12-28T00:00:00.000Z');
  assert.equal(baseTicket.sla_prediction.sla_days, 2);
  assert.equal(baseTicket.sla_prediction.remaining_hours, 24);
});

test('Extension 01: dynamic required fields and effective categories', () => {
  const v1 = createInitialV1Policy(SEED_CATEGORIES);
  const v3 = {
    ...v1,
    version: 3,
    schema_config: {
      category_overrides: [{ category_id: 'CAT-01', sla_days: 2 }],
      required_fields: [
        {
          key: 'pole_number',
          label: 'Pole Number',
          question: 'What is the nearest streetlight pole number?',
          required: true,
          applies_to_categories: ['CAT-01'],
        },
      ],
    },
  };
  const cats = getEffectiveCategories(SEED_CATEGORIES, v3);
  assert.equal(cats.find((c) => c.category_id === 'CAT-01')?.sla_days, 2);
  const fields = getRequiredFieldsForCategory(v3, 'CAT-01');
  assert.equal(fields.length, 1);
  assert.equal(fields[0].key, 'pole_number');
});
