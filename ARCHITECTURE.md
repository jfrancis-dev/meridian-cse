# Meridian: architecture

How Meridian (called CSE Coach in the app) is built, and who may decide what. **Decide once, write it here, build it the same way
every time.**

**Before any task,** read section 2 and the sections that your task touches, and name the conventions that apply. If a solution
exists, reuse it. A new approach is allowed only if the one described here can't meet the requirement, and then section 13 applies.

| Your task touches | Read |
|---|---|
| Any code | 2, 12, 13 |
| A route or SQL query | 5, 6, 7 |
| A screen | 8, 9 |
| Questions or their formats | 4 |
| Grading, reviews, XP, lessons, mocks | 10 |
| A new feature | 11 |

**Built** means that it is in the code. **Planned** means that it is only a design. Unmarked rules are in force now. The ticks in
`claude/sessions.md` say which tasks are built. Check the code before you say that something exists.

## 1. Which document decides

| Document | Decides |
|---|---|
| `ARCHITECTURE.md` | Structure, technology, boundaries, conventions, design, who may decide |
| `CLAUDE.md` | How agents work here: commands, git, the "Never" list |
| `claude/SPEC.md` | Exact behaviour: request and response shapes, transactions, states, sign-in, backup |
| `claude/PLAN.md` | What to build and when: scope, screens, lessons, rewards |
| `claude/sessions.md` | The task list, where the work stands, small decisions that later tasks need |
| `claude/specs/<task>.md` | The scope and acceptance criteria of one task |
| The code | What the app does today |

Each document wins on its own subject. If two of them conflict, or the code differs from them, **report it**. Don't pick the one
that suits you, and don't write the same rule in two documents: point to it. `claude/` is not in git.

## 2. Principles

1. **Simplest thing that meets the requirement.** One learner uses this app. Don't build for others.
2. **Same way every time.** Copy the pattern that is already here, even if you would have chosen another.
3. **One source of truth.** A rule, a list or a number stands in one place.
4. **Small steps.** Each change works and is tested on its own. No large rewrites.
5. **Evidence.** Say "works" only after you ran it. Say "built", "tested", "planned" or "assumed", whichever is true.

**Before you add an abstraction, a package, a service or a pattern, answer these.** If one answer is wrong, don't add it.

- Does a requirement need it now? (yes)
- Can what we have do it? (no)
- Is there a simpler way? (no)
- Does it remove complexity, or only move it? (removes)
- Is it worth its upkeep? (yes)

Don't add a layer that only passes calls on, a second copy of a state, a check that another layer already does, or a general
version of something that is used once. Extract shared code at the second real use, not before.

## 3. System

Meridian prepares one learner for the Philippine Civil Service Exam (Professional level) on March 14, 2027: practice, a notebook of
mistakes with spaced reviews, lessons, rewards and mock exams.

```
web/  Angular  ->  /api  Hono  ->  Neon Postgres
                                   public:   question bank, read only
shared/  types and pure rules      learner:  her progress, read and write
```

| Part | Does | Never |
|---|---|---|
| `web/` | Screens, state of the screen, taps, unsent input | Grades, picks questions, works out XP, dates or access |
| `api/` | Checks the token and membership, validates input, picks, grades, saves, builds safe replies | Sends an answer early. Trusts a user id from a request |
| `shared/` | Types, schemas and pure rules for both sides | Reads the time, the database or the browser |
| `db/` | The `learner` schema, as numbered SQL files | Changes `public` |
| `cse-content` (another repo) | Questions, their checks and their loading into `public` | Knows about the learner |

### Approved technology

| Technology | For | Not for |
|---|---|---|
| Angular 22, TypeScript strict | Everything in `web/` | A state library, NgModules, `HttpClient` |
| `@angular/cdk` | Drag and drop in lessons, loaded with the lessons | The first bundle, ready-made widgets |
| SVG, drawn by our own components | Figures, charts, effects | A chart or animation library |
| Hono 5 | HTTP in `api/` | Business rules |
| Zod 4 | Checking what comes into the API, and its settings | Code that ships in the web bundle (section 12) |
| `pg` with direct SQL | All database work | An ORM or query builder |
| Neon Postgres | All saved data | Queues, files, caches |
| Neon Auth, through our own `/api/auth` | Sign-in | Deciding who is a member: that is `learner.members` |
| `jose` | Checking the token | Making tokens |
| Vercel | One static site and one function, `api/index.ts` | Other Vercel products |
| Vitest, Playwright | Tests | |
| Node 24 | API, scripts, tests | |

There are no approved alternatives. Anything else is a decision of category C (section 13).

## 4. Data ownership and the question bank

| | `cse-content` | This repo (`meridian-cse`, package `cse-app`) |
|---|---|---|
| Files | Questions, passages, tables, topics, skills as JSON | Lessons, screens, API, `db/` |
| Database | Schema `public` | Schema `learner` |
| Changes by | Its own `build.mjs` (checks), then `load.mjs` | SQL files in `db/` |

Agents here may read `cse-content` and never change it. The app reads `public` with the rights of `cse_reader`.

### Permanent contracts

Never rename or reuse these. Saved progress points to them.

- **Question id** (UUID) and **version**. Save both with everything about a question.
- **Topic id** and **skill id.** A lesson points to skill ids, never to a question.
- **Option position,** 1 to 4 in the bank's order. Never save A to D or the place on the screen.
- **Lesson slug,** and the XP `kind` and `ref` (`SPEC.md` section 3).
- **The question format** (`PLAN.md` section 4).

### Status

| Status | Meaning | Visible to the app |
|---|---|---|
| `draft` | Not confirmed | No |
| `checked` | Confirmed by code or a second solve | Yes, if it is in English and its topic doesn't need a person's review |
| `verified` | Approved by a person | Yes |
| `archived` | Retired | No |

Row-level security in `public` applies this. The app never reads or tests `status` itself: a question that isn't live simply has no row.

### When the bank changes

- A changed question gets a new version. A session keeps the versions it started with, from `question_versions`.
- When a question is hidden, **all** its versions are hidden. So a mistake keeps a full copy (`learner.mistakes.snapshot`), and the notebook reads only
  that copy.
- Nothing tells the app about a change. `syncWithBank` in `api/_lib/reviews.ts` compares before anything shows her mistakes. Call it
  first in every new read of mistakes or due reviews.
- **Formats:** `shared/formats.ts` lists each kind the app can draw and the fields that may be sent. A question of another kind is
  left out and logged. **Built:** `passage`, `table`, `figure_series`, `chart`. To add one: its shape in
  `shared/question.ts`, one line in `shared/formats.ts`, one line in `web/src/app/question/formats.ts`. Never list a field that states the answer.
  The picture of an option (`visual`) is drawn by `optionPicture` in that same file of `web/`.

## 5. API

**A route does HTTP, a function does the work.** Every route looks like this:

```ts
routes.patch('/mistakes/:questionId', async (c) => {
  const userId = c.get('userId');              // from the verified token
  const id = idOf(c, 'questionId');            // not a UUID: not_found
  const change = await bodyOf(c, mistakeChange); // Zod schema from shared/; wrong: invalid
  const now = clock();                         // once per request, then passed on
  return c.json(await db.withUser(userId, (tx) => changeMistake(tx, userId, id, change, now)));
});
```

- **The work** is a plain function in its own file: `(tx, userId, …input, now)`. No classes, no repository layer, no service object. SQL
  stands in the function that needs it. Rules that need no database go to `shared/`.
- **Routes files** follow the comment at the top of `api/_lib/routes.ts`: `new Hono<Env>()`, full paths, no `.use()`, no `onError`. `app.ts` mounts
  each with one line. The core's first routes stand in `app.ts` itself; new ones get a routes file.
- **Order in `app.ts`:** log, errors, `/health`, `/auth`, then the token check. Everything below it needs a valid token.
- **Replies:** JSON of a type from `shared/`, or `204` without a body. No wrapper such as `{ data }`. Names in camelCase; SQL renames with `as "dueOn"`.
- **Errors:** throw `new AppError(code)`. `app.ts` turns it into `{ error, requestId }`. Anything else becomes `unavailable`, and its message goes
  nowhere. A new code goes in `shared/api.ts` and `api/_lib/errors.ts`. The list is in `SPEC.md` section 2.
- **Another person's data** and data that doesn't exist both give `not_found`.
- **Time** comes only from `clock` (`api/_lib/clock.ts`). No `new Date()`, `Date.now()`, `now()` or `current_date` in the API or its SQL.
- **Logs:** one line per request, written by `app.ts`. Don't add others, except for a skipped question.
- **Repeats are normal.** Every request that saves must be safe to send again (section 6).

## 6. Database

### Tables in `learner`

| Table | Holds | `cse_app` may |
|---|---|---|
| `members` | Who may use the app, exam date, daily minutes | read, change those two |
| `sessions` | One practice, review or mock with its fixed questions and order | read, add, change |
| `attempts` | Every answer. **Never changes** | read, add |
| `mistakes` | One row per missed question: full copy, schedule, reason, note | read, add, change |
| `mistake_changes` | When the bank changed a mistake, for the rebuild | read, add |
| `lesson_progress` | Her place in each lesson | read, add, change |
| `xp_events` | Every reward, once. Totals and levels are worked out from it | read, add |
| `surprises` | What the owner put into her chests | read, mark as opened |
| `chests` | One chest a day, with its surprise or sticker. **Never changes** | read, add |
| `reports` | Problems she reported | read, add |

**Attempts are the truth.** Schedules can be rebuilt from them (`npm run reviews:rebuild`), and XP can be checked. Don't save a total,
level, accuracy or streak that can be worked out.

### Rules

- **Every query on `learner` runs in `db.withUser(userId, fn)`.** It opens one transaction, sets the user for row-level security, refuses
  non-members and commits, or saves nothing.
- What belongs together is saved in that one transaction. An answer, its mistake, its schedule and its XP: all or none (`SPEC.md` section 3).
- If a query in `withUser` fails, the whole request fails, even if the code catches it. For an expected failure use `on conflict`.
- **Safe repeats:** the browser makes the UUID of a session, an answer or a report; `insert … on conflict do nothing`; then return what is saved.
  XP goes only through `award` in `api/_lib/xp.ts`.
- **Races:** lock the row that decides (`select … for update`), then read the rest in a second query. Lock several rows in the order of their ids.
- Values are always parameters (`$1`). Only constants from the code may be put into the SQL text.
- Name the columns. No `select *` from a table in the API. Keep `user_id = $1` in each query, although row-level security also checks it.
- Dates are `YYYY-MM-DD` text, in Manila time (`shared/dates.ts`).
- **Keep all her data,** also after the exam. Nothing deletes it by itself. Only the owner deletes it, when she asks.

### Changing the schema

1. A new file, `db/006_<name>.sql` and up, with `begin` and `commit`. **Never edit a file that has run on a database.**
2. A new table needs `user_id text not null references learner.members`, a primary key that stops duplicates, checks for fixed values, only the
   rights that the API needs, and row-level security with the policy `own_rows`, as in `004`. An index only for a query that needs one.
3. Add the file to the list in `db/setup.mjs`, which sets up an empty database, and to the table in `README.md`, which says where each file ran. On a database that exists, run it by hand as the owner.
4. An agent runs it on the **development** branch only, and lists it in `sessions.md` under "For the owner". The owner runs it on production
   **before** the code that needs it is deployed. So the old code must also work with the new schema.

Adding is category B. Changing or removing is category C.

## 7. Security

None of these has an exception.

1. **Who she is** comes from the verified token (`api/_lib/token.ts`), never from a body, query or header that the browser fills in.
2. **Membership** is checked in `withUser`, on every request.
3. **Two locks:** `user_id = $1` in the query, and row-level security in the database. The API signs in as `cse_app` and refuses to start as the owner.
4. **No answer leaves the server early.** Before an answer is saved, no reply holds the correct option, a rationale, the solution, the trap or a snapshot.
   In a mock, not before its end. Build a `PublicQuestion` by **naming the public fields in the SQL**, never by removing the others. `explain` in
   `api/_lib/answers.ts` is the only place that turns the secret part into something she may see. Puzzles inside a lesson are not
   bank questions, so their answers may be in the web code.
5. **Every input** passes a Zod schema with limits on its length and size.
6. **Sign-in** passes only three routes on to Neon Auth. Sign-up stays off. The long sign-in is an HttpOnly cookie. The token stays in memory and is
   never stored.
7. **Logs** never hold answers, notes, tokens, emails or database messages.
8. **Secrets** live only in `.env` files and in Vercel. Never print or commit one. No real learner data in git, tests or reports.
9. Show text as text. No `innerHTML`: `**bold**` goes through `<app-rich-text>`.

## 8. Web

### Where code goes

| It is | Put it in |
|---|---|
| Used by one screen | That component |
| A piece of screen used twice, or one that makes a component hard to read | Its own component |
| State or work that must outlive a screen, or that several share | A service, `@Injectable({ providedIn: 'root' })` |
| A rule without screen or browser | A function; in `shared/` if the API needs it too |
| A call to the API | A method of `Api` in `web/src/app/api.ts`, nowhere else |

### Components

- Standalone, with template and styles inline in one `.ts` file. Selector `app-…`, class without "Component": `Player`.
- State in `signal`, derived state in `computed`, both `protected readonly`. `input()`, `model()`, `output()`, `viewChild()`, `inject()`. New control flow
  (`@if`, `@for`, `@let`). The app has no zone.js, so a plain field that changes doesn't update the screen.
- `effect` only to load again when an address input changes, with `untracked` inside.
- Promises and `async`, no RxJS in our code.
- `web/` takes only **types** from a `shared/` file that uses Zod (`import type`), or Zod gets into the first bundle.

### Loading and failing

Copy `web/src/app/mistakes/mistake.ts`:

- Three states: the data, a failure, or `<p role="status">Getting things ready…</p>`.
- In `catch`: `this.failure.set(this.session.checkAccess(error))`. It shows sign-in or "invitation only" itself. The rest goes into `<app-problem>`
  with a "Try again" button. A failure is never silent if she would draw a wrong conclusion from it.
- After an `await`, check that the screen is still there and still about the same thing.
- `Api` already refreshes the token and retries. Don't add another retry. Only add a request to its retry list if sending it twice is safe.
- **What she typed or answered is never lost.** Keep it in `localStorage` until the server has it, always guarded, because the browser may refuse storage.
  Use the `storage` object in `web/src/app/storage.ts`. Something must also send it again without her: when Today opens, `sendUnsent` does so for answers, and a
  module does so through its entry (`today-entries.ts`).

### Routing

One line per screen in `app.routes.ts`. Address parameters arrive as inputs. What must survive a refresh is in the address or on the server. A module
with much code loads when it is first opened, as `lessons/routes.ts` does. The first bundle warns at 500 kB and fails at 1 MB.

### Access for everyone

- Works at 375px and on a desktop, by tap, keyboard and screen reader, in light and dark, and with reduced motion. Android Chrome and iPhone Safari, from iOS 16.
- A new screen or question moves the focus to its `h1` (`tabindex="-1"`), which shows no ring, because it is no control. Messages use `role="status"` or `role="alert"`.
- A busy button gets `aria-disabled`, not `disabled`, and the handler checks it. So the focus stays.
- A button that changes its job is two elements, because of `double-tap.ts`.
- Every drag also works by tap and keyboard.
- Fields have at least 16px, or the iPhone zooms in.

## 9. Design: Soft Monochrome

A premium paper notebook that is fun to use. The palette, the theme switch and the test for colours (`api/_lib/design.test.ts`) are built. So is the
question page with its results, and the layout of Today, the notebook, the topics and "My cards".

- **Colours only from the tokens in `web/src/styles.css`.** No other file has a colour or asks for `prefers-color-scheme`. Two exceptions: `web/src/index.html`,
  and `theme.ts`, which follows the phone for "Automatic".

  | Token | For | Light | Dark |
  |---|---|---|---|
  | `--page` | Background | `#F4F3EF` | `#191919` |
  | `--card` | Cards, options | `#FFFFFF` | `#242424` |
  | `--muted` | Quiet areas | `#EAE9E4` | `#303030` |
  | `--ink` | Text | `#242424` | `#F0F0EC` |
  | `--soft-ink` | Secondary text | `#66635D` | `#AAA9A3` |
  | `--line` | Around cards | `#E2E0DA` | `#393939` |
  | `--control-line` | Around options and fields, never on `--muted` | `#8A8780` | `#7C7B76` |
  | `--accent`, `--on-accent` | Buttons, focus, progress | `#303030`, `#FFFFFF` | `#E8E7E1`, `#242424` |
  | `--right` | Correct | `#2F6B45` | `#9CCBA8` |
  | `--problem` | Wrong, errors | `#9A3F35` | `#E3A79E` |
  | `--gold` | Mastered, level up, a beaten boss | `#7A5A12` | `#DDBB6A` |

- **Colour is a reward.** Black, white and grey while she reads and thinks. `--right`, `--problem` and `--gold` appear only after something
  happened, and always with a word or a shape. A miss never flashes red.
- **Theme:** Automatic, Light or Dark, her choice, kept in the browser. The script in `index.html` sets it before the first paint, `theme.ts` after that.
- **Text:** at least 1rem, also in tables, charts and labels. System font. Contrast 4.5:1, and 3:1 for the border of
  anything she can tap. Line height 1.6 for passages and explanations.
- **Shape:** cards 16px, buttons 12px, thin lines, no heavy shadows, no gradients. Fun comes from shape, touch, sound and small movements.
- **One thing at a time:** one filled button per screen. The main button is always in reach.
- **Desktop,** from 48rem (768px), the only breakpoint: larger text, and two columns where there is something to read beside the question. A phone on its
  side gets it too, so below 30rem of height nothing but the buttons may stay in place while the page scrolls.
- **After an answer,** the right option is on the screen, above what stays at the bottom, at every size. Her own option, and then the result, come
  into view only as far as that allows (`keepClear` in `result-panel.ts`).
- **Nothing moves under her finger:** what a reply adds to a screen that she can already use stands below everything there, in the order of the
  document too. A text that changes has the room of its longest one (`.room` in `styles.css`, and `<app-room>` for
  several texts). A button that says "Opening…" while it works keeps its size with `<app-busy-label>`.
- **A way out:** every screen except Today has `<app-back-link>` ("← Today") in its first row (`.top`), before the heading. An unfinished practice,
  review or lesson too, without a question or a warning. The end of a practice, mock or lesson has buttons instead.
- **The daily chest** has one row on Today (`Reward.status` in `today-entries.ts`): how it can be opened, the button, or what earns the next one.
- **Data:** series in a chart differ by pattern and label, not by colour.
- **Movement:** effects never delay the next tap. With reduced motion nothing moves. Sounds follow the one switch for sound and vibration.
- **Styles** that every screen needs are in `styles.css` (`.screen`, `.panel` for a card, `.room`, `.bar`, `.steps` for the buttons at the bottom of a mock, `.soft`, `.problem`, buttons, fields, `a.tile` for a link that
  looks like a quiet button, also with a drawing before its words, `.main` for a link that is the main button, `.choices` for a choice between a few
  values, `.cards` for a list of cards that each open a page, `.result` for the card at the end of a practice, mock or lesson, `.message` for the words of
  a screen that is loading, empty or failed). The puzzles of the lessons share `steps/puzzle-styles.ts`, and `steps/marks.ts` marks what she tried. The rest stays in the component. No CSS library.
- **On a computer,** `.screen.columns` is wider and shows a list in two columns, and `.halves` puts its two `div`s side by side. A screen with `.halves`
  is also wider without `.columns`.
- **State of a mistake:** `<app-card-art>` in `mistakes/card-art.ts` draws it, always with its words. With the class `picture` it is the drawing of a
  screen that is loading or empty.

## 10. Learning rules

The rules themselves are in the documents named here. **Don't invent or tune one.** Where a rule is missing, see section 14.

| Rule | Decided in | Code | Status |
|---|---|---|---|
| Grading | `SPEC.md` 3 | `shared/grading.ts` | Built |
| Practice, reviews: picking and order | `PLAN.md` 6, `SPEC.md` 10 | `api/_lib/pick.ts`, `shared/picking.ts` | Built: 60% weakest skills in a practice, unseen first, then longest ago, passages together |
| Review schedule, mastery | `SPEC.md` 4 | `shared/schedule.ts` | Built |
| Mistake Notebook | `PLAN.md` 6 | `api/_lib/mistakes.ts` | Built |
| XP | `SPEC.md` 3, `PLAN.md` 8 | `shared/xp.ts` | Built for answers, reviews, reasons, lessons, bosses, mocks |
| Levels, streak | `PLAN.md` 8 | `shared/rewards/` | Built |
| Lessons | `PLAN.md` 7 | `shared/lessons.ts`, `web/src/lessons/` | Built: the engine and twenty-four lessons |
| Diagnostic, in the app "starting test" | `SPEC.md` 2 | `api/_lib/pick.ts`, `shared/picking.ts` | Built: once, 40 questions |
| Daily plan | `PLAN.md` 6, `SPEC.md` 10 | `shared/plan.ts`, `api/_lib/today.ts`, `web/src/app/day-plan.ts` | Built |
| Chest | `PLAN.md` 8, `SPEC.md` 10 | `shared/chest.ts`, `api/_lib/today/`, `web/src/app/today/` | Built |
| Progress | `SPEC.md` 11 | `shared/progress.ts`, `api/_lib/progress/`, `web/src/app/progress/` | Built |
| Path, bosses | `PLAN.md` 6, 8, `SPEC.md` 12 | `shared/path.ts`, `api/_lib/path/`, `web/src/app/path/` | Built |
| Mock exams | `SPEC.md` 3, 13, `PLAN.md` 6 | `shared/mock.ts`, `shared/mock-rules.ts`, `api/_lib/mock/`, `web/src/app/mock/` | Built: 50 and 150 questions, with the results of each subtest, all answers and older mocks |

Pure rules take the time, the random function and all data as arguments. The API calls them and saves the result. The web never repeats them.

## 11. Modules

A **module** is one feature: rewards, lessons, figures, charts, today and chest, progress, path and bosses, mock.
The **core** is sign-in, sessions, answers, reviews, the notebook, the question component, and the connection points below.

**A module may use the core, never another module, and the core uses no module.** Any module can then be built, moved, parked or left out, and the
rest still works. `api/_lib/modules.test.ts` reads the imports and fails if this is broken. A new folder must be on its lists.

A module has the same folder name in each place it needs: `api/_lib/<module>/`, `shared/<module>/`, `web/src/app/<module>/`. Core files stand directly in
`api/_lib/`, `shared/` and `web/src/app/`, or in `practice/`, `mistakes/` and `question/`.

| Connection point | What a module does with it |
|---|---|
| **API routes** | Has its own `routes.ts`. `api/_lib/app.ts` gets one line. |
| **Screens** | Has its own route list. `app.routes.ts` gets one line. |
| **Today** | Registers an entry (`today-entries.ts`) in its list of providers: a tile, a lesson for the plan, or the reward of the day with its hint. `app.config.ts` gets one line. |
| **Sessions** | A boss is a session of the core. The module's `Bosses` (`answers.ts`) says which one a start leads to, and who wins at the end. `app.ts` passes it to `startSession` and `finishSession`. A mock differs in every step, so it has its own routes, and the core refuses to start, answer or finish one. Both save answers with `gradeAnswers` (`answers.ts`). |
| **XP** | Calls `award(tx, userId, kind, ref, now)`. All kinds and amounts are in `shared/xp.ts`. |
| **Moments** | Reports what happened to `Moments`. Effects and sounds listen. If nothing listens, nothing happens. |
| **Question formats** | Adds its kind to the lists in section 4. |
| **Lessons** | Its facts in `shared/lessons.ts`, its steps in `web/src/lessons/<topic>/<slug>.ts` and `contents.ts`, a new kind of step in `steps/` and `step-kinds.ts`. It changes no other lesson or step. |

**When a module is missing,** its part is left out, without an error or an empty space:

- Today and the daily plan skip the lesson part if there is no unfinished lesson, and the diagnostic if it isn't built.
- A boss unlocks after 20 answers if its topic has no lesson. Without the module `path`, a start with `kind: 'boss'` is refused.
- Without rewards, answers still save and pay XP. Only the display is missing.
- Without the module `mock` there is no tile and no route to start one, and the rest works.
- A mock and a lesson's `practice` step use only the formats in the list.

## 12. Conventions

**Names.** Files in `kebab-case.ts`, named after what they hold. Types and classes `PascalCase`, the rest `camelCase`, SQL `snake_case`. Whole words that say
what it means to her or the bank: `dueReviews`, not `getData`. The learner is "she" in comments. No `I` prefix, no `utils.ts`, no `helpers.ts`.

**TypeScript.** Strict, with `noUncheckedIndexedAccess`. No `any`. `unknown` for what is not checked yet. A cast or `!` only where a line nearby proves it.
Unions of literals instead of `enum`. Relative imports end in `.js` in `api/` and `shared/`, and have no ending in `web/`.

**Shared types.** What crosses the API is one Zod schema in `shared/`, with its type from `z.infer`. Files that the web needs at run time (`chest.ts`, `formats.ts`, `lessons.ts`, `mock-rules.ts`,
`path.ts`, `picking.ts`, `plan.ts`, `progress.ts`, `schedule.ts`, `xp.ts`, `rewards/`) have plain types and **no Zod**. The API checks what comes in. The web trusts the replies of our own API and doesn't check them again.

**Functions.** Small, one job. Return early. Comments say why, not what. Follow the formatting of the file you are in: there is no formatter.

**Texts she reads.** Plain, short English. Say what happened and what she can do. Never blame her. Show the request id for a fault in the app.

**Tests.** Next to the code. Each acceptance criterion has a test that would fail if the rule were broken.

| Test | Name | For |
|---|---|---|
| Unit | `*.test.ts` | Pure rules, API without a database |
| Database | `*.db.test.ts` | Everything the database must hold: access, repeats, races, transactions. Through the real app, with own test members, deleted afterwards |
| Web | `*.spec.ts` in `web/` | What a screen shows and sends, with a stubbed `fetch` |
| Browser | `e2e/*.spec.ts` | Only what needs a real browser and would hurt her: lost answers, taps that fail or count twice, a screen she can't read or that doesn't fit, sign-in. Not visual polish |

Tests set the clock. They never wait for real time or use the system date.

**Packages.** Use what is here first. A package for development only (types, test tools) needs a reason in the report. Any other new package is category C.

**Documents.** If your task changes something that a document states, change the document in the same task: `SPEC.md` for behaviour, this file for
structure and for "Planned" that is now "Built", `README.md` for how to run it.

## 13. Who decides

Look for the answer in this order: this file, `CLAUDE.md`, `SPEC.md` and `PLAN.md`, Decisions in `sessions.md`, the code. If it isn't there, find its category.

**A. Decided. Do it, don't ask.** Everything in this file and in the documents of section 1.

**B. Small. Decide it yourself,** take the simplest solution that fits, and name it in your report. All of these must be true:

- It is easy to undo.
- It breaks no contract, and what exists keeps working.
- It adds no package that ships with the app, no service and no cost.
- It doesn't touch who can see or change data.

**Adding** a table, a column that may be empty or has a default, a route or a field in a reply is category B. So is a small departure from `PLAN.md` or `SPEC.md`: update the document.

**C. The owner decides. Stop that part,** even if you are sure:

- Technology: replacing a part, a new service, a new package that ships with the app, hosting or how it is deployed
- The boundaries of section 3, or the ownership and permanent contracts of section 4
- Changing or removing a table, column, route or field, or what it means
- Sign-in, access rights, row-level security, or a rule of section 7
- How answers are graded, or how reviews and mastery work
- Deleting or rewriting data that the agents didn't create
- Anything that costs money

**How to ask:** the question, 2 or 3 options with their effects, your recommendation, and what waits for it. At most 15 lines. An agent gives it to the
supervisor (`NEEDS DECISION` or `BLOCKED`), who adds it to `sessions.md` as `D1`, `D2` and so on. **Only the part that depends on it waits.** Build the rest. Never
build a guess at a C decision.

**When a requirement is unclear or missing,** don't invent one. If it is small, take the simplest reading and mark it **Assumed**. Don't stop for trivia.

### What each agent does with this file

| Agent | Duty |
|---|---|
| Supervisor | Keeps all work inside it, stops extra scope, settles conflicts between agents, brings C decisions to the owner |
| Architect | Names the sections that apply and the pattern to reuse. Lists B and C decisions before anything is built |
| Builder | Follows it. Reports every deviation. Updates it when the task makes it out of date |
| Reviewer | Checks the code against it, and reports needless complexity. Never asks for a change only because another way is possible |
| Tester | Tests sections 6 and 7 where the task touches them. Reports what ran. Never treats an assumption as a requirement |

**Tasks without an architect.** A task needs no specification if it changes no API, database or `shared/` contract, and only follows patterns that this file
describes, such as a lesson made of steps that exist. The supervisor writes its acceptance criteria. Review and test stay the same.

## 14. Gaps, limits and upkeep

### Open: no rule yet

None. If a task finds one, list it here with the task that needs it, and don't build a guess without marking it.

### Known limits, accepted

- **The exam date is fixed.** If the CSC moves the exam: change `lastReviewDay` in `shared/schedule.ts` (two days before), `SPEC.md` section 4 and
  `exam_date` in `learner.members`, then run `npm run reviews:rebuild`.
- **No CI service, linter or formatter.** The Vercel build runs the unit tests, web tests and type check, and deploys nothing if one fails. The database and
  browser tests run only on the owner's computer. The builder runs the browser tests of the screens it changed, and the tester runs all of them
  once per task.
- SQL files are run by hand. The table in `README.md` says where each one ran.
- `cse-content` is public, so the answers can be found by someone who looks for them.

### Keeping this file true

- A C decision that the owner approved changes this file in the same task. So does a "Planned" part that is built.
- Never describe a temporary workaround here. Remove what no longer holds, instead of adding an exception.
- Keep it short: a rule belongs here only if two tasks need it.
- **Decision records:** only for an approved C decision whose reason will matter later. `docs/decisions/ADR-001-short-name.md`, at most one page: context,
  decision, alternatives, consequences, status. None yet.
