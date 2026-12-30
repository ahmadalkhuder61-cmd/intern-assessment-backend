import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { attendanceWorkDate } = require('../src/attendance/attendance-date.ts');
const { AttendanceService } = require('../src/attendance/attendance.service.ts');

test('attendance work date follows team TZ across UTC midnight and defaults to UTC', () => {
  const previousTimeZone = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Damascus';
    assert.equal(attendanceWorkDate(new Date('2025-03-10T23:30:00Z')), '2025-03-11');

    delete process.env.TZ;
    assert.equal(attendanceWorkDate(new Date('2025-03-10T23:30:00Z')), '2025-03-10');
  } finally {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  }
});

test('clock-in and default team date use the configured team timezone', async () => {
  const previousTimeZone = process.env.TZ;
  const NativeDate = globalThis.Date;
  const fixedTime = '2025-03-10T23:30:00Z';
  class FixedDate extends NativeDate {
    constructor(...args) {
      super(...(args.length ? args : [fixedTime]));
    }
    static now() {
      return new NativeDate(fixedTime).getTime();
    }
  }

  try {
    process.env.TZ = 'Asia/Damascus';
    globalThis.Date = FixedDate;
    let teamQuery;
    const service = new AttendanceService({
      async findOne() { return null; },
      async save(record) { return record; },
      find(options) { teamQuery = options; return []; },
    });

    const record = await service.clockIn(7);
    assert.equal(record.workDate, '2025-03-11');
    service.team();
    assert.equal(teamQuery.where.workDate, '2025-03-11');
  } finally {
    globalThis.Date = NativeDate;
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  }
});
