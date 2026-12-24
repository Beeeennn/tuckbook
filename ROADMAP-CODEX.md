# Tuckbook — Technical Roadmap (For Codex)

> **Instructions for Codex:** Implement tasks sequentially as requested. Keep TypeScript strictly typed, preserve `src/local.ts` for offline demoing, and run `npm.cmd run verify` after changes. Never expose `service_role` keys or R2 credentials to the frontend.

---

## Architecture & Business Rules Baseline

* **Stack:** React + TypeScript + Vite (web), Expo Router shell (`mobile/app/index.tsx`), Supabase (Postgres, Auth, RLS, Edge Functions), Cloudflare R2 (private bucket, presigned URLs), Stripe (web payments), RevenueCat (Phase 4 mobile IAP).
* **Pricing & Entitlements:**
  * `free`: 2 free events/month (+ 2 exempt past memories), 24 photos/event, 4 contributors + 2 viewers, watermarked standard exports.
  * `event_pass` (£1.99 consumable, stackable): +120 photos/event, unlimited guests, watermark-free HD exports & manual editing for that event.
  * `plus` (£4.99/yr): Watermark-free HD (2160×2700) exports, manual canvas editing, and all templates/fonts across all single and multi-event projects.
  * `pro` (£11.99/yr): Everything in `plus` + 2 monthly Premium Event credits (on top of the 2 free events/month).
  * **Cancellation Rule:** Cancelling `plus` or `pro` preserves all existing 120-photo events and saved projects; only new monthly credits and free-event export unlocks revert.
* **Admin Security Rule:** Never use a user-editable `is_admin` flag or `raw_user_meta_data`. Verify admin access strictly via a server-side `admin_users` table inside Supabase Edge Functions.

---

## Phase 1 — Online Foundation & Pricing Alignment

### Task 1.1: Supabase Schema & Row-Level Security (RLS)

* \[ \] Create SQL migrations for:
  * **Users & Entitlements:** `users` (`subscription_tier`: `'free' | 'plus' | 'pro'`, `subscription_expires_at`, `monthly_pro_credits_used`, `last_payment_at`).
  * **Shared Event Tables:** `events` (`photo_limit`, `pass_count`, `pin_hash`, `cap_mode`, `is_closed`, `expires_at`), `event_members` (`host | contributor | viewer`), `guest_sessions` (`token_hash`, `claimed_by_user_id`), `photos` (`uploaded_by` nullable for ownerless photos, `r2_key`, `thumb_r2_key`, `aspect_ratio`).
  * **Private User Tables:** `user_photo_preferences` (favourites, exclusions), `projects` (multi-event support, `pages_json`), `purchases` (`transaction_id` unique).
  * **Admin & Safety Tables:** `admin_users` (`user_id uuid primary key`, RLS enabled, **zero client write policies**), `reports`, `blocked_users`, `print_waitlist`, `public_presets` (`title`, `tier`: `'free' | 'plus'`, `layout_json`, `is_published`).
* \[ \] Write strict RLS policies so members can only read/write their own `user_photo_preferences` and `projects`—even event hosts must be blocked from querying another member's private work.

### Task 1.2: Pricing & Entitlement Logic Update

* \[ \] Update `src/domain.ts`, local demo rules, and automated tests to match the new model:
  * 2 free events per month (replacing 4 per rolling 30 days) + 2 monthly Pro credits for `pro` users.
  * Unlock watermark-free HD exports and manual editing if the user has `plus`/`pro` OR if the event has a paid `event_pass`.
  * Ensure multi-event scrapbooks/posts unlock cleanly for `plus`/`pro` subscribers without requiring a paid event.

### Task 1.3: Cloudflare R2 Edge Functions & Security

* \[ \] Create Supabase Edge Functions using `aws4fetch` (or S3 SDK) to:
  * Validate user session or guest PIN (with **rate limiting**: max 5 failed PIN attempts per IP per 15 minutes).
  * Atomically reserve a photo slot against the event's `photo_limit` (handling concurrent uploads and retries safely without duplicating photo IDs).
  * Return short-lived presigned `PUT` URLs for uploads and presigned `GET` URLs for viewing.
* \[ \] Ensure client-side JPEG compression strips all EXIF/GPS metadata before uploading to R2.

### Task 1.4: Cloud Adapter (`src/cloud.ts`)

* \[ \] Build `src/cloud.ts` toggled via environment variable (`VITE_USE_CLOUD=true`), keeping `src/local.ts` intact.
* \[ \] Wire up Supabase Email OTP auth, real invite URLs (`/e/[invite_code]`), QR codes, guest uploads, guest-to-account photo claiming (without consuming an extra seat), and automatic draft saving with recovery.

**Phase 1 Acceptance Criteria:** Two-phone end-to-end test passes on hosted HTTPS; failed uploads resume without duplication; RLS blocks cross-user private data access.

---

## Phase 2 — Admin Dashboard & Beta Polish

### Task 2.1: `/admin` Dashboard & Admin Panel

* \[ \] Create a protected `/admin` route in the React app (hidden from non-admins) backed by Supabase Edge Functions that verify `auth.uid()` exists in `admin_users`.
* \[ \] Implement four admin tabs:
  1. **Reports & Moderation:** View reported photos via short-lived presigned R2 URLs with actions: **Dismiss**, **Delete Photo** (deletes from R2 + DB), and **Suspend User**.
  2. **Preset Publisher:** Connect the existing canvas editor's preset saver to `public_presets`, allowing admins to tag layouts as `free` or `plus` and publish/unpublish them live.
  3. **Feedback & Print Interest:** Display user comments, bug reports, and `print_waitlist` sign-ups.
  4. **Usage & Costs:** Display lightweight metrics (total users, weekly events, total photos, estimated R2 GB used, active `plus`/`pro` counts).

### Task 2.2: Recently Deleted & Beta UX

* \[ \] Implement soft-delete (`deleted_at`), a **Recently Deleted** recovery screen, and permanent deletion (freeing R2 storage and event capacity).
* \[ \] Add a concise first-use onboarding flow, low-resolution/blurry crop warnings on export, and improved upload progress/cancel/retry controls.

---

## Phase 3 — Stripe Payments, PDF Export & Retention

### Task 3.1: Stripe Checkout & Webhooks

* \[ \] Build Supabase Edge Functions for Stripe Checkout (supporting Apple Pay & Google Pay) for **Event Pass (£1.99)**, **Plus (£4.99/yr)**, and **Pro (£11.99/yr)**.
* \[ \] Add a required 14-day digital waiver tick-box before checkout for the one-off £1.99 Event Pass.
* \[ \] Implement a verified Stripe Webhook Edge Function to update `purchases`, increment `events.pass_count` / `photo_limit`, and sync `subscription_tier` and monthly Pro credits.
* \[ \] Add a **Manage Subscription** button in Settings linking to the Stripe Customer Portal, plus clear renewal/cancellation disclosures.

### Task 3.2: PDF Export & Scheduled Retention

* \[ \] Add whole-scrapbook multi-page PDF export alongside 4:5 and 9:16 JPEG exports.
* \[ \] Create scheduled Supabase cron/Edge Functions for 30-day expiry warning emails and 5-year auto-deletion of expired events from Postgres and Cloudflare R2.

---

## Phase 4 — Native iOS & Android (Expo)

### Task 4.1: Mobile Shell & Native Bridges

* \[ \] Connect `mobile/app/index.tsx` to production Supabase/R2 and validate HEIC conversion, two-finger canvas gestures, native camera roll saving, and native share sheets on physical iOS and Android devices.
* \[ \] Integrate **RevenueCat SDK** and webhook sync so mobile IAPs and web Stripe subscriptions share the same `users` entitlement state.
* \[ \] Wire up deep links for `/e/[invite_code]` and transactional push notifications.