// Runs the five SQL files, in order, on the Neon development branch: npm run db:setup
// The cse_app password comes from DATABASE_URL, so 001_learner.sql keeps its placeholder.
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('This script is for the development branch only.');

const app = new URL(DATABASE_URL);
const owner = new URL(OWNER_DATABASE_URL);
if (app.hostname.replace('-pooler', '') !== owner.hostname.replace('-pooler', ''))
  throw new Error('DATABASE_URL and OWNER_DATABASE_URL point at different branches.');

const password = decodeURIComponent(app.password);
if (app.username !== 'cse_app' || password.length < 24 || password.includes("'"))
  throw new Error('DATABASE_URL needs the cse_app login and a password of 24 or more characters.');

const client = new pg.Client({ connectionString: OWNER_DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(`select 1 from pg_namespace where nspname = 'learner'`);
  if (rows.length) {
    console.log('The learner schema already exists. Nothing was changed.');
  } else {
    // All five or none. 002 to 005 carry their own begin and commit, so take those out.
    await client.query('begin');
    for (const file of ['001_learner.sql', '002_rewards.sql', '003_hardening.sql', '004_mistake_changes.sql', '005_chests.sql']) {
      const sql = await readFile(new URL(file, import.meta.url), 'utf8');
      await client.query(sql.replace(/^(begin|commit);$/gm, '').replace('CHANGE_ME', () => password));
      console.log(`ran ${file}`);
    }
    await client.query('commit');
  }
} catch (error) {
  await client.query('rollback');
  throw error;
} finally {
  await client.end();
}
