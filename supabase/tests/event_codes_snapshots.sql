-- Run after all migrations in a development project's SQL Editor.
begin;
set local plpgsql.check_asserts=on;
insert into auth.users(id) values
 ('61000000-0000-4000-8000-000000000001'),
 ('61000000-0000-4000-8000-000000000002'),
 ('61000000-0000-4000-8000-000000000003'),
 ('61000000-0000-4000-8000-000000000004'),
 ('61000000-0000-4000-8000-000000000005');
set local role service_role;
do $$
declare
  h uuid:='61000000-0000-4000-8000-000000000001';
  a uuid:='61000000-0000-4000-8000-000000000002';
  b uuid:='61000000-0000-4000-8000-000000000003';
  c uuid:='61000000-0000-4000-8000-000000000004';
  d uuid:='61000000-0000-4000-8000-000000000005';
  ev uuid; invite uuid; code text;
  proof text:=repeat('6',64);
  ph uuid:=gen_random_uuid(); later uuid:=gen_random_uuid();
  snap uuid; k text; r jsonb;
begin
  assert not has_column_privilege('authenticated','public.events','join_code','select');
  assert not has_column_privilege('authenticated','public.event_snapshots','photo_refs','select');
  assert not has_function_privilege('authenticated','public.join_event_by_code(uuid,inet,text)','execute');
  assert not has_function_privilege('authenticated','public.photo_cleanup(text[])','execute');
  insert into public.users(id,display_name) values(h,'Host'),(a,'Member'),(b,'Other'),(c,'Third'),(d,'Fourth');
  insert into public.events(title,event_date,country_code,location_city,latitude,longitude,pin_hash,category)
    values('Frozen trip',current_date,'GB','York',54,-1,'test','General')
    returning id,upload_invite,join_code into ev,invite,code;
  update public.events set uploader_limit=4 where id=ev; -- exercise a smaller custom cap
  assert code ~ '^[0-9]{8}$';
  insert into public.event_members(event_id,user_id,role,remaining_slots) values(ev,h,'host',24);
  assert public.snapestry_action(b,jsonb_build_object('type','rotateCode','event',ev),null,null)->>'error'='forbidden';
  perform public.snapestry_action(h,jsonb_build_object('type','rotateCode','event',ev),null,null);
  assert (select join_code<>code from public.events where id=ev);
  assert public.join_event_by_code(a,'192.0.2.11',code)->>'error'='bad_code';
  select join_code into code from public.events where id=ev;
  assert public.join_event_by_code(a,'192.0.2.11',left(code,4)||' - '||right(code,4))->>'eventId'=ev::text;
  assert public.join_event_by_code(a,'192.0.2.11',code)->>'eventId'=ev::text;
  assert (select count(*) from public.event_members where user_id=a and role='contributor' and event_id=ev)=1;
  for i in 1..5 loop
    assert public.join_event_by_code(d,'192.0.2.12','invalid')->>'error'='bad_code';
  end loop;
  assert public.join_event_by_code(d,'192.0.2.13',code)->>'error'='rate_limited';
  assert public.join_event_by_code(b,'192.0.2.12',code)->>'error'='rate_limited';
  assert public.photo_guest(invite,null,'192.0.2.14',proof,null)#>>'{guest,id}'=ev::text;
  assert (select count(*) from public.event_members where event_id=ev)=2;
  assert public.photo_guest(invite,null,'192.0.2.14',proof,'Guest')->>'eventId'=ev::text;
  perform public.snapestry_action(h,jsonb_build_object('type','pauseInvite','event',ev),null,null);
  assert public.photo_guest(invite,null,'192.0.2.14',proof,null)->>'error'='paused';
  assert public.photo_slot('reserve',ev,ph,null,proof,12,10)->>'error'='forbidden';
  perform public.snapestry_action(h,jsonb_build_object('type','resumeInvite','event',ev),null,null);
  assert public.join_event_by_code(b,'192.0.2.15',code)->>'eventId'=ev::text;
  assert public.join_event_by_code(c,'192.0.2.16',code)->>'error'='seats_full';
  assert public.join_event_by_code(a,'192.0.2.11',code)->>'eventId'=ev::text;
  r:=public.photo_slot('reserve',ev,ph,null,proof,12,10);
  assert public.photo_slot('finish',ev,ph,null,proof,12,null,(r->>'attempt')::uuid,1)->>'state'='complete';
  perform public.snapestry_action(h,jsonb_build_object('type','rotate','event',ev,'id','0'),null,null);
  assert public.photo_guest(invite,null,'192.0.2.14',proof,null)->>'error'='forbidden';
  assert public.photo_slot('reserve',ev,later,null,proof,12,10)->>'error'='forbidden';
  select r2_key into k from public.photos where id=ph;
  assert public.snapestry_action(c,jsonb_build_object('type','snapshot','event',ev),null,null,true)->>'error'='forbidden';
  snap:=(public.snapestry_action(a,jsonb_build_object('type','snapshot','event',ev),null,null,true)->>'eventId')::uuid;
  assert snap is not null;
  update public.events set title='Changed live title' where id=ev;
  r:=public.photo_slot('reserve',ev,later,h,null,12,10);
  assert public.photo_slot('finish',ev,later,h,null,12,null,(r->>'attempt')::uuid,1)->>'state'='complete';
  assert public.photo_slot('get',snap,later,a,null)->>'error'='forbidden';
  assert public.snapestry_action(h,jsonb_build_object('type','deletePhoto','event',ev,'id',ph),null,null)->>'retained'='true';
  perform public.snapestry_action(a,jsonb_build_object('type','leave','event',ev),null,null);
  assert public.photo_slot('get',snap,ph,a,null)->>'full'=k;
  assert public.photo_slot('get',snap,ph,h,null)->>'error'='forbidden';
  delete from public.events where id=ev;
  assert (select source_event_id is null and title='Frozen trip' and jsonb_array_length(photo_refs)=1
    from public.event_snapshots where id=snap);
  assert public.photo_slot('get',snap,ph,a,null)->>'full'=k;
  assert snapestry_private.media_used(k);
  assert not (public.photo_cleanup('{}')::text like '%'||k||'%');
  perform set_config('test.snapshot',snap::text,true);
  perform set_config('test.object',k,true);
end;
$$;
reset role;
set local role authenticated;
do $$
declare snap uuid:=current_setting('test.snapshot')::uuid; state jsonb;
begin
  perform set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
  state:=public.snapestry_view();
  assert state#>>'{events,0,id}'=snap::text and state#>>'{events,0,title}'='Frozen trip';
  assert state::text not like '%photos/%';
  assert (select count(id) from public.event_snapshots where id=snap)=1;
  insert into public.projects(user_id,title,kind,event_ids,pages_json)
    values(auth.uid(),'From snapshot','post',array[snap],'{"pages":[]}');
  perform set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  assert (select count(id) from public.event_snapshots where id=snap)=0;
  assert jsonb_array_length(public.snapestry_view()->'events')=0;
end;
$$;
reset role;
delete from auth.users where id='61000000-0000-4000-8000-000000000002';
do $$
begin
  assert not snapestry_private.media_used(current_setting('test.object'));
  assert exists(select from snapestry_private.media_cleanup where object_key=current_setting('test.object'));
end;
$$;
rollback;
