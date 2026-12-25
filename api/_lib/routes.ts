// What every routes file needs. Such a file exports one function that takes `Pick<Services, 'db' | 'clock'>` and
// returns a `new Hono<Env>()` with full paths, such as `/mistakes/:questionId`. `app.ts` mounts it at `/`, below the
// token check. No `.use()` and no `onError` in it: at `/`, a `.use()` also runs for the requests of other modules,
// and `app.ts` already answers and logs every error.
import type { Context } from 'hono';
import { z } from 'zod';
import { AppError } from './errors.js';

export type Env = { Variables: { requestId: string; userId: string } };

export async function bodyOf<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  return parsed(schema, await c.req.json().catch(() => null));
}

export function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('invalid');
  return result.data;
}

/** An id that cannot exist looks the same as one that does not. */
export function idOf(c: Context, name: 'id' | 'questionId'): string {
  const id = z.uuid().safeParse(c.req.param(name));
  if (!id.success) throw new AppError('not_found');
  return id.data;
}
