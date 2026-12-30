import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  evaluateLocalRule,
  validateAndBuildSnapshot,
  validateFieldAnswers,
} from './policySnapshotLoader';

const LAB_DIR =
  'C:/Users/yashb/.gemini/antigravity/brain/ee01e8f9-6e53-4ace-9306-9f5660e1164e/scratch/policy_updates';

const hasLab = fs.existsSync(LAB_DIR);

test('Policy Snapshot Loader: validates V2, V3, V4 and rejects all 4 invalid_V3 files', { skip: !hasLab }, () => {
  for (const [ver, label, expectedCats] of [
    [2, 'V2', 40],
    [3, 'V3', 50],
    [4, 'V4', 60],
  ] as const) {
    const dir = path.join(LAB_DIR, label);
    const res = validateAndBuildSnapshot({
      version: ver,
      departmentCsv: fs.readFileSync(path.join(dir, 'department_directory.csv'), 'utf8'),
      categoryCsv: fs.readFileSync(path.join(dir, 'grievance_category_master.csv'), 'utf8'),
      localRulesCsv: fs.readFileSync(path.join(dir, 'local_rules.csv'), 'utf8'),
      fieldsCsv: fs.readFileSync(path.join(dir, 'fields.csv'), 'utf8'),
    });
    assert.equal(res.ok, true, `${label} should be valid`);
    if (res.ok) {
      assert.equal(res.snapshot.departments.length, 28);
      assert.equal(res.snapshot.categories.length, expectedCats);
    }
  }

  // All 4 invalid_V3 files must be rejected with file + row + reason
  const v3Dir = path.join(LAB_DIR, 'V3');
  const deptCsv = fs.readFileSync(path.join(v3Dir, 'department_directory.csv'), 'utf8');
  const rulesCsv = fs.readFileSync(path.join(v3Dir, 'local_rules.csv'), 'utf8');
  const fieldsCsv = fs.readFileSync(path.join(v3Dir, 'fields.csv'), 'utf8');

  for (const badFile of ['duplicate_id.csv', 'unknown_department.csv', 'unknown_field.csv', 'unsafe_closure.csv']) {
    const badCatCsv = fs.readFileSync(path.join(LAB_DIR, 'invalid_V3', badFile), 'utf8');
    const badRes = validateAndBuildSnapshot({
      version: 3,
      departmentCsv: deptCsv,
      categoryCsv: badCatCsv,
      localRulesCsv: rulesCsv,
      fieldsCsv,
    });
    assert.equal(badRes.ok, false, `${badFile} must be rejected`);
  }
});

test('Policy Snapshot Loader: local_rules and fields.csv validation', { skip: !hasLab }, () => {
  const v4Dir = path.join(LAB_DIR, 'V4');
  const res = validateAndBuildSnapshot({
    version: 4,
    departmentCsv: fs.readFileSync(path.join(v4Dir, 'department_directory.csv'), 'utf8'),
    categoryCsv: fs.readFileSync(path.join(v4Dir, 'grievance_category_master.csv'), 'utf8'),
    localRulesCsv: fs.readFileSync(path.join(v4Dir, 'local_rules.csv'), 'utf8'),
    fieldsCsv: fs.readFileSync(path.join(v4Dir, 'fields.csv'), 'utf8'),
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const rule = evaluateLocalRule('C001', 'Degloor', res.snapshot.local_rules);
  assert.ok(rule);
  assert.equal(rule?.sla_days, 2);

  // V4 narrowed affected_sites to 1..100
  const validAns = validateFieldAnswers(['affected_sites'], res.snapshot.fields, { affected_sites: 50 });
  assert.equal(validAns.ok, true);
  const invalidAns = validateFieldAnswers(['affected_sites'], res.snapshot.fields, { affected_sites: 250 });
  assert.equal(invalidAns.ok, false);
});
