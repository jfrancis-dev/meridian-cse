import { createApp } from './app.js';
import { systemClock } from './clock.js';
import { readConfig } from './config.js';
import { createDb } from './db.js';
import { signInRoutes } from './sign-in.js';
import { createVerifyToken } from './token.js';

export function start(env: Record<string, string | undefined>) {
  const config = readConfig(env);
  return createApp({
    db: createDb(config.DATABASE_URL),
    verifyToken: createVerifyToken(config.NEON_AUTH_BASE_URL, new URL(config.NEON_AUTH_JWKS_URL)),
    signIn: signInRoutes(config.NEON_AUTH_BASE_URL),
    clock: systemClock,
  });
}
