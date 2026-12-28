-- Guest recovery and deletion. The Edge Function authenticates before these service-only calls.
alter table public.guest_sessions
  add column claim_code_hash text,
  add column claimed_at timestamptz;
update public.guest_sessions set claimed_at=revoked_at where claimed_by_user_id is not null;
create unique index guest_code_unique on public.guest_sessions(claim_code_hash)
  where claim_code_hash is not null;

create table snapestry_private.claim_failures (
  address inet not null,
  failed_at timestamptz not null default clock_timestamp()
);
create index claim_failures_ip on snapestry_private.claim_failures(address,failed_at);
create index claim_failures_time on snapestry_private.claim_failures(failed_at);
revoke all on snapestry_private.claim_failures from public,anon,authenticated;
grant select,insert,delete on snapestry_private.claim_failures to service_role;

-- Retain a deletion receipt so a lost response can be retried without restoring a photo.
create table snapestry_private.deleted_photos (
  photo_id uuid primary key,
  event_id uuid not null references public.events on delete cascade,
  member_id uuid not null,
  r2_key text not null,
  thumb_r2_key text not null
);
revoke all on snapestry_private.deleted_photos from public,anon,authenticated;
grant select,insert,delete on snapestry_private.deleted_photos to service_role;

-- photo_slot already locks and counts live reservations for both guests and accounts.
-- Also protect writes outside that RPC and prevent stale retries of deleted uploads.
create function snapestry_private.guard_photo_insert() returns trigger
language plpgsql security definer set search_path='' as $$
declare maximum integer;
begin
  select photo_limit into maximum from public.events where id=new.event_id for update;
  if (select count(*) from public.photos where event_id=new.event_id)>=maximum
    or exists(select from snapestry_private.deleted_photos where photo_id=new.id) then
    raise exception 'Photo cannot be inserted' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function snapestry_private.guard_photo_insert() from public,anon,authenticated;
create trigger photo_insert_guard before insert on public.photos
  for each row execute function snapestry_private.guard_photo_insert();

-- Keep existing operations behind a service-only wrapper. The pre-beta flag
-- comes from the function environment and never changes billing or credit counts.
alter function public.snapestry_action(uuid,jsonb,text,inet) set schema snapestry_private;
create function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false, p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text := p_request->>'type';
  ev uuid := (p_request->>'event')::uuid;
  result jsonb;
  g public.guest_sessions;
  existing public.event_members;
  seat public.event_members;
  ph public.photos;
  receipt snapestry_private.deleted_photos;
  cutoff timestamptz;
  assigned uuid;
  restore integer;
begin
  if op='guestStatus' then
    result := snapestry_private.snapestry_action(null,p_request,p_guest_hash,null);
    if result ? 'error' then return result; end if;
    select * into g from public.guest_sessions where token_hash=p_guest_hash and event_id=ev
      and revoked_at is null and claimed_at is null for update;
    if not found then return '{"error":"forbidden"}'; end if;
    result := jsonb_set(result,'{guest,ownPhotos}',coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'createdAt',created_at) order by created_at,id)
        from public.photos where event_id=ev and guest_session_id=g.id
    ),'[]'::jsonb));
    if p_code_hash is not null and g.claim_code_hash is null
       and jsonb_array_length(result#>'{guest,ownPhotos}')>0 then
      update public.guest_sessions set claim_code_hash=p_code_hash where id=g.id;
      result := result || '{"issued":true}'::jsonb;
    end if;
    return result;
  end if;

  if op='claim' then
    if p_user is null or p_address is null or num_nonnulls(p_guest_hash,p_code_hash)<>1
      then return '{"error":"forbidden"}'; end if;
    perform pg_advisory_xact_lock(1501,hashtext(host(p_address)));
    cutoff:=clock_timestamp()-interval '15 minutes';
    delete from snapestry_private.claim_failures where failed_at<=cutoff;
    if (select count(*) from snapestry_private.claim_failures where address=p_address and failed_at>cutoff)>=5
      then return '{"error":"rate_limited"}'; end if;
    perform 1 from public.users where id=p_user for update;
    if not found then return '{"error":"forbidden"}'; end if;
    -- Resolve the event from the proof. Lock in the same order as photo_slot.
    select * into g from public.guest_sessions where
      ((token_hash=p_guest_hash and (ev is null or event_id=ev)) or claim_code_hash=p_code_hash)
      and claimed_at is null and revoked_at is null and claimed_by_user_id is null;
    ev:=g.event_id;
    perform 1 from public.events where id=ev and expires_at>clock_timestamp() for update;
    if found then
      select * into seat from public.event_members where guest_session_id=g.id and event_id=ev for update;
      if found then
        select * into g from public.guest_sessions where id=seat.guest_session_id and claimed_at is null
          and claimed_by_user_id is null and revoked_at is null
          and (token_hash=p_guest_hash or claim_code_hash=p_code_hash) for update;
        assigned:=g.id;
      end if;
    end if;
    if assigned is null then
      insert into snapestry_private.claim_failures(address) values(p_address);
      return '{"error":"forbidden"}';
    end if;
    if exists(select from snapestry_private.photo_leases where member_id=seat.id and expires_at>clock_timestamp())
      then return '{"error":"pending"}'; end if;
    select * into existing from public.event_members where event_id=ev and user_id=p_user for update;
    update public.photos set uploaded_by=p_user,guest_session_id=null
      where event_id=ev and guest_session_id=assigned;
    if existing.id is null then
      update public.event_members set user_id=p_user,guest_session_id=null where id=seat.id;
    else
      -- Keep one allowance, never add two contributors' quotas together.
      restore:=least(existing.remaining_slots,seat.remaining_slots);
      update public.event_members set remaining_slots=greatest(remaining_slots,seat.remaining_slots),
        role=case when role='viewer' then 'contributor' else role end,
        joined_at=least(joined_at,seat.joined_at) where id=existing.id;
      delete from public.event_members where id=seat.id;
      if restore>0 then
        with recipients as (select id,row_number() over(order by joined_at,id) pos,count(*) over() n
          from public.event_members where event_id=ev and id<>existing.id and role<>'viewer')
        update public.event_members m set remaining_slots=m.remaining_slots+restore/r.n+(r.pos<=restore%r.n)::int
          from recipients r where m.id=r.id;
      end if;
    end if;
    update public.guest_sessions set claimed_at=now(),claimed_by_user_id=p_user,revoked_at=now(),
      claim_code_hash=null where id=assigned;
    return jsonb_build_object('eventId',ev);
  end if;

  if op='deletePhoto' then
    if num_nonnulls(p_user,p_guest_hash)<>1 then return '{"error":"forbidden"}'; end if;
    perform 1 from public.events where id=ev and expires_at>now() for update;
    if not found then return '{"error":"forbidden"}'; end if;
    select m.* into seat from public.event_members m left join public.guest_sessions gs on gs.id=m.guest_session_id
      where m.event_id=ev and (m.user_id=p_user or (gs.token_hash=p_guest_hash and gs.revoked_at is null
        and gs.claimed_at is null)) for update of m;
    if not found then return '{"error":"forbidden"}'; end if;
    select * into receipt from snapestry_private.deleted_photos where event_id=ev and photo_id=(p_request->>'id')::uuid;
    if found then
      if receipt.member_id<>seat.id and seat.role<>'host' then return '{"error":"forbidden"}'; end if;
    else
      delete from public.photos where event_id=ev and id=(p_request->>'id')::uuid and
        (seat.role='host' or uploaded_by=p_user or guest_session_id=seat.guest_session_id)
        returning * into ph;
      if not found then return '{"error":"forbidden"}'; end if;
      insert into snapestry_private.deleted_photos values(ph.id,ev,seat.id,ph.r2_key,ph.thumb_r2_key)
        returning * into receipt;
      -- Return just one place without resetting everybody else's allowance.
      update public.event_members set remaining_slots=remaining_slots+1 where id=(
        select id from public.event_members where event_id=ev and role<>'viewer'
        order by (user_id=ph.uploaded_by or guest_session_id=ph.guest_session_id) desc nulls last,
          remaining_slots,joined_at,id limit 1);
    end if;
    return jsonb_build_object('full',receipt.r2_key,'thumb',receipt.thumb_r2_key);
  end if;

  result:=snapestry_private.snapestry_action(p_user,p_request,p_guest_hash,p_address);
  if op='book' and p_pre_beta and not (result ? 'error') and
      exists(select from public.events where id=ev and (ever_closed or is_closed)) then
    update snapestry_private.books set book=book||jsonb_strip_nulls(jsonb_build_object(
      'font',p_request#>'{book,font}','bg',p_request#>'{book,bg}','template',p_request#>'{book,template}'))
      where event_id=ev and user_id=p_user;
  end if;
  return result;
end;
$$;
revoke all on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) from public,anon,authenticated;
grant execute on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) to service_role;
