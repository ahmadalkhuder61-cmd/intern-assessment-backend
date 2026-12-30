import { hash } from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';
import { db } from './db/config';
import { Attendance, Project, Task, TimeEntry, User } from './db/entities';
import { attendanceWorkDate } from './attendance/attendance-date';
import { duration } from './tracking/tracking.service';

const HOUR = 3600000;
const topics = ['Navigation', 'Profiles', 'Notifications', 'Reporting', 'Settings'];
const actions = ['Design', 'Build', 'Review'];

function recentDate(daysAgo: number, hour: number) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date;
}

async function seed(manager: EntityManager) {
  await manager.query('SELECT pg_advisory_xact_lock(573208)');
  if (await manager.existsBy(User, { email: 'admin@teamboard.test' })) {
    console.log('Demo already seeded.');
    return;
  }
  const passwordHash = await hash('TeamboardDemo1', 12);
  const [admin, alex, sam] = await manager.save(User, ['admin', 'alex', 'sam'].map(name => ({
    email: name + '@teamboard.test', passwordHash, role: name === 'admin' ? 'admin' : 'employee',
  })));
  const projects = await manager.save(Project, [
    { name: 'Employee portal', ownerId: admin.id },
    { name: 'Service desk', ownerId: alex.id },
  ]);

  const tasks = await manager.save(Task, Array.from({ length: 30 }, (_, i) => ({
    projectId: projects[Math.floor(i / 15)].id,
    title: `${actions[i % 3]} ${topics[Math.floor(i / 3) % 5].toLowerCase()}`,
    status: ['todo', 'in_progress', 'done'][i % 3],
    priority: ['normal', 'high', 'low'][i % 3],
    assigneeId: i % 2 ? sam.id : alex.id,
    estimatedHours: i % 7 === 0 ? null : 2 + i % 5,
  })));

  const attendance = [];
  for (let day = 0; day < 30; day++) {
    for (const employee of [alex, sam]) {
      const overnight = day === 7 && employee === sam;
      const clockIn = recentDate(day, overnight ? 22 : 8);
      const clockOut = day === 0 || day === 12 && employee === alex ? null :
        new Date(clockIn.getTime() + (overnight ? 6 : day % 4 === 0 ? 9 : 8) * HOUR);
      attendance.push({ employeeId: employee.id, clockIn, clockOut, workDate: attendanceWorkDate(clockIn) });
    }
  }
  await manager.save(Attendance, attendance);

  const entries = Array.from({ length: 80 }, (_, i) => {
    const task = tasks[i % tasks.length];
    const startedAt = recentDate(1 + i % 29, i % 9 === 0 ? 23 : 10);
    const endedAt = new Date(startedAt.getTime() + (i % 11 === 0 ? 0 : 2) * HOUR);
    const employeeId = i % 4 === 0 ? sam.id : task.assigneeId!;
    return { taskId: task.id, employeeId, startedAt, endedAt, hours: duration(startedAt, endedAt),
      note: ['Implementation', 'Review', 'Planning'][i % 3] };
  });
  await manager.save(TimeEntry, entries);
  console.log('Created 3 users, 2 projects, 30 tasks, 60 attendance records and 80 time entries.');
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeding is disabled in production');
  }
  const source = await new DataSource(db).initialize();
  try {
    await source.transaction(seed);
  } finally {
    await source.destroy();
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
