import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { ForbiddenException } = require('@nestjs/common');
const { TrackingController } = require('../src/tracking/tracking.controller.ts');
const { EntryRejection } = require('../src/tracking/tracking.dto.ts');
const { duration, TrackingService } = require('../src/tracking/tracking.service.ts');
const { TimeEntry } = require('../src/db/entities.ts');

function createService({ approvalStatus = 'pending', archivedAt = null } = {}) {
  const state = {
    entry: {
      id: 20,
      taskId: 10,
      employeeId: 8,
      startedAt: new Date('2025-03-10T09:00:00Z'),
      endedAt: new Date('2025-03-10T10:00:00Z'),
      hours: 1,
      note: '',
      deletedAt: null,
      approvalStatus,
      reviewReason: approvalStatus === 'rejected' ? 'Incorrect time' : null,
      reviewedById: approvalStatus === 'rejected' ? 99 : null,
      reviewedAt: approvalStatus === 'rejected' ? new Date('2025-03-10T11:00:00Z') : null,
    },
    counters: { added: 0, edited: 0, removed: 0, reviewed: 0 },
  };
  const copy = entry => entry && ({ ...entry,
    startedAt: new Date(entry.startedAt),
    endedAt: new Date(entry.endedAt),
    ...(entry.reviewedAt && { reviewedAt: new Date(entry.reviewedAt) }),
  });
  const manager = {
    findOne: async (_entity, { where }) =>
      where.id === state.entry.id && state.entry.deletedAt === null ? copy(state.entry) : null,
    save: async entry => {
      state.counters.reviewed += 1;
      state.entry = copy(entry);
      return copy(state.entry);
    },
    update: async (_entity, _where, changes) => {
      Object.assign(state.entry, changes);
      state.counters.removed += 1;
      return { affected: 1 };
    },
  };
  const entries = {
    save: async entry => {
      state.counters.added += 1;
      return { id: 21, ...entry };
    },
    find: async ({ where }) => where.approvalStatus === state.entry.approvalStatus &&
      state.entry.deletedAt === null ? [copy(state.entry)] : [],
    findOneBy: async ({ id, employeeId }) =>
      id === state.entry.id && employeeId === state.entry.employeeId && state.entry.deletedAt === null
        ? copy(state.entry)
        : null,
    update: async (_where, changes) => {
      Object.assign(state.entry, changes);
      state.counters.removed += 1;
      return { affected: 1 };
    },
    manager: { transaction: async operation => operation(manager) },
  };
  const task = { id: 10, estimatedHours: 8, project: { archivedAt } };
  const tasks = {
    findOne: async () => task,
  };
  const service = new TrackingService(entries, tasks, {});
  service.accessibleTask = async () => task;
  return { service, state, task };
}

test('new time entries start pending with no review decision', async () => {
  const { service, state } = createService();
  const created = await service.add(8, 10, {
    startedAt: '2025-03-10T09:00:00Z',
    endedAt: '2025-03-10T10:00:00Z',
  });

  assert.equal(created.hours, 1);
  assert.equal(created.approvalStatus, 'pending');
  assert.equal(created.reviewReason, null);
  assert.equal(created.reviewedById, null);
  assert.equal(created.reviewedAt, null);
  assert.equal(state.counters.added, 1);
});

test('time entry durations are stored as fractional hours', () => {
  assert.equal(duration(new Date('2025-03-10T09:00:00Z'), new Date('2025-03-10T09:30:00Z')), 0.5);
  assert.equal(duration(new Date('2025-03-10T09:00:00Z'), new Date('2025-03-10T09:45:00Z')), 0.75);
});

test('employees cannot edit or delete pending or approved entries', async () => {
  for (const approvalStatus of ['pending', 'approved']) {
    const { service, state } = createService({ approvalStatus });
    await assert.rejects(service.edit(8, 20, { note: 'Changed' }), error => error.getStatus() === 403);
    await assert.rejects(service.remove(8, 20), error => error.getStatus() === 403);
    assert.equal(state.counters.edited, 0);
    assert.equal(state.counters.removed, 0);
    assert.equal(state.entry.note, '');
  }
});

test('editing a rejected entry resubmits it and clears prior review audit', async () => {
  const { service, state } = createService({ approvalStatus: 'rejected' });
  const updated = await service.edit(8, 20, {
    startedAt: '2025-03-10T09:15:00Z',
    note: 'Corrected interval',
  });

  assert.equal(updated.approvalStatus, 'pending');
  assert.equal(updated.reviewReason, null);
  assert.equal(updated.reviewedById, null);
  assert.equal(updated.reviewedAt, null);
  assert.equal(updated.note, 'Corrected interval');
  assert.equal(updated.hours, 0.75);
});

test('rejected entries can be deleted by their owner', async () => {
  const { service, state } = createService({ approvalStatus: 'rejected' });

  await service.remove(8, 20);

  assert.equal(state.counters.removed, 1);
  assert.ok(state.entry.deletedAt instanceof Date);
});

test('admin approval records reviewer and time without changing entry values', async () => {
  const { service, state } = createService();
  const start = state.entry.startedAt.getTime();
  const end = state.entry.endedAt.getTime();
  assert.deepEqual((await service.pendingEntries()).map(entry => entry.id), [20]);

  const approved = await service.approveEntry(99, 20);

  assert.equal(approved.approvalStatus, 'approved');
  assert.equal(approved.reviewedById, 99);
  assert.ok(approved.reviewedAt instanceof Date);
  assert.equal(approved.reviewReason, null);
  assert.equal(approved.startedAt.getTime(), start);
  assert.equal(approved.endedAt.getTime(), end);
  assert.deepEqual(await service.pendingEntries(), []);
  await assert.rejects(service.approveEntry(99, 20), error => error.getStatus() === 409);
  await assert.rejects(service.rejectEntry(99, 20, 'Reason'), error => error.getStatus() === 409);
});

test('rejection requires and stores a reason and resolved entries cannot be reviewed again', async () => {
  const { service, state } = createService();

  assert.throws(() => service.rejectEntry(99, 20, '  '), error => error.getStatus() === 400);
  const rejected = await service.rejectEntry(99, 20, '  Incorrect interval  ');

  assert.equal(rejected.approvalStatus, 'rejected');
  assert.equal(rejected.reviewReason, 'Incorrect interval');
  assert.equal(rejected.reviewedById, 99);
  assert.ok(rejected.reviewedAt instanceof Date);
  await assert.rejects(service.rejectEntry(99, 20, 'Again'), error => error.getStatus() === 409);
  await assert.rejects(service.approveEntry(99, 20), error => error.getStatus() === 409);
  assert.equal(state.counters.reviewed, 1);
});

test('rejection DTO requires a nonblank reason', async () => {
  assert.deepEqual(await validate(plainToInstance(EntryRejection, { reason: 'Wrong date' })), []);
  const empty = plainToInstance(EntryRejection, { reason: '   ' });
  assert.ok((await validate(empty)).some(error => error.property === 'reason'));
});

test('only admins can list pending entries or decide them', () => {
  const calls = [];
  const controller = new TrackingController({
    pendingEntries: () => { calls.push('pending'); return []; },
    approveEntry: (reviewerId, id) => { calls.push(['approve', reviewerId, id]); },
    rejectEntry: (reviewerId, id, reason) => { calls.push(['reject', reviewerId, id, reason]); },
  });

  for (const action of [
    () => controller.pending({ sub: 8, role: 'employee' }),
    () => controller.approve({ sub: 8, role: 'employee' }, 20),
    () => controller.reject({ sub: 8, role: 'employee' }, 20, { reason: 'No' }),
  ]) {
    assert.throws(action, ForbiddenException);
  }
  controller.pending({ sub: 99, role: 'admin' });
  controller.approve({ sub: 99, role: 'admin' }, 20);
  controller.reject({ sub: 99, role: 'admin' }, 21, { reason: 'Wrong time' });
  assert.deepEqual(calls, ['pending', ['approve', 99, 20], ['reject', 99, 21, 'Wrong time']]);
});
