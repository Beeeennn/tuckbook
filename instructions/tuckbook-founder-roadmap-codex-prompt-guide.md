# Tuckbook — Founder Roadmap & Prompt Guide

**Strategy:** Launch as a **mobile-first web app with Stripe** first (\~£57/yr fixed costs), validate with real users, and ship native iOS/Android apps in Phase 4 once revenue justifies store fees.

**Pricing Model:**

* **Free:** 2 events/month, 24 photos/event, 4 contributors + 2 viewers, watermarked exports.
* **Event Pass (£1.99 one-off, stackable):** +120 photos, unlimited guests, and watermark-free HD exports for that event.
* **Tuckbook Plus (£4.99/yr):** Watermark-free HD exports, manual canvas editing, and all templates/fonts across all single and multi-event projects.
* **Tuckbook Pro (£11.99/yr):** Everything in Plus + **2 free Premium Event credits per month** (on top of the 2 free events/month).

---

## How to Prompt Codex Using `ROADMAP-CODEX.md`

Keep both `SPEC.md` and `ROADMAP-CODEX.md` in the root of your repository. **Never ask Codex to build an entire phase in one giant prompt**—break it down task by task so you can test as you go.

### Copy-Paste Prompt Templates

**1. Starting a specific task:**

> Read `ROADMAP-CODEX.md` and `SPEC.md`. Implement **Task \[e.g., 1.1: Supabase Schema & RLS\]** only. Do not touch `src/local.ts` or break the existing local demo. After writing the code, tell me any environment variables or manual steps I need to run.

**2. Updating pricing & entitlements:**

> Read `ROADMAP-CODEX.md` Section 1.2 and `SPEC.md` Section 3. Update the pricing, event creation limits (2 free/month + 2 monthly Pro credits), and watermark/HD entitlement logic across the app and tests. Run `npm.cmd run verify` and fix any broken tests.

**3. Building the Admin Dashboard:**

> Read `ROADMAP-CODEX.md` Section 2.1. Build the `/admin` dashboard and its Supabase Edge Functions. Make sure admin verification strictly checks the `admin_users` table server-side and never exposes `service_role` keys to the client.

**4. Reviewing before moving on:**

> Review the changes we just made against the acceptance criteria in `ROADMAP-CODEX.md` for Phase \[X\]. List any missing edge cases, security risks, or broken tests.

---

## Phase 1 — Online Foundation & Two-Phone Test (£0)

**Milestone:** Two people on separate phones join the same event (one via QR/PIN without an account), upload photos, and build separate private scrapbooks without seeing each other's edits.

### Your Manual Tasks

* \[ \] **Create Supabase project (Free):** Copy your Project URL, `anon` key, and `service_role` key into your local `.env` file.
* \[ \] **Create Cloudflare R2 bucket (Free 10 GB):** Pick **EU jurisdiction**, configure CORS for browser uploads, generate an S3 API token (Access Key + Secret), and set a **£10/mo billing alert**.
* \[ \] **Paste R2 secrets into Supabase:** Add your R2 endpoint, bucket name, and S3 keys to Supabase Edge Function secrets.
* \[ \] **Set up free HTTPS hosting:** Connect your GitHub repo to **Vercel** or **Cloudflare Pages** and add your public environment variables.
* \[ \] **Run the Two-Phone Test:** Host creates event → Guest scans QR, enters PIN, uploads photos → Guest claims account → Both build different private scrapbooks and export.
* \[ \] **Keep Supabase awake:** Open the live app once every few days so the free database doesn't pause after 7 days of inactivity.

*(Hand Codex **Phase 1** in `ROADMAP-CODEX.md`: Schema + RLS, updated pricing rules, R2 Edge Functions, EXIF stripping, and `src/cloud.ts`.)*

---

## Phase 2 — Private Web Beta & Admin Panel (\~£10/yr)

**Milestone:** 20–30 friends and family use Tuckbook independently at real events, and you can moderate reports and publish new templates from `/admin`.

### Your Manual Tasks

* \[ \] **Buy your domain (\~£10/yr):** Register `tuckbook.app` (or `.co`) on Cloudflare Registrar and point it to your web host.
* \[ \] **Set up support email & SMTP:** Create `support@tuckbook.app` via Cloudflare Email Routing and connect a free **Resend** account (3,000 emails/mo) to Supabase so OTP login emails don't hit spam.
* \[ \] **Grant yourself admin access:** After signing up with your own email, insert your `user_id` into the `admin_users` table via the Supabase SQL Editor.
* \[ \] **Recruit 20–30 testers:** Run 2–3 real events (parties, trips, dinners), review any reports in `/admin`, and publish 2–3 new scrapbook presets via the Admin Preset Publisher.

*(Hand Codex **Phase 2** in `ROADMAP-CODEX.md`: `/admin` dashboard, Preset Publisher, Recently Deleted, and beta UX polish.)*

---

## Phase 3 — Public Web Launch & Stripe (\~£47/yr)

**Milestone:** Open Tuckbook to the public, accept real payments, and comply with UK law.

### Your Manual Tasks

* \[ \] **UK Trademark check (free, 2 mins):** Search *Tuckbook* on GOV.UK (UK IPO) under Classes 9 (apps), 42 (software), and 16 (printed books).
* \[ \] **UK ICO Data Protection Fee:** Register at `ico.org.uk/fee` (Tier 1: **£47/yr** via Direct Debit) before letting strangers sign up.
* \[ \] **UK Online Safety Act:** Complete and save Ofcom's short **Illegal Content Risk Assessment** for small services.
* \[ \] **Stripe UK setup:** Create your three products (**£1.99 Event Pass**, **£4.99/yr Plus**, **£11.99/yr Pro**). Enable **Stripe's renewal reminder emails** and **Customer Portal** to comply with UK DMCCA subscription rules.
* \[ \] **Publish legal pages:** Add Privacy Policy (including 5-year auto-deletion and Supabase/R2/Stripe disclosures) and Terms of Service.
* \[ \] **Launch & track tax:** Promote on TikTok/Instagram/WhatsApp and track gross revenue against the **£1,000/yr HMRC trading allowance**.

*(Hand Codex **Phase 3** in `ROADMAP-CODEX.md`: Stripe Checkout + webhooks, Customer Portal link, whole-scrapbook PDF export, and 5-year retention cron jobs.)*

---

## Phase 4 — Native iOS & Android (Post-Validation, \~£99)

**Milestone:** Ship Tuckbook on the App Store and Google Play once web revenue validates demand.

### Your Manual Tasks

* \[ \] **Developer accounts:** Enrol in **Apple Developer Program (£79/yr)** (and reserve *Tuckbook* immediately) and **Google Play Console (£20 one-time)**.
* \[ \] **OAuth & RevenueCat:** Configure Sign in with Apple and Google Sign-In keys in Supabase, create mobile IAP products in both stores, and link them in **RevenueCat**.
* \[ \] **Device testing:** Test builds on a real iPhone and Android phone (camera roll, HEIC uploads, gestures, sandbox purchases).
* \[ \] **Google Play 14-day closed test:** Recruit 14–16 Android testers from your existing web users to stay opted in for 14 continuous days.
* \[ \] **Submit store listings:** Upload screenshots, fill out privacy forms, and include a pre-loaded demo account + sample PIN in App Review notes.

*(Hand Codex **Phase 4** in `ROADMAP-CODEX.md`: Connect Expo shell to production, integrate RevenueCat SDK, and wire up deep links & push notifications.)*