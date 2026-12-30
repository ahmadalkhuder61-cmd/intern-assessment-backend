import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { BoardService } = require('../src/board/board.service.ts');
const { TrackingService } = require('../src/tracking/tracking.service.ts');

function createBoard() {
  const state = {
    project: { id: 1, ownerId: 5, name: 'Project', archivedAt: null },
    task: { id: 10, projectId: 1, title: 'Task', status: 'todo' },
    projectRemoved: 0,
    taskRemoved: 0,
    taskCreated: 0,
  };
  const projects = {
    findOneBy: async ({ id, ownerId }) =>
      id === state.project.id && ownerId === state.project.ownerId
        ? { ...state.project }
        : null,
    findBy: async ({ ownerId }) => ownerId === state.project.ownerId ? [{ ...state.project }] : [],
    save: async (project) => {
      Object.assign(state.project, project);
      return { ...state.project };
    },
    remove: async () => { state.projectRemoved += 1; },
  };
  const tasks = {
    findOneBy: async ({ id, project }) =>
      id === state.task.id && project?.ownerId === state.project.ownerId
        ? { ...state.task }
        : null,
    findBy: async () => [state.task],
    save: async (task) => {
      if (task.id === state.task.id) Object.assign(state.task, task);
      else state.taskCreated += 1;
      return { ...task };
    },
    remove: async () => { state.taskRemoved += 1; },
  };
  return { service: new BoardService(projects, tasks, {}), state };
}

test('archive keeps project and task readable and exposes archivedAt in listings', async () => {
  const { service } = createBoard();

  const archived = await service.archiveProject(5, 1);

  assert.ok(archived.archivedAt instanceof Date);
  assert.ok((await service.listProjects(5))[0].archivedAt);
  assert.equal((await service.project(5, 1)).archivedAt.getTime(), archived.archivedAt.getTime());
  assert.equal((await service.task(5, 10)).title, 'Task');
  assert.equal((await service.archiveProject(5, 1)).archivedAt.getTime(), archived.archivedAt.getTime());
});

test('archived project blocks all project and task writes', async () => {
  const { service, state } = createBoard();
  await service.archiveProject(5, 1);

  const forbiddenWrites = [
    () => service.updateProject(5, 1, { name: 'Renamed' }),
    () => service.deleteProject(5, 1),
    () => service.createTask(5, { projectId: 1, title: 'New task' }),
    () => service.updateTask(5, 10, { title: 'Changed' }),
    () => service.deleteTask(5, 10),
  ];
  for (const write of forbiddenWrites) {
    await assert.rejects(write(), (error) => error.getStatus() === 403);
  }

  assert.equal(state.project.name, 'Project');
  assert.equal(state.projectRemoved, 0);
  assert.equal(state.task.title, 'Task');
  assert.equal(state.taskRemoved, 0);
  assert.equal(state.taskCreated, 0);
});

test('restore re-enables project and task writes; archive controls remain owner-only', async () => {
  const { service, state } = createBoard();

  await assert.rejects(service.archiveProject(6, 1), (error) => error.getStatus() === 404);
  await service.archiveProject(5, 1);
  await assert.rejects(service.restoreProject(6, 1), (error) => error.getStatus() === 404);
  const restored = await service.restoreProject(5, 1);

  assert.equal(restored.archivedAt, null);
  await service.updateProject(5, 1, { name: 'Restored' });
  assert.equal(state.project.name, 'Restored');
  assert.equal((await service.createTask(5, { projectId: 1, title: 'New task' })).status, 'todo');
  await service.updateTask(5, 10, { title: 'Changed' });
  await service.deleteTask(5, 10);
  await service.deleteProject(5, 1);
  assert.equal(state.taskRemoved, 1);
  assert.equal(state.projectRemoved, 1);
});

function createTracking({ archivedAt }) {
  const counters = { added: 0, edited: 0, removed: 0 };
  const entry = {
    id: 20,
    taskId: 10,
    employeeId: 8,
    startedAt: new Date('2025-03-10T09:00:00Z'),
    endedAt: new Date('2025-03-10T10:00:00Z'),
    hours: 1,
    note: '',
    deletedAt: null,
    approvalStatus: 'rejected',
    reviewReason: 'Needs correction',
    reviewedById: 99,
    reviewedAt: new Date('2025-03-10T08:00:00Z'),
  };
  const task = { id: 10, project: { archivedAt } };
  const manager = {
    findOne: async () => ({ ...entry }),
    save: async (value) => {
      counters.edited += 1;
      Object.assign(entry, value);
      return value;
    },
    update: async (_entity, _where, changes) => {
      counters.removed += 1;
      Object.assign(entry, changes);
      return { affected: 1 };
    },
  };
  const entries = {
    save: async (value) => {
      counters.added += 1;
      return value;
    },
    find: async () => [{ ...entry }],
    findOneBy: async () => ({ ...entry }),
    update: async () => {
      counters.removed += 1;
      return { affected: 1 };
    },
    manager: { transaction: async (operation) => operation(manager) },
  };
  const tasks = { findOne: async () => task };
  const service = new TrackingService(entries, tasks, {});
  service.accessibleTask = async () => task;
  return { service, counters, setApprovalStatus: status => { entry.approvalStatus = status; } };
}

test('archived task time entries remain readable but cannot be added, edited, or removed', async () => {
  const { service, counters } = createTracking({ archivedAt: new Date() });

  assert.equal((await service.list(8, 10)).length, 1);
  const writes = [
    () => service.add(8, 10, {
      startedAt: '2025-03-10T09:00:00Z',
      endedAt: '2025-03-10T10:00:00Z',
    }),
    () => service.edit(8, 20, { note: 'Updated' }),
    () => service.remove(8, 20),
  ];
  for (const write of writes) {
    await assert.rejects(write(), (error) => error.getStatus() === 403);
  }
  assert.deepEqual(counters, { added: 0, edited: 0, removed: 0 });
});

test('restored project allows time-entry writes again', async () => {
  const { service, counters, setApprovalStatus } = createTracking({ archivedAt: null });

  await service.add(8, 10, {
    startedAt: '2025-03-10T09:00:00Z',
    endedAt: '2025-03-10T10:00:00Z',
  });
  await service.edit(8, 20, { note: 'Updated' });
  setApprovalStatus('rejected');
  await service.remove(8, 20);

  assert.deepEqual(counters, { added: 1, edited: 1, removed: 1 });
});
