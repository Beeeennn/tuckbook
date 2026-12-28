-- Task 1.1. Only the service manages memberships, hashes, uploads, payments,
-- admins and preset publication. No grants to anon, including guest sessions.
create schema snapestry_private;
revoke all on schema snapestry_private from public, anon, authenticated;
grant usage on schema snapestry_private to authenticated;

-- The owner reads membership directly to avoid recursive event_members RLS.
-- The caller cannot supply a user ID. Keep this schema out of the Data API.
create function snapestry_private.my_event_ids()
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select array(
    select m.event_id
    from public.event_members m
    join public.events e on e.id = m.event_id
    where m.user_id = (select auth.uid()) and e.expires_at > now()
  );
$$;
revoke all on function snapestry_private.my_event_ids() from public, anon, authenticated;
grant execute on function snapestry_private.my_event_ids() to authenticated;

create function snapestry_private.touch_project()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function snapestry_private.touch_project() from public, anon, authenticated;
create trigger projects_touch before update on public.projects
  for each row execute function snapestry_private.touch_project();

-- A client may initialise its own profile, never its tier, credits or billing.
grant select, insert (id, display_name, avatar_url, terms_accepted_at),
  update (display_name, avatar_url, terms_accepted_at) on public.users to authenticated;
create policy profile_read on public.users for select to authenticated
  using (id = (select auth.uid()));
create policy profile_create on public.users for insert to authenticated
  with check (id = (select auth.uid()));
create policy profile_edit on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Use explicit column lists when querying these three tables. A wildcard
-- would request pin_hash, guest_session_id or R2 object keys as well.
grant select (id, title, event_date, end_date, country_code, location_city,
  neighbourhood, venue, street_address, postcode, latitude, longitude,
  location_precision, category, photo_limit, pass_count, cap_mode, is_closed,
  created_at, expires_at) on public.events to authenticated;
grant select (id, event_id, user_id, role, remaining_slots, joined_at)
  on public.event_members to authenticated;
grant select (id, event_id, uploaded_by, aspect_ratio, created_at)
  on public.photos to authenticated;

create policy event_read on public.events for select to authenticated
  using (id = any (snapestry_private.my_event_ids()));
create policy member_read on public.event_members for select to authenticated
  using (event_id = any (snapestry_private.my_event_ids()));

-- Allocation, passes, admission and PIN changes require a trusted backend.
grant update (title, event_date, end_date, country_code, location_city, neighbourhood,
  venue, street_address, postcode, latitude, longitude, location_precision,
  category, is_closed) on public.events to authenticated;
create policy event_host_edit on public.events for update to authenticated
  using (exists (
    select 1 from public.event_members m
    where m.event_id = events.id and m.user_id = (select auth.uid()) and m.role = 'host'
  ));
-- UPDATE implicitly reuses USING for WITH CHECK. Event IDs are immutable to clients.

create policy photo_read on public.photos for select to authenticated
  using (
    event_id = any (snapestry_private.my_event_ids())
    and not exists (
      select 1 from public.blocked_users b
      where b.blocker_id = (select auth.uid()) and b.blocked_id = photos.uploaded_by
    )
    and not exists (
      select 1 from public.reports r
      where r.reporter_id = (select auth.uid()) and r.photo_id = photos.id
    )
  );

-- Ownership is independent of role. Composite FKs enforce same-event membership
-- and photo identity. The photos policy also filters blocked/reported images.
grant select, delete, insert (user_id, event_id, photo_id, is_favourite, is_excluded, is_pin_photo),
  update (is_favourite, is_excluded, is_pin_photo)
  on public.user_photo_preferences to authenticated;
create policy own_photo_preferences on public.user_photo_preferences
  for all to authenticated
  using (user_id = (select auth.uid()) and event_id = any (snapestry_private.my_event_ids()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.photos p
      where p.id = user_photo_preferences.photo_id
        and p.event_id = user_photo_preferences.event_id
    )
  );

-- A member can still recover or delete their own work after an event ends.
-- Saving changes requires removing inaccessible event IDs first.
grant select, delete, insert (id, user_id, title, kind, event_ids, pages_json, caption),
  update (title, event_ids, pages_json, caption)
  on public.projects to authenticated;
create policy own_projects on public.projects for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and event_ids <@ snapestry_private.my_event_ids()
  );

grant select on public.purchases to authenticated;
create policy own_purchases on public.purchases for select to authenticated
  using (user_id = (select auth.uid()));

grant select, insert (reporter_id, photo_id, reason) on public.reports to authenticated;
create policy own_reports on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy report_visible_photo on public.reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and exists (select 1 from public.photos p where p.id = reports.photo_id)
  );

grant select, delete, insert (blocker_id, blocked_id) on public.blocked_users to authenticated;
create policy own_blocks on public.blocked_users for all to authenticated
  using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()));

grant select, delete, insert (user_id) on public.print_waitlist to authenticated;
create policy own_print_interest on public.print_waitlist for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on public.public_presets to authenticated;
create policy published_presets on public.public_presets for select to authenticated
  using (
    is_published and (
      tier = 'free' or exists (
        select 1 from public.users u
        where u.id = (select auth.uid()) and u.subscription_tier in ('plus','pro')
          and u.subscription_expires_at > now()
      )
    )
  );
-- Intentionally no client policy of any kind on admin_users or guest_sessions.
