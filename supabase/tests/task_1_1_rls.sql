-- Run as postgres in the Supabase SQL Editor on a fresh test project.
-- Run the entire file together. Any failed expectation raises an error.
begin;

do $$
declare
  t text;
begin
  foreach t in array array['users','events','event_members','guest_sessions',
    'photos','user_photo_preferences','projects','purchases','admin_users',
    'reports','blocked_users','print_waitlist','public_presets']
  loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass)
      or has_any_column_privilege('anon', 'public.' || t, 'select,insert,update')
      or has_table_privilege('anon', 'public.' || t, 'delete,truncate') then
      raise exception 'RLS or anon access failure for %', t;
    end if;
  end loop;

  if exists (select 1 from pg_policies where schemaname = 'public'
             and tablename in ('admin_users','guest_sessions'))
     or has_table_privilege('authenticated','public.admin_users','select,insert,update,delete,truncate')
     or has_column_privilege('authenticated','public.events','pin_hash','select')
     or has_column_privilege('authenticated','public.photos','r2_key','select')
     or has_column_privilege('authenticated','public.guest_sessions','token_hash','select')
     or has_any_column_privilege('authenticated','public.purchases','insert,update')
     or has_column_privilege('authenticated','public.events','pass_count','update')
     or has_column_privilege('authenticated','public.users','subscription_tier','insert,update')
  then raise exception 'Privileged data or writes exposed'; end if;
end;
$$;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003');
insert into public.users (id, display_name) values
  ('10000000-0000-4000-8000-000000000001', 'Test host'),
  ('10000000-0000-4000-8000-000000000002', 'Test viewer'),
  ('10000000-0000-4000-8000-000000000003', 'Test outsider');
insert into public.events
  (id, title, event_date, country_code, location_city, latitude, longitude, pin_hash)
values
  ('20000000-0000-4000-8000-000000000001','First',current_date,'GB','London',51.5,0,'test-only'),
  ('20000000-0000-4000-8000-000000000002','Second',current_date,'GB','York',54,-1,'test-only');
insert into public.event_members (event_id,user_id,role) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','host'),
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','viewer'),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','contributor');
insert into public.photos (id,event_id,uploaded_by,r2_key,thumb_r2_key,aspect_ratio,byte_size) values
  ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001','test/1','test/thumb1',1,1234),
  ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',
   null,'test/2','test/thumb2',1,1234);

-- Switch away from the privileged SQL Editor role before testing policies.
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
insert into public.user_photo_preferences (event_id,photo_id,is_favourite)
  values ('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true);
insert into public.projects (title,kind,event_ids)
  values ('My private book','scrapbook',
          '{20000000-0000-4000-8000-000000000001,20000000-0000-4000-8000-000000000002}');
update public.projects set caption = 'Only the viewer sees this';
update public.user_photo_preferences set is_pin_photo = true;
do $$
begin
  if (select count(*) from public.projects where caption = 'Only the viewer sees this') <> 1
    or (select count(*) from public.user_photo_preferences where is_pin_photo) <> 1
    or (select count(id) from public.photos) <> 2
  then raise exception 'Member could not read or edit their own work'; end if;

  update public.events set title = 'Viewer edited event';
  if found then raise exception 'Viewer edited event'; end if;
  begin
    insert into public.user_photo_preferences (event_id,photo_id,is_favourite)
      values ('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',true);
    raise exception 'Duplicate favourite accepted';
  exception when unique_violation then null;
  end;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  if (select count(id) from public.events) <> 1 or (select count(id) from public.photos) <> 2
    then raise exception 'Incorrect shared access'; end if;
  update public.events set title = 'Host edited event';
  if not found then raise exception 'Host could not edit their event'; end if;

  if exists (select 1 from public.projects) or exists (select 1 from public.user_photo_preferences)
    then raise exception 'Host read private work'; end if;
  update public.projects set title = 'Changed';
  if found then raise exception 'Host edited a private project'; end if;
  update public.user_photo_preferences set is_pin_photo = false;
  if found then raise exception 'Host edited private preferences'; end if;
  delete from public.projects;
  if found then raise exception 'Host deleted a private project'; end if;
  delete from public.user_photo_preferences;
  if found then raise exception 'Host deleted private preferences'; end if;

  begin
    insert into public.projects (user_id,title,kind,event_ids)
      values ('10000000-0000-4000-8000-000000000002','Forged','post',
              '{20000000-0000-4000-8000-000000000001}');
    raise exception 'Host forged project ownership';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_photo_preferences (user_id,event_id,photo_id)
      values ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',
              '30000000-0000-4000-8000-000000000002');
    raise exception 'Host forged preference ownership';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.admin_users (user_id) values (auth.uid());
    raise exception 'Client granted itself admin access';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}';
do $$
begin
  if exists (select id from public.events) or exists (select id from public.photos)
    or exists (select id from public.event_members) or exists (select 1 from public.projects)
    or exists (select 1 from public.user_photo_preferences)
  then raise exception 'Outsider read restricted data'; end if;
  begin
    insert into public.projects (title,kind,event_ids) values
      ('Unrelated','post','{20000000-0000-4000-8000-000000000001}');
    raise exception 'Non-member used an inaccessible event';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$
begin
  delete from public.projects;
  if not found then raise exception 'Owner could not delete project'; end if;
  delete from public.user_photo_preferences;
  if not found then raise exception 'Owner could not delete preference'; end if;
end;
$$;
reset role;
rollback;
select 'Task 1.1 RLS checks passed. Test data rolled back.' as result;
