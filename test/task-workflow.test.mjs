import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { BoardService } = require('../src/board/board.service.ts');

function createService({ ownerId = 7, initialStatus = 'todo' } = {}) {
  let status = initialStatus;
  const saves = [];
  const projects = {
    findOneBy: async ({ id, ownerId: requestedOwner }) =>
      id === 3 && requestedOwner === ownerId ? { id: 3, ownerId } : null,
  };
  const tasks = {
    findOneBy: async ({ id, project }) =>
      id === 42 && project?.ownerId === ownerId
        ? { id: 42, projectId: 3, status }
        : null,
    save: async (task) => {
      saves.push({ ...task });
      status = task.status;
      return task;
    },
  };
  const service = new BoardService(projects, tasks, {});
  return { service, saves, getStatus: () => status };
}

test('task creation always starts in todo', async () => {
  const { service, saves } = createService();

  const created = await service.createTask(7, { projectId: 3, title: 'Task' });

  assert.equal(created.status, 'todo');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].status, 'todo');
});

test('task creation rejects non-todo initial states', async () => {
  for (const status of ['in_progress', 'done']) {
    const { service, saves } = createService();

    await assert.rejects(
      service.createTask(7, { projectId: 3, title: 'Task', status }),
      (error) => error.getStatus() === 400,
    );
    assert.deepEqual(saves, []);
  }
});

test('task can move from todo to in_progress and then done', async () => {
  const { service, saves, getStatus } = createService();

  await service.updateTask(7, 42, { status: 'in_progress' });
  assert.equal(getStatus(), 'in_progress');
  await service.updateTask(7, 42, { status: 'done' });

  assert.equal(getStatus(), 'done');
  assert.deepEqual(saves.map((task) => task.status), ['in_progress', 'done']);
});

test('task workflow rejects skipping, reversing, or leaving done', async () => {
  const rejectedTransitions = [
    ['todo', 'done'],
    ['in_progress', 'todo'],
    ['done', 'todo'],
    ['done', 'in_progress'],
  ];

  for (const [initialStatus, nextStatus] of rejectedTransitions) {
    const { service, saves, getStatus } = createService({ initialStatus });

    await assert.rejects(
      service.updateTask(7, 42, { status: nextStatus }),
      (error) => error.getStatus() === 400,
      `${initialStatus} -> ${nextStatus}`,
    );
    assert.equal(getStatus(), initialStatus);
    assert.deepEqual(saves, []);
  }
});

test('non-owner cannot transition task status', async () => {
  const { service, saves, getStatus } = createService();

  await assert.rejects(
    service.updateTask(8, 42, { status: 'in_progress' }),
    (error) => error.getStatus() === 404,
  );
  assert.equal(getStatus(), 'todo');
  assert.deepEqual(saves, []);
});
