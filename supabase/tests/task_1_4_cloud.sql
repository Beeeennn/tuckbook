-- Run as postgres in SQL Editor on a development project after all migrations, including plan foundations.
-- Exercise real grants, membership, privacy, retry and claim transitions in a rollback.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values
  ('41000000-0000-4000-8000-000000000001'),
  ('41000000-0000-4000-8000-000000000002'),
  ('41000000-0000-4000-8000-000000000003');

do $$
begin
  assert not has_function_privilege('anon','public.snapestry_view()','execute');
  assert not has_function_privilege('authenticated','public.snapestry_action(uuid,jsonb,text,inet,boolean,text)','execute');
  assert not has_column_privilege('authenticated','public.events','viewer_invite','select');
end;
$$;

set local role service_role;
do $$
declare
  h uuid:='41000000-0000-4000-8000-000000000001';
  a uuid:='41000000-0000-4000-8000-000000000002';
  v uuid:='41000000-0000-4000-8000-000000000003';
  p uuid:=gen_random_uuid();
  ev uuid;
  result jsonb;
  proof text:=repeat('b',64);
  seat uuid;
  places integer;
  invitation uuid;
  viewer_link uuid;
  claim jsonb;
  creation jsonb:='{"type":"create","value":"free","pin":"0135","countryCode":"GB",
    "details":{"title":"Cloud test","city":"York","country":"UK","date":"2026-12-01",
    "end":"","tag":"Trip","mode":"person","lat":54,"lng":-1}}';
begin
  perform public.snapestry_action(h,'{"type":"register","text":"Host","value":"accepted"}',null,null);
  perform public.snapestry_action(a,'{"type":"register","text":"Claimant","value":"accepted"}',null,null);
  perform public.snapestry_action(v,'{"type":"register","text":"Viewer","value":"accepted"}',null,null);
  result:=public.snapestry_action(h,creation,null,null);
  ev:=(result->>'eventId')::uuid;
  assert ev is not null;
  assert public.snapestry_action(h,creation,null,null) ? 'eventId';
  assert public.snapestry_action(h,creation,null,null)->>'error'='limit';
  assert public.snapestry_action(a,creation||'{"value":"credit"}'::jsonb,null,null)->>'error'='limit';
  select upload_invite,viewer_invite into invitation,viewer_link from public.events where id=ev;
  assert public.snapestry_action(v,jsonb_build_object('type','join','id',viewer_link,'value','0135'),
    null,'192.0.2.97')->>'eventId'=ev::text;
  assert public.photo_slot('reserve',ev,p,v,null,12,10)->>'error'='forbidden';
  assert public.photo_guest(invitation,'0135','192.0.2.98',proof,'Guest')->>'eventId'=ev::text;
  result:=public.photo_slot('reserve',ev,p,null,proof,12,10);
  claim:=jsonb_build_object('type','claim','event',ev);
  assert public.snapestry_action(a,claim,proof,'192.0.2.81')->>'error'='pending';
  assert public.photo_slot('finish',ev,p,null,proof,12,null,(result->>'attempt')::uuid,1)->>'state'='complete';
  select id,remaining_slots into seat,places from public.event_members where event_id=ev and guest_session_id is not null;
  assert public.snapestry_action(a,claim,repeat('e',64),'192.0.2.81')->>'error'='forbidden';
  assert public.snapestry_action(a,claim,proof,'192.0.2.81')->>'eventId'=ev::text;
  assert public.snapestry_action(a,claim,proof,'192.0.2.81')->>'error'='forbidden';
  assert (select count(*) from public.event_members where event_id=ev)=3;
  assert (select remaining_slots from public.event_members where id=seat and user_id=a)=places;
  assert (select uploaded_by=a and guest_session_id is null from public.photos where id=p);
  assert public.snapestry_action(v,claim,proof,'192.0.2.81')->>'error'='forbidden';
  assert public.snapestry_action(null,jsonb_build_object('type','guestStatus','event',ev),proof,null)->>'error'='forbidden';
  assert public.photo_slot('reserve',ev,gen_random_uuid(),null,proof,12,10)->>'error'='forbidden';
  perform public.snapestry_action(a,jsonb_build_object('type','book','event',ev,
    'book',jsonb_build_object('fav',p,'excluded','[]'::jsonb)),null,null);
  perform public.snapestry_action(a,jsonb_build_object('type','postDraft','event',ev,
    'postDraft',jsonb_build_object('caption','PRIVATE CAPTION')),null,null);
  insert into public.projects(user_id,title,kind,event_ids,pages_json)
    values(a,'PRIVATE PROJECT','post',array[ev],'{"pages":[]}');
  -- An existing viewer claims another guest seat, gaining contributor access without duplication.
  proof:=repeat('c',64);
  assert public.photo_guest(invitation,'0135','192.0.2.99',proof,'Viewer on web')->>'eventId'=ev::text;
  assert public.snapestry_action(v,claim,proof,'192.0.2.81')->>'eventId'=ev::text;
  assert (select count(*) from public.event_members where event_id=ev)=3;
  assert (select role from public.event_members where event_id=ev and user_id=v)='contributor';
end;
$$;
reset role;
set local role authenticated;
do $$
declare state jsonb;
begin
  perform set_config('request.jwt.claim.sub','41000000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
  state:=public.snapestry_view();
  assert state#>>'{user,projects,0,title}'='PRIVATE PROJECT';
  assert state#>>'{events,0,book,postDraft,caption}'='PRIVATE CAPTION';
  assert state#>>'{events,0,book,fav}'=state#>>'{events,0,photos,0,id}';
  assert jsonb_array_length(state#>'{events,0,links}')=0;
  perform set_config('request.jwt.claim.sub','41000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  state:=public.snapestry_view();
  assert state::text not like '%PRIVATE%';
  assert not exists (select from public.projects where title='PRIVATE PROJECT');
  assert not exists (select from public.user_photo_preferences where is_favourite);
  assert (select bool_and(jsonb_array_length(value->'links')=2) from jsonb_array_elements(state->'events'));
  assert state::text not like '%pin_hash%' and state::text not like '%r2_key%';
end;
$$;
rollback;
