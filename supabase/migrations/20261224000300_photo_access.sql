-- Task 1.3. Keep pending objects out of public.photos and all client grants.
create extension if not exists pgcrypto with schema extensions;
alter table public.events add column upload_invite uuid not null default gen_random_uuid() unique;

create table snapestry_private.pin_failures (
  address inet not null,
  failed_at timestamptz not null default clock_timestamp()
);
create index pin_failures_ip on snapestry_private.pin_failures(address, failed_at);
create index pin_failures_age on snapestry_private.pin_failures(failed_at);


alter table public.event_members
  add constraint event_members_event_id_id_key unique (event_id, id);

create table snapestry_private.photo_leases (
  photo_id uuid primary key,
  attempt uuid not null default gen_random_uuid(),
  event_id uuid not null,
  member_id uuid not null,
  image_bytes integer not null check (image_bytes between 1 and 4194304),
  thumb_bytes integer not null check (thumb_bytes between 1 and 524288),
  expires_at timestamptz not null default (clock_timestamp() + interval '10 minutes'),
  foreign key (event_id, member_id) references public.event_members(event_id,id) on delete cascade
);
create index photo_leases_event on snapestry_private.photo_leases(event_id, expires_at);
revoke all on snapestry_private.pin_failures, snapestry_private.photo_leases
  from public, anon, authenticated;
grant usage on schema snapestry_private to service_role;
grant select, insert, delete on snapestry_private.pin_failures,
  snapestry_private.photo_leases to service_role;

-- The edge passes a SHA-256 digest of a browser-generated 256-bit secret.
-- Normal failures must return (not raise), so the rolling counter commits.
create function public.photo_guest(p_invite uuid, p_pin text, p_address inet,
  p_token_hash text, p_name text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  e public.events;
  g public.guest_sessions;
  cutoff timestamptz;
  available integer;
begin
  if p_address is null or p_invite is null or p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$' or p_pin is null or p_pin !~ '^[0-9]{4}$'
     or p_name is null or length(btrim(p_name)) not between 1 and 80 then
    return '{"error":"invalid"}';
  end if;
  perform pg_advisory_xact_lock(1301, hashtext(host(p_address)));
  cutoff := clock_timestamp() - interval '15 minutes';
  delete from snapestry_private.pin_failures where failed_at <= cutoff;
  if (select count(*) from snapestry_private.pin_failures
      where address = p_address and failed_at > cutoff) >= 5 then
    return '{"error":"rate_limited"}';
  end if;

  select * into e from public.events where upload_invite = p_invite;
  if not found or e.expires_at <= clock_timestamp()
      or e.pin_hash not like '$2%' or
      extensions.crypt(p_pin, e.pin_hash) is distinct from e.pin_hash then
    insert into snapestry_private.pin_failures(address) values (p_address);
    return '{"error":"forbidden"}';
  end if;
  -- Serialize admission with reservations. Recheck invite and PIN after any wait.
  select * into e from public.events where upload_invite = p_invite
    and pin_hash = e.pin_hash for update;
  if not found or e.is_closed or e.expires_at <= clock_timestamp() then
    return '{"error":"forbidden"}';
  end if;
  select * into g from public.guest_sessions where token_hash = p_token_hash;
  if found then
    if g.event_id <> e.id or g.revoked_at is not null or g.claimed_by_user_id is not null
       or not exists (select from public.event_members where guest_session_id = g.id) then
      return '{"error":"forbidden"}';
    end if;
    return jsonb_build_object('eventId', e.id);
  end if;
  if e.pass_count = 0 and (select count(*) from public.event_members
      where event_id = e.id and role <> 'viewer') >= 4 then
    return '{"error":"full"}';
  end if;
  insert into public.guest_sessions(event_id,display_name,token_hash)
    values(e.id,btrim(p_name),p_token_hash) returning * into g;
  insert into public.event_members(event_id,guest_session_id,role)
    values(e.id,g.id,'contributor');

  if e.cap_mode = 'person' then
    -- Keep pending slots assigned. Divide only the unreserved remainder.
    delete from snapestry_private.photo_leases
      where event_id=e.id and expires_at <= clock_timestamp();
    available := greatest(0,e.photo_limit -
      (select count(*) from public.photos where event_id=e.id) -
      (select count(*) from snapestry_private.photo_leases where event_id=e.id));
    with shares as (
      select m.id, row_number() over(order by m.joined_at,m.id) as pos,
        count(*) over() as n,
        (select count(*) from snapestry_private.photo_leases l where l.member_id=m.id) as held
      from public.event_members m where m.event_id=e.id and m.role <> 'viewer'
    )
    update public.event_members m set remaining_slots =
      s.held + available / s.n + (s.pos <= available % s.n)::integer
      from shares s where s.id=m.id;
  end if;
  return jsonb_build_object('eventId',e.id);
end;
$$;
revoke all on function public.photo_guest(uuid,text,inet,text,text) from public,anon,authenticated;
grant execute on function public.photo_guest(uuid,text,inet,text,text) to service_role;

-- A single event row lock protects all reservations, commits and guest joins.
-- remaining_slots counts uncommitted capacity, including current leases.
create function public.photo_slot(p_action text, p_event uuid, p_photo uuid,
  p_user uuid, p_token_hash text, p_bytes integer default null,
  p_thumb_bytes integer default null, p_attempt uuid default null, p_ratio numeric default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  e public.events;
  m public.event_members;
  p public.photos;
  l snapestry_private.photo_leases;
  prefix text;
  used integer;
begin
  if num_nonnulls(p_user,p_token_hash) <> 1 or p_photo is null or p_action is null
      or p_action not in ('reserve','inspect','finish','cancel','get') then
    return '{"error":"invalid"}';
  end if;
  if p_action = 'get' then
    -- Mirror photo_read. Guests cannot browse or download, even with a valid PIN.
    select ph.* into p from public.photos ph
      join public.events ev on ev.id = ph.event_id
      join public.event_members em on em.event_id = ev.id
      where em.user_id=p_user and ev.id=p_event and ph.id=p_photo
        and ev.expires_at > clock_timestamp()
        and not exists (select from public.blocked_users where blocker_id=p_user and blocked_id=ph.uploaded_by)
        and not exists (select from public.reports where reporter_id=p_user and photo_id=ph.id);
    if not found then return '{"error":"forbidden"}'; end if;
    return jsonb_build_object('full',p.r2_key,'thumb',p.thumb_r2_key);
  end if;

  select * into e from public.events where id=p_event for update;
  if not found or e.expires_at <= clock_timestamp() then return '{"error":"forbidden"}'; end if;
  select em.* into m from public.event_members em
    left join public.guest_sessions gs on gs.id=em.guest_session_id
    where em.event_id=e.id and (em.user_id=p_user or
      (gs.token_hash=p_token_hash and gs.claimed_by_user_id is null and gs.revoked_at is null))
    for update of em;
  if not found or m.role='viewer' then return '{"error":"forbidden"}'; end if;

  -- A lost completion response must never generate another PUT for a published photo.
  select * into p from public.photos where id=p_photo;
  if found then
    if p.event_id=e.id and (p.uploaded_by=m.user_id or p.guest_session_id=m.guest_session_id) then
      return '{"state":"complete"}';
    end if;
    return '{"error":"conflict"}';
  end if;
  delete from snapestry_private.photo_leases
    where event_id=e.id and expires_at <= clock_timestamp();
  select * into l from snapestry_private.photo_leases where photo_id=p_photo;
  if found and (l.event_id<>e.id or l.member_id<>m.id) then
    return '{"error":"conflict"}';
  end if;
  if p_action <> 'reserve' and (l.attempt is null or p_attempt is distinct from l.attempt) then
    return '{"error":"stale"}';
  end if;
  if p_action='cancel' then
    delete from snapestry_private.photo_leases where photo_id=p_photo;
    return '{"state":"cancelled"}';
  end if;
  if e.is_closed then return '{"error":"closed"}'; end if;

  if p_action='reserve' then
    if p_bytes is null or p_bytes not between 1 and 4194304 or
       p_thumb_bytes is null or p_thumb_bytes not between 1 and 524288 then
      return '{"error":"invalid"}';
    end if;
    if l.attempt is not null then
      if p_bytes<>l.image_bytes or p_thumb_bytes<>l.thumb_bytes then
        return '{"error":"conflict"}';
      end if;
    else
      used := (select count(*) from public.photos where event_id=e.id) +
              (select count(*) from snapestry_private.photo_leases where event_id=e.id);
      if used >= e.photo_limit or (e.cap_mode='person' and m.remaining_slots <=
          (select count(*) from snapestry_private.photo_leases where member_id=m.id)) then
        return '{"error":"full"}';
      end if;
      insert into snapestry_private.photo_leases(photo_id,event_id,member_id,image_bytes,thumb_bytes)
        values(p_photo,e.id,m.id,p_bytes,p_thumb_bytes) returning * into l;
    end if;
  end if;

  prefix := e.id::text || '/' || p_photo::text || '/' || l.attempt::text || '/';
  if p_action='finish' then
    if p_ratio is null or p_ratio not between 0.0004 and 2048 then
      return '{"error":"invalid"}';
    end if;
    if (select count(*) from public.photos where event_id=e.id) >= e.photo_limit
       or (e.cap_mode='person' and m.remaining_slots=0) then
      return '{"error":"full"}';
    end if;
    insert into public.photos(id,event_id,uploaded_by,guest_session_id,r2_key,thumb_r2_key,aspect_ratio)
      values(p_photo,e.id,m.user_id,m.guest_session_id,
        'photos/' || prefix || 'full.jpg','photos/' || prefix || 'thumb.jpg',p_ratio);
    if e.cap_mode='person' then
      update public.event_members set remaining_slots=remaining_slots-1 where id=m.id;
    end if;
    delete from snapestry_private.photo_leases where photo_id=p_photo;
    return '{"state":"complete"}';
  end if;
  return jsonb_build_object('state','pending','attempt',l.attempt,'prefix',prefix,
    'expiresAt',l.expires_at,'bytes',l.image_bytes,'thumbBytes',l.thumb_bytes);
end;
$$;
revoke all on function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric)
  from public,anon,authenticated;
grant execute on function public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric)
  to service_role;
