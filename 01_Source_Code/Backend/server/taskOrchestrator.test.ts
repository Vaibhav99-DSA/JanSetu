import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_DEPARTMENTS } from '../src/core/csvSeed';
import type { GrievanceTask, TaskHandoff, Ticket } from '../src/core/types';
import { canResolveParentTicket, createTask, handoffTask, transitionTask } from './taskOrchestrator';

const ticketA = { ref_number: 'GRV-2026-4001' } as Ticket;
const ticketB = { ref_number: 'GRV-2026-4002' } as Ticket;
const dept1 = SEED_DEPARTMENTS[0];
const dept2 = SEED_DEPARTMENTS[1];

test('Extension 03: parallel tasks, dependency blocking, and parent resolution guard', () => {
  const tasks: GrievanceTask[] = [];

  const t1 = createTask({ ticket: ticketA, title: 'Shut off main valve', department: dept1, existingTasks: tasks });
  assert.equal(t1.ok, true);
  if (t1.ok) tasks.push(t1.task);

  const t2 = createTask({ ticket: ticketA, title: 'Inspect road surface', department: dept2, existingTasks: tasks });
  assert.equal(t2.ok, true);
  if (t2.ok) tasks.push(t2.task);

  const t3 = createTask({
    ticket: ticketA,
    title: 'Restore asphalt',
    department: dept2,
    dependsOnTaskId: tasks[0].task_id,
    existingTasks: tasks,
  });
  assert.equal(t3.ok, true);
  if (t3.ok) tasks.push(t3.task);

  // Cross-grievance dependency rejected
  const cross = createTask({
    ticket: ticketB,
    title: 'Cross ref',
    department: dept1,
    dependsOnTaskId: tasks[0].task_id,
    existingTasks: tasks,
  });
  assert.equal(cross.ok, false);

  // Independent tasks can start in parallel
  assert.equal(transitionTask({ task: tasks[0], nextStatus: 'in_progress', existingTasks: tasks }).ok, true);
  assert.equal(transitionTask({ task: tasks[1], nextStatus: 'in_progress', existingTasks: tasks }).ok, true);

  // Dependent task blocked before prerequisite completes
  const blocked = transitionTask({ task: tasks[2], nextStatus: 'in_progress', existingTasks: tasks });
  assert.equal(blocked.ok, false);

  // Parent cannot resolve while tasks incomplete
  assert.equal(canResolveParentTicket(ticketA.ref_number, tasks).allowed, false);

  // Complete prerequisite -> dependent task can start
  assert.equal(transitionTask({ task: tasks[0], nextStatus: 'completed', existingTasks: tasks }).ok, true);
  assert.equal(transitionTask({ task: tasks[2], nextStatus: 'in_progress', existingTasks: tasks }).ok, true);
});

test('Extension 03: A -> B -> A circular hand-off loop detection', () => {
  const tasks: GrievanceTask[] = [];
  const handoffs: TaskHandoff[] = [];

  const t1 = createTask({ ticket: ticketA, title: 'Repair culvert', department: dept1, existingTasks: tasks });
  assert.equal(t1.ok, true);
  if (!t1.ok) return;

  // A -> B succeeds
  const h1 = handoffTask({ task: t1.task, toDepartment: dept2, reason: 'Needs PWD', existingHandoffs: handoffs });
  assert.equal(h1.ok, true);
  assert.equal(h1.loopDetected, false);
  handoffs.push(h1.handoff);

  // B -> A blocked as loop
  const h2 = handoffTask({ task: t1.task, toDepartment: dept1, reason: 'Back to Water', existingHandoffs: handoffs });
  assert.equal(h2.ok, false);
  assert.equal(h2.loopDetected, true);
  assert.equal(t1.task.loop_detected, true);
  assert.equal(t1.task.status, 'blocked_loop');
  assert.ok(h2.seniorAlertMessage);
});
