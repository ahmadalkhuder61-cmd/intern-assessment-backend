import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { validate } = require('class-validator');
const { TaskInput, TaskPatch } = require('../src/board/board.dto.ts');

const supportedStatuses = ['todo', 'in_progress', 'done'];

test('task creation accepts supported statuses and rejects unsupported values', async () => {
  for (const status of supportedStatuses) {
    const task = Object.assign(new TaskInput(), { projectId: 1, title: 'Task', status });
    assert.deepEqual(await validate(task), []);
  }

  const task = Object.assign(new TaskInput(), { projectId: 1, title: 'Task', status: 'blocked' });
  assert.ok((await validate(task)).some(error => error.property === 'status'));
});

test('task updates accept supported statuses and reject unsupported values', async () => {
  for (const status of supportedStatuses) {
    const patch = Object.assign(new TaskPatch(), { status });
    assert.deepEqual(await validate(patch), []);
  }

  const patch = Object.assign(new TaskPatch(), { status: 'blocked' });
  assert.ok((await validate(patch)).some(error => error.property === 'status'));
});
