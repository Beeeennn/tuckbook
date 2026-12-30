-- Task 2.1 targets the hosted 010 catalog, before the repository rebrand.
-- Check the dependencies before changing any grants or tables.
do $$
begin
  if to_regprocedure('public.tuckbook_action(uuid,jsonb,text,inet,boolean,text)') is null
    or to_regprocedure('public.tuckbook_view()') is null
    or to_regprocedure('tuckbook_private.my_event_ids()') is null
    or to_regprocedure('tuckbook_private.media_used(text)') is null
    or to_regprocedure('public.join_event_by_code(uuid,inet,text)') is null
    or to_regprocedure('public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric)') is null
  then
    raise exception 'Migration 011 expects the hosted 010 RPCs. Check the catalog using instructions/CURRENT-STATE.md.';
  end if;
end;
$$;

-- admin_users already references auth.users (001). No client access.
revoke all on public.admin_users from public,anon,authenticated;
grant select on public.admin_users to service_role;

-- Both project formats are read by 004. The cloud writer sends {pages,fromScratch}.
alter table public.projects drop constraint if exists projects_pages_json_check;
alter table public.projects add constraint projects_pages_json_check check (
  jsonb_typeof(pages_json)='array' or
  (jsonb_typeof(pages_json)='object' and pages_json ? 'pages' and jsonb_typeof(pages_json->'pages')='array')
);

alter table public.users add column suspended_at timestamptz;
-- 002 grants SELECT on one's own profile, never INSERT/UPDATE of this column.
-- Reaffirm the existing RLS helper grants from 002 on the hosted schema.
grant usage on schema tuckbook_private to authenticated;
create function tuckbook_private.can_write() returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select from public.users where id=auth.uid() and suspended_at is not null)
$$;
revoke all on function tuckbook_private.can_write() from public,anon,authenticated;
grant execute on function tuckbook_private.can_write() to authenticated;

-- Restrict direct PostgREST writes without removing access to one's own work.
do $$
declare t text;
begin
  foreach t in array array['users','events','user_photo_preferences','projects','reports','blocked_users','print_waitlist']
  loop
    execute format('create policy active_insert on public.%I as restrictive for insert to authenticated
      with check ((select tuckbook_private.can_write()))',t);
    execute format('create policy active_update on public.%I as restrictive for update to authenticated
      using ((select tuckbook_private.can_write()))',t);
    execute format('create policy active_delete on public.%I as restrictive for delete to authenticated
      using ((select tuckbook_private.can_write()))',t);
  end loop;
end;
$$;

-- Keep the existing one-report-per-account/photo constraint and personal hide
-- even after review. Keep evidence identifiers through ordinary live deletion.
alter table public.reports
  drop constraint reports_photo_id_fkey,
  drop constraint reports_reporter_id_fkey,
  alter column reporter_id drop not null,
  add foreign key(reporter_id) references public.users on delete set null,
  drop constraint reports_status_check,
  add column event_id uuid,
  add column uploader_id uuid references public.users on delete set null,
  add column object_key text,
  add column note text,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users on delete set null;
update public.reports r set event_id=p.event_id,uploader_id=p.uploaded_by,object_key=p.r2_key,
  status=case when status='resolved' then 'dismissed' else status end,
  note=left(reason,500),reason='other'
from public.photos p where p.id=r.photo_id;
alter table public.reports
  alter column event_id set not null,
  alter column object_key set not null,
  add constraint report_category check(reason in ('illegal','harassment','unsafe','privacy','other')),
  add constraint report_note check(length(note)<=500),
  add constraint reports_status_check check(status in ('open','dismissed','removed'));
create index moderation_queue on public.reports((status='open'),created_at desc,id);

-- No object keys, reviewer or uploader identifiers in reporter responses.
revoke all on public.reports, public.blocked_users from public,anon,authenticated;
grant select(id,reporter_id,photo_id,event_id,reason,note,status,created_at,reviewed_at),
  insert(reporter_id,photo_id,reason,note) on public.reports to authenticated;
grant select,delete,insert(blocker_id,blocked_id) on public.blocked_users to authenticated;
grant select,insert,update on public.reports to service_role;

-- photo_read itself queries reports and blocks. Avoid recursive RLS by
-- checking membership and visibility under the lock in this trigger.
alter policy report_visible_photo on public.reports with check (reporter_id=(select auth.uid()));
create function tuckbook_private.report_context() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and new.reporter_id is distinct from auth.uid() then
    raise insufficient_privilege;
  end if;
  if exists(select from public.reports where reporter_id=new.reporter_id and photo_id=new.photo_id)
    then return null; end if;
  select p.event_id,p.uploaded_by,p.r2_key into new.event_id,new.uploader_id,new.object_key
    from public.photos p join public.event_members m on m.event_id=p.event_id
    join public.events e on e.id=p.event_id
    where p.id=new.photo_id and m.user_id=new.reporter_id and e.expires_at>now()
      and not exists(select from public.blocked_users b
        where b.blocker_id=new.reporter_id and b.blocked_id=p.uploaded_by)
    for share of p;
  if not found then raise insufficient_privilege; end if;
  if length(new.note)>500 then raise check_violation; end if;
  new.note:=nullif(btrim(new.note),'');
  return new;
end;
$$;
revoke all on function tuckbook_private.report_context() from public,anon,authenticated;
create trigger report_context before insert on public.reports
  for each row execute function tuckbook_private.report_context();

-- A later guest claim can identify a previously anonymous uploader.
create function tuckbook_private.report_claim() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.reports set uploader_id=new.uploaded_by where photo_id=new.id and object_key=new.r2_key;
  return null;
end;
$$;
revoke all on function tuckbook_private.report_claim() from public,anon,authenticated;
create trigger report_claim after update of uploaded_by on public.photos
  for each row when (new.uploaded_by is not null) execute function tuckbook_private.report_claim();

-- Block accounts encountered in a shared event, including former uploaders.
create function tuckbook_private.can_block(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.event_members where user_id=target and event_id=any(tuckbook_private.my_event_ids()))
    or exists(select from public.photos where uploaded_by=target and event_id=any(tuckbook_private.my_event_ids()))
$$;
revoke all on function tuckbook_private.can_block(uuid) from public,anon,authenticated;
grant execute on function tuckbook_private.can_block(uuid) to authenticated;
alter policy own_blocks on public.blocked_users with check (
  blocker_id=(select auth.uid()) and blocked_id<>blocker_id and tuckbook_private.can_block(blocked_id)
);

-- Lock the account before the event to serialize writes against suspension,
-- including pre-existing upload leases and both invitation paths. A null
-- account still goes through the original guest proof checks.
alter function public.tuckbook_action(uuid,jsonb,text,inet,boolean,text) rename to action_before_moderation;
alter function public.action_before_moderation(uuid,jsonb,text,inet,boolean,text) set schema tuckbook_private;
create function public.tuckbook_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if (select suspended_at is not null from public.users where id=p_user for update)
    then return '{"error":"suspended"}'; end if;
  return tuckbook_private.action_before_moderation(p_user,p_request,p_guest_hash,p_address,p_pre_beta,p_code_hash);
end;
$$;

-- Keep the deployed RPCs working. The rebranded Edge Function and web app
-- use these invoker aliases with the same identity and suspension gate.
create function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select public.tuckbook_action(p_user,p_request,p_guest_hash,p_address,p_pre_beta,p_code_hash)
$$;

create function public.snapestry_view() returns jsonb
language sql stable security invoker set search_path='' as $$
  select public.tuckbook_view()
$$;
revoke all on function public.snapestry_view() from public,anon,authenticated;
grant execute on function public.snapestry_view() to authenticated;

alter function public.join_event_by_code(uuid,inet,text) set schema tuckbook_private;
create function public.join_event_by_code(p_user uuid,p_address inet,p_code text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if (select suspended_at is not null from public.users where id=p_user for share)
    then return '{"error":"suspended"}'; end if;
  return tuckbook_private.join_event_by_code(p_user,p_address,p_code);
end;
$$;

alter function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric) rename to slot_before_moderation;
alter function public.slot_before_moderation(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric) set schema tuckbook_private;
create function public.photo_slot(p_action text,p_event uuid,p_photo uuid,p_user uuid,p_token_hash text,
  p_bytes integer default null,p_thumb_bytes integer default null,p_attempt uuid default null,p_ratio numeric default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if p_action not in ('get','bulk') then
    if (select suspended_at is not null from public.users where id=p_user for share)
      then return '{"error":"suspended"}'; end if;
    if exists(select from public.reports where photo_id=p_photo and status='removed')
      then return '{"error":"conflict"}'; end if;
  end if;
  return tuckbook_private.slot_before_moderation(p_action,p_event,p_photo,p_user,p_token_hash,
    p_bytes,p_thumb_bytes,p_attempt,p_ratio);
end;
$$;

-- Edge checks admin_users before every operation. Recheck inside the same
-- transaction as review. Never accept a photo key or account target from JSON.
create function public.moderate(p_user uuid,p_action text,p_report uuid default null,
  p_resolved boolean default false,p_offset integer default 0)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target public.reports;
  photo public.photos;
  result jsonb;
begin
  if not exists(select from public.admin_users where user_id=p_user for share)
    or exists(select from public.users where id=p_user and suspended_at is not null)
    then return '{"error":"forbidden"}'; end if;
  if p_action='list' then
    if p_offset is null or p_offset<0 then return '{"error":"invalid"}'; end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'eventId',r.event_id,'photoId',r.photo_id,'reason',r.reason,'note',r.note,
      'createdAt',r.created_at,'status',r.status,'reviewedAt',r.reviewed_at,
      'uploaderId',r.uploader_id,'suspended',u.suspended_at is not null)
      order by r.created_at desc,r.id),'[]'::jsonb) into result
    from (select * from public.reports where (status='open')=not p_resolved
      order by created_at desc,id limit 21 offset p_offset) r
    left join public.users u on u.id=r.uploader_id;
    return jsonb_build_object('items',result-20,'more',jsonb_array_length(result)>20);
  end if;

  select * into target from public.reports where id=p_report;
  if not found then return '{"error":"not_found"}'; end if;
  if p_action in ('suspend','unsuspend') then
    if target.uploader_id is null or target.uploader_id=p_user
      then return '{"error":"invalid_target"}'; end if;
    update public.users set suspended_at=case when p_action='suspend' then now() end
      where id=target.uploader_id;
    if not found then return '{"error":"invalid_target"}'; end if;
    return '{"ok":true}';
  end if;
  -- Lock in snapshot/deletion order, then re-read status after waiting.
  if p_action='remove' then
    perform 1 from public.events where id=target.event_id for update;
    select * into photo from public.photos where id=target.photo_id and r2_key=target.object_key for update;
  end if;
  select * into target from public.reports where id=p_report for update;
  if target.status<>'open' then return '{"error":"resolved"}'; end if;
  if p_action='view' then
    if not tuckbook_private.media_used(target.object_key) then return '{"error":"not_found"}'; end if;
    return jsonb_build_object('full',target.object_key);
  elsif p_action='dismiss' then
    update public.reports set status='dismissed',reviewed_by=p_user,reviewed_at=now() where id=p_report;
  elsif p_action='remove' then
    -- Ordinary deletion already queued retained objects. A live delete uses
    -- 007's transactional cleanup trigger and 008's byte accounting trigger.
    if photo.id is not null then
      delete from public.photos where id=photo.id;
      update public.event_members set remaining_slots=remaining_slots+1 where id=(
        select id from public.event_members where event_id=photo.event_id and role<>'viewer'
        order by (user_id=photo.uploaded_by or guest_session_id=photo.guest_session_id) desc nulls last,
          remaining_slots,joined_at,id limit 1);
    end if;
    update public.event_snapshots s set photo_refs=(
      select coalesce(jsonb_agg(ref order by ord),'[]'::jsonb)
      from jsonb_array_elements(s.photo_refs) with ordinality as refs(ref,ord)
      where ref->>'full' is distinct from target.object_key
    ) where s.photo_refs @> jsonb_build_array(jsonb_build_object('full',target.object_key));
    update public.reports set status='removed',reviewed_by=p_user,reviewed_at=now()
      where photo_id=target.photo_id and object_key=target.object_key and status='open';
  else return '{"error":"invalid"}';
  end if;
  return '{"ok":true}';
end;
$$;

revoke all on function public.tuckbook_action(uuid,jsonb,text,inet,boolean,text),
  public.snapestry_action(uuid,jsonb,text,inet,boolean,text),
  public.join_event_by_code(uuid,inet,text),
  public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric),
  public.moderate(uuid,text,uuid,boolean,integer) from public,anon,authenticated;
grant execute on function public.tuckbook_action(uuid,jsonb,text,inet,boolean,text),
  public.snapestry_action(uuid,jsonb,text,inet,boolean,text),
  public.join_event_by_code(uuid,inet,text),
  public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric),
  public.moderate(uuid,text,uuid,boolean,integer) to service_role;
