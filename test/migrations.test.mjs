import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('ts-node/register');

function synchronizeFor(nodeEnv) {
  const env = { ...process.env };
  if (nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = nodeEnv;
  return spawnSync(process.execPath, [
    '-r', 'ts-node/register',
    '-e',
    "process.stdout.write(String(require('./src/db/config').db.synchronize))",
  ], {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
  });
}

test('schema synchronization is enabled in development and disabled in production', () => {
  const development = synchronizeFor('development');
  assert.equal(development.status, 0, development.stderr);
  assert.equal(development.stdout, 'true');

  const production = synchronizeFor('production');
  assert.equal(production.status, 0, production.stderr);
  assert.equal(production.stdout, 'false');

  const unspecified = synchronizeFor(undefined);
  assert.equal(unspecified.status, 0, unspecified.stderr);
  assert.equal(unspecified.stdout, 'false');
});

test('DataSource keeps prior migrations intact and applies new schemas incrementally', async () => {
  const dataSource = require('../src/db/data-source.ts').default;
  await dataSource.buildMetadatas();

  assert.equal(dataSource.options.synchronize, false);
  const migrations = [...dataSource.migrations].sort((left, right) => {
    const timestamp = migration => Number(migration.constructor.name.match(/\d+$/)[0]);
    return timestamp(left) - timestamp(right);
  });
  assert.deepEqual(migrations.map(migration => migration.constructor.name), [
    'InitialSchema1767225600000',
    'AddAttendanceCorrections1767225600001',
    'AddTimeEntryApproval1767225600002',
    'ConvertTimeEntryHours1767225600003',
  ]);

  const statementsByMigration = [];
  for (const migration of migrations) {
    const statements = [];
    await migration.up({ query: async statement => statements.push(statement) });
    statementsByMigration.push(statements);
  }
  const [initialStatements, correctionStatements, approvalStatements, hoursStatements] = statementsByMigration;
  assert.equal(initialStatements.some(statement => statement.includes('CREATE TABLE "attendance_correction"')), false);
  assert.equal(initialStatements.some(statement => statement.includes('"approvalStatus"')), false);
  assert.ok(correctionStatements.some(statement => statement.includes('CREATE TABLE "attendance_correction"')));
  assert.ok(correctionStatements.some(statement =>
    statement.includes('CREATE UNIQUE INDEX "IDX_attendance_correction_pending_attendance"') &&
    statement.includes(`WHERE "status" = 'pending'`)));
  assert.ok(approvalStatements.some(statement =>
    statement.includes('ADD "approvalStatus" character varying NOT NULL DEFAULT \'approved\'')));
  assert.deepEqual(hoursStatements, [
    'UPDATE "time_entry" SET "hours" = "hours" / 3600000.0',
  ]);

  const allStatements = statementsByMigration.flat();
  const allSql = allStatements.join('\n');
  const normalizedSql = allSql.replace(/\s+/g, ' ');
  const tables = allStatements.filter(statement => statement.includes('CREATE TABLE'));
  assert.equal(tables.length, dataSource.entityMetadatas.length);
  for (const metadata of dataSource.entityMetadatas) {
    const table = tables.find(statement => statement.includes(`CREATE TABLE "${metadata.tableName}"`));
    assert.ok(table, `Missing table ${metadata.tableName}`);
    for (const column of metadata.columns) {
      assert.ok(
        table.includes(`"${column.databaseName}"`) ||
        normalizedSql.includes(`ALTER TABLE "${metadata.tableName}" ADD "${column.databaseName}"`),
        `Missing ${metadata.tableName}.${column.databaseName}`,
      );
    }
    const primaryKey = dataSource.namingStrategy.primaryKeyName(
      metadata.tablePath, metadata.primaryColumns.map(column => column.databaseName),
    );
    assert.ok(table.includes(`CONSTRAINT "${primaryKey}"`), `Missing ${primaryKey}`);
    for (const foreignKey of metadata.foreignKeys) {
      assert.ok(normalizedSql.includes(`CONSTRAINT "${foreignKey.name}"`), `Missing ${foreignKey.name}`);
    }
    for (const unique of metadata.uniques) {
      assert.ok(table.includes(`CONSTRAINT "${unique.name}"`), `Missing ${unique.name}`);
    }
    for (const index of metadata.indices) {
      assert.ok(normalizedSql.includes(`"${index.name}"`), `Missing ${index.name}`);
    }
  }

  const rollbackStatements = [];
  await migrations[2].down({ query: async statement => rollbackStatements.push(statement) });
  assert.deepEqual(rollbackStatements, [
    'DROP INDEX "IDX_time_entry_approval_status"',
    'ALTER TABLE "time_entry" DROP CONSTRAINT "FK_1fa88ec189146f20cd4a9d53088"',
    'ALTER TABLE "time_entry" DROP COLUMN "reviewedAt"',
    'ALTER TABLE "time_entry" DROP COLUMN "reviewedById"',
    'ALTER TABLE "time_entry" DROP COLUMN "reviewReason"',
    'ALTER TABLE "time_entry" DROP COLUMN "approvalStatus"',
  ]);

  const hoursRollbackStatements = [];
  await migrations[3].down({ query: async statement => hoursRollbackStatements.push(statement) });
  assert.deepEqual(hoursRollbackStatements, [
    'UPDATE "time_entry" SET "hours" = "hours" * 3600000.0',
  ]);
});
