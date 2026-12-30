import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { ForbiddenException } = require('@nestjs/common');
const { AttendanceCorrectionInput } = require('../src/attendance/attendance.dto.ts');
const { AttendanceController } = require('../src/attendance/attendance.controller.ts');
const { AttendanceService } = require('../src/attendance/attendance.service.ts');
const { Attendance, AttendanceCorrection } = require('../src/db/entities.ts');

function createService() {
  const state = {
    attendance: [
      {
        id: 1,
        employeeId: 7,
        clockIn: new Date('2026-01-01T08:00:00Z'),
        clockOut: new Date('2026-01-01T09:00:00Z'),
      },
      {
        id: 2,
        employeeId: 7,
        clockIn: new Date('2026-01-01T08:00:00Z'),
        clockOut: null,
      },
      {
        id: 3,
        employeeId: 9,
        clockIn: new Date('2026-01-01T08:00:00Z'),
        clockOut: new Date('2026-01-01T09:00:00Z'),
      },
    ],
    corrections: [],
    transactions: 0,
    saves: [],
  };
  let nextId = 1;
  const copy = value => value && ({ ...value,
    ...(value.clockIn && { clockIn: new Date(value.clockIn) }),
    ...(value.clockOut && { clockOut: new Date(value.clockOut) }),
    ...(value.proposedClockOut && { proposedClockOut: new Date(value.proposedClockOut) }),
    ...(value.decidedAt && { decidedAt: new Date(value.decidedAt) }),
    ...(value.createdAt && { createdAt: new Date(value.createdAt) }),
  });
  const manager = {
    findOne: async (entity, { where }) => {
      if (entity === Attendance) {
        return copy(state.attendance.find(record =>
          record.id === where.id &&
          (where.employeeId === undefined || record.employeeId === where.employeeId),
        ) ?? null);
      }
      if (entity === AttendanceCorrection) {
        return copy(state.corrections.find(record =>
          (where.id === undefined || record.id === where.id) &&
          (where.attendanceId === undefined || record.attendanceId === where.attendanceId) &&
          (where.status === undefined || record.status === where.status),
        ) ?? null);
      }
      throw new Error(`Unexpected entity: ${entity.name}`);
    },
    save: async (entity, value) => {
      state.saves.push(entity);
      if (entity === Attendance) {
        const index = state.attendance.findIndex(record => record.id === value.id);
        state.attendance[index] = copy(value);
        return copy(value);
      }
      if (entity === AttendanceCorrection) {
        const saved = { ...copy(value), id: value.id ?? nextId++, createdAt: value.createdAt ?? new Date() };
        const index = state.corrections.findIndex(record => record.id === saved.id);
        if (index < 0) state.corrections.push(saved);
        else state.corrections[index] = saved;
        return copy(saved);
      }
      throw new Error(`Unexpected entity: ${entity.name}`);
    },
  };
  const corrections = {
    manager: {
      transaction: async operation => {
        state.transactions += 1;
        return operation(manager);
      },
    },
    find: async ({ where }) => state.corrections
      .filter(record => record.status === where.status)
      .map(copy),
  };
  const records = {};
  return { service: new AttendanceService(records, corrections), state };
}

const request = {
  proposedClockOut: '2026-01-01T10:30:00+02:00',
  reason: 'Incorrect clock-out time',
};

test('correction DTO requires a valid timestamp with an explicit offset and a reason', async () => {
  const valid = plainToInstance(AttendanceCorrectionInput, request);
  assert.deepEqual(await validate(valid), []);

  for (const proposedClockOut of [
    '2026-01-01T10:30:00',
    'not-a-date+02:00',
    '2026-02-30T10:30:00Z',
  ]) {
    const invalid = plainToInstance(AttendanceCorrectionInput, { ...request, proposedClockOut });
    assert.ok((await validate(invalid)).some(error => error.property === 'proposedClockOut'));
  }

  const emptyReason = plainToInstance(AttendanceCorrectionInput, { ...request, reason: '  ' });
  assert.ok((await validate(emptyReason)).some(error => error.property === 'reason'));
});

test('employees can request one correction only for their own closed attendance', async () => {
  const { service, state } = createService();
  const correction = await service.requestCorrection(7, 1, request);

  assert.equal(correction.status, 'pending');
  assert.equal(correction.employeeId, 7);
  assert.equal(correction.attendanceId, 1);
  assert.equal(correction.proposedClockOut.getTime(), Date.parse(request.proposedClockOut));
  assert.equal(correction.reason, request.reason);
  assert.equal(correction.reviewedById, null);
  assert.equal(correction.decidedAt, null);
  assert.deepEqual((await service.pendingCorrections()).map(item => item.id), [correction.id]);
  await assert.rejects(service.requestCorrection(7, 1, request), error => error.getStatus() === 409);
  await assert.rejects(service.requestCorrection(8, 1, request), error => error.getStatus() === 404);
  await assert.rejects(service.requestCorrection(7, 2, request), error => error.getStatus() === 400);
  await assert.rejects(service.requestCorrection(7, 1, {
    ...request,
    proposedClockOut: '2026-01-01T07:59:59Z',
  }), error => error.getStatus() === 400);
  await assert.rejects(service.requestCorrection(7, 1, {
    ...request,
    proposedClockOut: '2026-01-01T10:30:00',
  }), error => error.getStatus() === 400);
  assert.equal(state.corrections.length, 1);
});

test('approval applies the proposed timestamp exactly and persists reviewer audit atomically', async () => {
  const { service, state } = createService();
  const pending = await service.requestCorrection(7, 1, request);
  const approved = await service.approveCorrection(99, pending.id);

  assert.equal(state.attendance[0].clockOut.getTime(), Date.parse(request.proposedClockOut));
  assert.equal(approved.status, 'approved');
  assert.equal(approved.reviewedById, 99);
  assert.ok(approved.decidedAt instanceof Date);
  assert.ok(approved.decidedAt.getTime() > 0);
  assert.deepEqual(state.saves.slice(-2), [Attendance, AttendanceCorrection]);
  assert.equal(state.transactions, 2);
  await assert.rejects(service.approveCorrection(99, pending.id), error => error.getStatus() === 409);
  await assert.rejects(service.rejectCorrection(99, pending.id), error => error.getStatus() === 409);
});

test('rejection persists audit without changing attendance and cannot be repeated', async () => {
  const { service, state } = createService();
  const originalClockOut = state.attendance[0].clockOut.getTime();
  const pending = await service.requestCorrection(7, 1, request);
  const rejected = await service.rejectCorrection(99, pending.id);

  assert.equal(state.attendance[0].clockOut.getTime(), originalClockOut);
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.reviewedById, 99);
  assert.ok(rejected.decidedAt instanceof Date);
  assert.deepEqual(state.saves.slice(-1), [AttendanceCorrection]);
  await assert.rejects(service.rejectCorrection(99, pending.id), error => error.getStatus() === 409);
});

test('only admins can list pending corrections or decide them', async () => {
  const calls = [];
  const controller = new AttendanceController({
    pendingCorrections: () => { calls.push('pending'); return []; },
    approveCorrection: (reviewerId, id) => { calls.push(['approve', reviewerId, id]); },
    rejectCorrection: (reviewerId, id) => { calls.push(['reject', reviewerId, id]); },
  });

  for (const action of [
    () => controller.pendingCorrections({ sub: 7, role: 'employee' }),
    () => controller.approveCorrection({ sub: 7, role: 'employee' }, 1),
    () => controller.rejectCorrection({ sub: 7, role: 'employee' }, 1),
  ]) {
    assert.throws(action, ForbiddenException);
  }
  controller.pendingCorrections({ sub: 99, role: 'admin' });
  controller.approveCorrection({ sub: 99, role: 'admin' }, 1);
  controller.rejectCorrection({ sub: 99, role: 'admin' }, 2);
  assert.deepEqual(calls, ['pending', ['approve', 99, 1], ['reject', 99, 2]]);
});
