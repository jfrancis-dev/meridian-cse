import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { AppError } from './errors.js';

const id = crypto.randomUUID();

/** The real app, with a database that knows nobody's mistakes. */
function setup() {
  const lines: string[] = [];
  const app = createApp({
    db: {
      ping: async () => {},
      withUser: async () => {
        throw new AppError('not_found');
      },
      close: async () => {},
    },
    verifyToken: async (header) => {
      if (header !== 'Bearer good') throw new AppError('signed_out');
      return 'user-1';
    },
    signIn: new Hono(),
    clock: () => new Date('2027-01-03T16:00:00Z'),
    log: (line) => lines.push(line),
  });
  return { app, lines };
}

test.each([
  ['GET', '/api/mistakes', '/api/mistakes'],
  ['GET', `/api/mistakes/${id}`, '/api/mistakes/:questionId'],
  ['PATCH', `/api/mistakes/${id}`, '/api/mistakes/:questionId'],
  ['GET', '/api/lessons', '/api/lessons'],
  ['GET', '/api/mocks', '/api/mocks'],
  ['GET', `/api/mocks/${id}`, '/api/mocks/:id'],
  ['POST', `/api/mocks/${id}/finish`, '/api/mocks/:id/finish'],
  ['PUT', '/api/lessons/must-be-true', '/api/lessons/:slug'],
])('a mounted routes file needs a token and logs its pattern: %s %s', async (method, path, pattern) => {
  const { app, lines } = setup();
  const body = { PATCH: '{"reason":"rushed"}', PUT: '{"step":1,"completed":false}' }[method];
  for (const [authorization, status, error] of [['', 401, 'signed_out'], ['Bearer good', 404, 'not_found']] as const) {
    const response = await app.request(path, { method, body, headers: { authorization } });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error, requestId: expect.any(String) });
    expect(JSON.parse(lines.at(-1)!)).toMatchObject({ route: `${method} ${pattern}`, status, error });
  }
  expect(lines).toHaveLength(2);
  expect(lines.join()).not.toContain(id);
});
