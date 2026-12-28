-- One namespace for both kinds of eight-digit code. Keep existing upload codes.
alter table public.events add column viewer_code text;
create unique index viewer_code_unique on public.events(viewer_code);

create or replace function snapestry_private.new_event_code() returns text
language plpgsql volatile security definer set search_path='' as $$
declare candidate text; bytes bytea;
begin
  loop
    bytes:=extensions.gen_random_bytes(4);
    candidate:=lpad(((get_byte(bytes,0)::bigint*16777216 + get_byte(bytes,1)*65536
      + get_byte(bytes,2)*256 + get_byte(bytes,3)) % 100000000)::text,8,'0');
    perform pg_advisory_xact_lock(1600,candidate::integer);
    if not exists(select from public.events where join_code=candidate or viewer_code=candidate) then return candidate; end if;
  end loop;
end;
$$;

-- The allocator locks each candidate across transactions. Check the other
-- column for explicit assignments too, including a pair on a single new row.
create function snapestry_private.guard_invite_codes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  while new.viewer_code=new.join_code loop
    new.viewer_code:=snapestry_private.new_event_code();
  end loop;
  perform pg_advisory_xact_lock(1600,new.join_code::integer);
  perform pg_advisory_xact_lock(1600,new.viewer_code::integer);
  if exists(select from public.events where viewer_code=new.join_code or join_code=new.viewer_code)
    then raise exception 'Invite code already in use' using errcode='23505'; end if;
  return new;
end;
$$;
revoke all on function snapestry_private.guard_invite_codes() from public,anon,authenticated;
create trigger guard_invite_codes before insert or update of join_code,viewer_code on public.events
  for each row execute function snapestry_private.guard_invite_codes();

alter table public.events alter column viewer_code set default snapestry_private.new_event_code();
update public.events set viewer_code=default;
alter table public.events alter column viewer_code set not null,
  add constraint numeric_viewer_code check(viewer_code ~ '^[0-9]{8}$' and viewer_code<>join_code);

-- Use the same account/IP throttle and event lock for either role.
create or replace function public.join_event_by_code(p_user uuid,p_address inet,p_code text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  code text:=regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g');
  e public.events;
  chosen text;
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
  select * into e from public.events where code ~ '^[0-9]{8}$' and (join_code=code or viewer_code=code)
    and expires_at>clock_timestamp() for update;
  if not found then
    insert into snapestry_private.join_failures(address,account) values(p_address,p_user);
    return '{"error":"bad_code"}';
  end if;
  if exists(select from public.event_members where event_id=e.id and user_id=p_user)
    then return jsonb_build_object('eventId',e.id); end if;
  if e.is_archived then return '{"error":"closed"}'; end if;
  chosen:=case when e.viewer_code=code then 'viewer' else 'contributor' end;
  if not snapestry_private.seat_available(e.id,chosen) then
    insert into snapestry_private.join_failures(address,account) values(p_address,p_user);
    return jsonb_build_object('error',case when chosen='viewer' then 'viewers_full' else 'seats_full' end);
  end if;
  insert into public.event_members(event_id,user_id,role) values(e.id,p_user,chosen);
  if chosen='contributor' then perform snapestry_private.redistribute(e.id); end if;
  return jsonb_build_object('eventId',e.id);
end;
$$;

-- Viewer rotation is independent of upload codes, links and legacy link PINs.
create or replace function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  result jsonb;
  draft uuid;
  previous uuid;
begin
  if p_request->>'type'='rotateViewerCode' then
    update public.events e set viewer_code=default
    where e.id=(p_request->>'event')::uuid and e.expires_at>now() and not e.is_archived
      and exists(select from public.event_members m
        where m.event_id=e.id and m.user_id=p_user and m.role='host');
    if not found then return '{"error":"forbidden"}'; end if;
    return '{}';
  end if;
  if p_request->>'type'='create' and p_request->>'introId' is not null then
    draft := (p_request->>'introId')::uuid;
    perform 1 from public.users where id=p_user for update;
    select e.id into previous from public.events e join public.event_members m on m.event_id=e.id
      where e.intro_id=draft and m.user_id=p_user and m.role='host' and e.expires_at>now();
    if found then return jsonb_build_object('eventId',previous); end if;
  end if;
  result := snapestry_private.action_before_intro(p_user,p_request,p_guest_hash,p_address,p_pre_beta,p_code_hash);
  if draft is not null and result ? 'eventId' then
    update public.events set intro_id=draft where id=(result->>'eventId')::uuid;
  end if;
  if p_request->>'type'='guestStatus' then
    return snapestry_private.with_host_name(result);
  end if;
  return result;
end;
$$;

-- A viewer must never receive the upload code in the account payload.
create or replace function public.snapestry_view() returns jsonb
language sql stable security definer set search_path='' as $$
  with state as (select snapestry_private.snapestry_view() as doc)
  select jsonb_set(jsonb_set(doc,'{user}',((doc->'user') - 'proCreditPeriod' - 'monthlyProCreditsUsed') ||
    jsonb_build_object('subscriptionTier',u.subscription_tier,'plusPeriodEnd',u.plus_period_end,
      'subscriptionExpiresAt',u.plus_period_end,'activeFreeEvents',snapestry_private.active_free(u.id),
      'monthlyUpgradeMonth',to_char(now() at time zone 'UTC','YYYY-MM'),
      'monthlyUpgradesUsed',case when u.monthly_upgrade_month=to_char(now() at time zone 'UTC','YYYY-MM')
        then u.monthly_upgrades_used else 0 end)), '{events}',coalesce((
    select jsonb_agg(item || jsonb_build_object(
      'joinCode',case when me.role<>'viewer' then e.join_code end,
      'viewerCode',case when me.role='host' then e.viewer_code end,
      'invitePaused',e.invite_paused,
      'planTier',e.plan_tier,'uploaderLimit',e.uploader_limit,'byteSizeTotal',e.byte_size_total,
      'isArchived',e.is_archived,'graceUntil',e.grace_until,'upgradedFromTrip',e.upgraded_from_trip,
      'closed',e.is_archived or e.is_closed,'editable',true) order by ord)
    from jsonb_array_elements(doc->'events') with ordinality as live(item,ord)
    join public.events e on e.id=(item->>'id')::uuid
    join public.event_members me on me.event_id=e.id and me.user_id=auth.uid()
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
