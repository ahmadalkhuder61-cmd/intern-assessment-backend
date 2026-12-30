import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { validate } = require('class-validator');
const { TaskPatch } = require('../src/board/board.dto.ts');
const { BoardService } = require('../src/board/board.service.ts');

function createService({ ownerId = 7, initialAssigneeId = null, employee = null } = {}) {
  const saved = [];
  const userQueries = [];
  const task = { id: 42, projectId: 3, title: 'Task', assigneeId: initialAssigneeId };
  const tasks = {
    findOneBy: async ({ id, project }) =>
      id === task.id && project?.ownerId === ownerId ? { ...task } : null,
    save: async (value) => {
      saved.push({ ...value });
      return value;
    },
  };
  const users = {
    findOneBy: async (where) => {
      userQueries.push(where);
      return employee?.id === where.id && employee.role === where.role ? employee : null;
    },
  };
  return {
    service: new BoardService({
      findOneBy: async ({ id, ownerId: requestedOwner }) =>
        id === 3 && requestedOwner === ownerId ? { id: 3, ownerId, archivedAt: null } : null,
    }, tasks, users),
    saved,
    userQueries,
  };
}

test('TaskPatch accepts an employee ID and null to clear assignment', async () => {
  for (const assigneeId of [9, null]) {
    const errors = await validate(Object.assign(new TaskPatch(), { assigneeId }));
    assert.deepEqual(errors, []);
  }
});

test('TaskPatch rejects non-integer assignee IDs', async () => {
  const errors = await validate(Object.assign(new TaskPatch(), { assigneeId: 9.5 }));
  assert.ok(errors.some((error) => error.property === 'assigneeId'));
});

test('task owner can assign an existing employee', async () => {
  const { service, saved, userQueries } = createService({
    employee: { id: 9, role: 'employee' },
  });

  const result = await service.updateTask(7, 42, { assigneeId: 9 });

  assert.equal(result.assigneeId, 9);
  assert.deepEqual(saved.map(({ assigneeId }) => assigneeId), [9]);
  assert.deepEqual(userQueries, [{ id: 9, role: 'employee' }]);
});

test('task owner can clear an assignment with null', async () => {
  const { service, saved, userQueries } = createService({ initialAssigneeId: 9 });

  const result = await service.updateTask(7, 42, { assigneeId: null });

  assert.equal(result.assigneeId, null);
  assert.deepEqual(saved.map(({ assigneeId }) => assigneeId), [null]);
  assert.deepEqual(userQueries, []);
});

test('task owner cannot assign a missing user or a non-employee', async () => {
  for (const employee of [null, { id: 9, role: 'admin' }]) {
    const { service, saved } = createService({ employee });

    await assert.rejects(
      service.updateTask(7, 42, { assigneeId: 9 }),
      (error) => error.getStatus() === 400,
    );
    assert.deepEqual(saved, []);
  }
});

test('non-owner cannot assign a task', async () => {
  const { service, saved, userQueries } = createService();

  await assert.rejects(
    service.updateTask(8, 42, { assigneeId: 9 }),
    (error) => error.getStatus() === 404,
  );
  assert.deepEqual(saved, []);
  assert.deepEqual(userQueries, []);
});
