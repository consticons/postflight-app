-- How many calls to the real AI agents went out per day. Belongs to supabase/functions/agent.
-- The row with an empty visitor counts all visitors together.
create table public.ai_calls (
  day date not null,
  -- A signed hash of the address that changes every day, never the address itself.
  visitor text not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (day, visitor)
);

-- On, and without any policy: nobody but the function gets in.
alter table public.ai_calls enable row level security;
revoke all on public.ai_calls from public, anon, authenticated;

-- Counts one call if both limits allow it. Answers 'ok', 'visitor' or 'day'.
create function public.take_ai_call(visitor text, per_visitor integer, per_day integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'utc')::date;
  used integer;
begin
  if coalesce(visitor, '') = '' or per_visitor is null or per_day is null then
    raise exception 'visitor and limits are needed';
  end if;

  -- Whoever holds the row for the whole day goes first. Everybody else waits here.
  insert into public.ai_calls as c (day, visitor) values (today, '') on conflict do nothing;
  select c.calls into used from public.ai_calls as c where c.day = today and c.visitor = '' for update;
  if used >= per_day then return 'day'; end if;

  select c.calls into used from public.ai_calls as c where c.day = today and c.visitor = take_ai_call.visitor;
  if coalesce(used, 0) >= per_visitor then return 'visitor'; end if;

  insert into public.ai_calls as c (day, visitor, calls) values (today, take_ai_call.visitor, 1)
    on conflict on constraint ai_calls_pkey do update set calls = c.calls + 1;
  update public.ai_calls as c set calls = c.calls + 1 where c.day = today and c.visitor = '';
  -- Old days are of no use to anybody.
  delete from public.ai_calls as c where c.day < today - 7;
  return 'ok';
end;
$$;

revoke all on function public.take_ai_call(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_ai_call(text, integer, integer) to service_role;
