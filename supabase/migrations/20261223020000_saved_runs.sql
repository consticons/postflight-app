-- The saved runs of people with an account. Belongs to src/storage/supabase.ts.
create table public.saved_runs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 200),
  title text not null default '' check (length(title) <= 200),
  body text not null check (octet_length(body) <= 1000000),
  saved_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- People see and change only their own rows. Without an account nobody gets in.
alter table public.saved_runs enable row level security;
revoke all on public.saved_runs from public, anon, authenticated;
grant select, insert, update, delete on public.saved_runs to authenticated;

create policy "read own runs" on public.saved_runs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add own runs" on public.saved_runs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "change own runs" on public.saved_runs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own runs" on public.saved_runs for delete to authenticated
  using ((select auth.uid()) = user_id);

-- The time comes from the server, and one account cannot fill the database.
create function public.before_saved_run() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.saved_at := clock_timestamp();
  if tg_op = 'INSERT' then
    -- One after the other, so that two inserts at once cannot both take the last place.
    perform pg_advisory_xact_lock(hashtextextended('saved_runs ' || new.user_id::text, 0));
    if not exists (select 1 from public.saved_runs as r where r.user_id = new.user_id and r.id = new.id)
      and (select count(*) from public.saved_runs as r where r.user_id = new.user_id) >= 100 then
      raise exception 'saved_runs_full' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.before_saved_run() from public, anon, authenticated;

create trigger before_saved_run before insert or update on public.saved_runs
  for each row execute function public.before_saved_run();
