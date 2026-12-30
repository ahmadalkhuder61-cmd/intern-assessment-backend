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

test('DataSource discovers correction migration without changing the initial schema', async () => {
  const dataSource = require('../src/db/data-source.ts').default;
  await dataSource.buildMetadatas();

  assert.equal(dataSource.options.synchronize, false);
  const initialMigration = dataSource.migrations.find(
    migration => migration.constructor.name === 'InitialSchema1767225600000',
  );
  const correctionMigration = dataSource.migrations.find(
    migration => migration.constructor.name === 'AddAttendanceCorrections1767225600001',
  );
  assert.ok(initialMigration);
  assert.ok(correctionMigration);

  const initialStatements = [];
  await initialMigration.up({ query: async statement => initialStatements.push(statement) });
  const initialTables = initialStatements.filter(statement => statement.includes('CREATE TABLE'));
  const initialEntities = dataSource.entityMetadatas.filter(metadata => metadata.tableName !== 'attendance_correction');
  assert.equal(initialTables.length, initialEntities.length);
  assert.equal(initialStatements.some(statement => statement.includes('CREATE TABLE "attendance_correction"')), false);
  for (const metadata of initialEntities) {
    const table = initialTables.find(statement => statement.includes(`CREATE TABLE "${metadata.tableName}"`));
    assert.ok(table, `Missing table ${metadata.tableName}`);
    for (const column of metadata.columns) {
      assert.ok(table.includes(`"${column.databaseName}"`), `Missing ${metadata.tableName}.${column.databaseName}`);
    }
    const primaryKey = dataSource.namingStrategy.primaryKeyName(
      metadata.tablePath, metadata.primaryColumns.map(column => column.databaseName),
    );
    assert.ok(table.includes(`CONSTRAINT "${primaryKey}"`), `Missing ${primaryKey}`);
    for (const foreignKey of metadata.foreignKeys) {
      assert.ok(table.includes(`CONSTRAINT "${foreignKey.name}"`), `Missing ${foreignKey.name}`);
    }
    for (const unique of metadata.uniques) {
      assert.ok(table.includes(`CONSTRAINT "${unique.name}"`), `Missing ${unique.name}`);
    }
    for (const index of metadata.indices) {
      assert.ok(initialStatements.some(statement => statement.includes(`CREATE INDEX "${index.name}"`)), `Missing ${index.name}`);
    }
  }

  const correctionStatements = [];
  await correctionMigration.up({ query: async statement => correctionStatements.push(statement) });
  const correctionMetadata = dataSource.entityMetadatas.find(metadata => metadata.tableName === 'attendance_correction');
  const correctionTable = correctionStatements.find(statement =>
    statement.includes('CREATE TABLE "attendance_correction"'));
  assert.ok(correctionTable);
  for (const column of correctionMetadata.columns) {
    assert.ok(correctionTable.includes(`"${column.databaseName}"`), `Missing attendance_correction.${column.databaseName}`);
  }
  for (const foreignKey of correctionMetadata.foreignKeys) {
    assert.ok(correctionTable.includes(`CONSTRAINT "${foreignKey.name}"`), `Missing ${foreignKey.name}`);
  }
  assert.ok(correctionStatements.some(statement =>
    statement.includes('CREATE UNIQUE INDEX "IDX_attendance_correction_pending_attendance"') &&
    statement.includes(`WHERE "status" = 'pending'`)));

  const rollbackStatements = [];
  await correctionMigration.down({ query: async statement => rollbackStatements.push(statement) });
  assert.deepEqual(rollbackStatements, ['DROP TABLE "attendance_correction"']);
});
