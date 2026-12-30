import type { ComplaintIntelligenceResult, Department, DepartmentOfficerProfile } from '../src/core/types';

export interface ClassificationRoutingDecision {
  assignedDepartmentId?: string;
  requiresReview: boolean;
  reason: string;
}

export function validateAndRouteClassification(
  result: ComplaintIntelligenceResult,
  departments: Department[],
): ClassificationRoutingDecision {
  const department = departments.find(
    (item) => item.department_id.toLowerCase() === result.departmentId.trim().toLowerCase(),
  );
  const requiresReview = !department || result.requiresClarification || result.confidence < 0.65;
  return {
    assignedDepartmentId: department?.department_id,
    requiresReview,
    reason: !department
      ? 'The suggested department is not in the approved department list.'
      : result.requiresClarification
        ? 'The complaint needs clarification before routing.'
        : result.confidence < 0.65
          ? 'Classification confidence is below the automatic routing threshold.'
          : 'Classification matches an approved department.',
  };
}

export function assignEligibleOfficer(
  departmentId: string,
  taluka: string,
  categoryId: string,
  officers: DepartmentOfficerProfile[],
): { officer: DepartmentOfficerProfile | null; reason: string } {
  const eligible = officers
    .filter((officer) => {
      if (!officer.available || officer.department_id !== departmentId) return false;
      const coversTaluka = officer.wards.length === 0 || officer.wards.some((ward) => ward.toLowerCase() === taluka.toLowerCase());
      const coversCategory = officer.expertise_categories.length === 0 || officer.expertise_categories.includes(categoryId);
      return coversTaluka && coversCategory;
    })
    .sort((left, right) => left.active_workload - right.active_workload);
  const officer = eligible[0] ?? null;
  return {
    officer,
    reason: officer ? 'Assigned to the eligible officer with the lowest active workload.' : 'No available officer matches this department, taluka, and category.',
  };
}
