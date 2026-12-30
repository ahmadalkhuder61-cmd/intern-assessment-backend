import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { AttendanceService } = require('../src/attendance/attendance.service.ts');

function createService() {
  const records = [];
  let nextId = 1;
  let saveCount = 0;
  const copy = record => ({
    ...record,
    clockIn: new Date(record.clockIn),
    clockOut: record.clockOut ? new Date(record.clockOut) : null,
  });
  const repository = {
    async findOne({ where, order }) {
      let matches = records.filter(record => record.employeeId === where.employeeId);
      if ('clockOut' in where) matches = matches.filter(record => record.clockOut === null);
      if (order) matches.sort((a, b) => b.clockIn - a.clockIn || b.id - a.id);
      return matches[0] ? copy(matches[0]) : null;
    },
    async save(record) {
      saveCount++;
      const saved = { ...copy(record), id: record.id ?? nextId++ };
      const index = records.findIndex(existing => existing.id === saved.id);
      if (index === -1) records.push(saved);
      else records[index] = saved;
      return copy(saved);
    },
  };
  return { service: new AttendanceService(repository), records, get saveCount() { return saveCount; } };
}

test('a second clock-in is rejected without creating another record', async () => {
  const state = createService();
  const { service, records } = state;
  await service.clockIn(7);
  await assert.rejects(service.clockIn(7), error => error.getStatus() === 400);
  assert.equal(records.length, 1);
  assert.equal(state.saveCount, 1);
});

test('a repeated clock-out is rejected without changing the closed timestamp', async () => {
  const state = createService();
  const { service, records } = state;
  await service.clockIn(7);
  const closed = await service.clockOut(7);
  const originalClockOut = closed.clockOut.getTime();

  await assert.rejects(service.clockOut(7), error => error.getStatus() === 404);
  assert.equal(records[0].clockOut.getTime(), originalClockOut);
  assert.equal(state.saveCount, 2);
});

test('a new period can start after the previous period closes', async () => {
  const { service, records } = createService();
  const first = await service.clockIn(7);
  await service.clockOut(7);
  const second = await service.clockIn(7);
  await service.clockOut(7);

  assert.notEqual(second.id, first.id);
  assert.equal(records.length, 2);
  assert.ok(records.every(record => record.clockOut));
  assert.equal(records[0].workDate, records[1].workDate);
});
