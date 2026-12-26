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

She can open one chest a day. Until February 28, 2027 her finished daily plan earns it. From March 1 she earns it by clearing the reviews that are due or finishing a mock, or with 10 mixed questions if no review was due that day. On March 13 it is free.

What you add for her stands in `learner.surprises`:

| `kind` | `milestone` | Opens |
|---|---|---|
| `note` | empty | In her first chest, and then in every 4th, until none is left |
| `theme` (shown as "Something for you"), `sticker` | empty | In the chests between them. When none is left, they hold a sticker of the app |
| any | `day:2027-03-13` | Only in the chest of that day |
| `treat` | `level:10`, `streak:7` (her longest streak in days), `mock:1` (so many mocks finished) or `boss:logic` (a topic id) | By its own button once she has reached it, beside the chest. It waits until she opens it, and stays on Today under "Your treats" |

A treat without a milestone, and any other text there, is never given. Rows of the same kind open in the order of their ids. She sees nothing of what she can't open yet. Don't set `opened_at` yourself.

**Your list** is in `claude/learner-surprises.sql`. It is private, so it is not in Git. Never put its texts into a commit, a test or an issue. To add it, after the code that needs it is deployed:

1. Open the file and put her user id from Neon Auth in the place of `PUT-HER-USER-ID-HERE`. That is the only line to change. Don't save the id into the repo.
2. Run the whole file as the database owner, in Neon's SQL editor. If the id is not in `learner.members`, it says so and saves nothing.
3. The last result shows 26 rows for her. You can run it again: it never adds a row twice.

One more surprise at any time:

```sql
insert into learner.surprises (user_id, kind, title, body, milestone) values
  ('<neon-auth-user-id>', 'note', 'For after a long day', 'Your own words. Line breaks stay.', null);
```

## Put it on Vercel

Import the repo as a new project. `vercel.json` holds the build settings and the Singapore region. The build first runs the tests that need no database or browser, and the type check. If one fails, nothing is deployed and the old version stays online. Add three settings: `DATABASE_URL` (the `cse_app` login), `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`. Never add the owner's connection string.

## Invite someone

Public sign-up must stay off in Neon Auth, on every branch.

1. Turn sign-up on, create the account with a password, and turn sign-up off again.
2. As the owner: `insert into learner.members (user_id) values ('<neon-auth-user-id>');`

## How sign-in works

Safari on iPhone can block cookies from another domain. So the app signs in through its own `/api/auth`, which passes the request to Neon Auth and sets the cookie on the app's own domain. A sign-in lasts 7 days and is extended when she comes back. The 15-minute token stays in memory, and the API checks it and `learner.members` on every request.
