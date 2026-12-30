-- Run together as postgres in the Supabase SQL Editor on a TEST project.
-- All rows, including auth users and rate-limit attempts, roll back.
begin;
set local plpgsql.check_asserts = on;
do $$
declare
  host_id uuid := gen_random_uuid();
  viewer_id uuid := gen_random_uuid();
  event uuid := gen_random_uuid();
  invite uuid := gen_random_uuid();
  photo uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  token text := repeat('a',64);
  lease uuid;
  result jsonb;
begin
  assert not has_column_privilege('authenticated','public.events','upload_invite','select');
  assert not has_function_privilege('authenticated',
    'public.photo_slot(text,uuid,uuid,uuid,text,integer,integer,uuid,numeric)','execute');
  assert not has_function_privilege('anon','public.photo_guest(uuid,text,inet,text,text)','execute');
  assert not has_table_privilege('authenticated','tuckbook_private.photo_leases','select');
  insert into auth.users(id) values(host_id),(viewer_id);
  insert into public.users(id,display_name) values(host_id,'Test host'),(viewer_id,'Test viewer');
  insert into public.events(id,title,event_date,country_code,location_city,latitude,longitude,
      pin_hash,upload_invite,photo_limit)
    values(event,'Test',current_date,'GB','York',54,-1,
      extensions.crypt('0123',extensions.gen_salt('bf',4)),invite,2);
  insert into public.event_members(event_id,user_id,role,remaining_slots)
    values(event,host_id,'host',2),(event,viewer_id,'viewer',0);

  for i in 1..5 loop
    result := public.photo_guest(invite,'1111','192.0.2.41',token,'Alice');
    assert result->>'error'='forbidden';
  end loop;
  assert public.photo_guest(invite,'0123','192.0.2.41',token,'Alice')->>'error'='rate_limited';
  assert public.photo_guest(invite,'0123','192.0.2.42',token,'Alice')->>'eventId'=event::text;
  update tuckbook_private.pin_failures set failed_at=now()-interval '16 minutes'
    where address='192.0.2.41';
  assert public.photo_guest(invite,'0123','192.0.2.41',token,'Alice')->>'eventId'=event::text;
  assert (select count(*) from public.event_members where event_id=event)=3;
  assert (select remaining_slots from public.event_members where user_id=host_id)=1;

  assert public.photo_slot('reserve',event,photo,viewer_id,null,100,20)->>'error'='forbidden';
  assert public.photo_slot('reserve',event,photo,gen_random_uuid(),null,100,20)->>'error'='forbidden';
  result := public.photo_slot('reserve',event,photo,host_id,null,100,20);
  lease := (result->>'attempt')::uuid;
  assert lease is not null;
  assert public.photo_slot('reserve',event,photo,host_id,null,100,20)->>'attempt'=lease::text;
  assert public.photo_slot('reserve',event,photo,null,token,100,20)->>'error'='conflict';
  assert public.photo_slot('reserve',event,other,host_id,null,100,20)->>'error'='full';
  assert public.photo_slot('get',event,photo,viewer_id,null)->>'error'='forbidden';
  assert public.photo_slot('cancel',event,photo,host_id,null,null,null,lease)->>'state'='cancelled';
  result := public.photo_slot('reserve',event,photo,host_id,null,100,20);
  assert result->>'attempt'<>lease::text;
  assert public.photo_slot('finish',event,photo,host_id,null,100,null,lease,1)->>'error'='stale';
  lease := (result->>'attempt')::uuid;
  for i in 1..2 loop
    assert public.photo_slot('finish',event,photo,host_id,null,100,null,lease,1)->>'state'='complete';
  end loop;
  assert (select count(*) from public.photos where event_id=event)=1;
  assert (select remaining_slots from public.event_members where user_id=host_id)=0;
  assert public.photo_slot('reserve',event,photo,host_id,null,100,20)->>'state'='complete';
  assert public.photo_slot('get',event,photo,null,token)->>'error'='forbidden';
  assert public.photo_slot('get',event,photo,viewer_id,null)->>'full' like 'photos/%';
  insert into public.blocked_users(blocker_id,blocked_id) values(viewer_id,host_id);
  assert public.photo_slot('get',event,photo,viewer_id,null)->>'error'='forbidden';
  delete from public.blocked_users where blocker_id=viewer_id;
  insert into public.reports(reporter_id,photo_id,reason) values(viewer_id,photo,'other');
  assert public.photo_slot('get',event,photo,viewer_id,null)->>'error'='forbidden';

  update public.events set cap_mode='overall' where id=event;
  result := public.photo_slot('reserve',event,other,null,token,100,20);
  assert result->>'state'='pending';
  assert public.photo_slot('reserve',event,gen_random_uuid(),host_id,null,100,20)->>'error'='full';
  update tuckbook_private.photo_leases set expires_at=now()-interval '1 minute' where photo_id=other;
  assert public.photo_slot('reserve',event,other,null,token,100,20)->>'attempt'<>result->>'attempt';
  update public.guest_sessions set revoked_at=now() where event_id=event;
  assert public.photo_slot('reserve',event,other,null,token,100,20)->>'error'='forbidden';
  update public.events set is_closed=true where id=event;
  -- 'other' is still leased by the guest and would return conflict first.
  assert public.photo_slot('reserve',event,gen_random_uuid(),host_id,null,100,20)->>'error'='closed';
end;
$$;
rollback;
