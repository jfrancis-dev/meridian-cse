-- CSE Coach chests. Run once in Neon as the database owner, after 001 to 004.
begin;

create table learner.chests (             -- one chest a day, and what was in it
  user_id text not null references learner.members,
  day date not null,                      -- in Manila
  surprise_id uuid unique references learner.surprises,
  sticker text check (length(sticker) between 1 and 40),  -- when no surprise was left
  opened_at timestamptz not null,         -- no default, so the app's clock cannot be forgotten
  primary key (user_id, day),
  check (num_nonnulls(surprise_id, sticker) = 1)
);
grant select, insert on learner.chests to cse_app;

-- The same row isolation as in 003.
alter table learner.chests enable row level security;
create policy own_rows on learner.chests to cse_app
  using (user_id = current_setting('app.user_id', true))
  with check (user_id = current_setting('app.user_id', true));

commit;
