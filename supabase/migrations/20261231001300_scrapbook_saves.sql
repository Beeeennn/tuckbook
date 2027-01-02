-- Invalidate stale cached documents and prototype journals from before 013.
update tuckbook_private.books
  set book=book||jsonb_build_object('revision',gen_random_uuid())
  where book<>'{}'::jsonb and jsonb_typeof(book)='object';
update public.event_snapshots
  set book=book||jsonb_build_object('revision',gen_random_uuid())
  where book<>'{}'::jsonb and jsonb_typeof(book)='object';

-- Keep both service-only RPC names behind the same account lock as 011.
-- A revision belongs to the design. Preferences, pin and post are independent.
create or replace function public.tuckbook_action(p_user uuid,p_request jsonb,p_guest_hash text,p_address inet,
  p_pre_beta boolean default false,p_code_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  op text:=p_request->>'type';
  ev uuid;
  current_book jsonb;
  refs jsonb;
  frozen boolean;
  field text;
  target text;
  enabled boolean;
  items jsonb;
  next_book jsonb;
  rev uuid;
  result jsonb;
begin
  if (select suspended_at is not null from public.users where id=p_user for update)
    then return '{"error":"suspended"}'; end if;
  if op in ('book','saveBook','photoPreference') then
    if p_user is null then return '{"error":"forbidden"}'; end if;
    begin
      ev:=(p_request->>'event')::uuid;
    exception when invalid_text_representation then return '{"error":"invalid"}';
    end;
    select book,photo_refs into current_book,refs from public.event_snapshots
      where user_id=p_user and id=ev and expires_at>now() for update;
    frozen:=found;
    if not frozen then
      perform 1 from public.events where id=ev and expires_at>now() for update;
      if not found or not exists(select from public.event_members where event_id=ev and user_id=p_user)
        then return '{"error":"forbidden"}'; end if;
      select book into current_book from tuckbook_private.books where user_id=p_user and event_id=ev;
    end if;
    current_book:=coalesce(current_book,'{}'::jsonb);
    if op in ('book','saveBook') then
      if jsonb_typeof(p_request->'book') is distinct from 'object' then return '{"error":"invalid"}'; end if;
      -- Old clients can initialise an empty record only. Never accept an
      -- unversioned replacement of an existing pre-upgrade design.
      if op='book' then
        if current_book<>'{}'::jsonb then return '{"error":"book_conflict"}'; end if;
        next_book:=p_request->'book';
      else
        if p_request->>'baseRevision' is distinct from coalesce(current_book->>'revision','')
          then return '{"error":"book_conflict"}'; end if;
        next_book:=p_request->'book' || jsonb_build_object(
          'fav',coalesce(current_book->>'fav',''),
          'excluded',coalesce(current_book->'excluded','[]'),
          'scrollExcluded',coalesce(current_book->'scrollExcluded','[]'));
      end if;
      rev:=gen_random_uuid();
      next_book:=next_book||jsonb_build_object('revision',rev);
    else
      field:=p_request->>'text';
      target:=p_request->>'id';
      if coalesce(field,'') not in ('fav','excluded','scrollExcluded')
        or coalesce(p_request->>'value','') not in ('on','off') or target is null
        then return '{"error":"invalid"}'; end if;
      if frozen then
        if not coalesce(refs @> jsonb_build_array(jsonb_build_object('id',target)),false)
          then return '{"error":"forbidden"}'; end if;
      elsif not exists(select from public.photos p where p.event_id=ev and p.id::text=target
        and not exists(select from public.reports where reporter_id=p_user and photo_id=p.id)
        and not exists(select from public.blocked_users where blocker_id=p_user and blocked_id=p.uploaded_by))
        then return '{"error":"forbidden"}';
      end if;
      enabled:=p_request->>'value'='on';
      next_book:=current_book;
      if field='fav' then
        if enabled or current_book->>'fav'=target then
          next_book:=current_book||jsonb_build_object('fav',case when enabled then target else '' end);
        end if;
      else
        items:=coalesce(current_book->field,'[]'::jsonb)-target;
        if enabled then items:=items||jsonb_build_array(target); end if;
        next_book:=current_book||jsonb_build_object(field,items);
        if field='excluded' and enabled and current_book->>'fav'=target then
          next_book:=next_book||'{"fav":""}'::jsonb;
        end if;
      end if;
    end if;
    -- Reuse the existing membership checks and preference projection.
    p_request:=jsonb_build_object('type','book','event',ev,'book',next_book);
  end if;
  result:=tuckbook_private.action_before_moderation(p_user,p_request,p_guest_hash,p_address,p_pre_beta,p_code_hash);
  if rev is not null and not (result ? 'error') then
    return result||jsonb_build_object('revision',rev);
  end if;
  return result;
end;
$$;
revoke all on function public.tuckbook_action(uuid,jsonb,text,inet,boolean,text) from public,anon,authenticated;
grant execute on function public.tuckbook_action(uuid,jsonb,text,inet,boolean,text) to service_role;
