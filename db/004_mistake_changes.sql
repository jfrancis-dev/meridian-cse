-- CSE Coach review schedule. Run once in Neon as the database owner, after 001 to 003.
begin;

-- When a change in the question bank altered a mistake. Attempts do not show it, so the command
-- that rebuilds the schedule (npm run reviews:rebuild) reads it here.
create table learner.mistake_changes (
  user_id text not null references learner.members,
  question_id uuid not null,
  kind text not null check (kind in ('hidden','restored','corrected')),
  changed_at timestamptz not null,      -- no default, so the app's clock cannot be forgotten
  primary key (user_id, question_id, changed_at)
);
grant select, insert on learner.mistake_changes to cse_app;

-- The same row isolation as in 003.
alter table learner.mistake_changes enable row level security;
create policy own_rows on learner.mistake_changes to cse_app
  using (user_id = current_setting('app.user_id', true))
  with check (user_id = current_setting('app.user_id', true));

commit;
