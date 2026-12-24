-- CSE Coach rewards. Run once in Neon as the database owner, after 001_learner.sql.
begin;

alter table learner.sessions drop constraint sessions_kind_check;
alter table learner.sessions add constraint sessions_kind_check
  check (kind in ('practice','review','diagnostic','mock','boss'));

-- Every point earned, once. Level and totals are worked out from this table.
create table learner.xp_events (
  user_id text not null references learner.members,
  kind text not null check (kind in ('correct','review','mastered','lesson','reason','boss','mock')),
  ref text not null,                    -- what earned it, such as a question id
  xp int not null check (xp > 0),
  earned_at timestamptz not null default now(),
  primary key (user_id, kind, ref)      -- the same thing can never pay twice
);

-- What chests contain. Add your own notes and treats here at any time.
create table learner.surprises (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references learner.members,
  kind text not null check (kind in ('note','treat','theme','sticker')),
  title text not null,
  body text,
  milestone text,                       -- null: any daily chest. Or 'level:10', 'streak:7', 'boss:logic'
  opened_at timestamptz
);
create index on learner.surprises (user_id) where opened_at is null;

grant select, insert on learner.xp_events to cse_app;
grant select on learner.surprises to cse_app;
grant update (opened_at) on learner.surprises to cse_app;

commit;
