import crypto from 'crypto';
import type {
  Department,
  GrievanceTask,
  GrievanceTaskStatus,
  TaskHandoff,
  Ticket,
} from '../src/core/types';

export function createTask(params: {
  ticket: Ticket;
  title: string;
  department: Department;
  owner?: string;
  deadlineAt?: string;
  dependsOnTaskId?: string;
  existingTasks: GrievanceTask[];
}): { ok: true; task: GrievanceTask } | { ok: false; status: number; error: string } {
  const cleanTitle = params.title.trim();
  if (cleanTitle.length < 3) {
    return { ok: false, status: 400, error: 'Task title must be at least 3 characters.' };
  }

  if (params.dependsOnTaskId) {
    const prereq = params.existingTasks.find((t) => t.task_id === params.dependsOnTaskId);
    if (!prereq) {
      return { ok: false, status: 404, error: `Prerequisite task ${params.dependsOnTaskId} not found.` };
    }
    if (prereq.ticket_ref !== params.ticket.ref_number) {
      return {
        ok: false,
        status: 400,
        error: `Cross-grievance dependency rejected: task ${params.dependsOnTaskId} belongs to ${prereq.ticket_ref}, not ${params.ticket.ref_number}.`,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const defaultDeadline = new Date(Date.now() + 48 * 3_600_000).toISOString();
  const task: GrievanceTask = {
    task_id: `TSK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    ticket_ref: params.ticket.ref_number,
    title: cleanTitle,
    department_id: params.department.department_id,
    department_name: params.department.department_name,
    owner: params.owner?.trim() || params.department.head_officer,
    status: 'pending',
    deadline_at: params.deadlineAt || defaultDeadline,
    depends_on_task_id: params.dependsOnTaskId,
    loop_detected: false,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return { ok: true, task };
}

export function transitionTask(params: {
  task: GrievanceTask;
  nextStatus: Exclude<GrievanceTaskStatus, 'blocked_loop'>;
  existingTasks: GrievanceTask[];
}): { ok: true; task: GrievanceTask } | { ok: false; status: number; error: string } {
  if (params.task.status === 'blocked_loop') {
    return {
      ok: false,
      status: 409,
      error: `Task ${params.task.task_id} is blocked due to a circular hand-off loop and requires Senior Officer review.`,
    };
  }

  if (params.nextStatus === 'in_progress' && params.task.depends_on_task_id) {
    const prereq = params.existingTasks.find((t) => t.task_id === params.task.depends_on_task_id);
    if (!prereq || prereq.status !== 'completed') {
      return {
        ok: false,
        status: 409,
        error: `Cannot start task ${params.task.task_id}: prerequisite task ${params.task.depends_on_task_id} is ${prereq?.status ?? 'missing'} (must be completed).`,
      };
    }
  }

  params.task.status = params.nextStatus;
  params.task.updated_at = new Date().toISOString();
  return { ok: true, task: params.task };
}

export function handoffTask(params: {
  task: GrievanceTask;
  toDepartment: Department;
  reason: string;
  existingHandoffs: TaskHandoff[];
}): {
  ok: boolean;
  loopDetected: boolean;
  handoff: TaskHandoff;
  seniorAlertMessage?: string;
  error?: string;
} {
  const fromDept = params.task.department_id;
  const toDept = params.toDepartment.department_id;
  const nowIso = new Date().toISOString();

  if (fromDept === toDept) {
    const handoff: TaskHandoff = {
      handoff_id: `HND-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      task_id: params.task.task_id,
      ticket_ref: params.task.ticket_ref,
      from_dept: fromDept,
      to_dept: toDept,
      reason: params.reason.trim(),
      blocked: true,
      created_at: nowIso,
    };
    return { ok: false, loopDetected: false, handoff, error: 'Source and destination department cannot be the same.' };
  }

  const taskHistory = params.existingHandoffs.filter((h) => h.task_id === params.task.task_id && !h.blocked);
  const visitedDepts = new Set<string>();
  for (const h of taskHistory) {
    visitedDepts.add(h.from_dept);
    visitedDepts.add(h.to_dept);
  }
  const loopDetected = visitedDepts.has(toDept);

  const handoff: TaskHandoff = {
    handoff_id: `HND-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    task_id: params.task.task_id,
    ticket_ref: params.task.ticket_ref,
    from_dept: fromDept,
    to_dept: toDept,
    reason: params.reason.trim(),
    blocked: loopDetected,
    created_at: nowIso,
  };

  if (loopDetected) {
    params.task.loop_detected = true;
    params.task.status = 'blocked_loop';
    params.task.updated_at = nowIso;
    return {
      ok: false,
      loopDetected: true,
      handoff,
      seniorAlertMessage: `Circular hand-off loop detected on ${params.task.task_id} (${fromDept} -> ${toDept}). Transfer blocked and escalated to Senior Officer.`,
      error: `Circular hand-off loop detected (${fromDept} -> ${toDept}). Transfer blocked.`,
    };
  }

  params.task.department_id = params.toDepartment.department_id;
  params.task.department_name = params.toDepartment.department_name;
  params.task.owner = params.toDepartment.head_officer;
  params.task.updated_at = nowIso;
  return { ok: true, loopDetected: false, handoff };
}

export function canResolveParentTicket(
  ticketRef: string,
  tasks: GrievanceTask[],
): { allowed: boolean; incompleteTasks: GrievanceTask[] } {
  const linked = tasks.filter((t) => t.ticket_ref === ticketRef);
  const incompleteTasks = linked.filter((t) => t.status !== 'completed');
  return { allowed: incompleteTasks.length === 0, incompleteTasks };
}
