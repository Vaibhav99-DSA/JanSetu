import crypto from 'crypto';
import type { Department, EscalationEvent, Ticket } from '../src/core/types';

export function resolveTierOwner(department: Department | undefined, ticket: Ticket, tier: 1 | 2 | 3): string {
  const deptName = department?.department_name ?? ticket.department_name;
  if (tier === 1) {
    return ticket.assigned_officer || department?.head_officer || `${deptName} Duty Officer`;
  }
  if (tier === 2) {
    return `${deptName} Supervisor`;
  }
  return `${deptName} Senior Officer`;
}

export const DEFAULT_PRIORITY_SLA_HOURS: Record<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW', number> = {
  CRITICAL: 4,
  HIGH: 24,
  MEDIUM: 72,
  LOW: 168,
};

export function calculatePriorityDeadlineIso(
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW',
  nowMs = Date.now(),
  customTargets?: Partial<Record<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW', number>>,
): string {
  const hours = customTargets?.[priority] ?? DEFAULT_PRIORITY_SLA_HOURS[priority];
  return new Date(nowMs + hours * 3_600_000).toISOString();
}

export function calculateTierDeadlineIso(
  tier: 1 | 2 | 3,
  slaDays: number,
  nowMs = Date.now(),
  escalationHoursOverride?: number,
): string {
  const defaultHours = tier === 1 ? Math.max(24, slaDays * 24) : tier === 2 ? 48 : 24;
  const hours =
    typeof escalationHoursOverride === 'number' && escalationHoursOverride > 0
      ? tier === 1
        ? escalationHoursOverride
        : tier === 2
          ? Math.max(12, Math.round(escalationHoursOverride / 2))
          : Math.max(12, Math.round(escalationHoursOverride / 4))
      : defaultHours;
  return new Date(nowMs + hours * 3_600_000).toISOString();
}

export function applyEscalationTransition(params: {
  ticket: Ticket;
  department?: Department;
  existingEvents: EscalationEvent[];
  triggerKey: string;
  reason: string;
  forceTier?: 1 | 2 | 3;
  nowMs?: number;
  escalationHoursOverride?: number;
}): {
  applied: boolean;
  event?: EscalationEvent;
  humanInterventionTriggered: boolean;
} {
  if (params.existingEvents.some((e) => e.trigger_key === params.triggerKey)) {
    return { applied: false, humanInterventionTriggered: false };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const currentTier = (params.ticket.escalation_level ?? 1) as 1 | 2 | 3;

  // If Tier 3 (Senior Officer) misses deadline, flag for human intervention
  if (!params.forceTier && currentTier === 3) {
    params.ticket.requires_human_intervention = true;
    params.ticket.status = 'human_review_hold';
    params.ticket.updated_at = nowIso;
    const event: EscalationEvent = {
      event_id: `ESC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      ticket_ref: params.ticket.ref_number,
      trigger_key: params.triggerKey,
      from_tier: 3,
      to_tier: 3,
      new_owner: resolveTierOwner(params.department, params.ticket, 3),
      new_deadline_at: params.ticket.escalation_deadline_at ?? nowIso,
      reason: `${params.reason} Senior Officer missed final deadline — flagged for human intervention.`,
      created_at: nowIso,
    };
    return { applied: true, event, humanInterventionTriggered: true };
  }

  const nextTier = params.forceTier ?? ((Math.min(3, currentTier + 1)) as 1 | 2 | 3);
  const newOwner = resolveTierOwner(params.department, params.ticket, nextTier);
  const newDeadlineAt = calculateTierDeadlineIso(
    nextTier,
    params.ticket.sla_prediction.sla_days,
    nowMs,
    params.escalationHoursOverride,
  );

  params.ticket.escalation_level = nextTier;
  params.ticket.assigned_officer = newOwner;
  params.ticket.escalation_deadline_at = newDeadlineAt;
  if (nextTier > 1) {
    params.ticket.status = 'escalated';
  }
  params.ticket.updated_at = nowIso;

  const event: EscalationEvent = {
    event_id: `ESC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    ticket_ref: params.ticket.ref_number,
    trigger_key: params.triggerKey,
    from_tier: currentTier,
    to_tier: nextTier,
    new_owner: newOwner,
    new_deadline_at: newDeadlineAt,
    reason: params.reason,
    created_at: nowIso,
  };

  return { applied: true, event, humanInterventionTriggered: false };
}
