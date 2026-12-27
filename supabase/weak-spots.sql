-- Weak-spot memory: what to practice again, found by meaning. Safe to run more than once.

-- Lets the database compare meanings, stored as lists of numbers.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- One row for each weak answer. Deleted along with its interview.
create table if not exists weak_spots (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  question_id    uuid not null unique references questions(id) on delete cascade,
  gaps_text      text not null,
  embedding      extensions.vector(512) not null,
  asked_again_at timestamptz,          -- set once Ash comes back to it
  created_at     timestamptz not null default now()
);

create index if not exists idx_weak_spots_user on weak_spots(user_id);

-- Only the server may read or write it.
alter table weak_spots enable row level security;
revoke all on weak_spots from anon, authenticated;
grant select, insert, update on weak_spots to service_role;

-- The user's weak spots of one type that fit this job best, closest first. Leaves out this
-- interview, ones Ash already came back to, and ones that don't fit the job.
-- One user has a few dozen rows at most, so it compares them all and needs no vector index.
create or replace function match_weak_spots(
  p_user uuid, p_type text, p_session uuid, p_job extensions.vector, p_closeness float, p_limit int default 1
)
returns table (id uuid, question text, gaps text, company text, closeness float)
language sql stable
set search_path = ''
as $$
  select w.id, q.prompt_text, w.gaps_text, coalesce(s.custom_company_name, c.name),
         1 - (w.embedding operator(extensions.<=>) p_job)
  from public.weak_spots w
  join public.questions q on q.id = w.question_id
  join public.sessions s on s.id = q.session_id
  join public.companies c on c.id = s.company_id
  where w.user_id = p_user
    and q.type = p_type
    and s.id <> p_session
    and w.asked_again_at is null
    and 1 - (w.embedding operator(extensions.<=>) p_job) >= p_closeness
  order by w.embedding operator(extensions.<=>) p_job
  limit p_limit;
$$;

revoke all on function match_weak_spots from public, anon, authenticated;
grant execute on function match_weak_spots to service_role;
