// npm run reviews:rebuild -- <user id> [--write]     Exit code 1 if differences remain.
import type { Schedule } from '../../shared/schedule.js';
import { readConfig } from './config.js';
import { createDb } from './db.js';
import { AppError } from './errors.js';
import { rebuildReviews } from './rebuild.js';

if (process.env['NEON_BRANCH'] !== 'development') throw new Error('This command is for the development branch only.');
const [userId, option, ...rest] = process.argv.slice(2);
if (!userId || rest.length > 0 || (option !== undefined && option !== '--write'))
  throw new Error('Usage: npm run reviews:rebuild -- <user id> [--write]');
const write = option === '--write';

const inWords = (s: Schedule | null) =>
  s ? `${s.state}, streak ${s.streak}, due ${s.dueOn ?? 'never'}, mastered version ${s.masteredVersion ?? 'none'}` : 'no missed answer';

const db = createDb(readConfig(process.env).DATABASE_URL);
try {
  const { differences, missing } = await db.withUser(userId, (tx) => rebuildReviews(tx, userId, write));
  for (const { questionId, saved, rebuilt } of differences)
    console.log(`${questionId}\n  saved:   ${inWords(saved)}\n  rebuilt: ${inWords(rebuilt)}`);
  const left = write ? differences.filter((d) => !d.rebuilt).length : differences.length;
  console.log(`${differences.length} different, ${differences.length - left} corrected.`);
  if (missing > 0) console.log(`${missing} missed questions have no mistake. They were left alone.`);
  process.exitCode = left > 0 ? 1 : 0;
} catch (error) {
  // Never the message: it may name the user or the database.
  const { code, name } = error as { code?: string; name: string };
  console.error(error instanceof AppError ? error.code : `Failed: ${code ?? name}`);
  process.exitCode = 1;
} finally {
  await db.close();
}
