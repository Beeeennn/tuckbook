-- Optional map markers. Existing coordinate range checks still apply.
alter table public.events
  alter column latitude drop not null,
  alter column longitude drop not null,
  add constraint event_coordinate_pair check ((latitude is null) = (longitude is null)),
  add column intro_id uuid unique;

-- Only decorate successful, authorised guest responses. Never expose an email,
-- account id or participant list through the public invitation.
create function snapestry_private.with_host_name(result jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$
  select case when result ? 'guest' then
    jsonb_set(result,'{guest,hostName}',coalesce((
      select to_jsonb(u.display_name)
      from public.event_members m join public.users u on u.id=m.user_id
      where m.event_id=(result#>>'{guest,id}')::uuid and m.role='host'
    ),'null'::jsonb))
    else result end;
$$;
revoke all on function snapestry_private.with_host_name(jsonb) from public,anon,authenticated;
grant execute on function snapestry_private.with_host_name(jsonb) to service_role;

alter function public.photo_guest(uuid,text,inet,text,text) rename to guest_before_intro;
alter function public.guest_before_intro(uuid,text,inet,text,text) set schema snapestry_private;
create function public.photo_guest(p_invite uuid,p_pin text,p_address inet,p_token_hash text,p_name text)
returns jsonb language sql security invoker set search_path='' as $$
  select snapestry_private.with_host_name(
    snapestry_private.guest_before_intro(p_invite,p_pin,p_address,p_token_hash,p_name))
$$;
revoke all on function public.photo_guest(uuid,text,inet,text,text) from public,anon,authenticated;
grant execute on function public.photo_guest(uuid,text,inet,text,text) to service_role;

-- Keep 008's creator lock, slot checks and invitation generation intact.
-- A retry of the same draft after a lost response must not use a second slot.
alter function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) rename to action_before_intro;
alter function public.action_before_intro(uuid,jsonb,text,inet,boolean,text) set schema snapestry_private;
create function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  result jsonb;
  draft uuid;
  previous uuid;
begin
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
revoke all on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) from public,anon,authenticated;
grant execute on function public.snapestry_action(uuid,jsonb,text,inet,boolean,text) to service_role;
