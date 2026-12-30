import { parseCsv } from '../src/core/grievanceLogic';

export interface SnapshotFieldDef {
  field_id: string;
  prompt: string;
  type: 'text' | 'integer' | 'boolean' | 'enum';
  constraint: string;
}

export interface SnapshotLocalRule {
  category_id: string;
  taluka: string;
  department_id: string;
  sla_days: number;
  require_review: boolean;
}

export interface SnapshotCategory {
  category_id: string;
  category: string;
  subcategory: string;
  responsible_department_id: string;
  responsible_department: string;
  sla_days: number;
  sensitive: boolean;
  identity_hiding: boolean;
  auto_resolution_allowed: boolean;
  required_fields: string[];
  evidence_mode?: string;
  escalation_hours?: string;
}

export interface PolicySnapshot {
  version: number;
  departments: Array<{ department_id: string; department_name: string }>;
  categories: SnapshotCategory[];
  local_rules: SnapshotLocalRule[];
  fields: SnapshotFieldDef[];
}

function parseCsvByHeader(csvText: string): Array<Record<string, string>> {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows = parseCsv(clean);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (r[i] ?? '').trim();
    });
    return obj;
  });
}

function parseBool(val: string): boolean | null {
  if (/^true$/i.test(val)) return true;
  if (/^false$/i.test(val)) return false;
  return null;
}

export function validateAndBuildSnapshot(params: {
  version: number;
  departmentCsv: string;
  categoryCsv: string;
  localRulesCsv: string;
  fieldsCsv: string;
}):
  | { ok: true; snapshot: PolicySnapshot }
  | { ok: false; file: string; row: number; error: string } {
  const deptRows = parseCsvByHeader(params.departmentCsv);
  const deptIds = new Set<string>();
  const departments: Array<{ department_id: string; department_name: string }> = [];

  for (let i = 0; i < deptRows.length; i++) {
    const r = deptRows[i];
    if (!r.department_id) {
      return { ok: false, file: 'department_directory.csv', row: i + 2, error: 'Missing department_id.' };
    }
    if (deptIds.has(r.department_id)) {
      return { ok: false, file: 'department_directory.csv', row: i + 2, error: `Duplicate department_id "${r.department_id}".` };
    }
    deptIds.add(r.department_id);
    departments.push({ department_id: r.department_id, department_name: r.department_name || r.department_id });
  }

  const fieldRows = parseCsvByHeader(params.fieldsCsv);
  const fieldIds = new Set<string>();
  const fields: SnapshotFieldDef[] = [];
  for (let i = 0; i < fieldRows.length; i++) {
    const r = fieldRows[i];
    if (!r.field_id || !['text', 'integer', 'boolean', 'enum'].includes(r.type)) {
      return { ok: false, file: 'fields.csv', row: i + 2, error: `Invalid field definition "${r.field_id}".` };
    }
    if (fieldIds.has(r.field_id)) {
      return { ok: false, file: 'fields.csv', row: i + 2, error: `Duplicate field_id "${r.field_id}".` };
    }
    fieldIds.add(r.field_id);
    fields.push({
      field_id: r.field_id,
      prompt: r.prompt,
      type: r.type as SnapshotFieldDef['type'],
      constraint: r.constraint ?? '',
    });
  }

  const catRows = parseCsvByHeader(params.categoryCsv);
  const catIds = new Set<string>();
  const categories: SnapshotCategory[] = [];
  for (let i = 0; i < catRows.length; i++) {
    const r = catRows[i];
    if (!r.category_id) {
      return { ok: false, file: 'grievance_category_master.csv', row: i + 2, error: 'Missing category_id.' };
    }
    if (catIds.has(r.category_id)) {
      return { ok: false, file: 'grievance_category_master.csv', row: i + 2, error: `Duplicate category_id "${r.category_id}".` };
    }
    if (!deptIds.has(r.responsible_department_id)) {
      return { ok: false, file: 'grievance_category_master.csv', row: i + 2, error: `Unknown responsible_department_id "${r.responsible_department_id}".` };
    }
    const sla = Number(r.sla_days);
    if (!Number.isInteger(sla) || sla <= 0) {
      return { ok: false, file: 'grievance_category_master.csv', row: i + 2, error: `Invalid non-positive sla_days "${r.sla_days}".` };
    }
    const sensitive = parseBool(r.sensitive) ?? false;
    const identityHiding = parseBool(r.identity_hiding) ?? false;
    const autoAllowed = parseBool(r.auto_resolution_allowed) ?? false;
    if ((sensitive || identityHiding) && autoAllowed) {
      return {
        ok: false,
        file: 'grievance_category_master.csv',
        row: i + 2,
        error: `Unsafe closure rule: protected category "${r.category_id}" cannot have auto_resolution_allowed=True.`,
      };
    }
    const reqFields = r.required_fields
      ? r.required_fields.split('|').map((s) => s.trim()).filter(Boolean)
      : [];
    for (const fId of reqFields) {
      if (!fieldIds.has(fId)) {
        return {
          ok: false,
          file: 'grievance_category_master.csv',
          row: i + 2,
          error: `Unknown required_field "${fId}" not found in fields.csv.`,
        };
      }
    }
    catIds.add(r.category_id);
    categories.push({
      category_id: r.category_id,
      category: r.category,
      subcategory: r.subcategory,
      responsible_department_id: r.responsible_department_id,
      responsible_department: r.responsible_department,
      sla_days: sla,
      sensitive,
      identity_hiding: identityHiding,
      auto_resolution_allowed: autoAllowed,
      required_fields: reqFields,
      evidence_mode: r.evidence_mode || undefined,
      escalation_hours: r.escalation_hours || undefined,
    });
  }

  const ruleRows = parseCsvByHeader(params.localRulesCsv);
  const ruleKeys = new Set<string>();
  const localRules: SnapshotLocalRule[] = [];
  for (let i = 0; i < ruleRows.length; i++) {
    const r = ruleRows[i];
    if (!catIds.has(r.category_id)) {
      return { ok: false, file: 'local_rules.csv', row: i + 2, error: `Unknown category_id "${r.category_id}".` };
    }
    if (!deptIds.has(r.department_id)) {
      return { ok: false, file: 'local_rules.csv', row: i + 2, error: `Unknown department_id "${r.department_id}".` };
    }
    const sla = Number(r.sla_days);
    if (!Number.isInteger(sla) || sla <= 0) {
      return { ok: false, file: 'local_rules.csv', row: i + 2, error: `Invalid sla_days "${r.sla_days}".` };
    }
    const key = `${r.category_id}::${r.taluka.toLowerCase()}`;
    if (ruleKeys.has(key)) {
      return { ok: false, file: 'local_rules.csv', row: i + 2, error: `Duplicate local rule for (${r.category_id}, ${r.taluka}).` };
    }
    ruleKeys.add(key);
    localRules.push({
      category_id: r.category_id,
      taluka: r.taluka,
      department_id: r.department_id,
      sla_days: sla,
      require_review: parseBool(r.require_review) ?? false,
    });
  }

  return {
    ok: true,
    snapshot: { version: params.version, departments, categories, local_rules: localRules, fields },
  };
}

export function evaluateLocalRule(
  categoryId: string,
  taluka: string,
  localRules: SnapshotLocalRule[],
): SnapshotLocalRule | null {
  return (
    localRules.find(
      (r) => r.category_id === categoryId && r.taluka.toLowerCase() === taluka.trim().toLowerCase(),
    ) ?? null
  );
}

export function validateFieldAnswers(
  requiredFieldIds: string[],
  fields: SnapshotFieldDef[],
  answers: Record<string, unknown>,
): { ok: true } | { ok: false; missingOrInvalid: string[] } {
  const fieldMap = new Map(fields.map((f) => [f.field_id, f]));
  const bad: string[] = [];

  for (const fId of requiredFieldIds) {
    const def = fieldMap.get(fId);
    if (!def) continue;
    const val = answers[fId];
    if (def.type === 'text') {
      if (typeof val !== 'string' || val.trim().length === 0) bad.push(fId);
    } else if (def.type === 'boolean') {
      if (typeof val !== 'boolean') bad.push(fId);
    } else if (def.type === 'integer') {
      if (typeof val !== 'number' || !Number.isInteger(val)) {
        bad.push(fId);
      } else if (def.constraint.includes('..')) {
        const [minS, maxS] = def.constraint.split('..');
        if (val < Number(minS) || val > Number(maxS)) bad.push(fId);
      }
    } else if (def.type === 'enum') {
      const choices = def.constraint.split('|').map((s) => s.trim());
      if (typeof val !== 'string' || !choices.includes(val)) bad.push(fId);
    }
  }

  return bad.length === 0 ? { ok: true } : { ok: false, missingOrInvalid: bad };
}
