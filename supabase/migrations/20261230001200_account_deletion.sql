-- Apply after hosted 011. Supersedes the mobile-only 20261228001100 draft.
-- The original deletion receipts identify the person performing the delete,
-- which can be the host. Never infer the uploader from those receipts.
do $$
begin
  if to_regprocedure('public.moderate(uuid,text,uuid,boolean,integer)') is null
    or to_regprocedure('tuckbook_private.redistribute(uuid)') is null
    or to_regprocedure('public.delete_own_account()') is not null then
    raise exception 'Expected hosted moderation 011 without the mobile deletion draft';
  end if;
end;
$$;

-- Ordinary removal can leave the only copy in someone else's snapshot.
-- Keep its actual owner on the private queue until cleanup or account deletion.
-- A snapshot may have queued the same key first, while the photo was still live.
alter table tuckbook_private.media_cleanup
  add column uploader_id uuid references public.users(id) on delete set null;
create index cleanup_by_uploader on tuckbook_private.media_cleanup(uploader_id)
  where uploader_id is not null;

create or replace function tuckbook_private.queue_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='photos' then
    insert into tuckbook_private.media_cleanup(object_key,thumb_key,uploader_id)
      values(old.r2_key,old.thumb_r2_key,old.uploaded_by)
      on conflict(object_key) do update set uploader_id=excluded.uploader_id;
  else
    insert into tuckbook_private.media_cleanup(object_key,thumb_key)
      select r->>'full',r->>'thumb' from jsonb_array_elements(old.photo_refs) r
      on conflict do nothing;
  end if;
  return old;
end;
$$;
revoke all on function tuckbook_private.queue_media() from public,anon,authenticated;

-- Supabase Auth supplies the only identity. No target ID, admin flag or
-- service credential is accepted from a client. Also works before onboarding.
create function public.delete_own_account() returns boolean
language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  ev uuid;
  departing_role text;
  successor uuid;
  removed integer;
begin
  if caller is null then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  -- Use the same account -> event lock order as uploads, claims and joins.
  perform 1 from public.users where id=caller for update;
  perform 1 from auth.users where id=caller for update;
  if not found then return false; end if;

  -- Include events the caller previously left. Delete only owned uploads,
  -- including claimed guest uploads. The existing triggers handle bytes,
  -- preferences, and both R2 keys without doing network I/O in this transaction.
  for ev in
    select e.id from public.events e where e.id in (
      select event_id from public.event_members where user_id=caller
      union select event_id from public.photos where uploaded_by=caller
    ) order by e.id for update of e
  loop
    -- Keep 005's replay guard: a missing image in another person's layout
    -- must never resolve to a new upload under the same ID. Former members
    -- have no surviving seat, so use a fresh unclaimable receipt token.
    with gone as (
      delete from public.photos where event_id=ev and uploaded_by=caller
        returning id,r2_key,thumb_r2_key
    )
    insert into tuckbook_private.deleted_photos(photo_id,event_id,member_id,r2_key,thumb_r2_key)
      select gone.id,ev,coalesce(m.id,gen_random_uuid()),gone.r2_key,gone.thumb_r2_key
      from gone left join public.event_members m on m.event_id=ev and m.user_id=caller;
    get diagnostics removed = row_count;
    -- Cascades also cancel the member's outstanding upload reservations.
    delete from public.event_members where event_id=ev and user_id=caller
      returning role into departing_role;
    if departing_role='host' then
      select m.id into successor
        from public.event_members m join public.users u on u.id=m.user_id
        where m.event_id=ev and m.role='contributor' and u.suspended_at is null
        order by m.joined_at,m.id limit 1;
      if successor is not null then
        update public.event_members set role='host' where id=successor;
      end if;
      -- Invalidate all old invitations. Keep a hostless event readable by
      -- remaining members, closed to uploads and new joins until reviewed.
      update public.events set
        upload_invite=default, viewer_invite=default, join_code=default,
        viewer_code=default, pin_version=default,
        pin_hash=extensions.crypt(gen_random_uuid()::text,extensions.gen_salt('bf', 10)),
        invite_paused=invite_paused or successor is null,
        is_archived=is_archived or successor is null
        where id=ev;
    end if;
    if removed>0 or departing_role in ('host','contributor') then
      perform tuckbook_private.redistribute(ev);
    end if;
  end loop;

  -- Match immutable storage keys, never just layout IDs or event membership.
  -- Leave all other owners' layout JSON, drafts and unrelated photos intact.
  update public.event_snapshots s set photo_refs=(
    select coalesce(jsonb_agg(ref order by ord),'[]'::jsonb)
    from jsonb_array_elements(s.photo_refs) with ordinality as refs(ref,ord)
    where not exists (
      select from tuckbook_private.media_cleanup q
      where q.uploader_id=caller and q.object_key=ref->>'full'
    )
  ) where s.user_id<>caller and s.id in (
    select snap.id from tuckbook_private.media_cleanup q
    join public.event_snapshots snap
      on snap.photo_refs @> jsonb_build_array(jsonb_build_object('full',q.object_key))
    where q.uploader_id=caller
  );

  -- Retain the safety record, without a fictitious staff reviewer or the
  -- departing reporter's free text. Identity FKs are cleared by the cascades.
  update public.reports set status='removed',reviewed_at=now()
    where uploader_id=caller and status='open';
  update public.reports set note=null where reporter_id=caller;
  delete from tuckbook_private.join_failures where account=caller;
  delete from auth.users where id=caller;
  if not found then raise exception 'Account deletion did not complete'; end if;
  return true;
end;
$$;
revoke all on function public.delete_own_account() from public,anon,authenticated,service_role;
grant execute on function public.delete_own_account() to authenticated;
