-- Task 1.4. Profiles, private event work, membership and cloud read model.
-- All writes below are authenticated inside photo-access. No caller-supplied user IDs.
alter table public.events
  add column viewer_invite uuid not null default gen_random_uuid() unique,
  add column pin_version uuid not null default gen_random_uuid(),
  add column ever_closed boolean not null default false,
  add column country_label text;
alter table public.users
  add column dark boolean not null default false,
  add column wifi boolean not null default false,
  add column plain_pins boolean not null default false;
grant select (ever_closed,country_label) on public.events to authenticated;

create table snapestry_private.creations (
  event_id uuid primary key,
  creator uuid not null references public.users on delete cascade,
  kind text not null check(kind in ('free','credit','past')),
  created_at timestamptz not null default now()
);
create index creations_by_user on snapestry_private.creations(creator,kind,created_at);
create table snapestry_private.books (
  user_id uuid not null,
  event_id uuid not null,
  book jsonb not null default '{}',
  primary key(user_id,event_id),
  foreign key(event_id,user_id) references public.event_members(event_id,user_id) on delete cascade
);
revoke all on snapestry_private.books,snapestry_private.creations from public,anon,authenticated;
grant select,insert,update,delete on snapestry_private.books,snapestry_private.creations to service_role;

-- Return only the caller's private work. Never return object keys, hashes or other profiles.
create function public.snapestry_view() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'now',floor(extract(epoch from now())*1000),
    'user',jsonb_build_object(
      'id',u.id,'name',u.display_name,'avatar',coalesce(u.avatar_url,''),
      'dark',u.dark,'wifi',u.wifi,'plainPins',u.plain_pins,
      'subscriptionTier',case when u.subscription_expires_at>now() then u.subscription_tier else 'free' end,
      'subscriptionExpiresAt',to_char(u.subscription_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'proCreditPeriod',to_char(u.pro_credit_period,'YYYY-MM'),
      'monthlyProCreditsUsed',u.monthly_pro_credits_used,
      'past',(select count(*) from snapestry_private.creations where creator=u.id and kind='past'),
      'created',array(select floor(extract(epoch from created_at)*1000)
        from snapestry_private.creations where creator=u.id and kind='free'
        and created_at >= date_trunc('month',now(),'UTC')),
      'notifications','[]'::jsonb,
      'blocked',array(select blocked_id from public.blocked_users where blocker_id=u.id),
      'hidden',array(select photo_id from public.reports where reporter_id=u.id),
      'projects',array(select jsonb_build_object('id',replace(pr.id::text,'-',''),
          'title',pr.title,'kind',initcap(pr.kind),'events',pr.event_ids,'caption',pr.caption,
          'pages',coalesce(pr.pages_json->'pages',pr.pages_json),
          'fromScratch',coalesce(pr.pages_json->'fromScratch','false'::jsonb))
        from public.projects pr where pr.user_id=u.id order by pr.updated_at desc)),
    'events',array(
      select jsonb_build_object(
        'id',e.id,'title',e.title,'tag',e.category,'date',e.event_date,'end',coalesce(e.end_date::text,''),
        'city',e.location_city,'country',coalesce(e.country_label,e.country_code),'venue',coalesce(e.venue,''),
        'address',coalesce(e.street_address,''),'postcode',coalesce(e.postcode,''),
        'lat',e.latitude,'lng',e.longitude,'passes',e.pass_count,'photoLimit',e.photo_limit,
        'mode',e.cap_mode,'closed',e.is_closed,'editable',e.ever_closed or e.is_closed,
        'expires',to_char(e.expires_at at time zone 'UTC','YYYY-MM-DD'),
        'pinVersion',case when me.role='host' then e.pin_version end,
        'links',case when me.role='host' then array[e.upload_invite,e.viewer_invite] else '{}'::uuid[] end,
        'total',(select count(*) from public.photos where event_id=e.id),
        'members',array(select jsonb_build_object('id',coalesce(m.user_id,m.id),
            'name',coalesce(mu.display_name,g.display_name),'role',m.role,
            'guest',m.guest_session_id is not null,'left',m.remaining_slots)
          from public.event_members m left join public.users mu on mu.id=m.user_id
          left join public.guest_sessions g on g.id=m.guest_session_id
          where m.event_id=e.id order by m.joined_at,m.id),
        'photos',array(select jsonb_build_object('id',p.id,'owner',coalesce(p.uploaded_by::text,gm.id::text,''))
          from public.photos p left join public.event_members gm on gm.event_id=p.event_id and gm.guest_session_id=p.guest_session_id
          where p.event_id=e.id
          and not exists(select from public.reports where reporter_id=u.id and photo_id=p.id)
          and not exists(select from public.blocked_users where blocker_id=u.id and blocked_id=p.uploaded_by)
          order by p.created_at,p.id),
        'book',coalesce(b.book,'{}'::jsonb) || jsonb_build_object(
          'fav',coalesce((select photo_id::text from public.user_photo_preferences where event_id=e.id and user_id=u.id and is_favourite),''),
          'pinPhoto',coalesce((select photo_id::text from public.user_photo_preferences where event_id=e.id and user_id=u.id and is_pin_photo),''),
          'excluded',array(select photo_id from public.user_photo_preferences where event_id=e.id and user_id=u.id and is_excluded)))
      from public.events e join public.event_members me on me.event_id=e.id and me.user_id=u.id
      left join snapestry_private.books b on b.event_id=e.id and b.user_id=u.id
      where e.expires_at>now() order by e.created_at desc,e.id))
  from public.users u where u.id=auth.uid();
$$;
revoke all on function public.snapestry_view() from public,anon;
grant execute on function public.snapestry_view() to authenticated;

-- Called with the event locked. Preserve accepted photos and outstanding leases.
create function snapestry_private.redistribute(ev uuid) returns void
language plpgsql set search_path='' as $$
declare available integer;
begin
  delete from snapestry_private.photo_leases where event_id=ev and expires_at<=clock_timestamp();
  select greatest(0,photo_limit - (select count(*) from public.photos where event_id=ev)
    - (select count(*) from snapestry_private.photo_leases where event_id=ev))
    into available from public.events where id=ev;
  with shares as (
    select m.id,row_number() over(order by m.joined_at,m.id) pos,count(*) over() n,
      (select count(*) from snapestry_private.photo_leases where member_id=m.id) held
    from public.event_members m where event_id=ev and role<>'viewer'
  )
  update public.event_members m set remaining_slots=s.held+available/s.n+(s.pos<=available%s.n)::integer
    from shares s where s.id=m.id;
end;
$$;
revoke all on function snapestry_private.redistribute(uuid) from public,anon,authenticated;
grant execute on function snapestry_private.redistribute(uuid) to service_role;

create function public.snapestry_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text := p_request->>'type';
  target text := p_request->>'id';
  val text := p_request->>'value';
  d jsonb := p_request->'details';
  label text := btrim(p_request->>'text');
  ev uuid := (p_request->>'event')::uuid;
  e public.events;
  m public.event_members;
  other public.event_members;
  g public.guest_sessions;
  u public.users;
  chosen text;
  old_book jsonb;
  next_book jsonb;
  period date := date_trunc('month',now() at time zone 'UTC')::date;
  cutoff timestamptz;
  is_plus boolean;
begin
  if op='guestStatus' then
    select * into g from public.guest_sessions where token_hash=p_guest_hash and event_id=ev
      and revoked_at is null and claimed_by_user_id is null;
    if not found then return '{"error":"forbidden"}'; end if;
    select * into e from public.events where id=ev and expires_at>now();
    select * into m from public.event_members where event_id=ev and guest_session_id=g.id;
    if e.id is null or m.id is null then return '{"error":"forbidden"}'; end if;
    return jsonb_build_object('guest',jsonb_build_object(
      'id',ev,'title',e.title,'passes',e.pass_count,'photoLimit',e.photo_limit,'closed',e.is_closed,'mode',e.cap_mode,
      'total',(select count(*) from public.photos where event_id=ev),
      'uploaded',(select count(*) from public.photos where event_id=ev and guest_session_id=g.id),
      'members',jsonb_build_array(jsonb_build_object('id',m.id,'name',g.display_name,
        'role','contributor','guest',true,'left',m.remaining_slots)),'photos','[]'::jsonb));
  end if;
  if p_user is null or op is null then return '{"error":"forbidden"}'; end if;
  if op='register' then
    if label is null or length(label) not between 1 and 80 or val is distinct from 'accepted'
      then return '{"error":"invalid"}'; end if;
    insert into public.users(id,display_name,terms_accepted_at) values(p_user,label,now()) on conflict(id) do nothing;
    return '{}';
  end if;

  select * into u from public.users where id=p_user for update;
  if not found then return '{"error":"forbidden"}'; end if;
  is_plus := u.subscription_tier in ('plus','pro') and coalesce(u.subscription_expires_at>now(),false);
  if op='profile' then
    if label is null or length(label) not between 1 and 80 or
      (coalesce(val,'')<>'' and val not like 'data:image/jpeg;base64,%') then return '{"error":"invalid"}'; end if;
    update public.users set display_name=label,avatar_url=val where id=p_user;
    return '{}';
  elsif op in ('dark','wifi','plainPins') then
    update public.users set dark=case when op='dark' then not dark else dark end,
      wifi=case when op='wifi' then not wifi else wifi end,
      plain_pins=case when op='plainPins' then not plain_pins else plain_pins end
      where id=p_user;
    return '{}';
  elsif op='create' then
    if val='past' then
      if (select count(*) from snapestry_private.creations where creator=p_user and kind='past')>=2
        then return '{"error":"limit"}'; end if;
    elsif val='free' then
      if (select count(*) from snapestry_private.creations where creator=p_user and kind='free'
        and created_at>=date_trunc('month',now(),'UTC'))>=2 then return '{"error":"limit"}'; end if;
    elsif val='credit' then
      if not is_plus or u.subscription_tier<>'pro' or
        (u.pro_credit_period=period and u.monthly_pro_credits_used>=2) then return '{"error":"limit"}'; end if;
      update public.users set monthly_pro_credits_used=case when pro_credit_period=period
        then monthly_pro_credits_used+1 else 1 end, pro_credit_period=period where id=p_user;
    else return '{"error":"limit"}';
    end if;
    insert into public.events(title,event_date,end_date,country_code,country_label,location_city,venue,
        street_address,postcode,latitude,longitude,category,cap_mode,pin_hash,photo_limit,pass_count)
      values(d->>'title',(d->>'date')::date,nullif(d->>'end','')::date,p_request->>'countryCode',
        d->>'country',d->>'city',d->>'venue',d->>'address',d->>'postcode',(d->>'lat')::float,
        (d->>'lng')::float,d->>'tag',d->>'mode',extensions.crypt(p_request->>'pin',extensions.gen_salt('bf',10)),
        case when val='credit' then 120 else 24 end,(val='credit')::integer) returning * into e;
    insert into public.event_members(event_id,user_id,role,remaining_slots) values(e.id,p_user,'host',e.photo_limit);
    insert into snapestry_private.creations(event_id,creator,kind) values(e.id,p_user,val);
    return jsonb_build_object('eventId',e.id,'pinVersion',e.pin_version);
  end if;

  if op='join' then
    if p_address is null or val is null or val !~ '^[0-9]{4}$' then return '{"error":"invalid"}'; end if;
    -- Same rolling window and lock as the Task 1.3 guest exchange.
    perform pg_advisory_xact_lock(1301,hashtext(host(p_address)));
    cutoff := clock_timestamp()-interval '15 minutes';
    delete from snapestry_private.pin_failures where failed_at<=cutoff;
    if (select count(*) from snapestry_private.pin_failures where address=p_address and failed_at>cutoff)>=5
      then return '{"error":"rate_limited"}'; end if;
    select * into e from public.events where upload_invite=target::uuid or viewer_invite=target::uuid for update;
    if not found or e.expires_at<=clock_timestamp() or e.pin_hash not like '$2%'
      or extensions.crypt(val,e.pin_hash) is distinct from e.pin_hash then
      insert into snapestry_private.pin_failures(address) values(p_address);
      return '{"error":"forbidden"}';
    end if;
    if exists(select from public.event_members where event_id=e.id and user_id=p_user)
      then return jsonb_build_object('eventId',e.id); end if;
    chosen := case when e.viewer_invite=target::uuid then 'viewer' else 'contributor' end;
    if e.pass_count=0 and (select count(*) from public.event_members where event_id=e.id
      and (role='viewer')=(chosen='viewer'))>=(case when chosen='viewer' then 2 else 4 end)
      then return '{"error":"full"}'; end if;
    insert into public.event_members(event_id,user_id,role) values(e.id,p_user,chosen);
    if chosen='contributor' then perform snapestry_private.redistribute(e.id); end if;
    return jsonb_build_object('eventId',e.id);
  end if;

  select * into e from public.events where id=ev and expires_at>now() for update;
  if not found then return '{"error":"forbidden"}'; end if;
  select * into m from public.event_members where event_id=ev and user_id=p_user for update;
  if op='claim' then
    select * into g from public.guest_sessions where event_id=ev and token_hash=p_guest_hash for update;
    if not found then return '{"error":"forbidden"}'; end if;
    if g.claimed_by_user_id=p_user and m.id is not null then return jsonb_build_object('eventId',ev); end if;
    if g.revoked_at is not null or g.claimed_by_user_id is not null then return '{"error":"forbidden"}'; end if;
    select * into other from public.event_members where event_id=ev and guest_session_id=g.id for update;
    if not found then return '{"error":"forbidden"}'; end if;
    if exists(select from snapestry_private.photo_leases where member_id=other.id and expires_at>clock_timestamp())
      then return '{"error":"pending"}'; end if;
    -- Keep the guest's allocated seat, join time and remaining allowance.
    update public.photos set uploaded_by=p_user,guest_session_id=null where event_id=ev and guest_session_id=g.id;
    if m.id is null then
      update public.event_members set user_id=p_user,guest_session_id=null where id=other.id;
    else
      update public.event_members set remaining_slots=remaining_slots+other.remaining_slots,
        role=case when role='viewer' then 'contributor' else role end,
        joined_at=least(joined_at,other.joined_at) where id=m.id;
      delete from public.event_members where id=other.id;
    end if;
    update public.guest_sessions set revoked_at=now(),claimed_by_user_id=p_user where id=g.id;
    return jsonb_build_object('eventId',ev);
  end if;
  if m.id is null then return '{"error":"forbidden"}'; end if;

  if op in ('book','postDraft','pinPhoto') then
    select book into old_book from snapestry_private.books where user_id=p_user and event_id=ev;
    old_book := coalesce(old_book,'{}'::jsonb);
    if op='book' then
      next_book := (p_request->'book')-'postDraft'-'pinPhoto';
      if not (e.ever_closed or e.is_closed) then
        next_book := old_book || jsonb_build_object('fav',next_book->'fav','excluded',next_book->'excluded','interest',next_book->'interest');
      elsif not is_plus and e.pass_count=0 then
        next_book := next_book || jsonb_build_object('font',coalesce(old_book->>'font','Georgia'),
          'bg',coalesce(old_book->>'bg','#fff9ec'),'template',case when (next_book->>'template')::int in (0,1)
          then (next_book->>'template')::int else coalesce((old_book->>'template')::int,0) end);
      end if;
      if old_book ? 'postDraft' then next_book := next_book || jsonb_build_object('postDraft',old_book->'postDraft'); end if;
      if old_book ? 'pinPhoto' then next_book := next_book || jsonb_build_object('pinPhoto',old_book->'pinPhoto'); end if;
    elsif op='postDraft' then
      next_book := old_book || jsonb_build_object('postDraft',p_request->'postDraft');
    else
      next_book := old_book || jsonb_build_object('pinPhoto',target);
    end if;
    insert into snapestry_private.books(user_id,event_id,book) values(p_user,ev,next_book)
      on conflict(user_id,event_id) do update set book=excluded.book;
    if op<>'postDraft' then
      delete from public.user_photo_preferences where user_id=p_user and event_id=ev;
      insert into public.user_photo_preferences(user_id,event_id,photo_id,is_favourite,is_excluded,is_pin_photo)
        select p_user,ev,p.id,coalesce(next_book->>'fav'=p.id::text,false),
          coalesce((next_book->'excluded') ? p.id::text,false),coalesce(next_book->>'pinPhoto'=p.id::text,false)
        from public.photos p where p.event_id=ev and (next_book->>'fav'=p.id::text
          or next_book->>'pinPhoto'=p.id::text or (next_book->'excluded') ? p.id::text);
    end if;
    if coalesce((next_book->>'interest')::boolean,false) then
      insert into public.print_waitlist(user_id) values(p_user) on conflict do nothing;
    end if;
  elsif op='leave' then
    delete from public.event_members where id=m.id;
    if m.role<>'viewer' then perform snapestry_private.redistribute(ev); end if;
    if m.role='host' then
      update public.events set viewer_invite=gen_random_uuid(),upload_invite=gen_random_uuid() where id=ev;
    end if;
  elsif m.role<>'host' then return '{"error":"forbidden"}';
  elsif op='close' then
    update public.events set is_closed=not is_closed,ever_closed=true where id=ev;
  elsif op='rotate' and target='pin' then
    update public.events set pin_hash=extensions.crypt(p_request->>'pin',extensions.gen_salt('bf',10)),
      pin_version=gen_random_uuid() where id=ev returning * into e;
    return jsonb_build_object('eventId',e.id,'pinVersion',e.pin_version);
  elsif op='rotate' and target in ('0','1') then
    if target='0' then update public.events set upload_invite=gen_random_uuid() where id=ev;
    else update public.events set viewer_invite=gen_random_uuid() where id=ev; end if;
  elsif op='edit' then
    update public.events set title=d->>'title',event_date=(d->>'date')::date,
      end_date=nullif(d->>'end','')::date,country_code=p_request->>'countryCode',country_label=d->>'country',
      location_city=d->>'city',venue=d->>'venue',street_address=d->>'address',postcode=d->>'postcode',
      latitude=(d->>'lat')::float,longitude=(d->>'lng')::float,category=d->>'tag',cap_mode=d->>'mode' where id=ev;
    if e.cap_mode<>d->>'mode' then perform snapestry_private.redistribute(ev); end if;
  elsif op in ('remove','role') then
    select * into other from public.event_members where event_id=ev and id<>m.id
      and coalesce(user_id,id)=target::uuid for update;
    if not found then return '{"error":"forbidden"}'; end if;
    if op='remove' then
      update public.guest_sessions set revoked_at=now() where id=other.guest_session_id;
      delete from public.event_members where id=other.id;
    else
      if other.guest_session_id is not null then return '{"error":"forbidden"}'; end if;
      chosen := case when other.role='viewer' then 'contributor' else 'viewer' end;
      if e.pass_count=0 and (select count(*) from public.event_members where event_id=ev
        and (role='viewer')=(chosen='viewer'))>=(case when chosen='viewer' then 2 else 4 end)
        then return '{"error":"full"}'; end if;
      delete from snapestry_private.photo_leases where member_id=other.id;
      update public.event_members set role=chosen,remaining_slots=0 where id=other.id;
    end if;
    if op='role' or other.role<>'viewer' then perform snapestry_private.redistribute(ev); end if;
  else return '{"error":"invalid"}';
  end if;
  return '{}';
end;
$$;
revoke all on function public.snapestry_action(uuid,jsonb,text,inet) from public,anon,authenticated;
grant execute on function public.snapestry_action(uuid,jsonb,text,inet) to service_role;
