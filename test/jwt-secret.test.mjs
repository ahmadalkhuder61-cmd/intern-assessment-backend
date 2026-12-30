import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

function importEntry(env, entry) {
  return spawnSync(process.execPath, ['-r', 'ts-node/register', '-e', `require('./src/${entry}.ts')`], {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
  });
}

test('production app initialization requires a non-empty JWT_SECRET', () => {
  for (const secret of [undefined, '   ']) {
    const env = { ...process.env, NODE_ENV: 'production' };
    if (secret === undefined) delete env.JWT_SECRET;
    else env.JWT_SECRET = secret;

    const result = importEntry(env, 'app.module');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_SECRET must be set to a non-empty value when NODE_ENV=production/);
  }
});

test('development app initialization keeps the temporary JWT secret fallback', () => {
  const result = importEntry({
    ...process.env,
    NODE_ENV: 'development',
    JWT_SECRET: '',
  }, 'app.module');
  assert.equal(result.status, 0, result.stderr);
});

test('production seed is refused before database access', () => {
  const env = { ...process.env, NODE_ENV: 'production' };
  delete env.JWT_SECRET;
  env.DATABASE_URL = 'postgres://teamboard:teamboard@127.0.0.1:1/teamboard';
  const result = importEntry(env, 'seed');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Demo seeding is disabled in production/);
});
