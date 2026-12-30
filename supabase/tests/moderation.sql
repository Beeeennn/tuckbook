-- Run together as postgres on a disposable development database.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  h uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid();
  ev uuid:=gen_random_uuid();
  ph uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  kept uuid:=gen_random_uuid();
  pending uuid:=gen_random_uuid();
  lease uuid;
  report uuid;
  snap uuid;
  result jsonb;
  op text;
begin
  assert has_schema_privilege('authenticated','tuckbook_private','usage');
  assert has_schema_privilege('service_role','tuckbook_private','usage');
  assert not has_schema_privilege('anon','tuckbook_private','usage');
  assert has_function_privilege('authenticated','tuckbook_private.can_write()','execute');
  assert not has_function_privilege('anon','tuckbook_private.can_write()','execute');
  assert exists(select from pg_catalog.pg_proc
    where oid='tuckbook_private.can_write()'::regprocedure and prosecdef
      and provolatile='s' and proconfig @> array['search_path=""']);
  assert not has_function_privilege('authenticated','public.moderate(uuid,text,uuid,boolean,integer)','execute');
  assert not has_function_privilege('anon','public.moderate(uuid,text,uuid,boolean,integer)','execute');
  foreach op in array array[
    'public.tuckbook_action(uuid,jsonb,text,inet,boolean,text)',
    'public.snapestry_action(uuid,jsonb,text,inet,boolean,text)',
    'tuckbook_private.action_before_moderation(uuid,jsonb,text,inet,boolean,text)'
  ] loop
    assert has_function_privilege('service_role',op,'execute');
    assert not has_function_privilege('authenticated',op,'execute');
    assert not has_function_privilege('anon',op,'execute');
  end loop;
  foreach op in array array['public.tuckbook_view()','public.snapestry_view()'] loop
    assert has_function_privilege('authenticated',op,'execute');
    assert not has_function_privilege('anon',op,'execute');
  end loop;
  assert not has_any_column_privilege('authenticated','public.admin_users','select,insert,update');
  assert not has_column_privilege('authenticated','public.users','suspended_at','insert,update');
  assert not has_column_privilege('authenticated','public.reports','object_key','select,insert,update');
  assert not has_column_privilege('authenticated','public.reports','status','insert,update');
  assert not has_table_privilege('authenticated','public.reports','delete');
  assert not has_any_column_privilege('authenticated','public.blocked_users','update');
  assert has_column_privilege('authenticated','public.reports','note','insert');
  assert has_table_privilege('authenticated','public.blocked_users','delete');
  insert into auth.users(id) values(h),(m),(a);
  insert into public.users(id,display_name) values(h,'Host'),(m,'Member'),(a,'Reviewer');
  insert into public.admin_users(user_id) values(a);
  insert into public.events(id,title,event_date,country_code,location_city,pin_hash,cap_mode)
    values(ev,'Safety test',current_date,'GB','London','test','overall');
  insert into public.event_members(event_id,user_id,role) values(ev,h,'host'),(ev,m,'contributor');
  insert into public.photos(id,event_id,uploaded_by,r2_key,thumb_r2_key,aspect_ratio,byte_size)
    values(ph,ev,h,'photos/test','thumb/test',1,100),(other,ev,h,'photos/other','thumb/other',1,100),
      (kept,ev,m,'photos/kept','thumb/kept',1,100);
  insert into public.projects(user_id,title,kind,event_ids,caption,pages_json)
    values(m,'Private','post',array[ev],'private text','{"pages":[]}');
  set local role service_role;
  snap:=(public.snapestry_action(m,jsonb_build_object('type','snapshot','event',ev),null,null,true)->>'eventId')::uuid;
  assert snap is not null;
  foreach op in array array['list','view','dismiss','remove','suspend','unsuspend'] loop
    assert public.moderate(null,op)->>'error'='forbidden';
    assert public.moderate(m,op)->>'error'='forbidden';
    assert public.moderate(h,op)->>'error'='forbidden';
  end loop;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    insert into public.reports(photo_id,reason) values(ph,'privacy');
    raise exception 'Non-member could report';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',m::text,true);
  assert tuckbook_private.can_write();
  begin
    insert into public.reports(photo_id,reporter_id,reason) values(ph,h,'privacy');
    raise exception 'Spoofed reporter';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.reports(photo_id,reason) values(ph,'bad');
    raise exception 'Invalid category';
  exception when check_violation then null; end;
  begin
    insert into public.reports(photo_id,reason,note) values(ph,'privacy',repeat('x',501));
    raise exception 'Oversized note';
  exception when check_violation then null; end;
  insert into public.reports(photo_id,reason,note) values(ph,'privacy','Please review') on conflict (id) do nothing;
  insert into public.reports(photo_id,reason) values(ph,'other') on conflict (id) do nothing;
  assert (select count(id) from public.reports where event_id=ev)=1;
  select id into report from public.reports where photo_id=ph;
  assert not exists(select id from public.photos where id=ph);
  begin
    insert into public.blocked_users(blocker_id,blocked_id) values(h,m);
    raise exception 'Spoofed block';
  exception when insufficient_privilege then null; end;
  insert into public.blocked_users(blocked_id) values(h) on conflict(blocker_id,blocked_id) do nothing;
  begin
    insert into public.reports(photo_id,reason) values(other,'privacy');
    raise exception 'Could report a blocked photo';
  exception when insufficient_privilege then null; end;
  assert (select count(id) from public.photos where event_id=ev)=1;
  assert jsonb_array_length(public.snapestry_view()#>'{events,0,photos}')=1;
  assert public.snapestry_view()=public.tuckbook_view();
  assert public.snapestry_view()#>>'{user,id}'=m::text;
  perform set_config('request.jwt.claim.sub',h::text,true);
  assert public.snapestry_view()#>>'{user,id}'=h::text;
  assert not exists(select id from public.reports);
  assert not exists(select from public.blocked_users);
  assert not exists(select from public.projects);
  delete from public.blocked_users where blocker_id=m;
  assert not found;
  assert (select count(id) from public.photos where event_id=ev)=3;
  set local role service_role;
  assert public.photo_slot('get',ev,ph,m,null)->>'error'='forbidden';
  assert public.photo_slot('get',ev,other,m,null)->>'error'='forbidden';
  assert public.photo_slot('get',ev,other,h,null)->>'full'='photos/other';
  assert public.photo_slot('bulk',ev,other,m,null)->>'error'='plan_required';
  result:=public.tuckbook_action(m,jsonb_build_object('type','snapshot','event',ev),null,null,true);
  assert (select jsonb_array_length(photo_refs) from public.event_snapshots where id=(result->>'eventId')::uuid)=1;
  result:=public.moderate(a,'list');
  assert result#>>'{items,0,note}'='Please review' and not result->'items'->0 ? 'object_key';
  assert result::text not like '%private text%';
  assert public.moderate(a,'view',report)->>'full'='photos/test';
  lease:=(public.photo_slot('reserve',ev,pending,h,null,100,20)->>'attempt')::uuid;
  assert lease is not null;
  assert public.moderate(a,'suspend',report)->>'ok'='true';
  assert public.photo_slot('reserve',ev,gen_random_uuid(),h,null,100,20)->>'error'='suspended';
  assert public.photo_slot('inspect',ev,pending,h,null,null,null,lease)->>'error'='suspended';
  assert public.photo_slot('finish',ev,pending,h,null,100,null,lease,1)->>'error'='suspended';
  assert public.join_event_by_code(h,'192.0.2.1','00000000')->>'error'='suspended';
  assert public.tuckbook_action(h,'{"type":"join"}',null,null)->>'error'='suspended';
  assert public.tuckbook_action(h,jsonb_build_object('type','close','event',ev),null,null)->>'error'='suspended';
  assert public.snapestry_action(h,'{"type":"join"}',null,null)->>'error'='suspended';
  assert public.snapestry_action(h,jsonb_build_object('type','close','event',ev),null,null)->>'error'='suspended';
  set local role authenticated;
  assert not tuckbook_private.can_write();
  update public.events set title='Suspended edit' where id=ev;
  assert not found;
  begin
    insert into public.projects(title,kind,event_ids) values('Suspended project','post',array[ev]);
    raise exception 'Suspended account wrote project';
  exception when insufficient_privilege then null; end;
  set local role service_role;
  assert public.moderate(a,'unsuspend',report)->>'ok'='true';
  assert public.photo_slot('inspect',ev,pending,h,null,null,null,lease)->>'state'='pending';
  assert public.moderate(a,'remove',report)->>'ok'='true';
  assert public.photo_slot('reserve',ev,ph,h,null,100,20)->>'error'='conflict';
  assert public.moderate(a,'dismiss',report)->>'error'='resolved';
  assert exists(select from public.reports where id=report and reviewed_by=a and reviewed_at is not null and status='removed');
  assert public.photo_slot('get',snap,ph,m,null)->>'error'='forbidden';
  assert public.photo_slot('get',snap,kept,m,null)->>'full'='photos/kept';
  assert public.photo_slot('get',snap,kept,a,null)->>'error'='forbidden';
  assert exists(select from public.projects where user_id=m and caption='private text');
  assert exists(select from tuckbook_private.media_cleanup where object_key='photos/test');
  assert (select byte_size_total from public.events where id=ev)=200;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',m::text,true);
  delete from public.blocked_users where blocked_id=h;
  assert found;
  insert into public.reports(photo_id,reason) values(other,'harassment');
  select id into report from public.reports where photo_id=other;
  set local role service_role;
  assert public.moderate(a,'dismiss',report)->>'ok'='true';
  assert exists(select from public.reports where id=report and status='dismissed' and reviewed_by=a and reviewed_at is not null);
  assert public.photo_slot('get',ev,other,m,null)->>'error'='forbidden';
  assert public.photo_slot('get',ev,other,h,null)->>'full'='photos/other';
  assert jsonb_array_length(public.moderate(a,'list',null,true)->'items')>=2;
  -- Ordinary deletion retains a snapshot, but cannot evade later safety removal.
  insert into public.reports(reporter_id,photo_id,reason) values(m,kept,'unsafe') returning id into report;
  assert public.snapestry_action(h,jsonb_build_object('type','deletePhoto','event',ev,'id',kept),null,null)->>'retained'='true';
  assert public.moderate(a,'view',report)->>'full'='photos/kept';
  assert public.moderate(a,'remove',report)->>'ok'='true';
  assert not tuckbook_private.media_used('photos/kept');
  assert public.photo_slot('get',snap,other,m,null)->>'full'='photos/other';
  reset role;
end;
$$;
rollback;
