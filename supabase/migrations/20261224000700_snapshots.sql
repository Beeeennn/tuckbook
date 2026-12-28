-- The immutable photo manifest can only be built by the server. A separate
-- private book holds the owner's editable layout and never changes the manifest.
create table public.event_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_event_id uuid references public.events(id) on delete set null,
  title text not null,
  event_date timestamptz,
  location_lat double precision, location_lng double precision, location_label text,
  photo_refs jsonb not null check(jsonb_typeof(photo_refs)='array'),
  details jsonb not null,
  book jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index snapshots_owner on public.event_snapshots(user_id,created_at desc);
create index snapshots_source on public.event_snapshots(source_event_id);
create index snapshots_refs on public.event_snapshots using gin(photo_refs jsonb_path_ops);
alter table public.event_snapshots enable row level security;
revoke all on public.event_snapshots from public,anon,authenticated;
grant select(id,user_id,source_event_id,title,event_date,location_lat,location_lng,location_label,created_at)
  on public.event_snapshots to authenticated;
create policy owner_only on public.event_snapshots for select to authenticated using(user_id=(select auth.uid()));
grant select,insert,update,delete on public.event_snapshots to service_role;
alter policy own_projects on public.projects with check (
  user_id=(select auth.uid()) and event_ids <@ (snapestry_private.my_event_ids() ||
    array(select s.id from public.event_snapshots s where s.user_id=(select auth.uid())))
);

-- Store cleanup work in the same transaction as removing the reference. This
-- also handles cascades when an event or an owner's auth account disappears.
create table snapestry_private.media_cleanup (
  object_key text primary key, thumb_key text not null, queued_at timestamptz not null default now()
);
revoke all on snapestry_private.media_cleanup from public,anon,authenticated;
grant select,delete on snapestry_private.media_cleanup to service_role;
create function snapestry_private.queue_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='photos' then
    insert into snapestry_private.media_cleanup values(old.r2_key,old.thumb_r2_key) on conflict do nothing;
  else
    insert into snapestry_private.media_cleanup(object_key,thumb_key)
      select r->>'full',r->>'thumb' from jsonb_array_elements(old.photo_refs) r on conflict do nothing;
  end if;
  return old;
end;
$$;
revoke all on function snapestry_private.queue_media() from public,anon,authenticated;
create trigger live_cleanup after delete on public.photos for each row execute function snapestry_private.queue_media();
create trigger snapshot_cleanup after delete on public.event_snapshots for each row execute function snapestry_private.queue_media();

create function snapestry_private.media_used(k text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.photos where r2_key=k)
    or exists(select from public.event_snapshots where photo_refs @> jsonb_build_array(jsonb_build_object('full',k)));
$$;
revoke all on function snapestry_private.media_used(text) from public,anon,authenticated;
grant execute on function snapestry_private.media_used(text) to service_role;

-- Only trusted Edge Function code can retrieve or acknowledge object keys.
create function public.photo_cleanup(p_done text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  delete from snapestry_private.media_cleanup where object_key=any(p_done);
  return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('full',object_key,'thumb',thumb_key))
    from (select * from snapestry_private.media_cleanup where not snapestry_private.media_used(object_key)
          order by queued_at limit 10) q),'[]'::jsonb));
end;
$$;
revoke all on function public.photo_cleanup(text[]) from public,anon,authenticated;
grant execute on function public.photo_cleanup(text[]) to service_role;

-- Snapshot reads use the snapshot UUID as the source ID and the same storage
-- keys as the live event. No access is inferred from former event membership.
alter function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric) set schema snapestry_private;
create function public.photo_slot(p_action text,p_event uuid,p_photo uuid,p_user uuid,p_token_hash text,
  p_bytes integer default null,p_thumb_bytes integer default null,p_attempt uuid default null,p_ratio numeric default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ref jsonb;
begin
  if p_action='get' and p_user is not null and p_token_hash is null then
    select r into ref from public.event_snapshots s cross join lateral jsonb_array_elements(s.photo_refs) r
      where s.user_id=p_user and s.id=p_event and r->>'id'=p_photo::text;
    if found then return jsonb_build_object('full',ref->>'full','thumb',ref->>'thumb'); end if;
  elsif p_token_hash is not null and p_action in ('reserve','inspect','finish') then
    perform 1 from public.events e join public.guest_sessions g on g.event_id=e.id
      where e.id=p_event and g.token_hash=p_token_hash and g.admitted_by=e.upload_invite
      and not e.invite_paused for update of e;
    if not found then return '{"error":"forbidden"}'; end if;
  end if;
  return snapestry_private.photo_slot(p_action,p_event,p_photo,p_user,p_token_hash,p_bytes,p_thumb_bytes,p_attempt,p_ratio);
end;
$$;
revoke all on function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric) from public,anon,authenticated;
grant execute on function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric) to service_role;

alter function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) rename to previous_action;
alter function public.previous_action(uuid,jsonb,text,inet,boolean,text) set schema snapestry_private;
create function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_request->>'type';
  ev uuid:=(p_request->>'event')::uuid;
  e public.events;
  refs jsonb;
  result jsonb;
  frozen uuid;
begin
  if op in ('snapshot','rotateCode','pauseInvite','resumeInvite') then
    select * into e from public.events where id=ev and expires_at>clock_timestamp() for update;
    if not found or not exists(select from public.event_members where event_id=ev and user_id=p_user
      and (op='snapshot' or role='host')) then return '{"error":"forbidden"}'; end if;
    if op='snapshot' then
      select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'full',p.r2_key,'thumb',p.thumb_r2_key,
        'createdAt',p.created_at,'aspectRatio',p.aspect_ratio) order by p.created_at,p.id),'[]'::jsonb)
        into refs from public.photos p where p.event_id=ev
        and not exists(select from public.reports where reporter_id=p_user and photo_id=p.id)
        and not exists(select from public.blocked_users where blocker_id=p_user and blocked_id=p.uploaded_by);
      insert into public.event_snapshots(user_id,source_event_id,title,event_date,location_lat,location_lng,
        location_label,photo_refs,details)
      values(p_user,ev,e.title,e.event_date::timestamp at time zone 'UTC',e.latitude,e.longitude,
        concat_ws(', ',e.venue,e.location_city,e.country_label),refs,
        jsonb_build_object('city',e.location_city,'country',coalesce(e.country_label,e.country_code),
          'address',coalesce(e.street_address,''),'venue',coalesce(e.venue,''),'postcode',coalesce(e.postcode,''),
          'end',coalesce(e.end_date::text,''),'tag',e.category,'passes',e.pass_count,'mode',e.cap_mode))
        returning id into frozen;
      return jsonb_build_object('eventId',frozen);
    elsif op='rotateCode' then
      update public.events set join_code=default where id=ev;
    else
      update public.events set invite_paused=(op='pauseInvite') where id=ev;
    end if;
    return '{}';
  elsif op in ('book','postDraft','pinPhoto') then
    update public.event_snapshots set book=case op
      when 'book' then book || ((p_request->'book')-'postDraft'-'pinPhoto')
      when 'postDraft' then book||jsonb_build_object('postDraft',p_request->'postDraft')
      else book||jsonb_build_object('pinPhoto',p_request->'id') end
      where user_id=p_user and id=ev;
    if found then return '{}'; end if;
  end if;
  if op='join' and exists(select from public.events where upload_invite::text=p_request->>'id' and invite_paused)
    then return '{"error":"paused"}'; end if;
  result:=snapestry_private.previous_action(p_user,p_request,p_guest_hash,p_address,p_pre_beta,p_code_hash);
  if op='deletePhoto' and result ? 'full' and snapestry_private.media_used(result->>'full') then
    return '{"retained":true}';
  elsif op='guestStatus' and result ? 'guest' and exists(
    select from public.events live join public.guest_sessions g on g.event_id=live.id
    where live.id=ev and g.token_hash=p_guest_hash and (live.invite_paused or g.admitted_by is distinct from live.upload_invite))
    then return jsonb_set(result,'{guest,closed}','true');
  end if;
  return result;
end;
$$;
revoke all on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) from public,anon,authenticated;
grant execute on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) to service_role;

alter function public.snapestry_view() set schema snapestry_private;
revoke all on function snapestry_private.snapestry_view() from public,anon,authenticated;
create function public.snapestry_view() returns jsonb
language sql stable security definer set search_path='' as $$
  with state as (select snapestry_private.snapestry_view() as doc)
  select jsonb_set(doc,'{events}',coalesce((
    select jsonb_agg(item || jsonb_build_object('joinCode',e.join_code,'invitePaused',e.invite_paused) order by ord)
    from jsonb_array_elements(doc->'events') with ordinality as live(item,ord)
    join public.events e on e.id=(item->>'id')::uuid
  ),'[]'::jsonb) || coalesce((
    select jsonb_agg(s.details || jsonb_build_object('id',s.id,'title',s.title,'snapshotAt',s.created_at,
      'date',to_char(s.event_date at time zone 'UTC','YYYY-MM-DD'),'lat',s.location_lat,'lng',s.location_lng,
      'closed',true,'editable',true,'expires','','links','[]'::jsonb,'book',s.book,
      'members',jsonb_build_array(jsonb_build_object('id',s.user_id,'name','You','role','viewer','left',0)),
      'total',jsonb_array_length(s.photo_refs),'photos',array(
        select jsonb_build_object('id',r->>'id','owner','') from jsonb_array_elements(s.photo_refs) r))
      order by s.created_at desc) from public.event_snapshots s where s.user_id=auth.uid()
  ),'[]'::jsonb)) from state;
$$;
revoke all on function public.snapestry_view() from public,anon;
grant execute on function public.snapestry_view() to authenticated;
