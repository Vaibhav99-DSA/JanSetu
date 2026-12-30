import type { SlaRiskLevel, SupportedLanguage, TicketStatus } from '../core/types';

export function formatStatusLabel(status: TicketStatus): string {
  switch (status) {
    case 'auto_resolved':
      return 'Dispatched';
    case 'human_review_hold':
      return 'Human Review Hold';
    case 'in_progress':
      return 'In Progress';
    case 'escalated':
      return 'Escalated';
    case 'resolved':
      return 'Resolved';
    case 'disputed':
      return 'Disputed · Reopened';
    case 'draft':
      return 'Draft';
    case 'open':
    default:
      return 'Open';
  }
}

export function statusTextColor(status: TicketStatus): string {
  switch (status) {
    case 'auto_resolved':
    case 'resolved':
      return 'text-emerald-700';
    case 'human_review_hold':
    case 'disputed':
    case 'escalated':
      return 'text-red-700';
    case 'in_progress':
      return 'text-blue-700';
    case 'open':
    default:
      return 'text-slate-700';
  }
}

export function slaRiskLabel(risk: SlaRiskLevel): string {
  switch (risk) {
    case 'breach_likely':
      return 'Breach Likely';
    case 'at_risk':
      return 'At Risk';
    case 'nominal':
    default:
      return 'On Track';
  }
}

export function slaRiskTextColor(risk: SlaRiskLevel): string {
  switch (risk) {
    case 'breach_likely':
      return 'text-red-700';
    case 'at_risk':
      return 'text-amber-700';
    case 'nominal':
    default:
      return 'text-emerald-700';
  }
}

export function languageLabel(lang: SupportedLanguage): string {
  switch (lang) {
    case 'mr':
      return 'Marathi (मराठी)';
    case 'hi':
      return 'Hindi (हिन्दी)';
    case 'en':
    default:
      return 'English';
  }
}

export function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export function formatRelativeAge(iso: string): string {
  const diffHours = Math.max(0, (Date.now() - Date.parse(iso)) / 3600000);
  if (diffHours < 1) {
    const mins = Math.max(1, Math.round(diffHours * 60));
    return `${mins}m ago`;
  }
  if (diffHours < 48) {
    return `${Math.round(diffHours)}h ago`;
  }
  return `${Math.round(diffHours / 24)}d ago`;
}
