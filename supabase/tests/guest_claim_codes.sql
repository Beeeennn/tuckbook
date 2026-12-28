-- Run in the Supabase SQL Editor after all migrations.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values
  ('51000000-0000-4000-8000-000000000001'),
  ('51000000-0000-4000-8000-000000000002');
set local role service_role;
do $$
declare
  h uuid:='51000000-0000-4000-8000-000000000001';
  a uuid:='51000000-0000-4000-8000-000000000002';
  ev uuid;
  invitation uuid;
  ph uuid:=gen_random_uuid();
  extra uuid:=gen_random_uuid();
  proof text:=repeat('3',64);
  digest text:=repeat('4',64);
  status_req jsonb;
  claim_req jsonb:='{"type":"claim"}';
  del jsonb;
  r jsonb;
  allowance int;
begin
  perform public.snapestry_action(h,'{"type":"register","text":"Host","value":"accepted"}',null,null);
  perform public.snapestry_action(a,'{"type":"register","text":"Member","value":"accepted"}',null,null);
  r:=public.snapestry_action(h,'{"type":"create","value":"free","pin":"2179","countryCode":"GB",
    "details":{"title":"Claims","city":"York","country":"UK","date":"2026-12-01",
    "end":"","tag":"Trip","mode":"person","lat":54,"lng":-1}}',null,null);
  ev:=(r->>'eventId')::uuid;
  select upload_invite into invitation from public.events where id=ev;
  assert public.snapestry_action(a,jsonb_build_object('type','join','id',invitation,'value','2179'),
    null,'192.0.2.101')->>'eventId'=ev::text;
  assert public.photo_guest(invitation,'2179','192.0.2.102',proof,'Guest')->>'eventId'=ev::text;
  status_req:=jsonb_build_object('type','guestStatus','event',ev);
  r:=public.snapestry_action(null,status_req,proof,null,false,digest);
  assert r ? 'guest' and not (r ? 'issued');
  r:=public.photo_slot('reserve',ev,ph,null,proof,12,10);
  assert public.photo_slot('finish',ev,ph,null,proof,12,null,(r->>'attempt')::uuid,1)->>'state'='complete';
  r:=public.snapestry_action(null,status_req,proof,null,false,digest);
  assert r->>'issued'='true' and r#>>'{guest,ownPhotos,0,id}'=ph::text;
  assert not (public.snapestry_action(null,status_req,proof,null,false,repeat('5',64)) ? 'issued');

  -- The event limit applies even with unused individual allowances.
  update public.events set photo_limit=1 where id=ev;
  assert public.photo_slot('reserve',ev,extra,h,null,12,10)->>'error'='full';
  assert public.photo_slot('reserve',ev,extra,null,proof,12,10)->>'error'='full';
  update public.events set photo_limit=30 where id=ev;
  r:=public.photo_slot('reserve',ev,extra,null,proof,12,10);
  assert public.photo_slot('finish',ev,extra,null,proof,12,null,(r->>'attempt')::uuid,1)->>'state'='complete';
  del:=jsonb_build_object('type','deletePhoto','event',ev,'id',extra);
  assert public.snapestry_action(a,del,null,null)->>'error'='forbidden';
  assert public.snapestry_action(null,del,proof,null) ? 'full';
  assert public.snapestry_action(null,del,proof,null) ? 'thumb';
  assert not exists(select from public.photos where id=extra);

  select max(remaining_slots) into allowance from public.event_members
    where event_id=ev and (user_id=a or guest_session_id is not null);
  assert public.snapestry_action(null,claim_req,null,'192.0.2.103',false,digest)->>'error'='forbidden';
  assert public.snapestry_action(a,claim_req,null,'192.0.2.103',false,digest)->>'eventId'=ev::text;
  assert (select count(*) from public.event_members where event_id=ev)=2;
  assert (select remaining_slots=allowance from public.event_members where event_id=ev and user_id=a);
  assert (select uploaded_by=a and guest_session_id is null from public.photos where id=ph);
  assert (select claimed_at is not null and claimed_by_user_id=a and revoked_at is not null
    and claim_code_hash is null from public.guest_sessions where token_hash=proof);
  assert public.snapestry_action(h,claim_req,null,'192.0.2.103',false,digest)->>'error'='forbidden';
  assert public.snapestry_action(a,claim_req,proof,'192.0.2.103')->>'error'='forbidden';
  del:=jsonb_build_object('type','deletePhoto','event',ev,'id',ph);
  assert public.snapestry_action(null,del,proof,null)->>'error'='forbidden';
  assert public.snapestry_action(h,del,null,null) ? 'full';
  assert not exists(select from public.photos where id=ph);

  for i in 1..5 loop
    assert public.snapestry_action(a,claim_req,null,'192.0.2.104',false,repeat('a',64))->>'error'='forbidden';
  end loop;
  assert public.snapestry_action(a,claim_req,null,'192.0.2.104',false,repeat('b',64))->>'error'='rate_limited';
end;
$$;
rollback;
