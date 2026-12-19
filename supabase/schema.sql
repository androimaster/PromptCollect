-- FRAME: execute once on a new project. No database password is needed by the browser.
create schema if not exists private;
create function private.google_user() returns boolean language sql stable set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->'app_metadata'->>'provider' = 'google';
$$;
grant usage on schema private to anon, authenticated;
revoke all on function private.google_user() from public;
grant execute on function private.google_user() to anon, authenticated;

create table public.prompts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id),
 title text not null check (char_length(btrim(title)) between 1 and 80),
 image_path text not null check (image_path like user_id::text || '/%'),
 link_url text check(link_url is null or (char_length(link_url)<=2048 and link_url ~ '^https?://[^[:space:]]+$')),
 kind text not null default '이미지' check (kind in ('이미지','동영상')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index prompts_feed on public.prompts(created_at desc,id desc);
create index prompts_owner on public.prompts(user_id,created_at desc,id desc);
create table public.prompt_bodies (
 prompt_id uuid primary key references public.prompts(id) on delete cascade,
 body text not null check (char_length(btrim(body, E' \t\n\r\f\v')) >= 5)
);
create table public.copy_history (
 id uuid primary key,
 user_id uuid not null references auth.users(id),
 gmail text not null,
 prompt_id uuid not null references public.prompts(id),
 prompt_title text not null,
 copied_at timestamptz not null default now()
);
create index copy_history_owner on public.copy_history(user_id,copied_at desc);
create index copy_history_prompt on public.copy_history(prompt_id);
create table public.prompt_history (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 gmail text not null,
 prompt_id uuid not null references public.prompts(id),
 prompt_title text not null,
 action text not null check(action in ('등록','수정')),
 occurred_at timestamptz not null default now()
);
create index prompt_history_owner on public.prompt_history(user_id,occurred_at desc);
create index prompt_history_prompt on public.prompt_history(prompt_id);
alter table public.prompts enable row level security;
alter table public.prompt_bodies enable row level security;
alter table public.copy_history enable row level security;
alter table public.prompt_history enable row level security;
revoke all on public.prompts,public.prompt_bodies,public.copy_history,public.prompt_history from anon,authenticated;
grant select on public.prompts to anon,authenticated;
grant insert(title,image_path,kind,link_url),update(title,image_path,kind,link_url,updated_at) on public.prompts to authenticated;
grant select,insert,update on public.prompt_bodies to authenticated;
grant select on public.copy_history,public.prompt_history to authenticated;
grant insert(id,prompt_id) on public.copy_history to authenticated;
create policy gallery_read on public.prompts for select to anon,authenticated using(true);
create policy prompt_create on public.prompts for insert to authenticated with check(private.google_user() and user_id=(select auth.uid()));
create policy prompt_edit on public.prompts for update to authenticated using(private.google_user() and user_id=(select auth.uid())) with check(private.google_user() and user_id=(select auth.uid()));
create policy body_read on public.prompt_bodies for select to authenticated using(private.google_user());
create policy body_create on public.prompt_bodies for insert to authenticated with check(private.google_user() and exists(select 1 from public.prompts p where p.id=prompt_id and p.user_id=(select auth.uid())));
create policy body_edit on public.prompt_bodies for update to authenticated using(private.google_user() and exists(select 1 from public.prompts p where p.id=prompt_id and p.user_id=(select auth.uid()))) with check(private.google_user() and exists(select 1 from public.prompts p where p.id=prompt_id and p.user_id=(select auth.uid())));
create policy copy_read on public.copy_history for select to authenticated using(private.google_user() and user_id=(select auth.uid()));
create policy copy_create on public.copy_history for insert to authenticated with check(private.google_user() and user_id=(select auth.uid()));
create policy history_read on public.prompt_history for select to authenticated using(private.google_user() and user_id=(select auth.uid()));

-- Invoker trigger derives every audit field from the authenticated JWT / database.
create function private.fill_copy_history() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not private.google_user() then raise exception 'Google login required'; end if;
 new.user_id := auth.uid(); new.gmail := auth.jwt()->>'email';
 select title into strict new.prompt_title from public.prompts where id=new.prompt_id;
 new.copied_at := clock_timestamp(); return new;
end; $$;
revoke all on function private.fill_copy_history() from public;
create trigger copy_fields before insert on public.copy_history for each row execute function private.fill_copy_history();

-- Internal trigger only; clients cannot write audit tables or call this function.
create function private.audit_prompt() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not private.google_user() or new.user_id <> auth.uid() then raise exception 'Owner required'; end if;
 insert into public.prompt_history(user_id,gmail,prompt_id,prompt_title,action)
 values(auth.uid(),auth.jwt()->>'email',new.id,new.title,case when TG_OP='INSERT' then '등록' else '수정' end);
 return new;
end; $$;
revoke all on function private.audit_prompt() from public,anon,authenticated;
create trigger prompt_audit after insert or update on public.prompts for each row execute function private.audit_prompt();

create function public.save_prompt(p_id uuid,p_title text,p_image_path text,p_kind text,p_body text,p_link_url text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 if not private.google_user() then raise exception 'Google login required'; end if;
 if p_id is null then
  insert into public.prompts(title,image_path,kind,link_url) values(btrim(p_title),p_image_path,p_kind,nullif(btrim(p_link_url),'')) returning id into result;
 else
  update public.prompts set title=btrim(p_title),image_path=p_image_path,kind=p_kind,link_url=nullif(btrim(p_link_url),''),updated_at=now()
  where id=p_id and user_id=auth.uid() returning id into result;
  if result is null then raise exception 'Prompt not found or not owner'; end if;
 end if;
 insert into public.prompt_bodies(prompt_id,body) values(result,btrim(p_body,E' \t\n\r\f\v')) on conflict(prompt_id) do update set body=excluded.body;
 return result;
end; $$;
revoke all on function public.save_prompt(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.save_prompt(uuid,text,text,text,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ai-prompt-media','ai-prompt-media',true,10485760,array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy media_read on storage.objects for select to anon,authenticated using(bucket_id='ai-prompt-media');
create policy media_create on storage.objects for insert to authenticated with check(bucket_id='ai-prompt-media' and private.google_user() and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy media_delete on storage.objects for delete to authenticated using(bucket_id='ai-prompt-media' and private.google_user() and (storage.foldername(name))[1]=(select auth.uid())::text);
create function private.trim_prompt(value text) returns text language sql immutable set search_path='' as $$
 select btrim(value, E' \t\n\r\f\v' || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279));
$$;
revoke all on function private.trim_prompt(text) from public;
grant execute on function private.trim_prompt(text) to authenticated;
alter table public.prompt_bodies drop constraint prompt_bodies_body_check;
alter table public.prompt_bodies add constraint prompt_bodies_body_check check(char_length(private.trim_prompt(body))>=5);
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
