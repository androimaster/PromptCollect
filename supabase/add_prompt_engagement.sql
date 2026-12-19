-- Store one like per account and prompt. Existing copy history remains the source of copy counts.
create table public.prompt_likes (
  prompt_id uuid not null references public.prompts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (prompt_id, user_id)
);
create index prompt_likes_user on public.prompt_likes(user_id);
alter table public.prompt_likes enable row level security;
revoke all on public.prompt_likes from anon, authenticated;
grant select, delete on public.prompt_likes to authenticated;
grant insert(prompt_id) on public.prompt_likes to authenticated;
create policy own_likes_read on public.prompt_likes for select to authenticated
  using (private.google_user() and user_id = (select auth.uid()));
create policy own_likes_insert on public.prompt_likes for insert to authenticated
  with check (private.google_user() and user_id = (select auth.uid()));
create policy own_likes_delete on public.prompt_likes for delete to authenticated
  using (private.google_user() and user_id = (select auth.uid()));

-- The private aggregate is intentionally privileged so even visitors can see total counts.
-- Only a bounded list of public prompt IDs, totals, and the caller's own like state are returned.
create function private.prompt_engagement(p_ids uuid[])
returns table(prompt_id uuid, copy_count bigint, like_count bigint, liked boolean)
language sql stable security definer set search_path = '' as $$
  select p.id,
    (select count(*) from public.copy_history c where c.prompt_id = p.id),
    (select count(*) from public.prompt_likes l where l.prompt_id = p.id),
    coalesce((select private.google_user()) and exists (
      select 1 from public.prompt_likes l where l.prompt_id = p.id and l.user_id = (select auth.uid())
    ), false)
  from public.prompts p
  where cardinality(p_ids) <= 100 and p.id = any(p_ids);
$$;
revoke all on function private.prompt_engagement(uuid[]) from public, anon, authenticated;
grant execute on function private.prompt_engagement(uuid[]) to anon, authenticated;

create function public.get_prompt_engagement(p_ids uuid[])
returns table(prompt_id uuid, copy_count bigint, like_count bigint, liked boolean)
language sql stable security invoker set search_path = '' as $$
  select * from private.prompt_engagement(p_ids);
$$;
revoke all on function public.get_prompt_engagement(uuid[]) from public, anon, authenticated;
grant execute on function public.get_prompt_engagement(uuid[]) to anon, authenticated;
