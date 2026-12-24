-- CSE Coach learner data. Run once in Neon as the database owner, after sql/01_schema.sql.
-- 1. The app's own login. Set a strong password; store it only in the API's settings.
create role cse_app login password 'CHANGE_ME';
grant cse_reader to cse_app with inherit true, set false;

-- 2. The app's own data. The question bank stays in `public`.
create schema learner;

create table learner.members (          -- only people listed here can use the app
  user_id text primary key,             -- user id from Neon Auth
  exam_date date not null default '2027-03-14',
  daily_minutes int not null default 30
);
create table learner.sessions (         -- one practice, review, diagnostic or mock
  id uuid primary key,                  -- made by the browser, so a retry never duplicates
  user_id text not null references learner.members,
  kind text not null check (kind in ('practice','review','diagnostic','mock')),
  items jsonb not null,                 -- [{question_id, version, order: [3,1,4,2]}], fixed at the start
  started_at timestamptz not null default now(),
  deadline timestamptz,                 -- mock only
  finished_at timestamptz
);
create table learner.attempts (         -- every answer, right or wrong; never edited after grading
  id uuid primary key,                  -- made by the browser
  user_id text not null references learner.members,
  session_id uuid not null references learner.sessions,
  question_id uuid not null,
  version int not null,
  topic_id text not null,
  skill_id text not null,
  chosen smallint not null check (chosen between 1 and 4),  -- option position in that version
  correct boolean not null,
  ms int not null check (ms >= 0),
  answered_at timestamptz not null default now(),
  unique (session_id, question_id)
);
create table learner.mistakes (         -- the Mistake Notebook, one row per missed question
  user_id text not null references learner.members,
  question_id uuid not null,
  version int not null,
  snapshot jsonb not null,              -- full copy of what she saw, answers and passage included
  chosen smallint not null,
  reason text check (reason in ('concept','careless','rushed','guessed')),
  note text,
  times_missed int not null default 1,
  streak smallint not null default 0,   -- correct reviews in a row; 4 means mastered
  due_on date,                          -- null once mastered or retired
  state text not null default 'learning' check (state in ('learning','mastered','retired')),
  first_missed_at timestamptz not null default now(),
  last_missed_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create table learner.lesson_progress (
  user_id text not null references learner.members,
  lesson_slug text not null,            -- the lesson itself lives in the app's code
  step int not null default 0,
  completed_at timestamptz,
  primary key (user_id, lesson_slug)
);
create index on learner.attempts (user_id, skill_id, answered_at);
create index on learner.mistakes (user_id, due_on) where state = 'learning';

grant usage on schema learner to cse_app;
grant select on learner.members to cse_app;
grant update (exam_date, daily_minutes) on learner.members to cse_app;
grant select, insert, update on learner.sessions, learner.mistakes, learner.lesson_progress to cse_app;
grant select, insert on learner.attempts to cse_app;
