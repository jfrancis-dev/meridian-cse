# Meridian

An interactive reviewer for the Philippine Civil Service Exam, called CSE Coach in the plan and in the app.

| File | Holds |
|---|---|
| `claude/PLAN.md` | What to build and when: scope, screens, lessons, rewards |
| `claude/SPEC.md` | Exact behaviour: API, transactions, states, sign-in. It wins over the plan on behaviour. |
| `claude/sessions.md` | The task list, where the work stands, and decisions |
| `claude/workflow.md` | How the five agents in `.claude/agents/` work together |
| `README.md` | How to run, test and deploy |

`claude/` is not in git. If it is missing, ask the owner for it.

**The plan and the spec describe a design, not what is built.** A ticked task in `sessions.md` is built. Check the code
before you say that something exists.

## Architecture

```
web/ Angular  ->  /api Hono  ->  Neon Postgres
                                 public:  question bank, read only
shared/ types and pure rules     learner: progress, read and write
```

- **Angular:** standalone components, signals, strict TypeScript, small files.
- **Two repos.** The questions belong to `cse-content` (`../../cse-content/cse-content` from here). This repo owns lessons,
  screens, the API and progress. The contract is topic ids, skill ids and the question format. Lessons point to a **skill
  id**, never to a question.
- **Questions have versions.** Save the question id and version with each answer. The text of a version is in
  `question_versions`.
- **Attempts never change.** `cse_app` can add and read them, not edit or delete them.
- **Mistakes keep a full copy of the question,** so they stay readable when the bank changes. Reviews are spaced, and four
  correct reviews in a row mean mastered (`SPEC.md` section 4).
- **Access:** sign-in goes through the app's own `/api/auth`. The API checks the token and `learner.members`, connects as
  `cse_app` and never as the owner, and does all `learner` work through `withUser` in `api/_lib/db.ts`. Row-level security
  is a second lock.
- **Answers stay on the server** until an answer is saved, or until a mock is finished.
- Put grading, scheduling and XP rules in `shared/` as pure functions.

## Never

- Push, merge to `main`, deploy, or change Vercel, unless the owner asks for it. Pushing may publish the live site.
- Touch the production database. Use only `.env.development.local`, and stop if `NEON_BRANCH` is not `development`.
  Never read `.env.local`. Don't use the Neon tools; use the app's own scripts and `pg`.
- Change anything in the `cse-content` repo. You may read it.
- Print or commit a password, token or connection string.
- Weaken, skip or delete a test to make it pass.
- Tick boxes in `PLAN.md`. Those need the owner or the learner.
- Add a service, a paid feature or custom metrics. `@angular/cdk` is allowed. Any other new package needs a reason in
  your report.

## Working on a task

- Work on the git branch `build` (create it from `main` if missing). Commit locally, in small steps. If
  `e2e/sign-in.spec.ts`, `CLAUDE.md` or `.claude/agents/` is still uncommitted, commit each by itself first.
- Read only the sections your task names, then the code you need. Search instead of opening whole files.
- Put database changes in a new file, `db/004_<name>.sql` and up. Never edit 001 to 003. Run it as the owner on the
  development branch only, and list it in `sessions.md` under "For the owner".
- Test with rows you create under your own test users, and delete only those rows afterwards.
- Phones: Android with Chrome, and iPhone with Safari. Support both.
- Leave the app working and every check passing, even if you can't finish.

## Commands

Start **every** Bash command that uses Node with this line. Without it, Vitest fails with "failed to find the current
suite" (a lowercase `c:` in the path) and the web tests fail on Node 23:

```bash
cd "$(git rev-parse --show-toplevel)" && export PATH="$(cygpath -u "$(npx -y node@24 -p 'require("path").dirname(process.execPath)')"):$PATH"
```

All checks except the browser, side by side. Read a log only if its check failed:

```bash
T=$(mktemp -d)
for s in test test:web test:db typecheck build; do
  (timeout 110 npm run $s >"$T/${s/:/-}.log" 2>&1; echo "$s exit $?") &
done; wait; echo "logs: $T"
```

Browser tests. This starts both servers and stops only those two:

```bash
T=$(mktemp -d)
npm run dev:api >"$T/api.log" 2>&1 & A=$!
npm run dev:web >"$T/web.log" 2>&1 & W=$!
if timeout 60 bash -c 'until curl -sf -m 5 localhost:4200/api/health >/dev/null; do sleep 1; done'; then
  timeout 200 npm run e2e >"$T/e2e.log" 2>&1; echo "e2e exit $?"; grep -E 'passed|failed|✘|^ +x ' "$T/e2e.log"
else echo "servers did not start"; tail -n 5 "$T/api.log" "$T/web.log"; fi; echo "logs: $T"
for p in $A $W; do taskkill //T //F //PID "$(cat /proc/$p/winpid)" >/dev/null 2>&1; done
```

The web server sometimes hangs at the start. If you see "servers did not start", run the block once more. Use the same
start and stop lines for your own browser scripts, never a wait without a limit. If port 3000 or 4200 is still in use
afterwards, stop only a server that you started.

Set the Bash timeout to 300000 for the browser tests. Put screenshots in a temp folder, not the repo.
