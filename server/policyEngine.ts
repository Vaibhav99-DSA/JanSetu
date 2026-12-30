
import { z } from 'zod';
import type {
  GrievanceCategory,
  PolicyRequiredField,
  PolicyVersionRecord,
  Ticket,
} from '../src/core/types';

export const PolicyRequiredFieldSchema = z.object({
  key: z
    .string()
    .min(2)
    .max(64)
    .regex(
      /^[a-z][a-z0-9_]*$/,
      'Field key must be snake_case (lowercase letters, numbers, underscores).',
    ),
  label: z.string().min(2).max(120),
  question: z.string().min(5).max(300),
  required: z.boolean().default(true),
  applies_to_categories: z.array(z.string()).optional(),
});

export const PolicyCategoryOverrideSchema = z.object({
  category_id: z.string().min(1),
  department_id: z.string().min(1).optional(),
  sla_days: z.number().int().min(1).max(365).optional(),
  auto_resolve_allowed: z.boolean().optional(),
});

export const PolicyApplyPayloadSchema = z.object({
  version: z.number().int().min(2).max(100),
  label: z.string().min(2).max(120),
  summary: z.string().min(3).max(500),
  idempotency_key: z.string().min(4).max(128).optional(),
  category_overrides: z.array(PolicyCategoryOverrideSchema).default([]),
  required_fields: z.array(PolicyRequiredFieldSchema).default([]),
});

export type PolicyApplyPayload = z.infer<typeof PolicyApplyPayloadSchema>;

export function createInitialV1Policy(
  baseCategories: GrievanceCategory[],
): PolicyVersionRecord {
  return {
    version: 1,
    label: 'V1 — Baseline Master Policy',
    summary:
      'Initial policy seeded from grievance_category_master.csv and department_directory.csv.',
    status: 'active',
    applied_at: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    applied_by: 'system',
    idempotency_key: 'policy-v1-baseline',
    schema_config: {
      category_overrides: [],
      required_fields: [],
    },
    affected_tickets_count: 0,
  };
}

export function getEffectiveCategories(
  baseCategories: GrievanceCategory[],
  activePolicy: PolicyVersionRecord,
): GrievanceCategory[] {
  const overrides = activePolicy.schema_config?.category_overrides ?? [];

  if (overrides.length === 0) return baseCategories;

  const overrideMap = new Map(
    overrides.map((override) => [override.category_id, override]),
  );

  return baseCategories.map((category) => {
    const override = overrideMap.get(category.category_id);

    if (!override) return category;

    return {
      ...category,
      ...(override.department_id
        ? { department_id: override.department_id }
        : {}),
      ...(typeof override.sla_days === 'number'
        ? { sla_days: override.sla_days }
        : {}),
      ...(typeof override.auto_resolve_allowed === 'boolean'
        ? { auto_resolve_allowed: override.auto_resolve_allowed }
        : {}),
    };
  });
}

export function getRequiredFieldsForCategory(
  activePolicy: PolicyVersionRecord,
  categoryId?: string,
): PolicyRequiredField[] {
  const fields = activePolicy.schema_config?.required_fields ?? [];

  return fields.filter((field) => {
    if (!field.required) return false;

    if (
      !field.applies_to_categories ||
      field.applies_to_categories.length === 0
    ) {
      return true;
    }

    if (!categoryId) return true;

    return field.applies_to_categories.includes(categoryId);
  });
}

export function validateSequentialPolicyUpdate(params: {
  payload: unknown;
  history: PolicyVersionRecord[];
  validCategoryIds: Set<string>;
  validDepartmentIds: Set<string>;
}):
  | {
      ok: true;
      parsed: PolicyApplyPayload;
      idempotentExisting?: PolicyVersionRecord;
    }
  | {
      ok: false;
      status: number;
      error: string;
    } {
  const parsedResult = PolicyApplyPayloadSchema.safeParse(params.payload);

  if (!parsedResult.success) {
    const firstIssue = parsedResult.error.issues[0];

    return {
      ok: false,
      status: 400,
      error: `Invalid policy schema: ${
        firstIssue?.path.join('.') || 'payload'
      } — ${firstIssue?.message ?? 'validation failed'}`,
    };
  }

  const parsed = parsedResult.data;

  const active = params.history.find(
    (policy) => policy.status === 'active',
  );

  const currentVersion =
    active?.version ??
    Math.max(1, ...params.history.map((policy) => policy.version));

  const existingByKey = parsed.idempotency_key
    ? params.history.find(
        (policy) => policy.idempotency_key === parsed.idempotency_key,
      )
    : undefined;

  if (existingByKey) {
    return {
      ok: true,
      parsed,
      idempotentExisting: existingByKey,
    };
  }

  const existingByVersion = params.history.find(
    (policy) => policy.version === parsed.version,
  );

  if (existingByVersion) {
    return {
      ok: true,
      parsed,
      idempotentExisting: existingByVersion,
    };
  }

  if (parsed.version !== currentVersion + 1) {
    return {
      ok: false,
      status: 409,
      error: `Sequential version error: active policy is V${currentVersion}, so next version must be V${currentVersion + 1} (received V${parsed.version}). Previous V${currentVersion} remains active.`,
    };
  }

  for (const override of parsed.category_overrides) {
    if (!params.validCategoryIds.has(override.category_id)) {
      return {
        ok: false,
        status: 400,
        error: `Unknown category_id "${override.category_id}" in category_overrides. Previous V${currentVersion} remains active.`,
      };
    }

    if (
      override.department_id &&
      !params.validDepartmentIds.has(override.department_id)
    ) {
      return {
        ok: false,
        status: 400,
        error: `Unknown department_id "${override.department_id}" in category_overrides. Previous V${currentVersion} remains active.`,
      };
    }

    if (
      override.sla_days !== undefined &&
      (!Number.isInteger(override.sla_days) ||
        override.sla_days < 1 ||
        override.sla_days > 365)
    ) {
      return {
        ok: false,
        status: 400,
        error: `Invalid SLA days for category "${override.category_id}". Must be between 1 and 365. Previous V${currentVersion} remains active.`,
      };
    }
  }

  const requiredFieldKeys = new Set<string>();

  for (const field of parsed.required_fields) {
    if (requiredFieldKeys.has(field.key)) {
      return {
        ok: false,
        status: 400,
        error: `Duplicate required field key "${field.key}". Previous V${currentVersion} remains active.`,
      };
    }

    requiredFieldKeys.add(field.key);

    if (field.applies_to_categories) {
      for (const categoryId of field.applies_to_categories) {
        if (!params.validCategoryIds.has(categoryId)) {
          return {
            ok: false,
            status: 400,
            error: `Unknown category_id "${categoryId}" in required field "${field.key}". Previous V${currentVersion} remains active.`,
          };
        }
      }
    }
  }

  return {
    ok: true,
    parsed,
  };
}

/**
 * Recalculates SLA deadlines for open tickets using their ORIGINAL created_at timestamp,
 * preserving ref_number, created_at, and ticket age.
 */
export function recalculateTicketSlaForPolicy(params: {
  ticket: Ticket;
  updatedCategory: GrievanceCategory;
  nowMs?: number;
}): {
  updated: boolean;
  previousSlaDays: number;
  newSlaDays: number;
  previousRemainingHours: number;
  newRemainingHours: number;
} {
  const nowMs = params.nowMs ?? Date.now();
  const createdMs = Date.parse(params.ticket.created_at);

  const elapsedHours = Number.isFinite(createdMs)
    ? Math.max(
        0.1,
        Number(((nowMs - createdMs) / 3_600_000).toFixed(2)),
      )
    : params.ticket.sla_prediction.elapsed_hours;

  const previousSlaDays = params.ticket.sla_prediction.sla_days;
  const newSlaDays = params.updatedCategory.sla_days;
  const newSlaHours = newSlaDays * 24;

  const previousRemainingHours =
    params.ticket.sla_prediction.remaining_hours;

  const newRemainingHours = Number(
    (newSlaHours - elapsedHours).toFixed(1),
  );

  const changed = previousSlaDays !== newSlaDays;

  if (changed) {
    params.ticket.sla_prediction = {
      ...params.ticket.sla_prediction,
      sla_days: newSlaDays,
      sla_hours: newSlaHours,
      elapsed_hours: elapsedHours,
      remaining_hours: newRemainingHours,
      risk_level:
        newRemainingHours <= 0
          ? 'breach_likely'
          : newRemainingHours <= newSlaHours * 0.25
            ? 'at_risk'
            : 'nominal',
      alert_message:
        newRemainingHours <= 0
          ? `SLA breached after policy update (${newSlaDays}d target, ${elapsedHours}h elapsed).`
          : `SLA updated to ${newSlaDays}d (${newRemainingHours}h remaining from original submission).`,
    };
  }

  return {
    updated: changed,
    previousSlaDays,
    newSlaDays,
    previousRemainingHours,
    newRemainingHours,
  };
}
