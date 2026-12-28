-- Supabase development SQL Editor, after migration 008. No R2 or Auth calls.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values
 ('81000000-0000-4000-8000-000000000001'),
 ('81000000-0000-4000-8000-000000000002');
set local role service_role;
do $$
declare
  h uuid:='81000000-0000-4000-8000-000000000001';
  a uuid:='81000000-0000-4000-8000-000000000002';
  ev uuid; extra uuid; invite uuid; viewer uuid; snap uuid;
  ph uuid:=gen_random_uuid(); lease uuid; object_name text;
  creation jsonb:='{"type":"create","value":"free","pin":"0135","countryCode":"GB",
    "details":{"title":"Plan test","city":"York","country":"UK","date":"2026-12-01",
    "end":"","tag":"Trip","mode":"person","lat":54,"lng":-1}}';
  credit jsonb:=creation||'{"value":"credit"}'::jsonb;
  take_snapshot jsonb;
begin
  assert not has_function_privilege('anon','public.event_otp_slot(uuid)','execute');
  assert not has_function_privilege('authenticated','public.photo_sizes(uuid,jsonb)','execute');
  assert not has_column_privilege('authenticated','public.users','plus_period_end','update');
  assert not has_column_privilege('authenticated','public.events','plan_tier','update');
  insert into public.users(id,display_name) values(h,'Host'),(a,'Member');
  ev:=(public.snapestry_action(h,creation||'{"planTier":"event"}'::jsonb,null,null)->>'eventId')::uuid;
  select upload_invite,viewer_invite into invite,viewer from public.events where id=ev;
  assert (select plan_tier='free' and photo_limit=30 and uploader_limit=6 and byte_size_total=0
    and expires_at=now()+interval '2 years' and grace_until=expires_at+interval '90 days'
    from public.events where id=ev);
  extra:=(public.snapestry_action(h,creation,null,null)->>'eventId')::uuid;
  assert public.snapestry_action(h,creation||'{"preBeta":true}'::jsonb,null,null)->>'error'='limit';
  assert public.snapestry_action(h,creation,null,null,true) ? 'eventId';
  assert public.snapestry_action(h,credit,null,null,true)->>'error'='limit';
  update public.events set is_archived=true where id=extra;
  assert snapestry_private.active_free(h)=2;
  assert public.photo_slot('reserve',extra,ph,h,null,100,10)->>'error'='closed';

  -- One host plus five anonymous uploaders. No email is needed for admission.
  for i in 1..5 loop
    assert public.photo_guest(invite,null,'192.0.2.31',repeat(i::text,64),'Guest')->>'eventId'=ev::text;
  end loop;
  assert public.photo_guest(invite,null,'192.0.2.31',repeat('6',64),'Extra')->>'error'='full';
  for i in 1..30 loop
    assert public.event_otp_slot(case when i%2=0 then invite else viewer end)='{}'::jsonb;
  end loop;
  assert public.event_otp_slot(invite)->>'error'='event_otp_limit';
  assert public.event_otp_slot((select upload_invite from public.events where id=extra))='{}'::jsonb;

  assert public.photo_slot('reserve',ev,ph,h,null,614401,100)->>'error'='photo_too_large';
  lease:=(public.photo_slot('reserve',ev,ph,h,null,614400,100)->>'attempt')::uuid;
  assert public.photo_slot('finish',ev,ph,h,null,null,null,lease,1)->>'error'='invalid';
  for i in 1..2 loop
    assert public.photo_slot('finish',ev,ph,h,null,300001,null,lease,1)->>'state'='complete';
  end loop;
  assert (select byte_size=300001 from public.photos where id=ph);
  assert (select byte_size_total=300001 from public.events where id=ev);
  select r2_key into object_name from public.photos where id=ph;
  assert public.photo_slot('get',ev,ph,h,null)->>'full'=object_name;
  assert public.photo_slot('bulk',ev,ph,h,null)->>'error'='plan_required';
  take_snapshot:=jsonb_build_object('type','snapshot','event',ev);
  assert public.snapestry_action(h,take_snapshot,null,null)->>'error'='plan_required';
  perform public.snapestry_action(h,jsonb_build_object('type','book','event',ev,
    'book','{"font":"Georgia","template":"film"}'::jsonb),null,null);
  assert (select book->>'template'='film' from snapestry_private.books where event_id=ev and user_id=h);

  update public.events set plan_tier='trip' where id=ev;
  assert (select photo_limit=150 and uploader_limit=12 and expires_at=now()+interval '5 years'
    from public.events where id=ev);
  assert public.snapestry_action(h,take_snapshot,null,null)->>'error'='plan_required';
  assert public.photo_slot('bulk',ev,ph,h,null)->>'error'='plan_required';
  update public.events set plan_tier='event' where id=ev;
  assert (select photo_limit=500 and uploader_limit is null and upgraded_from_trip
    and expires_at=now()+interval '10 years' from public.events where id=ev);
  insert into public.event_members(event_id,user_id,role) values(ev,a,'viewer');
  assert public.photo_slot('bulk',ev,ph,a,null)->>'full'=object_name;
  snap:=(public.snapestry_action(a,take_snapshot,null,null)->>'eventId')::uuid;
  assert (select parent_event_id=ev and owner_user_id=a and expires_at=now()+interval '10 years'
    and photo_refs#>>'{0,full}'=object_name from public.event_snapshots where id=snap);
  update public.users set subscription_tier='plus',plus_period_end=now()+interval '11 years' where id=a;
  assert (select expires_at=now()+interval '11 years' from public.event_snapshots where id=snap);
  delete from public.photos where id=ph;
  assert (select byte_size_total=0 from public.events where id=ev);
  assert snapestry_private.media_used(object_name);
  update public.event_snapshots set expires_at=now()-interval '1 second' where id=snap;
  assert not snapestry_private.media_used(object_name);
  assert public.photo_slot('get',snap,ph,a,null)->>'error'='forbidden';

  update public.users set subscription_tier='plus',plus_period_end=now()+interval '1 day',
    monthly_upgrade_month='2000-01',monthly_upgrades_used=1 where id=h;
  assert public.snapestry_action(h,creation,null,null) ? 'eventId';
  assert (select monthly_upgrades_used=0 from public.users where id=h);
  select id into extra from public.events where plan_tier='free' and not is_archived
    and id in (select event_id from public.event_members where user_id=h) limit 1;
  assert public.snapestry_action(h,jsonb_build_object('type','monthlyUpgrade','event',extra),null,null) ? 'eventId';
  assert (select plan_tier='plus' and photo_limit=500 and uploader_limit is null from public.events where id=extra);
  assert public.snapestry_action(h,credit,null,null)->>'error'='upgrade_used';
  update public.users set monthly_upgrade_month='2000-01' where id=h;
  assert public.snapestry_action(h,credit,null,null) ? 'eventId';
  assert public.snapestry_action(h,credit,null,null)->>'error'='upgrade_used';
  update public.users set plus_period_end=now() where id=h;
  assert public.snapestry_action(h,credit,null,null)->>'error'='limit';
end;
$$;
rollback;
