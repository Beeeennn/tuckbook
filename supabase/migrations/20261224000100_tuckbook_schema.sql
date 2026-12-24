-- Task 1.1. Apply on a Supabase database. The second migration grants client access.
-- Email and login credentials stay in auth.users. Clients can create their own
-- profile using the default ID and server-controlled entitlement defaults.
create table public.users (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  avatar_url text,
  terms_accepted_at timestamptz,
  subscription_tier text not null default 'free'
    check (subscription_tier in ('free', 'plus', 'pro')),
  subscription_expires_at timestamptz,
  monthly_pro_credits_used integer not null default 0 check (monthly_pro_credits_used >= 0),
  pro_credit_period date,
  last_payment_at timestamptz,
  created_at timestamptz not null default now()
);

-- The host is the unique host role in event_members. A hostless event can
-- survive a departure. Photo limits are stored independently of subscriptions.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  event_date date not null,
  end_date date check (end_date >= event_date),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  location_city text not null,
  neighbourhood text,
  venue text,
  street_address text,
  postcode text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location_precision text not null default 'city'
    check (location_precision in ('city', 'postcode', 'address', 'pin')),
  category text not null default 'Other'
    check (category in ('Trip','Holiday','Birthday','Night Out','Family','Other')),
  photo_limit integer not null default 24 check (photo_limit > 0),
  pass_count integer not null default 0 check (pass_count >= 0),
  pin_hash text not null check (btrim(pin_hash) <> ''),
  cap_mode text not null default 'person' check (cap_mode in ('person', 'overall')),
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 years'),
  check (expires_at > created_at)
);
create index events_expiry_idx on public.events (expires_at);

create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  token_hash text not null unique check (btrim(token_hash) <> ''),
  claimed_by_user_id uuid references public.users on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, id),
  check (claimed_by_user_id is null or revoked_at is not null)
);

create table public.event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid references public.users on delete cascade,
  guest_session_id uuid,
  role text not null check (role in ('host','contributor','viewer')),
  remaining_slots integer not null default 0 check (remaining_slots >= 0),
  joined_at timestamptz not null default now(),
  foreign key (event_id, guest_session_id)
    references public.guest_sessions(event_id, id) on delete cascade,
  check (num_nonnulls(user_id, guest_session_id) = 1),
  check (guest_session_id is null or role = 'contributor'),
  check (role <> 'viewer' or remaining_slots = 0),
  unique (event_id, user_id),
  unique (event_id, guest_session_id)
);
create unique index one_host_per_event on public.event_members (event_id) where role = 'host';
create index memberships_by_user on public.event_members (user_id, event_id);

-- Leaving an event keeps the photo. Deleting an account clears attribution.
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  uploaded_by uuid references public.users on delete set null,
  guest_session_id uuid,
  r2_key text not null unique check (btrim(r2_key) <> ''),
  thumb_r2_key text not null unique check (btrim(thumb_r2_key) <> ''),
  aspect_ratio numeric not null check (aspect_ratio > 0 and aspect_ratio < 'Infinity'::numeric),
  created_at timestamptz not null default now(),
  foreign key (event_id, guest_session_id)
    references public.guest_sessions(event_id, id) on delete set null (guest_session_id),
  check (num_nonnulls(uploaded_by, guest_session_id) <= 1),
  check (r2_key <> thumb_r2_key),
  unique (event_id, id)
);
create index photos_by_event_date on public.photos (event_id, created_at);
create index photos_by_uploader on public.photos (uploaded_by);

create table public.user_photo_preferences (
  user_id uuid not null default auth.uid(),
  event_id uuid not null,
  photo_id uuid not null,
  is_favourite boolean not null default false,
  is_excluded boolean not null default false,
  is_pin_photo boolean not null default false,
  primary key (user_id, photo_id),
  foreign key (event_id, user_id)
    references public.event_members(event_id, user_id) on delete cascade,
  foreign key (event_id, photo_id)
    references public.photos(event_id, id) on delete cascade,
  check (not is_excluded or (not is_favourite and not is_pin_photo))
);
create unique index one_favourite_per_member_event
  on public.user_photo_preferences (user_id, event_id) where is_favourite;
create unique index one_pin_per_member_event
  on public.user_photo_preferences (user_id, event_id) where is_pin_photo;
create index preferences_by_photo on public.user_photo_preferences (event_id, photo_id);

-- A private document can outlive a source event. Its references never grant
-- access to shared photos. Validate the set of source events on every write.
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users on delete cascade,
  title text not null check (btrim(title) <> ''),
  kind text not null check (kind in ('scrapbook','post')),
  event_ids uuid[] not null check (cardinality(event_ids) > 0 and array_ndims(event_ids) = 1),
  pages_json jsonb not null default '[]'::jsonb check (jsonb_typeof(pages_json) = 'array'),
  caption text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_by_owner on public.projects (user_id, updated_at desc);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users on delete set null,
  event_id uuid references public.events on delete set null,
  product text not null check (product in ('event_pass', 'plus', 'pro')),
  provider text not null check (provider in ('stripe','revenuecat')),
  transaction_id text not null unique check (btrim(transaction_id) <> ''),
  status text not null check (status in ('pending','verified','refunded','revoked','failed')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (product = 'event_pass' or event_id is null)
);
create index purchases_by_user on public.purchases (user_id);
create index purchases_by_event on public.purchases (event_id);

-- No client policies or grants. Only trusted server code checks this table.
create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.users on delete cascade,
  photo_id uuid not null references public.photos on delete cascade,
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'open' check (status in ('open','dismissed','resolved')),
  created_at timestamptz not null default now(),
  unique (reporter_id, photo_id)
);
create index reports_by_photo on public.reports (photo_id);

create table public.blocked_users (
  blocker_id uuid not null default auth.uid() references public.users on delete cascade,
  blocked_id uuid not null references public.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.print_waitlist (
  user_id uuid primary key default auth.uid() references public.users on delete cascade,
  created_at timestamptz not null default now()
);

create table public.public_presets (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  tier text not null default 'free' check (tier in ('free','plus')),
  layout_json jsonb not null check (jsonb_typeof(layout_json) = 'object'),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

-- Explicitly remove any default API grants (including TRUNCATE, which bypasses RLS).
alter table public.users enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.photos enable row level security;
alter table public.user_photo_preferences enable row level security;
alter table public.projects enable row level security;
alter table public.purchases enable row level security;
alter table public.admin_users enable row level security;
alter table public.reports enable row level security;
alter table public.blocked_users enable row level security;
alter table public.print_waitlist enable row level security;
alter table public.public_presets enable row level security;

revoke all on public.users, public.events, public.event_members, public.guest_sessions,
  public.photos, public.user_photo_preferences, public.projects, public.purchases,
  public.admin_users, public.reports, public.blocked_users, public.print_waitlist,
  public.public_presets from public, anon, authenticated;

grant select, insert, update, delete on public.users, public.events, public.event_members,
  public.guest_sessions, public.photos, public.user_photo_preferences, public.projects,
  public.purchases, public.admin_users, public.reports, public.blocked_users,
  public.print_waitlist, public.public_presets to service_role;
