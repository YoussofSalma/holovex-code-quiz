-- Code Quiz Party · step 3: make every row belong to the player who wrote it
--
-- RUN THIS LAST. Not before.
--   1. put the new index.html on your site (all four files), open it, and check the setup
--      screen says "Guest account" next to your profile.
--   2. then run this file.
-- If you run it first, rooms stop working on the old page, because the old page has no
-- account to prove who it is.
--
-- Where: Supabase dashboard -> SQL Editor -> New query -> paste all of this -> Run.
-- It is one transaction. If any line fails, nothing changes and the old rules stay.

begin;

-- ---------------------------------------------------------------- profiles
-- One row per player: the XP, coins, medals, badges and the spaced-repetition queue that
-- used to live only in the browser. The row id is the player's account id.
create table if not exists public.profiles (
  id         text primary key,
  data       jsonb not null default '{}'::jsonb,
  srs        jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- ---------------------------------------------------------------- ownership columns
-- Who hosts a room, and who said what in chat. Both default to the signed-in account, so
-- the page does not have to send them and cannot fake them.
alter table public.rooms    add column if not exists host_uid   text default auth.uid();
alter table public.players  add column if not exists uid        text;
alter table public.messages add column if not exists sender_uid text default auth.uid();

-- ---------------------------------------------------------------- drop the old rules
-- Removes every policy on these four tables, whatever the earlier setup called them. They
-- were written for the publishable key alone, which means "anyone may write anything".
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('rooms', 'players', 'messages', 'profiles')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

alter table public.rooms    enable row level security;
alter table public.players  enable row level security;
alter table public.messages enable row level security;

-- ---------------------------------------------------------------- rooms
-- Signed in: you can read any room, which is how a code and Quick match work. Only the host
-- can create a room, and only the host can change it (its questions, its state, its status).
create policy rooms_read on public.rooms
  for select to authenticated using (true);

create policy rooms_create_own on public.rooms
  for insert to authenticated with check (host_uid = (select auth.uid())::text);

create policy rooms_update_own on public.rooms
  for update to authenticated
  using (host_uid = (select auth.uid())::text)
  with check (host_uid = (select auth.uid())::text);

-- ---------------------------------------------------------------- players
-- A player row can only be written by that player. This is the line that stops someone
-- editing another player's score: uid has to be the id in the token.
create policy players_read on public.players
  for select to authenticated using (true);

create policy players_insert_own on public.players
  for insert to authenticated with check (uid = (select auth.uid())::text);

create policy players_update_own on public.players
  for update to authenticated
  using (uid = (select auth.uid())::text)
  with check (uid = (select auth.uid())::text);

-- ---------------------------------------------------------------- chat
-- Append only. You can add a message. Nobody can edit or delete one, not even the sender,
-- so there is no policy for update or delete at all.
create policy messages_read on public.messages
  for select to authenticated using (true);

create policy messages_append on public.messages
  for insert to authenticated
  with check (sender_uid = (select auth.uid())::text and char_length(body) between 1 and 200);

-- ---------------------------------------------------------------- profiles
-- You can read, create and update your own row and nobody else's.
create policy profiles_read_own on public.profiles
  for select to authenticated using (id = (select auth.uid())::text);

create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select auth.uid())::text);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())::text)
  with check (id = (select auth.uid())::text);

-- ---------------------------------------------------------------- grants
-- Signed-in players only. The bare publishable key (the "anon" role) loses all access to
-- these tables, which is the point: with no token there is no player to attribute a row to.
grant select, insert, update on public.rooms, public.players, public.profiles to authenticated;
grant select, insert on public.messages to authenticated;
revoke all on public.rooms, public.players, public.messages, public.profiles from anon;

commit;

-- ---------------------------------------------------------------- check it worked
-- Run this after the commit. Four rows, all rowsecurity = true:
--
--   select tablename, rowsecurity from pg_tables
--   where schemaname = 'public'
--     and tablename in ('rooms', 'players', 'messages', 'profiles');
--
-- Then open the site again and play one room game with a friend. If a room fails, the chat
-- in the room prints the reason, and the browser console has the exact Postgres error.
--
-- Going back: this file replaces the old open policies, so there is no undo button. If you
-- need the old behaviour, you would re-run your earlier setup SQL.
