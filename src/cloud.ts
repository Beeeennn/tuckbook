/// <reference types="vite/client" />
import { plusName } from "../mobile/shared/brand";
import {
  blank,
  iso,
  uid,
  type Action,
  type EventData,
  type UploadEvent,
  type User,
  type Book,
  type Photo,
} from "./domain";
import { cleanProject } from "./design";
import type { RequestData, Reply } from "./demo";
import places from "./data/places.json";
import { store, hasPendingUploads } from "./uploadStore";
import { cloudPlan } from "./lib/entitlements";
export { preBeta } from "./lib/entitlements";

export const cloud =
  location.protocol !== "file:" && import.meta.env.VITE_USE_CLOUD === "true";
const root = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;
const scope = "snapestry:" + root + ":";
// Keep staff credentials out of guest uploads and the prototype account.
// This only selects storage. The Edge Function authorizes every operation.
const site = import.meta.env.MODE === "site";
const staff = site && /^\/admin(?:\/|\.html)?$/.test(location.pathname);
const sessionKey = scope + (staff ? "staff-session" : "session");
const accountClient = cloud && (!site || staff);
function sessionStore() {
  return staff ? sessionStorage : localStorage;
}
let initialUser = accountClient ? identity()?.id : undefined;
type Session = {
  user: { id: string; email: string };
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in: number;
};
function stored(): Session | null {
  if (site && !staff) return null;
  try {
    return JSON.parse(sessionStore().getItem(sessionKey) || "null");
  } catch {
    return null;
  }
}
export function identity() {
  return stored()?.user;
}
export function guestKey(code: string) {
  return scope + "invite:" + code;
}
export function guestSecret(code: string) {
  return (localStorage[guestKey(code)] ||= uid() + uid());
}
export function queueOwner(token: string) {
  return scope + "queue:" + (token || identity()?.id || "signed-out");
}
export function validateCloud() {
  if (
    !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(root) ||
    !key ||
    key.startsWith("sb_secret_")
  )
    throw Error(
      "Cloud setup needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.",
    );
  if (
    key.startsWith("eyJ") &&
    JSON.parse(
      atob(key.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
    ).role !== "anon"
  )
    throw Error("Use a Supabase publishable key.");
}
const reasons: Record<string, string> = {
  book_conflict:
    "This scrapbook changed elsewhere. Your local edits could not replace the newer version. Refresh before making more changes.",
  too_large:
    "This design is too large to save. Reduce the design and try again.",
  suspended: "This account is suspended. Contact support@snapestry.co.uk.",
  resolved: "This report has already been reviewed.",
  not_found: "The reported photo is no longer available.",
  invalid_target: "This account cannot be suspended or reinstated here.",
  forbidden: "Access denied. Check the invitation and passcode.",
  rate_limited:
    "Too many failed attempts. Wait 15 minutes before trying again.",
  seats_full:
    "This event has no contributor spaces left. Ask the host to free a space.",
  viewers_full:
    "This event has no viewer spaces left. Ask the host to free a space.",
  role_full:
    "This event has no places left for this role. Ask the host to free a space.",
  bad_code:
    "That event code is invalid or expired. Check the eight digits with your host.",
  paused: "This invitation is paused. Ask the host to resume it.",
  full: "No spaces left in this event or your allowance.",
  closed: "Uploads are closed.",
  stale: "Reservation expired. Retry this upload.",
  limit: "Both Free albums are in use.",
  upgrade_used: `No ${plusName} upgrade is available this month.`,
  plan_required: `This needs a Big Event Pass or ${plusName}.`,
  photo_too_large:
    "This image exceeds the optimised 600 KB photo limit. Reframe it and try again.",
  otp_unavailable: "Could not send the email code. Try again later.",
  event_otp_limit:
    "Lots of sign-in requests for this event. Try again in 15 minutes.",
  pending: "Finish your uploads before claiming.",
  invalid_session: "Please sign in again.",
  no_trusted_ip: "The invitation service could not verify your connection.",
  invalid_image: "Choose a valid JPEG or reframe this photo.",
  invalid: "Please check the details and try again.",
};
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
async function transport<T>(
  path: string,
  body?: unknown,
  authorization?: string,
  guest?: string,
  method = "POST",
  prefer?: string,
): Promise<T> {
  validateCloud();
  const headers = new Headers({
    "Content-Type": "application/json",
    apikey: key,
  });
  if (authorization) headers.set("Authorization", "Bearer " + authorization);
  if (guest) headers.set("x-guest-token", guest);
  if (prefer) headers.set("Prefer", prefer);
  const r = await fetch(root + path, {
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const result = await r.text();
  if (!r.ok) {
    let issue: { error?: string; msg?: string; message?: string } = {};
    try {
      issue = JSON.parse(result);
    } catch {
      /* gateway error */
    }
    // The older invitation RPCs use "full" for seats as well as photo slots.
    if (issue.error === "full" && path === endpoint) {
      const request = body as { action?: string; command?: Action } | undefined;
      if (request?.action === "guest" || request?.action === "preview")
        issue.error = "seats_full";
      else if (
        request?.command?.type === "join" ||
        request?.command?.type === "role"
      )
        issue.error = "role_full";
    }
    throw new HttpError(
      r.status,
      reasons[issue.error || ""] ||
        (path.startsWith("/auth/") && (issue.msg || issue.message)) ||
        (r.status === 429
          ? "Please wait before requesting another code."
          : "Cloud request failed (" + r.status + "). Try again."),
    );
  }
  return JSON.parse(result || "null") as T;
}
function storeSession(s: Session) {
  if (!s.user?.id || !s.refresh_token || !s.access_token)
    throw Error("Sign-in did not return a session.");
  s.expires_at ||= Math.floor(Date.now() / 1000) + s.expires_in;
  sessionStore().setItem(sessionKey, JSON.stringify(s));
}
const signInInvite = scope + "signInInvite";
export const resumingInvite = () => !!sessionStorage.getItem(signInInvite);
export function requestCode(email: string) {
  if (staff) return transport("/auth/v1/otp", { email, create_user: false });
  const invite =
    location.pathname.split("/e/")[1] || sessionStorage.getItem(signInInvite);
  return invite
    ? transport(endpoint, { action: "eventOtp", inviteCode: invite, email })
    : transport("/auth/v1/otp", { email, create_user: true });
}
export async function verifyCode(
  email: string,
  token: string,
  stayInTab = false,
) {
  const s = await transport<Session>("/auth/v1/verify", {
    type: "email",
    email,
    token,
  });
  storeSession(s);
  if (stayInTab) initialUser = s.user.id;
  if (!staff) sessionStorage.removeItem(signInInvite);
}
if (accountClient)
  window.addEventListener("storage", (e) => {
    if (
      e.key === sessionKey &&
      JSON.parse(e.oldValue || "null")?.user?.id !== identity()?.id
    )
      location.reload();
  });
export async function signOut() {
  if (!staff) sessionStorage.removeItem(signInInvite);
  const session = stored();
  sessionStore().removeItem(sessionKey);
  if (session)
    await transport(
      "/auth/v1/logout?scope=local",
      {},
      session.access_token,
    ).catch(() => {});
  location.replace(staff ? "/admin" : "/");
}
async function accessToken(force?: string) {
  const get = async () => {
    const current = stored();
    if (!current || current.user.id !== initialUser)
      throw Error("Sign in to continue.");
    if (
      current.expires_at * 1000 > Date.now() + 60000 &&
      current.access_token !== force
    )
      return current.access_token;
    try {
      const s = await transport<Session>(
        "/auth/v1/token?grant_type=refresh_token",
        { refresh_token: current.refresh_token },
      );
      if (stored()?.refresh_token !== current.refresh_token)
        throw Error("Session changed.");
      storeSession(s);
      return s.access_token;
    } catch (err) {
      if (
        err instanceof HttpError &&
        [400, 401, 403].includes(err.status) &&
        stored()?.refresh_token === current.refresh_token
      ) {
        sessionStore().removeItem(sessionKey);
        location.reload();
      }
      throw err;
    }
  };
  return navigator.locks ? navigator.locks.request(sessionKey, get) : get();
}
async function authenticated<T>(
  path: string,
  body?: unknown,
  method?: string,
  prefer?: string,
) {
  const token = await accessToken();
  try {
    return await transport<T>(path, body, token, undefined, method, prefer);
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 401) throw err;
    return transport<T>(
      path,
      body,
      await accessToken(token),
      undefined,
      method,
      prefer,
    );
  }
}
const endpoint = "/functions/v1/photo-access";
function edge<T>(data: object, guest?: string) {
  return guest
    ? transport<T>(endpoint, data, undefined, guest)
    : authenticated<T>(endpoint, data);
}
export function moderate<T>(
  request:
    | { operation: "list"; filter: "open" | "resolved"; offset: number }
    | {
        operation: "view" | "dismiss" | "remove" | "suspend" | "unsuspend";
        reportId: string;
      },
) {
  return edge<T>({ action: "moderate", ...request });
}
export async function hasProfile() {
  return !!(await authenticated<Snapshot | null>(
    "/rest/v1/rpc/snapestry_view",
    {},
  ));
}
export async function register(name: string) {
  await edge({
    action: "member",
    command: { type: "register", text: name, value: "accepted" },
  });
}
let countryCodes: Map<string, string> | undefined;
function countryCodeFor(country: string) {
  countryCodes ??= new Map(
    Object.entries(places.countries).map(([code, row]) => [
      String(row[0]).toLowerCase(),
      code,
    ]),
  );
  return countryCodes.get(country.toLowerCase()) || "ZZ";
}
const pinKey = (user: string, version: string) =>
  scope + user + ":pin:" + version;
export function takeEvent() {
  const k = scope + "open",
    id = sessionStorage.getItem(k) || "";
  sessionStorage.removeItem(k);
  return id;
}
const unclaimed = scope + "unclaimed:";
// Only resume sessions present at sign-in or reload. An already open
// account tab must not take over a guest currently uploading in another tab.
const candidates = new Set(
  initialUser
    ? Object.keys(localStorage).filter((k) => k.startsWith(unclaimed))
    : [],
);
function forgetGuest(event: string, code: string) {
  localStorage.removeItem(guestKey(code));
  localStorage.removeItem(guestKey(code) + ":event");
  candidates.delete(unclaimed + event);
  localStorage.removeItem(unclaimed + event);
  sessionStorage.removeItem(unclaimed + event);
}
export function resumeClaim(event: string) {
  const invite = location.pathname.split("/e/")[1];
  if (invite && !identity()) sessionStorage.setItem(signInInvite, invite);
  if (event) sessionStorage.setItem(scope + "open", event);
  location.assign("/");
}
async function autoClaim() {
  let changed = false;
  for (const name of candidates) {
    const event = name.slice(unclaimed.length);
    try {
      const value = localStorage.getItem(name);
      if (!value) {
        candidates.delete(name);
        continue;
      }
      const { token, code } = JSON.parse(value);
      if (!token || !code || (await hasPendingUploads(queueOwner(token))))
        continue;
      try {
        await edge({
          action: "member",
          command: { type: "claim", event },
          guestSessionToken: token,
        });
        changed = true;
        forgetGuest(event, code);
      } catch (error) {
        if (error instanceof HttpError && error.status === 403)
          forgetGuest(event, code);
        else if (error instanceof HttpError && error.status === 429) break;
      }
    } catch {
      /* Offline or storage unavailable. Keep the proof for the next sync. */
    }
  }
  return changed;
}
async function member(a: Action) {
  if (a.type === "joinCode") {
    const result = await edge<{ eventId: string }>({
      action: "join-event-by-code",
      code: a.value,
    });
    sessionStorage.setItem(scope + "open", result.eventId);
    return;
  }
  if (a.type === "claimCode") {
    try {
      const result = await edge<{ eventId: string }>({
        action: "member",
        command: { type: "claim" },
        claimCode: a.value,
      });
      sessionStorage.setItem(scope + "open", result.eventId);
    } catch (error) {
      if (error instanceof HttpError && error.status === 403)
        throw Error("That claim code is invalid, expired or already used.");
      throw error;
    }
    return;
  }
  if (a.type === "saveProject" && a.project) {
    const p = a.project;
    await authenticated(
      "/rest/v1/projects?on_conflict=id",
      {
        id: p.id,
        user_id: identity()!.id,
        title: p.title.trim() || "Untitled " + p.kind.toLowerCase(),
        kind: p.kind.toLowerCase(),
        event_ids: p.events,
        caption: p.caption,
        pages_json: { pages: p.pages, fromScratch: !!p.fromScratch },
      },
      "POST",
      "resolution=merge-duplicates,return=minimal",
    );
    return;
  }
  if (a.type === "deleteProject") {
    await authenticated(
      "/rest/v1/projects?id=eq." + encodeURIComponent(a.id!),
      undefined,
      "DELETE",
    );
    return;
  }
  if (a.type === "unblock") {
    await authenticated(
      "/rest/v1/blocked_users?blocked_id=eq." + encodeURIComponent(a.id!),
      undefined,
      "DELETE",
    );
    return;
  }
  if (a.type === "block" || a.type === "report") {
    await authenticated(
      "/rest/v1/" + (a.type === "block" ? "blocked_users" : "reports"),
      a.type === "block"
        ? { blocked_id: a.id }
        : { photo_id: a.id, reason: a.text, note: a.value || null },
      "POST",
      "resolution=ignore-duplicates,return=minimal",
    );
    return;
  }
  const pin =
    a.type === "create" || (a.type === "rotate" && a.id === "pin")
      ? String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(
          4,
          "0",
        )
      : undefined;
  const countryCode = a.details ? countryCodeFor(a.details.country) : undefined;
  const result = await edge<{ eventId?: string; pinVersion?: string }>({
    action: "member",
    command: {
      ...a,
      pin,
      countryCode,
      ...(a.type === "book"
        ? { type: "saveBook", baseRevision: a.book?.revision ?? "" }
        : {}),
    },
  });
  if (result.pinVersion && pin)
    sessionStorage.setItem(pinKey(identity()!.id, result.pinVersion), pin);
  if (
    result.eventId &&
    (a.type === "join" || a.type === "create" || a.type === "snapshot")
  )
    sessionStorage.setItem(scope + "open", result.eventId);
  return result.eventId;
}

// Keep user files in memory through verification. Persist only actual uploads
// after the server has committed the event and returned its id.
export async function joinIntro(value: string) {
  await member({ type: "joinCode", value });
}
export async function saveIntro(action: Action, photos: Photo[]) {
  const event = await member(action);
  if (!event) throw Error("Could not open this album. Try again.");
  if (photos.length) {
    const db = await store("readwrite");
    await new Promise<void>((resolve, reject) => {
      db.transaction.oncomplete = () => resolve();
      db.transaction.onabort = () =>
        reject(Error("Album saved. Retry to queue your photos."));
      for (const photo of photos)
        db.put({ key: photo.id, actor: queueOwner(""), event, photo });
    });
  }
  sessionStorage.setItem(scope + "inviteAfterSave", event);
}
export function takeIntroInvite(id: string) {
  if (!id || sessionStorage.getItem(scope + "inviteAfterSave") !== id)
    return false;
  sessionStorage.removeItem(scope + "inviteAfterSave");
  return true;
}
type Lease =
  | { state: "complete" }
  | {
      state: "pending";
      attempt: string;
      headers: Record<string, string>;
      full: string;
      thumb: string;
    };
async function upload(eventId: string, p: Photo, token?: string) {
  const pixels = async (src: string) => {
    if (!src.startsWith("data:image/jpeg;base64,"))
      throw Error("Reframe this image before upload.");
    return (await fetch(src)).blob();
  };
  const [full, thumb] = await Promise.all([pixels(p.url), pixels(p.thumb)]);
  const ids = { eventId, photoId: p.id };
  const row = await edge<Lease>(
    { action: "reserve", ...ids, bytes: full.size, thumbBytes: thumb.size },
    token,
  );
  if (row.state === "complete") {
    localStorage.removeItem(scope + "upload:" + p.id);
    return;
  }
  localStorage.setItem(scope + "upload:" + p.id, row.attempt);
  const put = async (url: string, body: Blob) => {
    const r = await fetch(url, {
      method: "PUT",
      headers: row.headers,
      body,
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok && r.status !== 412)
      throw Error("Upload paused. Retry to resume.");
  };
  await Promise.all([put(row.full, full), put(row.thumb, thumb)]);
  await edge({ action: "complete", ...ids, attempt: row.attempt }, token);
  localStorage.removeItem(scope + "upload:" + p.id);
}
export async function cancelUpload(
  eventId: string,
  photoId: string,
  token?: string,
) {
  const k = scope + "upload:" + photoId;
  if (!localStorage[k]) return;
  try {
    await edge(
      { action: "cancel", eventId, photoId, attempt: localStorage[k] },
      token,
    );
  } finally {
    // If offline the ten-minute database lease releases the slot.
    localStorage.removeItem(k);
  }
}

// Private recovery journal. Never cache signed URLs, guest secrets or photo bytes here.
function journalPrefix() {
  return scope + identity()?.id + ":draft:";
}
function draftKey(a: Action) {
  if (a.type === "saveProject" && a.project)
    return journalPrefix() + "project:" + a.project.id;
  if ((a.type === "book" || a.type === "postDraft") && a.event)
    return journalPrefix() + a.type + ":" + a.event;
  return "";
}
export function remember(a: Action) {
  if (!cloud || !identity()) return;
  const k = draftKey(a);
  if (k)
    localStorage.setItem(k, JSON.stringify({ time: Date.now(), action: a }));
}
function journal(): { time: number; action: Action }[] {
  const prefix = journalPrefix();
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(prefix))
    .map((k) => JSON.parse(localStorage[k]));
}
async function write(a: Action) {
  await member(a);
  const k = draftKey(a);
  if (
    k &&
    localStorage[k] &&
    JSON.stringify(JSON.parse(localStorage[k]).action) === JSON.stringify(a)
  )
    localStorage.removeItem(k);
  if (a.type === "deleteProject")
    localStorage.removeItem(journalPrefix() + "project:" + a.id);
}
type Snapshot = {
  now: number;
  user: User;
  events: (EventData & { pinVersion?: string })[];
};
function unpack(state: Snapshot) {
  const { now, user, events } = state;
  if (user.id !== initialUser) throw Error("Session changed. Sign in again.");
  const drafts = journal();
  const projects = user.projects ?? [];
  for (const { action: a } of drafts)
    if (a.project) {
      const i = projects.findIndex((p) => p.id === a.project!.id);
      if (i >= 0) projects[i] = a.project;
      else projects.unshift(a.project);
    }
  for (const e of events) {
    e.planTier ??= e.passes ? "event" : "free";
    e.editable = true;
    e.pin = e.pinVersion
      ? sessionStorage[pinKey(user.id, e.pinVersion)] || ""
      : "";
    let book: Book = { ...blank(), ...e.book };
    for (const { action: a } of drafts.filter((d) => d.action.event === e.id)) {
      if (a.book && a.book.revision === book.revision)
        book = {
          ...a.book,
          fav: book.fav,
          excluded: book.excluded,
          pinPhoto: book.pinPhoto,
          postDraft: book.postDraft,
        };
      if (a.postDraft) book.postDraft = a.postDraft;
    }
    const included = new Set(e.photos.map((p) => p.id));
    book.excluded = book.excluded.filter((id) => included.has(id));
    for (const id of book.excluded) included.delete(id);
    book.order = [
      ...new Set([...book.order.filter((id) => included.has(id)), ...included]),
    ];
    if (!included.has(book.fav)) book.fav = "";
    if (book.pinPhoto && !included.has(book.pinPhoto)) delete book.pinPhoto;
    e.book = book;
    for (const p of e.photos) {
      const source = "snapestry:" + user.id + ":" + e.id + ":" + p.id + ":";
      p.url = source + "full";
      p.thumb = source + "thumb";
    }
  }
  expireMedia(events);
  user.projects = projects
    .map((p) => cleanProject(p, events))
    .filter((p) => p.pages.length);
  const plan = cloudPlan(user, now);
  return {
    user,
    cloud: true,
    plan,
    events,
    accounts: [],
    today: iso(now),
  };
}
// This entry point never falls back to a signed-in account.
export async function guestApi(
  code: string,
  token: string,
  a?: Action,
): Promise<UploadEvent | null> {
  if (!token || localStorage.getItem(guestKey(code)) !== token)
    throw Error("Guest session changed. Reopen your invitation.");
  if (a?.type === "deletePhoto") {
    await edge(
      { action: "deletePhoto", eventId: a.event, photoId: a.id },
      token,
    );
    a = undefined;
  }
  const k = guestKey(code) + ":event";
  if (!localStorage[k]) {
    const res = await edge<{ eventId?: string; guest?: UploadEvent }>(
      {
        action: a?.type === "upload" ? "guest" : "preview",
        inviteCode: code,
      },
      token,
    );
    if (res.guest && !a) return res.guest;
    if (!res.eventId) throw Error("Invitation unavailable.");
    localStorage[k] = res.eventId;
    localStorage[unclaimed + res.eventId] = JSON.stringify({ code, token });
  }
  if (a?.type === "upload") {
    if (!a.event || !a.photo || localStorage[k] !== a.event)
      throw Error("Invitation changed.");
    await upload(a.event, a.photo, token);
  } else if (a) throw Error("Guest access only.");
  try {
    const result = await edge<{ guest: UploadEvent }>(
      { action: "guestStatus", eventId: localStorage[k] },
      token,
    );
    const key = unclaimed + result.guest.id;
    localStorage[key] = JSON.stringify({ code, token });
    if (result.guest.claimCode) sessionStorage[key] = result.guest.claimCode;
    if (result.guest.uploaded) result.guest.claimCode = sessionStorage[key];
    return result.guest;
  } catch (err) {
    if (err instanceof HttpError && err.status === 403) {
      forgetGuest(localStorage[k], code);
      return null;
    }
    throw err;
  }
}
let revision = 0;
let lastRecovery = 0;
export async function cloudApi(
  { action: a, token }: RequestData,
  code: string,
): Promise<Reply> {
  validateCloud();
  const version = ++revision;
  if (token) return { version, guest: await guestApi(code, token, a) };
  if (a?.type === "deletePhoto") {
    await edge({ action: "deletePhoto", eventId: a.event, photoId: a.id });
    a = undefined;
  }
  if (!identity()) return { version, data: null };
  if (a?.type === "upload") await upload(a.event!, a.photo!);
  else if (a) await write(a);
  else if (Date.now() - lastRecovery > 10000 && navigator.onLine) {
    lastRecovery = Date.now();
    for (const draft of journal()) {
      if (Date.now() - draft.time < 3000) continue;
      try {
        await write(draft.action);
      } catch {
        /* Remains available for recovery. */
      }
    }
  }
  let state = await authenticated<Snapshot | null>(
    "/rest/v1/rpc/snapestry_view",
    {},
  );
  if (state && !a && (await autoClaim()))
    state = await authenticated<Snapshot | null>(
      "/rest/v1/rpc/snapestry_view",
      {},
    );
  return { version, data: state ? unpack(state) : null };
}

// Fetch JPEGs on demand. Object URLs keep canvases origin-clean and survive
// the one-minute signature expiry without embedding signatures in saved work.
const media = new Map<string, Promise<string>>();
function expireMedia(events: EventData[]) {
  const visible = new Set(
    events.flatMap((e) => e.photos.flatMap((p) => [p.url, p.thumb])),
  );
  for (const [key, value] of media)
    if (!visible.has(key)) {
      media.delete(key);
      void value.then(
        (url) => URL.revokeObjectURL(url),
        () => {},
      );
    }
}
// Bulk downloads bypass the canvas cache so completed parts can be released.
export async function downloadBlob(src: string, signal: AbortSignal) {
  let url = src;
  if (src.startsWith("snapestry:")) {
    const [, owner, eventId, photoId, variant] = src.split(":");
    if (owner !== identity()?.id) throw Error("Sign in to view this photo.");
    url = (
      await edge<{ url: string }>({
        action: "get",
        bulk: true,
        eventId,
        photoId,
        variant,
      })
    ).url;
  }
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw Error("Photo unavailable.");
  return response.blob();
}
export async function imageUrl(src: string) {
  if (!src.startsWith("snapestry:")) return src;
  const [, owner, eventId, photoId, variant] = src.split(":");
  if (owner !== identity()?.id) throw Error("Sign in to view this photo.");
  let pending = media.get(src);
  if (!pending) {
    pending = edge<{ url: string }>({
      action: "get",
      eventId,
      photoId,
      variant,
    })
      .then(async ({ url }) => {
        const r = await fetch(url, {
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
        });
        if (!r.ok) throw Error("Photo unavailable.");
        return URL.createObjectURL(await r.blob());
      })
      .catch((err) => {
        media.delete(src);
        throw err;
      });
    media.set(src, pending);
  }
  return pending;
}
