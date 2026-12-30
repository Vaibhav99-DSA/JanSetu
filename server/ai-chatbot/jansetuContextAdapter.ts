import type { GrievanceStore } from '../store';
import { provideChatContext } from './contextProvider';
import type { ChatContext, ChatIdentity } from './types';

/** Connects the reusable context boundary to JanSetu's existing authorized store. */
export function createJanSetuContextAdapter(store: GrievanceStore) {
  return (identity: ChatIdentity): ChatContext => provideChatContext({
    getPublicContext: () => {
      const departments = store.departments.map((department) => ({
        departmentId: department.department_id,
        name: department.department_name,
        talukas: department.talukas_covered,
      }));
      const names = new Map(departments.map((department) => [department.departmentId, department.name]));
      const policy = store.getActivePolicy();
      return {
        features: [
          'Citizen portal: register a grievance by text or voice, save drafts, track complaints with a reference and private tracking code, and view notifications.',
          'Officer workspace: review the officer queue, incident groups, traces and audit records, and grievance categories and department data.',
        ],
        departments: departments.map(({ name, talukas }) => ({ name, talukas })),
        categories: store.getEffectiveCategories().map((category) => ({
          name: category.category_name,
          subcategory: category.subcategory,
          department: names.get(category.department_id),
          slaDays: category.sla_days,
          sensitive: category.is_sensitive,
        })),
        activePolicy: { version: policy.version, summary: policy.summary },
      };
    },
    getCitizenComplaints: (citizenId) => store.getCitizenTickets(citizenId).map((ticket) => ({
      reference: ticket.ref_number,
      status: ticket.status,
      category: ticket.category_name,
      department: ticket.department_name,
      taluka: ticket.taluka,
      locality: ticket.locality,
      updatedAt: ticket.updated_at,
      slaDays: ticket.sla_days,
    })),
    getOfficerComplaint: (reference) => {
      const ticket = store.getTicket(reference);
      if (!ticket) return undefined;
      const authorizedTicket = store.sanitizeTicketForOfficer(ticket);
      return {
        reference: authorizedTicket.ref_number,
        status: authorizedTicket.status,
        category: authorizedTicket.category_name,
        subcategory: authorizedTicket.subcategory,
        department: authorizedTicket.department_name,
        taluka: authorizedTicket.taluka,
        locality: authorizedTicket.locality,
        urgency: authorizedTicket.urgency,
        updatedAt: authorizedTicket.updated_at,
        slaDays: authorizedTicket.sla_prediction?.sla_days,
        requiresHumanIntervention: authorizedTicket.requires_human_intervention ?? false,
      };
    },
  }, identity);
}
