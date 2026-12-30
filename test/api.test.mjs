import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = process.env.API_URL ?? 'http://127.0.0.1:3000';
let adminToken;

async function request(method, path, status, token, body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token && { authorization: 'Bearer ' + token }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const result = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + result);
  return result ? JSON.parse(result) : undefined;
}

async function login(email, password = 'TeamboardDemo1') {
  if (email === 'admin@teamboard.test' && adminToken) return adminToken;
  const result = await request('POST', '/auth/login', 200, null, { email, password });
  if (email === 'admin@teamboard.test') adminToken = result.accessToken;
  return result.accessToken;
}

test('project, task and time entry lifecycle', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Interview workspace' });
  const path = '/projects/' + project.id;
  try {
    assert.equal((await request('GET', path, 200, token)).name, project.name);
    await request('PATCH', path, 200, token, { name: 'Sprint planning' });
    await request('POST', '/tasks', 400, token, {
      projectId: project.id, title: 'Unsupported status', status: 'blocked',
    });
    for (const status of ['in_progress', 'done']) {
      await request('POST', '/tasks', 400, token, {
        projectId: project.id, title: 'Tasks start in todo', status,
      });
    }
    const task = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Review onboarding', status: 'todo', estimatedHours: 4,
    });
    const taskPath = '/tasks/' + task.id;
    const employeeEmail = 'assignment-' + randomUUID() + '@teamboard.test';
    const employeePassword = randomUUID();
    const employee = await request('POST', '/auth/register', 201, null, {
      email: employeeEmail, password: employeePassword,
    });
    const employeeToken = await login(employeeEmail, employeePassword);
    const adminId = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
    await request('PATCH', taskPath, 400, token, { assigneeId: 2147483647 });
    await request('PATCH', taskPath, 400, token, { assigneeId: adminId });
    await request('PATCH', taskPath, 200, token, { assigneeId: employee.id });
    assert.equal((await request('GET', taskPath, 200, token)).assigneeId, employee.id);
    await request('PATCH', taskPath, 200, token, { assigneeId: null });
    assert.equal((await request('GET', taskPath, 200, token)).assigneeId, null);
    await request('PATCH', taskPath, 404, employeeToken, { assigneeId: employee.id });
    await request('PATCH', taskPath, 404, employeeToken, { status: 'in_progress' });
    await request('PATCH', taskPath, 400, token, { status: 'blocked' });
    await request('PATCH', taskPath, 400, token, { status: 'done' });
    await request('PATCH', taskPath, 200, token, { status: 'in_progress' });
    await request('PATCH', taskPath, 400, token, { status: 'todo' });
    await request('PATCH', taskPath, 200, token, { status: 'done' });
    await request('PATCH', taskPath, 400, token, { status: 'in_progress' });
    await request('PATCH', taskPath, 400, token, { status: 'todo' });
    const page = await request('GET', path + '/tasks?page=1&limit=5', 200, token);
    assert.deepEqual(page.items.map(row => row.id), [task.id]);
    assert.equal((await request('GET', taskPath, 200, token)).status, 'done');
    const entry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-10T09:00:00Z', endedAt: '2025-03-10T10:00:00Z', note: 'Review',
    });
    const entryPath = '/time-entries/' + entry.id;
    assert.equal(entry.approvalStatus, 'pending');
    await request('PATCH', entryPath, 403, token, { note: 'Pending entries cannot be edited' });
    await request('DELETE', entryPath, 403, token);
    await request('GET', '/time-entries/pending', 403, employeeToken);
    await request('POST', entryPath + '/approve', 403, employeeToken);
    await request('POST', entryPath + '/reject', 403, employeeToken, { reason: 'Denied' });
    assert.ok((await request('GET', '/time-entries/pending', 200, token))
      .some(item => item.id === entry.id));
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).totalLoggedHours, 0);
    const approvedEntry = await request('POST', entryPath + '/approve', 200, token);
    assert.equal(approvedEntry.approvalStatus, 'approved');
    assert.equal(approvedEntry.reviewedById, adminId);
    assert.ok(approvedEntry.reviewedAt);
    await request('PATCH', entryPath, 403, token, { note: 'Approved entries cannot be edited' });
    await request('DELETE', entryPath, 403, token);
    const entries = await request('GET', taskPath + '/time-entries', 200, token);
    assert.equal(entries[0].approvalStatus, 'approved');
    const taskSummary = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(taskSummary.totalLoggedHours, 1);
    assert.equal(taskSummary.entryCount, 1);
    const projectSummary = await request('GET', path + '/time-summary', 200, token);
    assert.equal(projectSummary.totalLoggedHours, 1);
    assert.equal(projectSummary.perDay.length, 1);
    const rejectedEntry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-11T09:00:00Z', endedAt: '2025-03-11T10:00:00Z', note: 'Rejected',
    });
    await request('POST', '/time-entries/' + rejectedEntry.id + '/reject', 400, token, {});
    const rejected = await request('POST', '/time-entries/' + rejectedEntry.id + '/reject', 200, token, {
      reason: 'Incorrect timestamps',
    });
    assert.equal(rejected.approvalStatus, 'rejected');
    assert.equal(rejected.reviewReason, 'Incorrect timestamps');
    await request('PATCH', '/time-entries/' + rejectedEntry.id, 200, token, { note: 'Corrected timestamps' });
    const resubmitted = (await request('GET', taskPath + '/time-entries', 200, token))
      .find(item => item.id === rejectedEntry.id);
    assert.equal(resubmitted.approvalStatus, 'pending');
    assert.equal(resubmitted.reviewReason, null);
    assert.equal(resubmitted.reviewedById, null);
    assert.equal(resubmitted.reviewedAt, null);
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).totalLoggedHours, 1);
    const resubmittedApproval = await request(
      'POST', '/time-entries/' + rejectedEntry.id + '/approve', 200, token,
    );
    assert.equal(resubmittedApproval.approvalStatus, 'approved');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).totalLoggedHours, 2);
    const deletableEntry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-12T09:00:00Z', endedAt: '2025-03-12T10:00:00Z', note: 'Rejected entry',
    });
    await request('POST', '/time-entries/' + deletableEntry.id + '/reject', 200, token, {
      reason: 'Remove after rejection',
    });
    await request('DELETE', '/time-entries/' + deletableEntry.id, 204, token);
    const remaining = await request('GET', taskPath + '/time-entries', 200, token);
    assert.deepEqual(remaining.map(item => item.id).sort((a, b) => a - b), [entry.id, rejectedEntry.id]);
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).totalLoggedHours, 2);
    await request('DELETE', taskPath, 204, token);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('registration, personal attendance and team view', async () => {
  const email = 'smoke-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const token = await login(email, password);
  const record = await request('POST', '/attendance/clock-in', 201, token);
  await request('POST', '/attendance/clock-in', 400, token);
  assert.equal((await request('GET', '/attendance/me', 200, token)).length, 1);
  const closed = await request('POST', '/attendance/clock-out', 201, token);
  assert.equal(closed.id, record.id);
  assert.ok(closed.clockOut);
  const sameDay = await request('GET',
    `/attendance/me?from=${record.workDate}&to=${record.workDate}`, 200, token);
  assert.deepEqual(sameDay.map(row => row.id), [record.id]);
  await request('POST', '/attendance/clock-out', 404, token);
  const afterRepeatedClockOut = await request('GET', '/attendance/me', 200, token);
  assert.equal(afterRepeatedClockOut.length, 1);
  assert.equal(afterRepeatedClockOut[0].clockOut, closed.clockOut);
  const secondRecord = await request('POST', '/attendance/clock-in', 201, token);
  assert.notEqual(secondRecord.id, record.id);
  assert.equal((await request('POST', '/attendance/clock-out', 201, token)).id, secondRecord.id);
  const mine = await request('GET', '/attendance/me', 200, token);
  assert.equal(mine.length, 2);
  assert.ok(mine.every(row => row.clockOut));
  const month = record.workDate.slice(0, 7);
  assert.equal((await request('GET', '/attendance/summary?month=' + month, 200, token)).daysWorked, 1);
  const teamPath = '/attendance/team?date=' + record.workDate;
  await request('GET', teamPath, 403, token);
  const admin = await login('admin@teamboard.test');
  assert.ok((await request('GET', teamPath, 200, admin)).some(row => row.id === record.id));
});

test('seeded workspaces and project membership', async () => {
  const admin = await login('admin@teamboard.test');
  const employee = await login('sam@teamboard.test');
  const projects = await request('GET', '/projects', 200, admin);
  const portal = projects.find(project => project.name === 'Employee portal');
  assert.ok(portal);
  const path = '/projects/' + portal.id;
  const page = await request('GET', path + '/tasks?page=1&limit=1', 200, admin);
  assert.equal(page.items.length, 1);
  const task = page.items[0];
  const taskPath = '/tasks/' + task.id;
  await request('GET', path, 401);
  await request('GET', path, 404, employee);
  await request('GET', taskPath, 404, employee);
  await request('GET', path + '/tasks?page=0', 400, admin);
  await request('GET', path + '/tasks?limit=101', 400, admin);
  await request('GET', taskPath + '/time-entries', 200, employee);
  const summary = await request('GET', taskPath + '/time-summary', 200, employee);
  assert.equal(summary.taskId, task.id);
});

test('archived projects remain readable and become writable after restoration', async () => {
  const admin = await login('admin@teamboard.test');
  const employeeEmail = 'archive-' + randomUUID() + '@teamboard.test';
  const employeePassword = randomUUID();
  const employeeRecord = await request('POST', '/auth/register', 201, null, {
    email: employeeEmail, password: employeePassword,
  });
  const employee = await login(employeeEmail, employeePassword);
  const project = await request('POST', '/projects', 201, admin, { name: 'Archive lifecycle' });
  const projectPath = '/projects/' + project.id;
  const task = await request('POST', '/tasks', 201, admin, {
    projectId: project.id, title: 'Archived task',
  });
  const taskPath = '/tasks/' + task.id;
  await request('PATCH', taskPath, 200, admin, { assigneeId: employeeRecord.id });
  const entry = await request('POST', taskPath + '/time-entries', 201, employee, {
    startedAt: '2025-03-10T09:00:00Z', endedAt: '2025-03-10T10:00:00Z', note: 'Before archive',
  });
  await request('POST', `/time-entries/${entry.id}/approve`, 200, admin);
  const entryPath = '/time-entries/' + entry.id;
  let deleted = false;

  try {
    await request('POST', projectPath + '/archive', 404, employee);
    const archived = await request('POST', projectPath + '/archive', 200, admin);
    assert.ok(archived.archivedAt);
    assert.ok((await request('GET', '/projects', 200, admin))
      .find((item) => item.id === project.id).archivedAt);
    assert.ok((await request('GET', projectPath, 200, admin)).archivedAt);
    assert.deepEqual((await request('GET', projectPath + '/tasks?page=1&limit=5', 200, admin))
      .items.map((item) => item.id), [task.id]);
    assert.equal((await request('GET', taskPath, 200, admin)).id, task.id);
    assert.equal((await request('GET', taskPath + '/time-entries', 200, employee))[0].id, entry.id);
    assert.equal((await request('GET', taskPath + '/time-summary', 200, employee)).entryCount, 1);
    assert.equal((await request('GET', projectPath + '/time-summary', 200, admin)).totalLoggedHours, 1);

    await request('PATCH', projectPath, 403, admin, { name: 'Blocked rename' });
    await request('DELETE', projectPath, 403, admin);
    await request('POST', '/tasks', 403, admin, { projectId: project.id, title: 'Blocked task' });
    await request('PATCH', taskPath, 403, admin, { title: 'Blocked edit' });
    await request('DELETE', taskPath, 403, admin);
    await request('POST', taskPath + '/time-entries', 403, employee, {
      startedAt: '2025-03-11T09:00:00Z', endedAt: '2025-03-11T10:00:00Z',
    });
    await request('PATCH', entryPath, 403, employee, { note: 'Blocked edit' });
    await request('DELETE', entryPath, 403, employee);
    await request('POST', projectPath + '/restore', 404, employee);

    const restored = await request('POST', projectPath + '/restore', 200, admin);
    assert.equal(restored.archivedAt, null);
    await request('PATCH', projectPath, 200, admin, { name: 'Restored project' });
    assert.equal((await request('PATCH', taskPath, 200, admin, { title: 'Writable task' })).title,
      'Writable task');
    const restoredTask = await request('POST', '/tasks', 201, admin, {
      projectId: project.id, title: 'Writable new task',
    });
    await request('DELETE', '/tasks/' + restoredTask.id, 204, admin);
    const restoredEntry = await request('POST', taskPath + '/time-entries', 201, employee, {
      startedAt: '2025-03-12T09:00:00Z', endedAt: '2025-03-12T10:00:00Z',
    });
    assert.equal(restoredEntry.approvalStatus, 'pending');
    await request('DELETE', projectPath, 204, admin);
    deleted = true;
  } finally {
    if (!deleted) {
      const current = await request('GET', projectPath, 200, admin);
      if (current.archivedAt) await request('POST', projectPath + '/restore', 200, admin);
      await request('DELETE', projectPath, 204, admin);
    }
  }
});

test('attendance correction requests require ownership and admin review with an audit trail', async () => {
  async function createEmployee() {
    const email = 'correction-' + randomUUID() + '@teamboard.test';
    const password = randomUUID();
    const registered = await request('POST', '/auth/register', 201, null, { email, password });
    return { id: registered.id, token: await login(email, password) };
  }

  const employee = await createEmployee();
  const otherEmployee = await createEmployee();
  const openRecord = await request('POST', '/attendance/clock-in', 201, employee.token);
  await request('POST', `/attendance/${openRecord.id}/corrections`, 400, employee.token, {
    proposedClockOut: '2026-01-01T10:00:00Z', reason: 'Still open',
  });
  const closedRecord = await request('POST', '/attendance/clock-out', 201, employee.token);
  const proposedClockOut = new Date(Date.parse(closedRecord.clockIn) + 30000).toISOString();
  const correctionPath = `/attendance/${closedRecord.id}/corrections`;
  await request('POST', correctionPath, 400, employee.token, {
    proposedClockOut: '2026-01-01T10:00:00', reason: 'Offset missing',
  });
  await request('POST', correctionPath, 400, employee.token, {
    proposedClockOut: new Date(Date.parse(closedRecord.clockIn) - 1).toISOString(),
    reason: 'Before clock-in',
  });
  await request('POST', correctionPath, 404, otherEmployee.token, {
    proposedClockOut, reason: 'Not my record',
  });

  const pending = await request('POST', correctionPath, 201, employee.token, {
    proposedClockOut, reason: 'Clock-out was recorded incorrectly',
  });
  assert.equal(pending.status, 'pending');
  await request('POST', correctionPath, 409, employee.token, {
    proposedClockOut, reason: 'Duplicate pending request',
  });
  await request('GET', '/attendance/corrections/pending', 403, employee.token);
  await request('POST', `/attendance/corrections/${pending.id}/approve`, 403, employee.token);
  await request('POST', `/attendance/corrections/${pending.id}/reject`, 403, employee.token);
  await request('PATCH', `/attendance/corrections/${pending.id}`, 404, employee.token, {
    proposedClockOut: '2026-01-01T10:30:00Z',
  });

  const admin = await login('admin@teamboard.test');
  const adminId = JSON.parse(Buffer.from(admin.split('.')[1], 'base64url').toString()).sub;
  assert.ok((await request('GET', '/attendance/corrections/pending', 200, admin))
    .some(item => item.id === pending.id));
  const approved = await request('POST', `/attendance/corrections/${pending.id}/approve`, 200, admin);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.reviewedById, adminId);
  assert.ok(approved.decidedAt);
  const corrected = (await request('GET', '/attendance/me', 200, employee.token))
    .find(record => record.id === closedRecord.id);
  assert.equal(Date.parse(corrected.clockOut), Date.parse(proposedClockOut));
  assert.ok(!(await request('GET', '/attendance/corrections/pending', 200, admin))
    .some(item => item.id === pending.id));
  await request('POST', `/attendance/corrections/${pending.id}/approve`, 409, admin);
  await request('POST', `/attendance/corrections/${pending.id}/reject`, 409, admin);

  const rejectedRecord = await request('POST', '/attendance/clock-in', 201, otherEmployee.token);
  const closedRejectedRecord = await request('POST', '/attendance/clock-out', 201, otherEmployee.token);
  const rejectedProposal = new Date(Date.parse(closedRejectedRecord.clockIn) + 30000).toISOString();
  const rejectedRequest = await request(
    'POST', `/attendance/${rejectedRecord.id}/corrections`, 201, otherEmployee.token,
    { proposedClockOut: rejectedProposal, reason: 'Request to reject' },
  );
  const rejected = await request(
    'POST', `/attendance/corrections/${rejectedRequest.id}/reject`, 200, admin,
  );
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.reviewedById, adminId);
  assert.ok(rejected.decidedAt);
  const unchanged = (await request('GET', '/attendance/me', 200, otherEmployee.token))
    .find(record => record.id === rejectedRecord.id);
  assert.equal(unchanged.clockOut, closedRejectedRecord.clockOut);
  await request('POST', `/attendance/corrections/${rejectedRequest.id}/reject`, 409, admin);
});
