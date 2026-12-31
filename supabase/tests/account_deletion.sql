-- Run as postgres on a disposable database after 012. All identities and
-- storage keys are synthetic. This script makes no Auth or R2 network calls.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  next_id uuid:=gen_random_uuid();
  later_id uuid:=gen_random_uuid();
  suspended uuid:=gen_random_uuid();
  viewer uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  partial_id uuid:=gen_random_uuid();
  ev uuid:=gen_random_uuid();
  no_host uuid:=gen_random_uuid();
  left_ev uuid:=gen_random_uuid();
  live uuid:=gen_random_uuid();
  prior uuid:=gen_random_uuid();
  retained uuid:=gen_random_uuid();
  unclaimed uuid:=gen_random_uuid();
  claimed uuid:=gen_random_uuid();
  claim_session uuid:=gen_random_uuid();
  pending uuid:=gen_random_uuid();
  frozen uuid;
  private_project public.projects;
  original public.events;
  result jsonb;
  prefix text:='account-test/'||owner_id||'/';
  rpc regprocedure:='public.delete_own_account()'::regprocedure;
begin
  assert has_function_privilege('authenticated',rpc,'execute');
  assert not has_function_privilege('anon',rpc,'execute');
  assert not has_function_privilege('service_role',rpc,'execute');
  assert exists(select from pg_proc where oid=rpc and prosecdef and proconfig @> array['search_path=""']);
  assert not has_any_column_privilege('authenticated','tuckbook_private.media_cleanup','select,insert,update');
  assert not has_function_privilege('authenticated','tuckbook_private.queue_media()','execute');
  assert to_regprocedure('public.delete_own_account(uuid)') is null;
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  begin
    perform public.delete_own_account();
    raise exception 'anon could execute';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  begin
    perform public.delete_own_account();
    raise exception 'missing subject accepted';
  exception when insufficient_privilege then null; end;
  reset role;

  insert into auth.users(id) values(owner_id),(next_id),(later_id),(suspended),(viewer),(partial_id);
  insert into public.users(id,display_name) values(owner_id,'Owner'),(next_id,'First'),
    (later_id,'Second'),(suspended,'Suspended'),(viewer,'Viewer');
  update public.users set suspended_at=now() where id=suspended;
  insert into public.admin_users(user_id) values(owner_id);
  insert into public.events(id,title,event_date,country_code,location_city,pin_hash)
    values(ev,'Shared',current_date,'GB','London','old'),
      (no_host,'No successor',current_date,'GB','York','old'),
      (left_ev,'Former member',current_date,'GB','Bath','old');
  select * into original from public.events where id=ev;
  insert into public.event_members(event_id,user_id,role,joined_at) values
    (ev,owner_id,'host',now()-interval '6 days'),
    (ev,viewer,'viewer',now()-interval '5 days'),
    (ev,suspended,'contributor',now()-interval '4 days'),
    (ev,next_id,'contributor',now()-interval '2 days'),
    (ev,later_id,'contributor',now()),
    (no_host,owner_id,'host',now()),(no_host,viewer,'viewer',now()),
    (left_ev,next_id,'host',now());
  insert into public.guest_sessions(id,event_id,display_name,token_hash,admitted_by)
    values(guest,ev,'Guest',guest::text,original.upload_invite);
  insert into public.event_members(event_id,guest_session_id,role,joined_at)
    values(ev,guest,'contributor',now()-interval '5 days');
  insert into public.photos(id,event_id,uploaded_by,r2_key,thumb_r2_key,aspect_ratio,byte_size) values
    (live,ev,owner_id,prefix||'live',prefix||'lt',1,100),
    (prior,ev,owner_id,prefix||'prior',prefix||'pt',1,200),
    (retained,ev,next_id,prefix||'other',prefix||'ot',1,300),
    (gen_random_uuid(),left_ev,owner_id,prefix||'left',prefix||'ft',1,400);
  insert into public.photos(id,event_id,guest_session_id,r2_key,thumb_r2_key,aspect_ratio,byte_size)
    values(unclaimed,ev,guest,prefix||'guest',prefix||'gt',1,500);
  insert into public.guest_sessions(id,event_id,display_name,token_hash,claim_code_hash)
    values(claim_session,no_host,'Guest',claim_session::text,claimed::text);
  insert into public.event_members(event_id,guest_session_id,role)
    values(no_host,claim_session,'contributor');
  insert into public.photos(id,event_id,guest_session_id,r2_key,thumb_r2_key,aspect_ratio,byte_size)
    values(claimed,no_host,claim_session,prefix||'claimed',prefix||'ct',1,100);
  set local role service_role;
  assert public.snapestry_action(owner_id,'{"type":"claim"}',null,'192.0.2.2',true,claimed::text)->>'eventId'=no_host::text;
  reset role;
  assert exists(select from public.photos where id=claimed and uploaded_by=owner_id);
  insert into tuckbook_private.photo_leases(photo_id,event_id,member_id,image_bytes,thumb_bytes)
    select pending,ev,id,100,50 from public.event_members where event_id=ev and user_id=owner_id;
  insert into public.user_photo_preferences(user_id,event_id,photo_id,is_pin_photo)
    values(next_id,ev,live,true);
  insert into tuckbook_private.books(event_id,user_id,book)
    values(ev,owner_id,'{"private":1}'),(ev,next_id,'{"private":2}');
  insert into public.projects(user_id,title,kind,event_ids,pages_json)
    values(owner_id,'Mine','post',array[ev],'[]');
  insert into public.projects(user_id,title,kind,event_ids,pages_json,caption)
    values(next_id,'Keep','scrapbook',array[ev,left_ev],'{"pages":[{"id":"keep"}]}','Private')
    returning * into private_project;
  insert into public.blocked_users(blocker_id,blocked_id) values(owner_id,viewer),(later_id,owner_id);
  insert into public.print_waitlist(user_id) values(owner_id);
  insert into tuckbook_private.join_failures(address,account) values('192.0.2.1',owner_id);
  set local role service_role;
  frozen:=(public.snapestry_action(next_id,jsonb_build_object('type','snapshot','event',ev),null,null,true)->>'eventId')::uuid;
  assert frozen is not null;
  assert public.snapestry_action(owner_id,jsonb_build_object('type','snapshot','event',ev),null,null,true) ? 'eventId';
  reset role;
  update public.event_snapshots set book='{"keep":true}' where id=frozen;
  -- A previously removed snapshot may already have queued this live key.
  insert into tuckbook_private.media_cleanup(object_key,thumb_key) values(prefix||'prior',prefix||'pt');
  delete from public.photos where id=prior;
  assert tuckbook_private.media_used(prefix||'prior');
  insert into public.reports(reporter_id,photo_id,reason,note)
    values(next_id,live,'privacy','Safety'),(owner_id,retained,'other','Personal text');

  -- Deletion must not depend on entitlement, active status or profile setup.
  update public.users set suspended_at=now() where id=owner_id;
  -- Force a failure after all cascades and check that the transaction restores
  -- both the data and its access controls. No R2 work can escape rollback.
  begin
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    assert public.delete_own_account();
    raise exception 'deliberate rollback' using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  assert exists(select from auth.users where id=owner_id);
  assert exists(select from public.event_members where user_id=owner_id and event_id=ev and role='host');
  assert exists(select from public.photos where id=live);
  assert exists(select from public.event_snapshots where id=frozen and jsonb_array_length(photo_refs)=4);
  assert not exists(select from tuckbook_private.media_cleanup where object_key=prefix||'live');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.delete_own_account();
  assert public.delete_own_account() is false, 'A stale token must not succeed again';
  assert not exists(select id from public.events where id=ev);
  assert not exists(select from public.projects);
  assert not exists(select id from public.event_snapshots);
  perform set_config('request.jwt.claim.sub',partial_id::text,true);
  assert public.delete_own_account();
  reset role;

  assert not exists(select from auth.users where id in (owner_id,partial_id));
  assert not exists(select from public.users where id=owner_id);
  assert not exists(select from public.admin_users where user_id=owner_id);
  assert not exists(select from public.event_members where user_id=owner_id);
  assert not exists(select from public.event_snapshots where user_id=owner_id);
  assert not exists(select from public.projects where user_id=owner_id);
  assert not exists(select from tuckbook_private.books where user_id=owner_id);
  assert not exists(select from public.blocked_users where owner_id in (blocked_id,blocker_id));
  assert not exists(select from public.print_waitlist where user_id=owner_id);
  assert not exists(select from tuckbook_private.join_failures where account=owner_id);
  assert not exists(select from tuckbook_private.photo_leases where photo_id=pending);
  assert not exists(select from public.user_photo_preferences where photo_id=live);
  assert exists(select from public.reports where photo_id=live and status='removed'
    and uploader_id is null and reviewed_by is null);
  assert exists(select from public.reports where photo_id=retained and reporter_id is null
    and note is null and status='open');
  assert exists(select from public.event_members where event_id=ev and role='host' and user_id=next_id);
  assert exists(select from public.events where id=ev and join_code<>original.join_code and viewer_code<>original.viewer_code
    and upload_invite<>original.upload_invite and viewer_invite<>original.viewer_invite and pin_version<>original.pin_version
    and not is_archived and byte_size_total=800);
  assert (select sum(remaining_slots) from public.event_members where event_id=ev)=original.photo_limit-2;
  assert exists(select from public.events where id=no_host and is_archived and invite_paused);
  assert not exists(select from public.event_members where event_id=no_host and role='host');
  assert exists(select from public.event_members where event_id=no_host and user_id=viewer and role='viewer');
  assert exists(select from public.event_members where event_id=left_ev and user_id=next_id and role='host');
  assert not exists(select from public.photos where event_id=left_ev or id in (live,prior,claimed));
  assert exists(select from public.guest_sessions where id=claim_session and revoked_at is not null
    and claimed_by_user_id is null and claim_code_hash is null);
  begin
    insert into public.photos(id,event_id,uploaded_by,r2_key,thumb_r2_key,aspect_ratio)
      values(live,ev,next_id,prefix||'replacement',prefix||'replacement-t',1);
    raise exception 'Deleted photo ID reused';
  exception when check_violation then null; end;
  assert exists(select from public.photos where id=unclaimed and guest_session_id=guest);
  assert exists(select from public.projects p where p=private_project);
  assert exists(select from tuckbook_private.books where user_id=next_id and book='{"private":2}');
  assert exists(select from public.event_snapshots where id=frozen and book='{"keep":true}'
    and jsonb_array_length(photo_refs)=2 and photo_refs @> jsonb_build_array(jsonb_build_object('id',retained)));
  assert not tuckbook_private.media_used(prefix||'prior');
  assert not tuckbook_private.media_used(prefix||'live');
  assert tuckbook_private.media_used(prefix||'other');
  assert not exists(select from tuckbook_private.media_cleanup where uploader_id=owner_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',next_id::text,true);
  assert exists(select from public.projects where id=private_project.id);
  assert exists(select from public.event_snapshots where id=frozen);
  assert public.snapestry_view()#>>'{user,id}'=next_id::text;
  assert exists(select id from public.photos where id=retained);
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  assert not exists(select from public.projects where id=private_project.id);
  assert not exists(select from public.event_snapshots where id=frozen);
  assert exists(select id from public.events where id=no_host);
  set local role service_role;
  result:=public.photo_cleanup('{}');
  assert result->'items' @> jsonb_build_array(
    jsonb_build_object('full',prefix||'prior','thumb',prefix||'pt'),
    jsonb_build_object('full',prefix||'live','thumb',prefix||'lt'),
    jsonb_build_object('full',prefix||'left','thumb',prefix||'ft'));
  assert not (result->'items' @> jsonb_build_array(jsonb_build_object('full',prefix||'other')));
  assert public.photo_slot('get',frozen,live,next_id,null) ? 'error';
  assert public.photo_slot('get',frozen,prior,next_id,null) ? 'error';
  assert public.photo_slot('get',frozen,retained,next_id,null)->>'full'=prefix||'other';
  assert public.photo_slot('get',ev,retained,owner_id,null) ? 'error';
  assert public.moderate(owner_id,'list')->>'error'='forbidden';
  assert public.join_event_by_code(owner_id,'192.0.2.1',original.join_code) ? 'error';
  reset role;
end;
$$;
rollback;
