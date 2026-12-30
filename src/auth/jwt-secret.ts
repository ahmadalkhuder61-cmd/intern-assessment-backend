import { randomBytes } from 'node:crypto';

const missingProductionSecret = 'JWT_SECRET must be set to a non-empty value when NODE_ENV=production';

export function assertJwtSecretConfigured(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV === 'production' && !env.JWT_SECRET?.trim()) {
    throw new Error(missingProductionSecret);
  }
}

export function getJwtSecret(env: NodeJS.ProcessEnv = process.env) {
  assertJwtSecretConfigured(env);
  return env.JWT_SECRET?.trim() || randomBytes(32);
}
