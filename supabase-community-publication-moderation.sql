begin;

alter table public.community_posts
  add column if not exists moderation_status text not null default 'approved'
  check(moderation_status in ('pending','approved','rejected'));
alter table public.community_posts
  add column if not exists moderation_reason text not null default '';
alter table public.community_posts
  add column if not exists reviewed_by uuid references public.community_members(user_id) on delete set null;
alter table public.community_posts
  add column if not exists reviewed_at timestamptz;

create index if not exists community_public_artwork_moderation
  on public.community_posts(moderation_status, created_at desc)
  where kind = 'art';

grant execute on function public.community_is_admin() to anon, authenticated;

create or replace function public.community_moderate_post(p_post_id uuid, p_status text, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.community_is_admin() then
    raise exception 'Moderator access required.' using errcode = '28000';
  end if;
  if p_status not in ('approved','rejected') then
    raise exception 'Choose approved or rejected.' using errcode = '22023';
  end if;
  if p_status = 'rejected' and length(trim(p_reason)) < 5 then
    raise exception 'A moderation reason is required for rejection.' using errcode = '22023';
  end if;
  update public.community_posts
    set moderation_status = p_status,
        moderation_reason = case when p_status = 'rejected' then left(trim(p_reason), 2000) else '' end,
        reviewed_by = auth.uid(),
        reviewed_at = clock_timestamp()
    where id = p_post_id;
  if not found then raise exception 'Publication not found.' using errcode = 'P0002'; end if;
end;
$$;

revoke all on function public.community_moderate_post(uuid,text,text) from public, anon, authenticated;
grant execute on function public.community_moderate_post(uuid,text,text) to authenticated;

grant select(moderation_status,moderation_reason,reviewed_by,reviewed_at) on public.community_posts to anon, authenticated;
grant insert(moderation_status) on public.community_posts to authenticated;
grant update(moderation_status,moderation_reason) on public.community_posts to authenticated;

drop policy if exists community_posts_read on public.community_posts;
create policy community_posts_read on public.community_posts for select using(
  moderation_status = 'approved'
  or author_id = auth.uid()
  or (auth.uid() is not null and public.community_is_admin())
);

drop policy if exists community_posts_insert on public.community_posts;
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check(
    author_id = auth.uid()
    and image_path like auth.uid()::text || '/%'
    and exists(select 1 from storage.objects where bucket_id = 'community-media' and name = image_path)
    and (
      (kind = 'art' and moderation_status = 'pending')
      or (kind = 'event' and moderation_status = 'approved')
    )
  );

drop policy if exists community_posts_update on public.community_posts;
create policy community_posts_update on public.community_posts for update to authenticated
  using(author_id = auth.uid() or public.community_is_admin())
  with check(
    (author_id = auth.uid() and (
      (kind = 'event'
        and exists(select 1 from pg_catalog.pg_timezone_names where name = timezone))
      or (
        kind = 'art'
        and moderation_status = 'pending'
        and image_path like auth.uid()::text || '/%'
        and exists(select 1 from storage.objects where bucket_id = 'community-media' and name = image_path)
      )
    ))
    or public.community_is_admin()
  );

drop policy if exists community_comments_insert on public.community_comments;
create policy community_comments_insert on public.community_comments for insert to authenticated
  with check(
    author_id = auth.uid()
    and exists(select 1 from public.community_posts where id = post_id and moderation_status = 'approved')
  );

drop policy if exists community_ratings_insert on public.community_ratings;
create policy community_ratings_insert on public.community_ratings for insert to authenticated
  with check(
    user_id = auth.uid()
    and exists(select 1 from public.community_posts where id = post_id and kind = 'art' and moderation_status = 'approved' and author_id <> auth.uid())
  );

drop policy if exists community_ratings_update on public.community_ratings;
create policy community_ratings_update on public.community_ratings for update to authenticated
  using(user_id = auth.uid())
  with check(
    user_id = auth.uid()
    and exists(select 1 from public.community_posts where id = post_id and kind = 'art' and moderation_status = 'approved' and author_id <> auth.uid())
  );

commit;
