begin;
set local plpgsql.check_asserts=on;
do $$
declare
  h uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid();
  ev uuid:=gen_random_uuid();
  ph uuid:=gen_random_uuid();
  snap uuid;
  dest uuid;
  write_request jsonb;
  pref jsonb;
  rev text;
  saved jsonb;
  field text;
begin
  insert into auth.users(id) values(h),(m);
  insert into public.users(id,display_name) values(h,'Host'),(m,'Member');
  insert into public.events(id,title,event_date,country_code,location_city,pin_hash,cap_mode)
    values(ev,'Save test',current_date,'GB','London','test','overall');
  insert into public.event_members(event_id,user_id,role) values(ev,h,'host'),(ev,m,'contributor');
  insert into public.photos(id,event_id,uploaded_by,r2_key,thumb_r2_key,aspect_ratio,byte_size)
    values(ph,ev,h,'photos/test','thumb/test',1,100);
  set local role service_role;
  snap:=(public.snapestry_action(m,jsonb_build_object('type','snapshot','event',ev),null,null,true)->>'eventId')::uuid;
  assert snap is not null;
  foreach dest in array array[ev,snap] loop
    write_request:=jsonb_build_object('type','saveBook','event',dest,'baseRevision','',
      'book','{"mobileTitle":"Trip","mobilePages":{"0":{"caption":"First"}}}'::jsonb);
    assert public.snapestry_action(m,write_request-'baseRevision',null,null)->>'error'='book_conflict';
    assert tuckbook_private.action_before_moderation(m,write_request,null,null,true,null) ? 'error',
      'a pre-013 backend must not accept versioned writes';
    rev:=public.snapestry_action(m,write_request,null,null,true)->>'revision';
    assert rev is not null, 'save must issue a revision';
    perform set_config('request.jwt.claim.sub',m::text,true);
    set local role authenticated;
    assert exists(select from jsonb_array_elements(public.snapestry_view()->'events') as item
      where item->>'id'=dest::text and item#>>'{book,revision}'=rev), 'member must receive the saved revision';
    set local role service_role;
    assert public.tuckbook_action(m,jsonb_build_object('type','book','event',dest,
      'book',jsonb_build_object('fav',ph)),null,null)->>'error'='book_conflict';
    assert public.snapestry_action(m,write_request,null,null)->>'error'='book_conflict';
    foreach field in array array['fav','scrollExcluded','excluded'] loop
      pref:=jsonb_build_object('type','photoPreference','event',dest,'id',ph,'text',field,'value','on');
      assert public.snapestry_action(m,pref,null,null)='{}'::jsonb;
      assert public.snapestry_action(m,pref,null,null)='{}'::jsonb;
    end loop;
    assert public.snapestry_action(m,pref||'{"text":"mobilePages"}',null,null)->>'error'='invalid';
    assert public.snapestry_action(m,pref||jsonb_build_object('id',gen_random_uuid()),null,null)->>'error'='forbidden';
    if dest=snap then
      assert public.snapestry_action(h,pref,null,null)->>'error'='forbidden';
      select book into saved from public.event_snapshots where id=dest;
    else
      select book into saved from tuckbook_private.books where event_id=dest and user_id=m;
    end if;
    assert saved->>'mobileTitle'='Trip' and saved#>>'{mobilePages,0,caption}'='First';
    assert saved->>'revision'=rev and saved->'scrollExcluded'=jsonb_build_array(ph);
    assert saved->'excluded'=jsonb_build_array(ph);
    assert public.snapestry_action(m,pref||'{"value":"off"}',null,null)='{}'::jsonb;
    assert public.snapestry_action(m,pref||'{"text":"fav"}',null,null)='{}'::jsonb;
    write_request:=write_request||jsonb_build_object('baseRevision',rev);
    assert public.snapestry_action(m,write_request||'{"book":{"mobileDeleted":true,"mobilePages":{},"fav":""}}',null,null)->>'revision'<>rev;
    assert public.snapestry_action(m,write_request,null,null)->>'error'='book_conflict';
    if dest=snap then
      select book into saved from public.event_snapshots where id=dest;
    else
      select book into saved from tuckbook_private.books where event_id=dest and user_id=m;
    end if;
    assert saved->>'fav'=ph::text and saved->'excluded'='[]'::jsonb;
    assert saved->'mobileDeleted'='true'::jsonb and saved->'mobilePages'='{}'::jsonb;
  end loop;
  reset role;
  update public.users set suspended_at=now() where id=m;
  set local role service_role;
  assert public.snapestry_action(m,pref,null,null)->>'error'='suspended';
  assert public.snapestry_action(m,write_request,null,null)->>'error'='suspended';
end;
$$;
rollback;
