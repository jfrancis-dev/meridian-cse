-- CSE Coach hardening. Run once in Neon as the database owner, after 001 and 002.
begin;

-- Mock exam answers she can still change. Graded into learner.attempts only at the end.
alter table learner.sessions add column draft jsonb not null default '{}';

-- Which version of the question she mastered. Older than `version` means it was corrected since.
alter table learner.mistakes add column mastered_version int;

-- "Report a problem" on every question.
create table learner.reports (
  id uuid primary key,                  -- made by the browser
  user_id text not null references learner.members,
  question_id uuid not null,
  version int not null,
  reason text not null check (reason in ('wrong_answer','unclear','display','other')),
  note text check (length(note) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz               -- set by the owner in Neon
);
grant select, insert on learner.reports to cse_app;

-- Row isolation in the database itself, as a second lock behind the API.
-- Every API transaction starts with: select set_config('app.user_id', '<id from the token>', true);
-- Without it, cse_app sees no rows at all.
do $$
declare t text;
begin
  foreach t in array array['members','sessions','attempts','mistakes','lesson_progress',
                           'xp_events','surprises','reports'] loop
    execute format('alter table learner.%I enable row level security', t);
    execute format($p$create policy own_rows on learner.%I to cse_app
      using (user_id = current_setting('app.user_id', true))
      with check (user_id = current_setting('app.user_id', true))$p$, t);
  end loop;
end $$;

commit;
