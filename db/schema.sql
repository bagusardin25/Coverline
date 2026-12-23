-- Coverline's storage. Safe to run more than once: npm run db:setup
-- Everything lives in its own schema, which Supabase's public API doesn't serve. Only our server can reach it.
create schema if not exists coverline;
revoke all on schema coverline from public;

create table if not exists coverline.parties (
  id text primary key,
  token_hash text not null unique,
  title text not null,
  garment_id text not null,
  created_at bigint not null,
  tryons integer not null default 0
);

-- Deleting a person deletes their try-ons, checks and pictures in the same step.
create table if not exists coverline.members (
  id text primary key,
  seq bigint generated always as identity,
  party_id text not null references coverline.parties on delete cascade,
  secret_hash text not null,
  name text not null,
  size text not null,
  model text not null,
  line jsonb not null,
  share_preview boolean not null,
  consent_at bigint not null,
  consent_version text not null,
  created_at bigint not null,
  photo jsonb
);
create index if not exists members_party on coverline.members (party_id);

create table if not exists coverline.renders (
  id text primary key,
  seq bigint generated always as identity,
  member_id text not null references coverline.members on delete cascade,
  step integer not null,
  garment_id text not null,
  layer_id text,
  parent_id text,
  key text not null,
  status text not null check (status in ('queued', 'rendering', 'success', 'failed')),
  clothsy_id text,
  attempts integer not null,
  created_at bigint not null,
  started_at bigint,
  polled_at bigint not null,
  finished_at bigint,
  seen_at bigint not null,
  result_url text,
  message text,
  claimed_until bigint not null default 0
);
-- One try-on per outfit and photo, also when two servers get the same click at once.
create unique index if not exists renders_key on coverline.renders (member_id, key);
create index if not exists renders_queue on coverline.renders (created_at, seq) where status = 'queued';

create table if not exists coverline.checks (
  render_id text primary key references coverline.renders on delete cascade,
  member_id text not null references coverline.members on delete cascade,
  step integer not null,
  verdicts jsonb not null,
  next jsonb not null
);
create index if not exists checks_member on coverline.checks (member_id);

-- Added later, so databases that already have these tables get them too. Older code ignores both.
-- reading: how far each limb was covered, as numbers. share_fit: this person agreed to be counted when the group picks a cloth.
alter table coverline.checks add column if not exists reading jsonb;
alter table coverline.members add column if not exists share_fit boolean not null default false;
-- Empty when someone borrowed a model, because no picture of them is used.
alter table coverline.members alter column consent_at drop not null;
alter table coverline.renders add column if not exists ms integer;

-- How long try-ons take and how often the answers are right, for the Proof page. Nothing here points to a person.
create table if not exists coverline.notes (
  id text primary key,
  kind text not null check (kind in ('render', 'answer')),
  at bigint not null,
  data jsonb not null
);

-- Byte for byte as Clothsy made them, so the AI content label stays inside.
create table if not exists coverline.images (
  render_id text primary key references coverline.renders on delete cascade,
  bytes bytea not null,
  type text not null
);

create table if not exists coverline.slots (bucket text not null, at bigint not null);
create index if not exists slots_bucket on coverline.slots (bucket, at);

-- Counts a call and answers in one step, also when many phones ask at the same moment.
create or replace function coverline.take_slot(p_bucket text, p_limit integer, p_window bigint, p_now bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('coverline:' || p_bucket, 0));
  delete from coverline.slots where bucket = p_bucket and at <= p_now - p_window;
  if (select count(*) from coverline.slots where bucket = p_bucket) >= p_limit then return false; end if;
  insert into coverline.slots (bucket, at) values (p_bucket, p_now);
  return true;
end $$;

-- The app signs in as its own role, which can use these tables and nothing else in the database.
-- It can't sign in until someone gives it a password: alter role coverline_app login password '...';
do $$ begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'coverline_app') then create role coverline_app; end if;
end $$;
revoke all on all functions in schema coverline from public;
grant usage on schema coverline to coverline_app;
grant select, insert, update, delete on all tables in schema coverline to coverline_app;
grant execute on function coverline.take_slot to coverline_app;

-- A second lock on the door, in case the schema is ever exposed: only that role sees any rows.
do $$ declare t text; begin
  foreach t in array array['parties', 'members', 'renders', 'checks', 'images', 'slots', 'notes'] loop
    execute format('alter table coverline.%I enable row level security', t);
    if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'coverline' and tablename = t) then
      execute format('create policy app on coverline.%I to coverline_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;
