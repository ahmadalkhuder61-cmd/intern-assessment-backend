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

test('DataSource discovers initial migration and its current entity schema', async () => {
  const dataSource = require('../src/db/data-source.ts').default;
  await dataSource.buildMetadatas();

  assert.equal(dataSource.options.synchronize, false);
  assert.deepEqual(dataSource.migrations.map(migration => migration.constructor.name), ['InitialSchema1767225600000']);

  const statements = [];
  await dataSource.migrations[0].up({ query: async statement => statements.push(statement) });
  const tables = statements.filter(statement => statement.includes('CREATE TABLE'));
  assert.equal(tables.length, dataSource.entityMetadatas.length);
  for (const metadata of dataSource.entityMetadatas) {
    const table = tables.find(statement => statement.includes(`CREATE TABLE "${metadata.tableName}"`));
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
      assert.ok(statements.some(statement => statement.includes(`CREATE INDEX "${index.name}"`)), `Missing ${index.name}`);
    }
  }
});
