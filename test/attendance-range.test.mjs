import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { AttendanceService } = require('../src/attendance/attendance.service.ts');

function createService() {
  const records = [
    { id: 1, employeeId: 7, workDate: '2025-03-09', clockIn: new Date('2025-03-09T23:30:00Z') },
    { id: 2, employeeId: 7, workDate: '2025-03-10', clockIn: new Date('2025-03-10T22:30:00Z') },
    { id: 3, employeeId: 7, workDate: '2025-03-11', clockIn: new Date('2025-03-11T23:30:00Z') },
    { id: 4, employeeId: 7, workDate: '2025-03-12', clockIn: new Date('2025-03-12T08:00:00Z') },
  ];
  const repository = {
    createQueryBuilder() {
      const predicates = [];
      const builder = {
        where(condition, parameters) {
          predicates.push({ condition, parameters });
          return this;
        },
        andWhere(condition, parameters) {
          predicates.push({ condition, parameters });
          return this;
        },
        orderBy() {
          return this;
        },
        getMany() {
          return records.filter(record => predicates.every(({ condition, parameters }) => {
            if (condition === 'a.employeeId = :employeeId') return record.employeeId === parameters.employeeId;
            if (condition === 'a.workDate BETWEEN :from AND :to') {
              return record.workDate >= parameters.from && record.workDate <= parameters.to;
            }
            if (condition === 'a.workDate >= :from') return record.workDate >= parameters.from;
            if (condition === 'a.workDate <= :to') return record.workDate <= parameters.to;
            if (condition === 'a.clockIn BETWEEN :from AND :to') {
              return record.clockIn >= new Date(parameters.from) && record.clockIn <= new Date(parameters.to);
            }
            if (condition === 'a.clockIn >= :from') return record.clockIn >= new Date(parameters.from);
            if (condition === 'a.clockIn <= :to') return record.clockIn <= new Date(parameters.to);
            throw new Error(`Unexpected query predicate: ${condition}`);
          })).sort((a, b) => b.clockIn - a.clockIn);
        },
      };
      return builder;
    },
  };
  return new AttendanceService(repository);
}

test('attendance date range includes both calendar boundaries', () => {
  const results = createService().mine(7, { from: '2025-03-10', to: '2025-03-11' });
  assert.deepEqual(results.map(record => record.id), [3, 2]);
});

test('attendance from-only range includes the starting work date', () => {
  const results = createService().mine(7, { from: '2025-03-10' });
  assert.deepEqual(results.map(record => record.id), [4, 3, 2]);
});

test('attendance to-only range includes the ending work date', () => {
  const results = createService().mine(7, { to: '2025-03-11' });
  assert.deepEqual(results.map(record => record.id), [3, 2, 1]);
});
