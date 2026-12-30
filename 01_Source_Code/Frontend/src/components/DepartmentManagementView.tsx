import type { Department } from '../core/types';

export function DepartmentManagementView({ departments }: { departments: Department[] }) {
  return (
    <section className="space-y-4" aria-labelledby="departments-title">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-800">Service directory</p>
        <h2 id="departments-title" className="mt-1 font-display text-2xl font-bold text-slate-900">Departments &amp; officers</h2>
        <p className="mt-1 text-xs text-slate-600">Approved civic departments and the areas they serve.</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Department</th>
                <th className="px-4 py-3 font-semibold">Head officer</th>
                <th className="px-4 py-3 font-semibold">Talukas covered</th>
                <th className="px-4 py-3 font-semibold">Escalation tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {departments.map((department) => (
                <tr key={department.department_id}>
                  <td className="px-4 py-3"><span className="block font-semibold text-slate-900">{department.department_name}</span><span className="mt-0.5 block font-mono text-[10px] text-slate-500">{department.department_id}</span></td>
                  <td className="px-4 py-3 text-slate-700">{department.head_officer}</td>
                  <td className="px-4 py-3 text-slate-700">{department.talukas_covered.join(', ')}</td>
                  <td className="px-4 py-3 capitalize text-slate-700">{department.escalation_tier.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
