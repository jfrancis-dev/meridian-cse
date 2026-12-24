import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().refine(
    // Rule 1: the owner bypasses row-level security, so never start with the owner's login.
    (url) => URL.canParse(url) && new URL(url).username === 'cse_app',
    'must be a connection string for the cse_app login',
  ),
  NEON_AUTH_BASE_URL: z.url(),
  NEON_AUTH_JWKS_URL: z.url(),
});

export type Config = z.infer<typeof schema>;

export function readConfig(env: Record<string, string | undefined>): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    // Name the settings only. Their values are secrets.
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Bad server settings. ${problems.join('; ')}`);
  }
  return result.data;
}
