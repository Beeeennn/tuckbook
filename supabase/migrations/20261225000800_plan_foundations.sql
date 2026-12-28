-- Cloud plan and retention foundations. No checkout, expiry or purge jobs.
alter table public.users
  add column plus_period_end timestamptz,
  add column monthly_upgrade_month text check(monthly_upgrade_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  add column monthly_upgrades_used integer not null default 0 check(monthly_upgrades_used between 0 and 1);
update public.users set subscription_tier='plus',plus_period_end=subscription_expires_at,
  monthly_upgrade_month=to_char(pro_credit_period,'YYYY-MM'),
  monthly_upgrades_used=least(1,monthly_pro_credits_used)
where subscription_tier in ('plus','pro');
alter table public.users drop constraint users_subscription_tier_check,
  add constraint users_subscription_tier_check check(subscription_tier in ('free','plus'));

alter policy published_presets on public.public_presets using (
  is_published and (tier='free' or exists (
    select from public.users where id=(select auth.uid()) and subscription_tier='plus' and plus_period_end>now()
  ))
);

alter table public.events
  add column plan_tier text not null default 'free' check(plan_tier in ('free','trip','event','plus')),
  alter column photo_limit set default 30,
  add column uploader_limit integer default 6 check(uploader_limit>0),
  add column byte_size_total bigint not null default 0 check(byte_size_total>=0),
  alter column expires_at set default now()+interval '2 years',
  add column grace_until timestamptz,
  add column is_archived boolean not null default false,
  add column upgraded_from_trip boolean not null default false;

-- Keep longer beta retention and existing paid events' unlimited uploader access.
update public.events e set plan_tier=case
  when exists(select from snapestry_private.creations c where c.event_id=e.id and kind='credit') then 'plus'
  when pass_count>0 then 'event' else 'free' end;
update public.events set
  photo_limit=greatest(photo_limit,case when plan_tier='free' then 30 else 500 end),
  uploader_limit=case when plan_tier='free' then 6 else null end,
  expires_at=case when plan_tier='free' then expires_at else greatest(expires_at,created_at+interval '10 years') end;
update public.events set grace_until=expires_at+interval '90 days';
alter table public.events alter column grace_until set not null,
  add constraint grace_after_expiry check(grace_until>=expires_at);
grant select(plan_tier,uploader_limit,byte_size_total,grace_until,is_archived,upgraded_from_trip)
  on public.events to authenticated;

create function snapestry_private.set_event_plan() returns trigger
language plpgsql set search_path='' as $$
declare years integer;
begin
  if tg_op='INSERT' or old.plan_tier is distinct from new.plan_tier then
    if new.plan_tier='free' then
      if tg_op='UPDATE' then raise exception 'Paid events cannot be downgraded'; end if;
    else
      years:=case when new.plan_tier='trip' then 5 else 10 end;
      new.photo_limit:=case when new.plan_tier='trip' then 150 else 500 end;
      new.uploader_limit:=case when new.plan_tier='trip' then 12 else null end;
      new.pass_count:=greatest(new.pass_count,1);
      if tg_op='INSERT' then
        new.expires_at:=new.created_at+make_interval(years=>years);
      else
        if old.plan_tier in ('event','plus') and new.plan_tier='trip' then
          raise exception 'Paid events cannot be downgraded';
        end if;
        new.photo_limit:=greatest(old.photo_limit,new.photo_limit);
        new.expires_at:=greatest(old.expires_at,now()+make_interval(years=>years));
        if old.plan_tier='trip' and new.plan_tier='event' then new.upgraded_from_trip:=true; end if;
      end if;
    end if;
  end if;
  if tg_op='INSERT' or new.expires_at is distinct from old.expires_at then
    new.grace_until:=new.expires_at+interval '90 days';
  end if;
  return new;
end;
$$;
create trigger event_plan before insert or update of plan_tier,expires_at on public.events
  for each row execute function snapestry_private.set_event_plan();

-- Prior uploads have no trustworthy length in Postgres. Leave them unknown
-- until the storage service measures them. r2_key already has a unique index.
alter table public.photos add column byte_size integer check(byte_size>0);
create function snapestry_private.adjust_bytes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' and (new.byte_size is null or new.byte_size>614400) then
    raise exception 'Missing or oversized display JPEG' using errcode='23514';
  end if;
  if tg_op='UPDATE' and new.event_id<>old.event_id then
    raise exception 'Cannot move a photo between events';
  end if;
  update public.events set byte_size_total=byte_size_total+coalesce(new.byte_size,0)-coalesce(old.byte_size,0)
    where id=coalesce(new.event_id,old.event_id);
  return null;
end;
$$;
create index photos_missing_bytes on public.photos(id) where byte_size is null;
create trigger photo_bytes after insert or update of byte_size,event_id or delete on public.photos
  for each row execute function snapestry_private.adjust_bytes();

-- Aliases retain the existing foreign keys and old clients' field names.
alter table public.event_snapshots
  add column parent_event_id uuid generated always as (source_event_id) stored,
  add column owner_user_id uuid generated always as (user_id) stored,
  add column expires_at timestamptz;
update public.event_snapshots s set expires_at=greatest(e.expires_at,
  case when u.subscription_tier='plus' then u.plus_period_end end),
  details=s.details||jsonb_build_object('planTier',e.plan_tier)
  from public.events e,public.users u where e.id=s.source_event_id and u.id=s.user_id;
-- Grandfather legacy copies whose parent had already been deleted.
update public.event_snapshots set expires_at='infinity' where expires_at is null;
alter table public.event_snapshots alter column expires_at set not null;
grant select(parent_event_id,owner_user_id,expires_at) on public.event_snapshots to authenticated;
alter policy owner_only on public.event_snapshots using(user_id=(select auth.uid()) and expires_at>now());
create function snapestry_private.extend_snapshots() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='users' then
    if new.subscription_tier='plus' and new.plus_period_end>now() then
      update public.event_snapshots set expires_at=new.plus_period_end
        where user_id=new.id and expires_at>now() and expires_at<new.plus_period_end;
    end if;
  else
    update public.event_snapshots set expires_at=new.expires_at
      where source_event_id=new.id and expires_at>now() and expires_at<new.expires_at;
    if new.plan_tier<>old.plan_tier then
      update public.event_snapshots set details=details||jsonb_build_object('planTier',new.plan_tier)
        where source_event_id=new.id and expires_at>now();
      perform snapestry_private.redistribute(new.id);
    end if;
  end if;
  return null;
end;
$$;
create trigger snapshot_subscription after update of subscription_tier,plus_period_end on public.users
  for each row execute function snapestry_private.extend_snapshots();
create trigger snapshot_retention after update of plan_tier,expires_at on public.events
  for each row execute function snapestry_private.extend_snapshots();
create or replace function snapestry_private.media_used(k text) returns boolean
language sql stable security definer set search_path='' as $$
  -- Keep live rows through the grace period. Phase 1 never purges them.
  select exists(select from public.photos where r2_key=k)
    or exists(select from public.event_snapshots where expires_at>now()
      and photo_refs @> jsonb_build_array(jsonb_build_object('full',k)));
$$;

create function snapestry_private.active_plus(account uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.users where id=account and subscription_tier='plus' and plus_period_end>now());
$$;
create function snapestry_private.active_free(account uuid) returns integer
language sql stable security definer set search_path='' as $$
  select count(*)::integer from public.events e left join snapestry_private.creations c on c.event_id=e.id
    left join public.event_members m on m.event_id=e.id and m.role='host'
    where coalesce(c.creator,m.user_id)=account and e.plan_tier='free' and not e.is_archived and e.expires_at>now();
$$;

-- Every new uploader takes a seat under the event lock. Viewers do not.
create function snapestry_private.seat_available(ev uuid, target_role text) returns boolean
language sql volatile set search_path='' as $$
  select case when target_role='viewer' then e.plan_tier<>'free' or
    (select count(*) from public.event_members where event_id=e.id and role='viewer')<2
    else e.uploader_limit is null or
    (select count(*) from public.event_members where event_id=e.id and role<>'viewer')<e.uploader_limit end
    from public.events e where e.id=ev;
$$;
create function snapestry_private.guard_seat() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.events where id=new.event_id for update;
  if new.role<>'viewer' and not snapestry_private.seat_available(new.event_id,new.role) then
    raise exception 'Uploader limit reached' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger guard_new_seat before insert on public.event_members
  for each row execute function snapestry_private.guard_seat();

-- Refresh allowances for existing events, preserving in-flight reservations.
do $$
declare ev uuid;
begin
  for ev in select id from public.events where cap_mode='person' loop
    perform snapestry_private.redistribute(ev);
  end loop;
end;
$$;

-- Only explicit sign-in requests from invitations spend this shared budget.
create table snapestry_private.event_otp_attempts (
  event_id uuid not null references public.events on delete cascade,
  sent_at timestamptz not null default clock_timestamp()
);
create index event_otp_time on snapestry_private.event_otp_attempts(event_id,sent_at);
revoke all on snapestry_private.event_otp_attempts from public,anon,authenticated;
grant select,insert,delete on snapestry_private.event_otp_attempts to service_role;
create function public.event_otp_slot(p_invite uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare ev uuid;
begin
  select id into ev from public.events where (viewer_invite=p_invite or upload_invite=p_invite)
    and expires_at>clock_timestamp() for update;
  if not found then return '{"error":"forbidden"}'; end if;
  delete from snapestry_private.event_otp_attempts where event_id=ev and sent_at<=clock_timestamp()-interval '15 minutes';
  if (select count(*) from snapestry_private.event_otp_attempts where event_id=ev)>=30
    then return '{"error":"event_otp_limit"}'; end if;
  insert into snapestry_private.event_otp_attempts(event_id) values(ev);
  return '{}';
end;
$$;
revoke all on function public.event_otp_slot(uuid) from public,anon,authenticated;
grant execute on function public.event_otp_slot(uuid) to service_role;
revoke all on function snapestry_private.active_plus(uuid),snapestry_private.active_free(uuid),
  snapestry_private.seat_available(uuid,text),snapestry_private.guard_seat(),snapestry_private.adjust_bytes(),
  snapestry_private.extend_snapshots(),snapestry_private.set_event_plan() from public,anon,authenticated;
grant execute on function snapestry_private.active_plus(uuid),snapestry_private.active_free(uuid),
  snapestry_private.seat_available(uuid,text) to service_role;

-- All admission paths share the same locked, nullable uploader limit.
create or replace function public.join_event_by_code(p_user uuid,p_address inet,p_code text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  code text:=regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g');
  e public.events;
  cutoff timestamptz;
begin
  if p_address is null or p_user is null or not exists(select from public.users where id=p_user)
    then return '{"error":"forbidden"}'; end if;
  perform pg_advisory_xact_lock(1601,hashtext(host(p_address)));
  perform pg_advisory_xact_lock(1602,hashtext(p_user::text));
  cutoff:=clock_timestamp()-interval '15 minutes';
  delete from snapestry_private.join_failures where failed_at<=cutoff;
  if (select count(*) from snapestry_private.join_failures where address=p_address and failed_at>cutoff)>=5
    or (select count(*) from snapestry_private.join_failures where account=p_user and failed_at>cutoff)>=5
    then return '{"error":"rate_limited"}'; end if;
  select * into e from public.events where code ~ '^[0-9]{8}$' and join_code=code
    and expires_at>clock_timestamp() for update;
  if not found then
    insert into snapestry_private.join_failures(address,account) values(p_address,p_user);
    return '{"error":"bad_code"}';
  end if;
  if exists(select from public.event_members where event_id=e.id and user_id=p_user)
    then return jsonb_build_object('eventId',e.id); end if;
  if e.is_archived then return '{"error":"closed"}'; end if;
  if not snapestry_private.seat_available(e.id,'contributor') then
    insert into snapestry_private.join_failures(address,account) values(p_address,p_user);
    return '{"error":"seats_full"}';
  end if;
  insert into public.event_members(event_id,user_id,role) values(e.id,p_user,'contributor');
  perform snapestry_private.redistribute(e.id);
  return jsonb_build_object('eventId',e.id);
end;
$$;

create or replace function public.photo_guest(p_invite uuid,p_pin text,p_address inet,
  p_token_hash text,p_name text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events; g public.guest_sessions; cutoff timestamptz; available int;
begin
  if p_address is null or p_invite is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or (p_pin is not null and p_pin !~ '^[0-9]{4}$')
    or (p_name is not null and length(btrim(p_name)) not between 1 and 80)
    then return '{"error":"invalid"}'; end if;
  perform pg_advisory_xact_lock(1301,hashtext(host(p_address)));
  cutoff:=clock_timestamp()-interval '15 minutes';
  delete from snapestry_private.pin_failures where failed_at<=cutoff;
  if (select count(*) from snapestry_private.pin_failures where address=p_address and failed_at>cutoff)>=5
    then return '{"error":"rate_limited"}'; end if;
  select * into e from public.events where upload_invite=p_invite for update;
  if not found or e.expires_at<=clock_timestamp() or (p_pin is not null and
      (e.pin_hash not like '$2%' or extensions.crypt(p_pin,e.pin_hash) is distinct from e.pin_hash)) then
    insert into snapestry_private.pin_failures(address) values(p_address);
    return '{"error":"forbidden"}';
  end if;
  if e.invite_paused then return '{"error":"paused"}'; end if;
  if e.is_archived or e.is_closed then return '{"error":"closed"}'; end if;
  select * into g from public.guest_sessions where token_hash=p_token_hash;
  if found then
    if g.event_id<>e.id or g.admitted_by is distinct from p_invite or g.revoked_at is not null
      or not exists(select from public.event_members where guest_session_id=g.id)
      then return '{"error":"forbidden"}'; end if;
    return jsonb_build_object('eventId',e.id);
  end if;
  if not snapestry_private.seat_available(e.id,'contributor')
    then return '{"error":"full"}'; end if;
  -- A preview never consumes a seat or leaks other members' details.
  if p_name is null then
    available:=greatest(0,e.photo_limit-(select count(*) from public.photos where event_id=e.id)
      -(select count(*) from snapestry_private.photo_leases where event_id=e.id and expires_at>clock_timestamp()));
    return jsonb_build_object('guest',jsonb_build_object('id',e.id,'title',e.title,
      'photoLimit',e.photo_limit,'passes',e.pass_count,'mode',e.cap_mode,'total',e.photo_limit-available,
      'photos','[]'::jsonb,'members',jsonb_build_array(jsonb_build_object('name','Guest','id','guest',
      'role','contributor','guest',true,'left',case when e.cap_mode='person'
        then available/(1+(select count(*) from public.event_members where event_id=e.id and role<>'viewer'))
        else available end))));
  end if;
  insert into public.guest_sessions(event_id,display_name,token_hash,admitted_by)
    values(e.id,btrim(p_name),p_token_hash,p_invite) returning * into g;
  insert into public.event_members(event_id,guest_session_id,role) values(e.id,g.id,'contributor');
  if e.cap_mode='person' then perform snapestry_private.redistribute(e.id); end if;
  return jsonb_build_object('eventId',e.id);
end;
$$;

create or replace function snapestry_private.photo_slot(p_action text, p_event uuid, p_photo uuid,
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
  if e.is_archived then return '{"error":"closed"}'; end if;
  -- A full roster can still upload. Reject an inconsistent, over-cap roster.
  if e.uploader_limit is not null and (select count(*) from public.event_members where event_id=e.id
    and role<>'viewer')>e.uploader_limit then return '{"error":"seats_full"}'; end if;
  if e.is_closed then return '{"error":"closed"}'; end if;

  if p_action='reserve' then
    if p_bytes>614400 then return '{"error":"photo_too_large"}'; end if;
    if p_bytes is null or p_bytes<1 or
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
    -- Only the service supplies the measured, post-sanitization length.
    if p_bytes is null then return '{"error":"invalid"}'; end if;
    if p_bytes>614400 or l.image_bytes>614400 then return '{"error":"photo_too_large"}'; end if;
    if p_bytes<1 or p_bytes>l.image_bytes then return '{"error":"invalid"}'; end if;
    if p_ratio is null or p_ratio not between 0.0004 and 2048 then
      return '{"error":"invalid"}';
    end if;
    if (select count(*) from public.photos where event_id=e.id) >= e.photo_limit
       or (e.cap_mode='person' and m.remaining_slots=0) then
      return '{"error":"full"}';
    end if;
    insert into public.photos(id,event_id,uploaded_by,guest_session_id,r2_key,thumb_r2_key,aspect_ratio,byte_size)
      values(p_photo,e.id,m.user_id,m.guest_session_id,
        'photos/' || prefix || 'full.jpg','photos/' || prefix || 'thumb.jpg',p_ratio,p_bytes);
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

create or replace function public.photo_slot(p_action text,p_event uuid,p_photo uuid,p_user uuid,p_token_hash text,
  p_bytes integer default null,p_thumb_bytes integer default null,p_attempt uuid default null,p_ratio numeric default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ref jsonb;
begin
  if p_action='bulk' then
    if p_user is null or p_token_hash is not null then return '{"error":"forbidden"}'; end if;
    if not snapestry_private.active_plus(p_user) and not exists(
      select from public.events e join public.event_members m on m.event_id=e.id
      where m.user_id=p_user and e.id=p_event and e.plan_tier in ('event','plus')
      union all select from public.event_snapshots s where s.id=p_event and s.user_id=p_user
        and s.details->>'planTier' in ('event','plus')
    ) then return '{"error":"plan_required"}'; end if;
    p_action:='get';
  end if;
  if p_action='get' and p_user is not null and p_token_hash is null then
    select r into ref from public.event_snapshots s cross join lateral jsonb_array_elements(s.photo_refs) r
      where s.user_id=p_user and s.id=p_event and s.expires_at>clock_timestamp() and r->>'id'=p_photo::text;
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

-- Shared events and private edits. Template choice and editing are free.
create or replace function snapestry_private.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text := p_request->>'type';
  target text := p_request->>'id';
  val text := p_request->>'value';
  d jsonb := p_request->'details';
  label text := btrim(p_request->>'text');
  ev uuid := (p_request->>'event')::uuid;
  e public.events;
  m public.event_members;
  other public.event_members;
  g public.guest_sessions;
  u public.users;
  chosen text;
  old_book jsonb;
  next_book jsonb;
  cutoff timestamptz;
begin
  if op='guestStatus' then
    select * into g from public.guest_sessions where token_hash=p_guest_hash and event_id=ev
      and revoked_at is null and claimed_by_user_id is null;
    if not found then return '{"error":"forbidden"}'; end if;
    select * into e from public.events where id=ev and expires_at>now();
    select * into m from public.event_members where event_id=ev and guest_session_id=g.id;
    if e.id is null or m.id is null then return '{"error":"forbidden"}'; end if;
    return jsonb_build_object('guest',jsonb_build_object(
      'id',ev,'title',e.title,'passes',e.pass_count,'photoLimit',e.photo_limit,'closed',e.is_closed or e.is_archived,'mode',e.cap_mode,
      'total',(select count(*) from public.photos where event_id=ev),
      'uploaded',(select count(*) from public.photos where event_id=ev and guest_session_id=g.id),
      'members',jsonb_build_array(jsonb_build_object('id',m.id,'name',g.display_name,
        'role','contributor','guest',true,'left',m.remaining_slots)),'photos','[]'::jsonb));
  end if;
  if p_user is null or op is null then return '{"error":"forbidden"}'; end if;
  if op='register' then
    if label is null or length(label) not between 1 and 80 or val is distinct from 'accepted'
      then return '{"error":"invalid"}'; end if;
    insert into public.users(id,display_name,terms_accepted_at) values(p_user,label,now()) on conflict(id) do nothing;
    return '{}';
  end if;

  select * into u from public.users where id=p_user for update;
  if not found then return '{"error":"forbidden"}'; end if;
  if op='profile' then
    if label is null or length(label) not between 1 and 80 or
      (coalesce(val,'')<>'' and val not like 'data:image/jpeg;base64,%') then return '{"error":"invalid"}'; end if;
    update public.users set display_name=label,avatar_url=val where id=p_user;
    return '{}';
  elsif op in ('dark','wifi','plainPins') then
    update public.users set dark=case when op='dark' then not dark else dark end,
      wifi=case when op='wifi' then not wifi else wifi end,
      plain_pins=case when op='plainPins' then not plain_pins else plain_pins end
      where id=p_user;
    return '{}';
  elsif op='create' then
    -- The public wrapper holds the creator lock and checks the selected slot.
    if val is null or val not in ('free','past','credit') then return '{"error":"invalid"}'; end if;
    insert into public.events(title,event_date,end_date,country_code,country_label,location_city,venue,
        street_address,postcode,latitude,longitude,category,cap_mode,pin_hash,plan_tier)
      values(d->>'title',(d->>'date')::date,nullif(d->>'end','')::date,p_request->>'countryCode',
        d->>'country',d->>'city',d->>'venue',d->>'address',d->>'postcode',(d->>'lat')::float,
        (d->>'lng')::float,d->>'tag',d->>'mode',extensions.crypt(p_request->>'pin',extensions.gen_salt('bf',10)),
        case when val='credit' then 'plus' else 'free' end) returning * into e;
    insert into public.event_members(event_id,user_id,role,remaining_slots) values(e.id,p_user,'host',e.photo_limit);
    insert into snapestry_private.creations(event_id,creator,kind) values(e.id,p_user,val);
    return jsonb_build_object('eventId',e.id,'pinVersion',e.pin_version);
  end if;

  if op='join' then
    if p_address is null or val is null or val !~ '^[0-9]{4}$' then return '{"error":"invalid"}'; end if;
    -- Same rolling window and lock as the Task 1.3 guest exchange.
    perform pg_advisory_xact_lock(1301,hashtext(host(p_address)));
    cutoff := clock_timestamp()-interval '15 minutes';
    delete from snapestry_private.pin_failures where failed_at<=cutoff;
    if (select count(*) from snapestry_private.pin_failures where address=p_address and failed_at>cutoff)>=5
      then return '{"error":"rate_limited"}'; end if;
    select * into e from public.events where upload_invite=target::uuid or viewer_invite=target::uuid for update;
    if not found or e.expires_at<=clock_timestamp() or e.pin_hash not like '$2%'
      or extensions.crypt(val,e.pin_hash) is distinct from e.pin_hash then
      insert into snapestry_private.pin_failures(address) values(p_address);
      return '{"error":"forbidden"}';
    end if;
    if exists(select from public.event_members where event_id=e.id and user_id=p_user)
      then return jsonb_build_object('eventId',e.id); end if;
    chosen := case when e.viewer_invite=target::uuid then 'viewer' else 'contributor' end;
    if e.is_archived or (chosen='contributor' and e.invite_paused) then return '{"error":"closed"}'; end if;
    if not snapestry_private.seat_available(e.id,chosen)
      then return '{"error":"full"}'; end if;
    insert into public.event_members(event_id,user_id,role) values(e.id,p_user,chosen);
    if chosen='contributor' then perform snapestry_private.redistribute(e.id); end if;
    return jsonb_build_object('eventId',e.id);
  end if;

  select * into e from public.events where id=ev and expires_at>now() for update;
  if not found then return '{"error":"forbidden"}'; end if;
  select * into m from public.event_members where event_id=ev and user_id=p_user for update;
  if m.id is null then return '{"error":"forbidden"}'; end if;

  if op in ('book','postDraft','pinPhoto') then
    select book into old_book from snapestry_private.books where user_id=p_user and event_id=ev;
    old_book := coalesce(old_book,'{}'::jsonb);
    if op='book' then
      next_book := (p_request->'book')-'postDraft'-'pinPhoto';
      if old_book ? 'postDraft' then next_book := next_book || jsonb_build_object('postDraft',old_book->'postDraft'); end if;
      if old_book ? 'pinPhoto' then next_book := next_book || jsonb_build_object('pinPhoto',old_book->'pinPhoto'); end if;
    elsif op='postDraft' then
      next_book := old_book || jsonb_build_object('postDraft',p_request->'postDraft');
    else
      next_book := old_book || jsonb_build_object('pinPhoto',target);
    end if;
    insert into snapestry_private.books(user_id,event_id,book) values(p_user,ev,next_book)
      on conflict(user_id,event_id) do update set book=excluded.book;
    if op<>'postDraft' then
      delete from public.user_photo_preferences where user_id=p_user and event_id=ev;
      insert into public.user_photo_preferences(user_id,event_id,photo_id,is_favourite,is_excluded,is_pin_photo)
        select p_user,ev,p.id,coalesce(next_book->>'fav'=p.id::text,false),
          coalesce((next_book->'excluded') ? p.id::text,false),coalesce(next_book->>'pinPhoto'=p.id::text,false)
        from public.photos p where p.event_id=ev and (next_book->>'fav'=p.id::text
          or next_book->>'pinPhoto'=p.id::text or (next_book->'excluded') ? p.id::text);
    end if;
    if coalesce((next_book->>'interest')::boolean,false) then
      insert into public.print_waitlist(user_id) values(p_user) on conflict do nothing;
    end if;
  elsif op='leave' then
    delete from public.event_members where id=m.id;
    if m.role<>'viewer' then perform snapestry_private.redistribute(ev); end if;
    if m.role='host' then
      update public.events set viewer_invite=gen_random_uuid(),upload_invite=gen_random_uuid() where id=ev;
    end if;
  elsif m.role<>'host' then return '{"error":"forbidden"}';
  elsif op='close' then
    update public.events set is_closed=not is_closed,ever_closed=true where id=ev;
  elsif op='rotate' and target='pin' then
    update public.events set pin_hash=extensions.crypt(p_request->>'pin',extensions.gen_salt('bf',10)),
      pin_version=gen_random_uuid() where id=ev returning * into e;
    return jsonb_build_object('eventId',e.id,'pinVersion',e.pin_version);
  elsif op='rotate' and target in ('0','1') then
    if target='0' then update public.events set upload_invite=gen_random_uuid() where id=ev;
    else update public.events set viewer_invite=gen_random_uuid() where id=ev; end if;
  elsif op='edit' then
    update public.events set title=d->>'title',event_date=(d->>'date')::date,
      end_date=nullif(d->>'end','')::date,country_code=p_request->>'countryCode',country_label=d->>'country',
      location_city=d->>'city',venue=d->>'venue',street_address=d->>'address',postcode=d->>'postcode',
      latitude=(d->>'lat')::float,longitude=(d->>'lng')::float,category=d->>'tag',cap_mode=d->>'mode' where id=ev;
    if e.cap_mode<>d->>'mode' then perform snapestry_private.redistribute(ev); end if;
  elsif op in ('remove','role') then
    select * into other from public.event_members where event_id=ev and id<>m.id
      and coalesce(user_id,id)=target::uuid for update;
    if not found then return '{"error":"forbidden"}'; end if;
    if op='remove' then
      update public.guest_sessions set revoked_at=now() where id=other.guest_session_id;
      delete from public.event_members where id=other.id;
    else
      if other.guest_session_id is not null then return '{"error":"forbidden"}'; end if;
      chosen := case when other.role='viewer' then 'contributor' else 'viewer' end;
      if not snapestry_private.seat_available(ev,chosen)
        then return '{"error":"full"}'; end if;
      delete from snapestry_private.photo_leases where member_id=other.id;
      update public.event_members set role=chosen,remaining_slots=0 where id=other.id;
    end if;
    if op='role' or other.role<>'viewer' then perform snapestry_private.redistribute(ev); end if;
  else return '{"error":"invalid"}';
  end if;
  return '{}';
end;
$$;

create or replace function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_request->>'type';
  ev uuid:=(p_request->>'event')::uuid;
  e public.events;
  refs jsonb;
  result jsonb;
  frozen uuid;
  month_key text:=to_char(now() at time zone 'UTC','YYYY-MM');
  account public.users;
begin
  if op in ('create','monthlyUpgrade') then
    select * into account from public.users where id=p_user for update;
    if not found then return '{"error":"forbidden"}'; end if;
    if account.monthly_upgrade_month is distinct from month_key then
      update public.users set monthly_upgrade_month=month_key,monthly_upgrades_used=0
        where id=p_user returning * into account;
    end if;
    if op='monthlyUpgrade' then
      select * into e from public.events where id=ev and not is_archived and expires_at>now() for update;
      if not found or e.plan_tier<>'free' or not exists(select from public.event_members
        where event_id=ev and user_id=p_user and role='host') then return '{"error":"forbidden"}'; end if;
    end if;
    if op='monthlyUpgrade' or p_request->>'value'='credit' then
      if not snapestry_private.active_plus(p_user) then return '{"error":"limit"}'; end if;
      if account.monthly_upgrade_month=month_key and account.monthly_upgrades_used>=1
        then return '{"error":"upgrade_used"}'; end if;
      update public.users set monthly_upgrade_month=month_key,monthly_upgrades_used=1 where id=p_user;
      if op='monthlyUpgrade' then
        update public.events set plan_tier='plus' where id=ev;
        return jsonb_build_object('eventId',ev);
      end if;
    elsif not coalesce(p_pre_beta,false) and snapestry_private.active_free(p_user)>=2 then
      return '{"error":"limit"}';
    end if;
  end if;
  if op in ('edit','close','role','rotate','remove','rotateCode','pauseInvite','resumeInvite','deletePhoto')
    and exists(select from public.events where id=ev and is_archived) then return '{"error":"closed"}'; end if;
  if op in ('snapshot','rotateCode','pauseInvite','resumeInvite') then
    select * into e from public.events where id=ev and expires_at>clock_timestamp() for update;
    if not found or not exists(select from public.event_members where event_id=ev and user_id=p_user
      and (op='snapshot' or role='host')) then return '{"error":"forbidden"}'; end if;
    if op='snapshot' then
      if not (coalesce(p_pre_beta,false) or e.plan_tier in ('event','plus') or snapestry_private.active_plus(p_user))
        then return '{"error":"plan_required"}'; end if;
      select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'full',p.r2_key,'thumb',p.thumb_r2_key,
        'createdAt',p.created_at,'aspectRatio',p.aspect_ratio) order by p.created_at,p.id),'[]'::jsonb)
        into refs from public.photos p where p.event_id=ev
        and not exists(select from public.reports where reporter_id=p_user and photo_id=p.id)
        and not exists(select from public.blocked_users where blocker_id=p_user and blocked_id=p.uploaded_by);
      insert into public.event_snapshots(user_id,source_event_id,title,event_date,location_lat,location_lng,
        location_label,photo_refs,expires_at,details)
      values(p_user,ev,e.title,e.event_date::timestamp at time zone 'UTC',e.latitude,e.longitude,
        concat_ws(', ',e.venue,e.location_city,e.country_label),refs,
        greatest(e.expires_at,(select plus_period_end from public.users
          where id=p_user and subscription_tier='plus')),
        jsonb_build_object('planTier',e.plan_tier,'city',e.location_city,'country',coalesce(e.country_label,e.country_code),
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
      where user_id=p_user and id=ev and expires_at>now();
    if found then return '{}'; end if;
  end if;
  result:=snapestry_private.previous_action(p_user,p_request,p_guest_hash,p_address,false,p_code_hash);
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

create or replace function public.snapestry_view() returns jsonb
language sql stable security definer set search_path='' as $$
  with state as (select snapestry_private.snapestry_view() as doc)
  select jsonb_set(jsonb_set(doc,'{user}',((doc->'user') - 'proCreditPeriod' - 'monthlyProCreditsUsed') ||
    jsonb_build_object('subscriptionTier',u.subscription_tier,'plusPeriodEnd',u.plus_period_end,
      'subscriptionExpiresAt',u.plus_period_end,'activeFreeEvents',snapestry_private.active_free(u.id),
      'monthlyUpgradeMonth',to_char(now() at time zone 'UTC','YYYY-MM'),
      'monthlyUpgradesUsed',case when u.monthly_upgrade_month=to_char(now() at time zone 'UTC','YYYY-MM')
        then u.monthly_upgrades_used else 0 end)), '{events}',coalesce((
    select jsonb_agg(item || jsonb_build_object('joinCode',e.join_code,'invitePaused',e.invite_paused,
      'planTier',e.plan_tier,'uploaderLimit',e.uploader_limit,'byteSizeTotal',e.byte_size_total,
      'isArchived',e.is_archived,'graceUntil',e.grace_until,'upgradedFromTrip',e.upgraded_from_trip,
      'closed',e.is_archived or e.is_closed,'editable',true) order by ord)
    from jsonb_array_elements(doc->'events') with ordinality as live(item,ord)
    join public.events e on e.id=(item->>'id')::uuid
  ),'[]'::jsonb) || coalesce((
    select jsonb_agg(s.details || jsonb_build_object('id',s.id,'title',s.title,'snapshotAt',s.created_at,
      'date',to_char(s.event_date at time zone 'UTC','YYYY-MM-DD'),'lat',s.location_lat,'lng',s.location_lng,
      'closed',true,'editable',true,'expires',to_char(s.expires_at at time zone 'UTC','YYYY-MM-DD'),'links','[]'::jsonb,'book',s.book,
      'members',jsonb_build_array(jsonb_build_object('id',s.user_id,'name','You','role','viewer','left',0)),
      'total',jsonb_array_length(s.photo_refs),'photos',array(
        select jsonb_build_object('id',r->>'id','owner','') from jsonb_array_elements(s.photo_refs) r))
      order by s.created_at desc) from public.event_snapshots s where s.user_id=u.id and s.expires_at>now()
  ),'[]'::jsonb)) from state join public.users u on u.id=auth.uid();
$$;

-- Manual, bounded backfill for pre-migration photos. Only the storage service
-- sees keys. A retry cannot overwrite a measured size or charge it twice.
create function public.photo_sizes(p_after uuid,p_measured jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_array_length(p_measured)>20 then return '{"error":"invalid"}'; end if;
  update public.photos p set byte_size=m.bytes
    from jsonb_to_recordset(p_measured) as m(id uuid,bytes integer)
    where p.id=m.id and p.byte_size is null and m.bytes>0;
  return jsonb_build_object('items',coalesce((
    select jsonb_agg(batch order by batch.id) from (
      select id,r2_key from public.photos where byte_size is null
        and (p_after is null or id>p_after) order by id limit 20
    ) batch
  ),'[]'::jsonb));
end;
$$;
revoke all on function public.photo_sizes(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.photo_sizes(uuid,jsonb) to service_role;
