import type { ChatContext, ChatContextSource } from './types';

function findReference(message: string): string | undefined {
  return message.match(/\bJS[-\s]?[A-Z0-9]{4}[-\s]?[A-Z0-9]{4}\b/i)?.[0];
}

export function provideChatContext(
  store: ChatContextSource,
  identity: { role: 'guest' | 'citizen' | 'officer'; citizenId?: string; message: string },
): ChatContext {
  const facts: Record<string, unknown> = { ...store.getPublicContext() };

  if (identity.role === 'citizen' && identity.citizenId) {
    facts.ownComplaints = store.getCitizenComplaints(identity.citizenId).slice(0, 10);
  }
  if (identity.role === 'officer') {
    const reference = findReference(identity.message);
    if (reference) facts.requestedComplaint = store.getOfficerComplaint(reference);
  }

  return { role: identity.role, facts };
}
