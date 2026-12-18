-- Add an optional HTTP(S) link without changing existing posts or the legacy RPC.
alter table public.prompts add column link_url text
 check(link_url is null or (char_length(link_url)<=2048 and link_url ~ '^https?://[^[:space:]]+$'));
grant insert(link_url),update(link_url) on public.prompts to authenticated;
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
