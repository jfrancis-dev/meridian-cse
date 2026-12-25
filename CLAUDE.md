# Meridian

An interactive reviewer for the Philippine Civil Service Exam, called CSE Coach in the plan and in the app.

**Before you implement any task, consult `ARCHITECTURE.md` and name the conventions that apply.** If a solution exists there or in the
code, reuse it. Don't introduce another approach unless the documented one can't meet the requirement. Its section 13 says what you
may decide yourself and what the owner decides.

| File | Holds |
|---|---|
| `ARCHITECTURE.md` | The technical authority: structure, boundaries, conventions, security, design, who may decide |
| `claude/PLAN.md` | What to build and when: scope, screens, lessons, rewards |
| `claude/SPEC.md` | Exact behaviour: API, transactions, states, sign-in. It wins on behaviour. |
| `claude/sessions.md` | The task list, where the work stands, and decisions |
| `claude/workflow.md` | How the five agents in `.claude/agents/` work together |
| `README.md` | How to run, test and deploy |

`claude/` is not in git. If it is missing, ask the owner for it.

**The plan and the spec describe a design, not what is built.** A ticked task in `sessions.md` is built. Check the code
before you say that something exists. If two documents conflict, or the code differs from them, report it. Don't choose silently.

## Never

- Push, merge to `main`, deploy, or change Vercel, unless the owner asks for it. Pushing may publish the live site.
- Touch the production database. Use only `.env.development.local`, and stop if `NEON_BRANCH` is not `development`.
  Never read `.env.local`. Don't use the Neon tools; use the app's own scripts and `pg`.
- Change anything in the `cse-content` repo. You may read it.
- Print or commit a password, token or connection string.
- Weaken, skip or delete a test to make it pass.
- Tick boxes in `PLAN.md`. Those need the owner or the learner.
- Add a service, a paid feature, custom metrics or a new package that ships with the app, unless the owner approved it. A package
  for development only needs a reason in your report.
- Make a category C decision (`ARCHITECTURE.md` section 13) without the owner.

## Working on a task

- Work on the git branch `build` (create it from `main` if missing). Commit locally, in small steps. If
  `e2e/sign-in.spec.ts`, `CLAUDE.md` or `.claude/agents/` is still uncommitted, commit each by itself first.
- Read only the sections your task names, then the code you need. Search instead of opening whole files.
- Put database changes in a new file, `db/005_<name>.sql` and up. Never edit 001 to 004, because production has them. Run it as the
  owner on the development branch only, and list it in `sessions.md` under "For the owner" (`ARCHITECTURE.md` section 6).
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

Browser tests. This starts both servers, runs the command and stops only those two. All folders share one test account, so runs take
turns. Set the Bash timeout to 600000:

```bash
TEST_SLOT=main bash claude/test-copy.sh run npm run e2e
```

- One file: `… run npx playwright test e2e/notebook.spec.ts`. Your own script: `… run node <file>`, with the address in `E2E_URL`.
- "busy" (exit 75) or "servers did not start": run it once more. If port 3000 or 4200 is still in use afterwards, stop only a server
  that you started.
- Testers use the copy instead (`tester.md`), never this folder.

Never wait without a limit in a script of your own. Put screenshots in a temp folder, not the repo.
