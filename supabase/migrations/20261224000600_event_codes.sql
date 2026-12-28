-- Contributor links are independent of viewer PINs. Only snapestry_view exposes codes.
alter table public.events add column join_code text,
  add column invite_paused boolean not null default false;
alter table public.events drop constraint events_category_check,
  add constraint events_category_check check (category in
    ('General','Trip','Holiday','Birthday','Night Out','Family','Other'));

create function snapestry_private.new_event_code() returns text
language plpgsql volatile security definer set search_path='' as $$
declare candidate text; bytes bytea;
begin
  loop
    bytes:=extensions.gen_random_bytes(4);
    candidate:=lpad(((get_byte(bytes,0)::bigint*16777216 + get_byte(bytes,1)*65536
      + get_byte(bytes,2)*256 + get_byte(bytes,3)) % 100000000)::text,8,'0');
    perform pg_advisory_xact_lock(1600,candidate::integer);
    if not exists(select from public.events where join_code=candidate) then return candidate; end if;
  end loop;
end;
$$;
revoke all on function snapestry_private.new_event_code() from public,anon,authenticated;
grant execute on function snapestry_private.new_event_code() to service_role;
alter table public.events alter column join_code set default snapestry_private.new_event_code();
create unique index event_code_unique on public.events(join_code);
update public.events set join_code=default;
alter table public.events alter column join_code set not null,
  add constraint numeric_event_code check(join_code ~ '^[0-9]{8}$');

create table snapestry_private.join_failures (
  address inet not null, account uuid not null, failed_at timestamptz not null default clock_timestamp()
);
create index join_ip on snapestry_private.join_failures(address,failed_at);
create index join_account on snapestry_private.join_failures(account,failed_at);
create index join_time on snapestry_private.join_failures(failed_at);
revoke all on snapestry_private.join_failures from public,anon,authenticated;
grant select,insert,delete on snapestry_private.join_failures to service_role;

create function public.join_event_by_code(p_user uuid,p_address inet,p_code text)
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
  if e.pass_count=0 and (select count(*) from public.event_members where event_id=e.id and role<>'viewer')>=4 then
    insert into snapestry_private.join_failures(address,account) values(p_address,p_user);
    return '{"error":"seats_full"}';
  end if;
  insert into public.event_members(event_id,user_id,role) values(e.id,p_user,'contributor');
  perform snapestry_private.redistribute(e.id);
  return jsonb_build_object('eventId',e.id);
end;
$$;
revoke all on function public.join_event_by_code(uuid,inet,text) from public,anon,authenticated;
grant execute on function public.join_event_by_code(uuid,inet,text) to service_role;

-- Bind guest upload authority to the contributor link that admitted them.
-- Existing guests can still claim or delete their own photos after rotation.
alter table public.guest_sessions add column admitted_by uuid;
update public.guest_sessions g set admitted_by=e.upload_invite from public.events e where g.event_id=e.id;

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
  if e.is_closed then return '{"error":"closed"}'; end if;
  select * into g from public.guest_sessions where token_hash=p_token_hash;
  if found then
    if g.event_id<>e.id or g.admitted_by is distinct from p_invite or g.revoked_at is not null
      or not exists(select from public.event_members where guest_session_id=g.id)
      then return '{"error":"forbidden"}'; end if;
    return jsonb_build_object('eventId',e.id);
  end if;
  if e.pass_count=0 and (select count(*) from public.event_members where event_id=e.id and role<>'viewer')>=4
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
