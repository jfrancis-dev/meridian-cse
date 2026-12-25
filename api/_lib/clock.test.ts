import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** Every way to read the time in TypeScript or in SQL. */
const readsTheTime = [
  /\bnew\s+Date\b(?!\s*\(\s*[^\s)])/, // without an argument
  /(?<!new\s+)\bDate\s*\(/, // called as a function, it ignores its argument
  /\bDate\s*\.\s*now\b/,
  /\bTemporal\s*\.\s*Now\b/,
  /\btimeOrigin\b/,
  // performance.now() only measures how long something took.
  /(?<!\bperformance\.)\b(now|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(\s*\)/i,
  /\b(current_date|current_time|current_timestamp|localtime|localtimestamp)\b/i,
  /'(now|today|tomorrow|yesterday)'/i, // Postgres reads these words as a time
];
const readsIt = (code: string) => readsTheTime.some((pattern) => pattern.test(code));

const files = ['api', 'shared'].flatMap((folder) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((file) => join(folder, file).replaceAll('\\', '/'))
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts')),
);

test('only the clock reads the time', () => {
  expect(files).toContain('api/_lib/app.ts');
  expect(files).toContain('shared/dates.ts');
  expect(files.filter((file) => readsIt(readFileSync(file, 'utf8')))).toEqual(['api/_lib/clock.ts']);
});

test.each([
  'new Date()', 'new Date( )', 'new Date;', 'Date()', 'Date.now()', 'Date.now', 'Temporal.Now.instant()',
  'select now()', 'NOW ()', 'clock_timestamp()', 'statement_timestamp()', 'transaction_timestamp()', 'timeofday()',
  'current_date', 'CURRENT_TIMESTAMP', 'current_time', 'localtime', 'localtimestamp', `'now'::timestamptz`, `date 'today'`,
])('that test finds "%s"', (code) => expect(readsIt(code)).toBe(true));

test.each(['new Date(value)', 'const now: Date = clock()', 'Date.parse(to)', 'performance.now() - started', 'manilaToday(now)'])(
  'and allows "%s"',
  (code) => expect(readsIt(code)).toBe(false),
);
