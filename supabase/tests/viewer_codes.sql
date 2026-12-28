-- Run after migration 010 in the Supabase SQL Editor on a development project.
-- Everything runs in a transaction, including the temporary test accounts.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values
  ('63000000-0000-4000-8000-000000000001'),
  ('63000000-0000-4000-8000-000000000002'),
  ('63000000-0000-4000-8000-000000000003'),
  ('63000000-0000-4000-8000-000000000004');
set local role service_role;
do $$
declare
  h uuid:='63000000-0000-4000-8000-000000000001';
  a uuid:='63000000-0000-4000-8000-000000000002';
  b uuid:='63000000-0000-4000-8000-000000000003';
  c uuid:='63000000-0000-4000-8000-000000000004';
  ev uuid; upload text; watch text; fresh text; rotate jsonb;
begin
  assert not has_column_privilege('authenticated','public.events','viewer_code','select');
  assert not has_function_privilege('authenticated','public.join_event_by_code(uuid,inet,text)','execute');
  insert into public.users(id,display_name) values(h,'Host'),(a,'Viewer'),(b,'Viewer two'),(c,'Other');
  insert into public.events(title,event_date,country_code,location_city,latitude,longitude,pin_hash,category)
    values('Viewer codes',current_date,'GB','York',54,-1,'test','General')
    returning id,join_code,viewer_code into ev,upload,watch;
  assert watch ~ '^[0-9]{8}$' and watch<>upload;
  insert into public.event_members(event_id,user_id,role,remaining_slots) values(ev,h,'host',23);
  update public.events set uploader_limit=1 where id=ev;
  assert public.join_event_by_code(a,'192.0.2.51',upload)->>'error'='seats_full';
  assert public.join_event_by_code(a,'192.0.2.51',left(watch,4)||' '||right(watch,4))->>'eventId'=ev::text;
  assert public.join_event_by_code(a,'192.0.2.51',watch)->>'eventId'=ev::text;
  assert public.join_event_by_code(h,'192.0.2.52',watch)->>'eventId'=ev::text;
  assert (select role='viewer' and remaining_slots=0 from public.event_members where user_id=a and event_id=ev);
  assert (select role='host' and remaining_slots=23 from public.event_members where user_id=h and event_id=ev);
  assert public.photo_slot('reserve',ev,gen_random_uuid(),a,null,100,20)->>'error'='forbidden';
  rotate:=jsonb_build_object('type','rotateViewerCode','event',ev);
  assert public.snapestry_action(a,rotate,null,null)->>'error'='forbidden';
  assert public.snapestry_action(h,rotate,null,null)='{}'::jsonb;
  select viewer_code into fresh from public.events where id=ev;
  assert fresh<>watch and (select join_code=upload from public.events where id=ev);
  assert public.join_event_by_code(b,'192.0.2.53',watch)->>'error'='bad_code';
  assert public.join_event_by_code(b,'192.0.2.53',fresh)->>'eventId'=ev::text;
  assert public.join_event_by_code(c,'192.0.2.54',fresh)->>'error'='viewers_full';
  perform set_config('test.viewer_code',fresh,true);
  perform set_config('test.upload_code',upload,true);
end;
$$;
set local role authenticated;
do $$
declare item jsonb;
begin
  perform set_config('request.jwt.claim.sub','63000000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"63000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
  item:=public.snapestry_view()#>'{events,0}';
  assert item->>'title'='Viewer codes';
  assert item->>'joinCode' is null and item->>'viewerCode' is null;
  assert jsonb_array_length(item->'links')=0;
  perform set_config('request.jwt.claim.sub','63000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"63000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  item:=public.snapestry_view()#>'{events,0}';
  assert item->>'viewerCode'=current_setting('test.viewer_code');
  assert item->>'joinCode'=current_setting('test.upload_code');
end;
$$;
rollback;
