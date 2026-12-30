import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('reflect-metadata');
require('ts-node/register');

const { Module, ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { JwtService } = require('@nestjs/jwt');
const { getRepositoryToken } = require('@nestjs/typeorm');
const { ThrottlerModule } = require('@nestjs/throttler');
const { AuthController } = require('../src/auth/auth.controller.ts');
const { User } = require('../src/db/entities.ts');

test('login and registration enforce separate per-IP limits without trusting forwarded IPs by default', async () => {
  class AuthThrottleTestModule {}
  Module({
    imports: [ThrottlerModule.forRoot([{ ttl: 15 * 60 * 1000, limit: 10 }])],
    controllers: [AuthController],
    providers: [
      { provide: getRepositoryToken(User), useValue: { findOne: async () => null } },
      { provide: JwtService, useValue: { signAsync: async () => 'test-token' } },
    ],
  })(AuthThrottleTestModule);

  const app = await NestFactory.create(AuthThrottleTestModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0, '127.0.0.1');
  try {
    const { port } = app.getHttpServer().address();
    const send = async (path, forwardedFor) => fetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': forwardedFor,
      },
      body: '{}',
    });

    for (let attempt = 1; attempt <= 10; attempt++) {
      assert.equal((await send('/auth/login', `203.0.113.${attempt}`)).status, 400);
    }
    assert.equal((await send('/auth/login', '203.0.113.99')).status, 429);

    for (let attempt = 1; attempt <= 5; attempt++) {
      assert.equal((await send('/auth/register', '198.51.100.10')).status, 400);
    }
    assert.equal((await send('/auth/register', '198.51.100.10')).status, 429);

    app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');
    for (let attempt = 1; attempt <= 5; attempt++) {
      assert.equal((await send('/auth/register', '198.51.100.11')).status, 400);
    }
    assert.equal((await send('/auth/register', '198.51.100.11')).status, 429);
    assert.equal((await send('/auth/register', '198.51.100.12')).status, 400);
  } finally {
    await app.close();
  }
});
