import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { TrackingService } = require('../src/tracking/tracking.service.ts');

function createService() {
  const entries = [
    {
      taskId: 12, projectId: 5, employeeId: 8, assigneeId: 3,
      startedAt: new Date('2025-03-10T09:00:00Z'), hours: 1, deletedAt: null, approvalStatus: 'approved',
    },
    {
      taskId: 12, projectId: 5, employeeId: 8, assigneeId: 3,
      startedAt: new Date('2025-03-10T09:30:00Z'), hours: 0.25, deletedAt: null, approvalStatus: 'approved',
    },
    {
      taskId: 12, projectId: 5, employeeId: 3, assigneeId: 3,
      startedAt: new Date('2025-03-10T10:00:00Z'), hours: 3, deletedAt: new Date('2025-03-11T00:00:00Z'),
      approvalStatus: 'approved',
    },
    {
      taskId: 12, projectId: 5, employeeId: 8, assigneeId: 3,
      startedAt: new Date('2025-03-10T11:00:00Z'), hours: 2, deletedAt: null, approvalStatus: 'pending',
    },
    {
      taskId: 12, projectId: 5, employeeId: 8, assigneeId: 3,
      startedAt: new Date('2025-03-10T12:00:00Z'), hours: 4, deletedAt: null, approvalStatus: 'rejected',
    },
  ];

  const repository = {
    createQueryBuilder() {
      const predicates = [];
      const builder = {
        select(expression, alias) {
          if (alias === 'employeeId') this.employeeExpression = expression;
          return this;
        },
        addSelect() { return this; },
        innerJoin() { return this; },
        where(condition, parameters) {
          predicates.push({ condition, parameters });
          return this;
        },
        andWhere(condition, parameters) {
          predicates.push({ condition, parameters });
          return this;
        },
        groupBy(expression) {
          this.employeeGroupExpression = expression;
          return this;
        },
        addGroupBy() { return this; },
        orderBy() { return this; },
        matchingEntries() {
          return entries.filter(entry => predicates.every(({ condition, parameters }) => {
            if (condition === 'e.taskId = :taskId') return entry.taskId === parameters.taskId;
            if (condition === 't.projectId = :projectId') return entry.projectId === parameters.projectId;
            if (condition === 'e.deletedAt IS NULL') return entry.deletedAt === null;
            if (condition === "e.approvalStatus = 'approved'") return entry.approvalStatus === 'approved';
            throw new Error(`Unexpected query predicate: ${condition}`);
          }));
        },
        async getRawOne() {
          const matches = this.matchingEntries();
          return {
            hours: String(matches.reduce((total, entry) => total + entry.hours, 0)),
            count: String(matches.length),
          };
        },
        async getRawMany() {
          const matches = this.matchingEntries();
          return [{
            employeeId: this.employeeExpression === 'e.employeeId' &&
              this.employeeGroupExpression === 'e.employeeId'
              ? matches[0]?.employeeId
              : matches[0]?.assigneeId,
            date: matches[0]?.startedAt.toISOString().slice(0, 10),
            hours: String(matches.reduce((total, entry) => total + entry.hours, 0)),
          }];
        },
      };
      return builder;
    },
  };
  const service = new TrackingService(repository, {}, { project: async () => ({}) });
  service.accessibleTask = async () => ({ estimatedHours: 8 });
  return service;
}

test('task summary counts only approved, non-deleted hours and entries', async () => {
  const summary = await createService().taskSummary(3, 12);
  assert.equal(summary.totalLoggedHours, 1.25);
  assert.equal(summary.entryCount, 2);
});

test('project summary counts only approved, non-deleted hours', async () => {
  const summary = await createService().projectSummary(3, 5);
  assert.equal(summary.totalLoggedHours, 1.25);
  assert.deepEqual(summary.perEmployee, [{ employeeId: 8, hours: 1.25 }]);
});
