# meridian-cse

Interactive Civil Service Examination preparation platform featuring adaptive practice, spaced repetition, and personalized learning.

An Angular app (`web/`) and a Hono API (`api/`) that share types (`shared/`) and use one Neon database (`db/`). Questions come from the separate `cse-content` repo and are read only here.

## Run it on your computer

Needs Node 24 (24.15 or later) and Google Chrome.

1. `npm install`
2. Copy `.env.example` to `.env.development.local` and fill it in from the Neon **development** branch. For the `cse_app` password, make up a long random one.
3. `npm run db:setup` runs the five SQL files on that branch and gives `cse_app` that password. It does nothing if the first one has already run, so run a newer file in Neon by hand, as the owner.
4. In two terminals: `npm run dev:api` and `npm run dev:web`. Open http://localhost:4200.

`.env.local` belongs to the Neon CLI and points at production. The app never reads it, and the API refuses to start with the database owner's login.

## Test it

| Command | Checks |
|---|---|
| `npm test` | Dates, the review schedule, the clock, tokens, sign-in routes, errors, logs, picking and grading questions |
| `npm run test:web` | Token refresh, retries, unsent answers, which screen shows, and the practice and notebook screens |
| `npm run test:db` | Row isolation, `cse_app` rights, and the practice, answer, review, notebook, report and chest routes, on the development branch |
| `npm run e2e` | The app in Chrome at 375px. Start it first, or set `E2E_URL`. |
| `npm run typecheck` | API and shared types |

`npm run e2e` signs in as `member@`, `second@` and `stranger@example.com` with `E2E_PASSWORD`. The first two are in `learner.members`; the third is not.

## Check the review schedule

`npm run reviews:rebuild -- <user id>` works out every review date again from the saved answers, on the development branch, and lists what differs. Nothing changes until you add `--write`, which corrects the state, streak, due date and mastered version, and nothing else. It also lists where the XP for answers differs from the answers, and never changes XP. The exit code is 1 while differences remain.

## Database files

Nothing in the database records which files ran, so this table does. Add a line with each new file, and correct it when one is run.

| File in `db/` | Development | Production |
|---|---|---|
| `001_learner.sql` | yes | yes |
| `002_rewards.sql` | yes | yes |
| `003_hardening.sql` | yes | yes |
| `004_mistake_changes.sql` | yes | yes |
| `005_chests.sql` | yes | **no** |

Run a file on production before you deploy the code that needs it.

## Fill the chests

Each finished daily plan opens one chest. It holds the next surprise that you added for her, or a sticker of the app when none is left. As the owner:

```sql
insert into learner.surprises (user_id, kind, title, body, milestone) values
  ('<neon-auth-user-id>', 'note', 'For after a long day', 'Your own words. Line breaks stay.', null),
  ('<neon-auth-user-id>', 'treat', 'Milk tea on me', 'Send me this page.', 'streak:7');
```

- `kind` is `note`, `treat`, `sticker` or `theme` (shown as "Something for you").
- `milestone` is empty for any day, or one of three forms: `level:10`, `streak:7` (her longest streak in days) or `boss:logic` (a topic id). Any other text is never given. A reached milestone comes first, in her next chest.
- She sees nothing of a surprise before its chest is open. Don't set `opened_at` yourself.

## Put it on Vercel

Import the repo as a new project. `vercel.json` holds the build settings and the Singapore region. The build first runs the tests that need no database or browser, and the type check. If one fails, nothing is deployed and the old version stays online. Add three settings: `DATABASE_URL` (the `cse_app` login), `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`. Never add the owner's connection string.

## Invite someone

Public sign-up must stay off in Neon Auth, on every branch.

1. Turn sign-up on, create the account with a password, and turn sign-up off again.
2. As the owner: `insert into learner.members (user_id) values ('<neon-auth-user-id>');`

## How sign-in works

Safari on iPhone can block cookies from another domain. So the app signs in through its own `/api/auth`, which passes the request to Neon Auth and sets the cookie on the app's own domain. A sign-in lasts 7 days and is extended when she comes back. The 15-minute token stays in memory, and the API checks it and `learner.members` on every request.
