import type { EventTier } from "./lib/entitlements.ts";
import {
  cleanProject,
  eventPages,
  rebind,
  type Project,
  type Preset,
} from "./design.ts";
export type Role = "host" | "contributor" | "viewer";
export type Tier = "free" | "plus" | "pro";
export const prices = {
  eventPass: "£1.99",
  plus: "£4.99",
  pro: "£11.99",
} as const;
const monthlyFree = 2,
  monthlyPro = 2;
export type Place = {
  city: string;
  country: string;
  venue: string;
  address?: string;
  postcode?: string;
  lat: number;
  lng: number;
};
export type Details = Omit<Place, "lat" | "lng"> & {
  lat: number | null;
  lng: number | null;
  title: string;
  date: string;
  end: string;
  tag: string;
  mode: "person" | "overall";
};
export type Member = {
  id: string;
  role: Role;
  left: number;
  name: string;
  guest?: boolean;
};
export type Photo = { id: string; owner: string; url: string; thumb: string };
export type PhotoCrop = { x: number; y: number; zoom: number; fit?: boolean };
export type Style = Omit<PhotoCrop, "zoom"> & {
  zoom?: number;
  caption: string;
};
export type PostDraft = {
  layout: "Postcard" | "Mosaic" | "Single";
  photos?: string[];
  caption?: string;
};
export type Book = {
  revision?: string;
  postDraft?: PostDraft;
  fav: string;
  pinPhoto?: string;
  excluded: string[];
  order: string[];
  template: number;
  bg: string;
  font: string;
  styles: Record<string, Style>;
  coverCrops?: Record<string, PhotoCrop>;
  captions: Record<number, string>;
  interest: boolean;
};
export type EventData = Details & {
  planTier?: EventTier;
  uploaderLimit?: number | null;
  byteSizeTotal?: number;
  graceUntil?: string;
  isArchived?: boolean;
  upgradedFromTrip?: boolean;
  joinCode?: string;
  viewerCode?: string;
  invitePaused?: boolean;
  snapshotAt?: string;
  id: string;
  photoLimit?: number;
  total?: number;
  members: Member[];
  photos: Photo[];
  passes: number;
  closed: boolean;
  editable: boolean;
  expires: string;
  pin: string;
  links: string[];
  book: Book;
};
export function mapped<T extends Details>(event: T): event is T & Place {
  return event.lat != null && event.lng != null;
}
export type UploadEvent = {
  hostName?: string;
  uploaded?: number;
  claimCode?: string;
  ownPhotos?: { id: string; createdAt: string }[];
} & Pick<
  EventData,
  | "id"
  | "title"
  | "members"
  | "total"
  | "photos"
  | "closed"
  | "mode"
  | "passes"
  | "photoLimit"
>;
export type User = {
  id: string;
  name: string;
  avatar: string;
  wifi: boolean;
  dark: boolean;
  plainPins?: boolean;
  developer?: boolean;
  projects?: Project[];
  presets?: Preset[];
  blocked: string[];
  hidden: string[];
  notifications: string[];
  created: number[];
  // Optional for profiles saved before plans existed. Dates use UTC.
  subscriptionTier?: Tier;
  plusPeriodEnd?: string | null;
  monthlyUpgradeMonth?: string;
  monthlyUpgradesUsed?: number;
  activeFreeEvents?: number;
  subscriptionExpiresAt?: string;
  monthlyProCreditsUsed?: number;
  proCreditPeriod?: string;
  past: number;
};
export type View = {
  cloud?: boolean;
  plan: ReturnType<typeof planFor>;
  user: User;
  accounts: Pick<User, "id" | "name">[];
  events: EventData[];
  today: string;
};
export type DB = {
  users: Record<string, User>;
  events: EventData[];
  books: Record<string, Book>;
  guests: Record<string, string>;
  transactions: string[];
  reports: string[];
  now: number;
  warned: string[];
};
export type Action = {
  project?: Project;
  preset?: Preset;
  type: string;
  event?: string;
  id?: string;
  text?: string;
  value?: string;
  details?: Details;
  introId?: string;
  book?: Book;
  postDraft?: PostDraft;
  photo?: Photo;
  token?: string;
};
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
export const blank = (): Book => ({
  fav: "",
  excluded: [],
  order: [],
  template: 0,
  bg: "#fff9ec",
  font: "Georgia",
  styles: {},
  captions: {},
  interest: false,
});
export const cap = (e: UploadEvent) => e.photoLimit ?? (e.passes * 120 || 24);
export const free = (e: UploadEvent) => cap(e) - (e.total ?? e.photos.length);
export const slots = (e: UploadEvent, m: Member) =>
  m.role === "viewer" || e.closed ? 0 : e.mode === "overall" ? free(e) : m.left;
export const cover = (e: EventData) =>
  e.photos.find((p) => p.id === e.book.fav) ||
  e.photos.find((p) => !e.book.excluded.includes(p.id));
export const day = 86400000;
export const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
export function planFor(u: User, now: number) {
  const today = iso(now),
    month = today.slice(0, 7);
  const tier: Tier =
    u.subscriptionExpiresAt && u.subscriptionExpiresAt > today
      ? (u.subscriptionTier ?? "free")
      : "free";
  const used = u.created.filter((t) => iso(t).startsWith(month)).length;
  const credits =
    u.proCreditPeriod === month ? (u.monthlyProCreditsUsed ?? 0) : 0;
  return {
    tier,
    month,
    freeRemaining: Math.max(0, monthlyFree - used),
    proRemaining: tier === "pro" ? Math.max(0, monthlyPro - credits) : 0,
  };
}

// Only passes (including redeemed credits) change shared capacity.
export function premium(e: EventData, tier: Tier) {
  return tier !== "free" || e.passes > 0;
}
export function canEditPage(e: EventData, data: View) {
  return !!data.cloud || !!data.user.developer || premium(e, data.plan.tier);
}
const expiry = (now: number) => {
  const t = new Date(now);
  t.setUTCFullYear(t.getUTCFullYear() + 5);
  return iso(+t);
};
const user = (id: string, name: string): User => ({
  id,
  name,
  avatar: "",
  wifi: false,
  dark: false,
  blocked: [],
  hidden: [],
  notifications: [],
  created: [],
  subscriptionTier: "free",
  monthlyProCreditsUsed: 0,
  past: 0,
});
const member = (
  id: string,
  name: string,
  role: Role = "host",
  guest = false,
): Member => ({ id, name, role, left: 0, guest });
function allocate(e: EventData, extra?: number) {
  const group = e.members.filter((m) => m.role !== "viewer"),
    count = extra ?? free(e);
  group.forEach(
    (m, i) =>
      (m.left =
        (extra === undefined ? 0 : m.left) +
        Math.floor(count / group.length) +
        Number(i < count % group.length)),
  );
}
function make(data: Details, host: User, now: number): EventData {
  const e = {
    ...data,
    id: uid(),
    members: [member(host.id, host.name)],
    photos: [],
    passes: 0,
    closed: false,
    editable: false,
    expires: expiry(now),
    pin: pin(),
    links: [uid(), uid()],
    book: blank(),
  };
  allocate(e);
  return e;
}
function pin() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(
    4,
    "0",
  );
}
declare const __photos: Record<string, string> | undefined;
export const sample = (n: number) =>
  typeof __photos === "undefined"
    ? "/photos/" + n + ".jpg"
    : __photos[n + ".jpg"];
export function seed(): DB {
  const now = Date.now(),
    users: DB["users"] = {
      mia: user("mia", "Mia Ellis"),
      leo: user("leo", "Leo West"),
      ivy: user("ivy", "Ivy Green"),
    };
  users.mia.avatar = sample(21);
  const events: EventData[] = [];
  function add(
    title: string,
    city: string,
    country: string,
    lat: number,
    lng: number,
    date: string,
    ids: number[],
    tag: string,
    venue = "",
    end = "",
  ) {
    const e = make(
      {
        title,
        city,
        country,
        lat,
        lng,
        date: "2026-" + date,
        end: end ? "2026-" + end : "",
        mode: "person",
        tag,
        venue,
      },
      users.mia,
      now,
    );
    e.id = city + events.length;
    e.pin = "2468";
    e.members.push(
      member("leo", users.leo.name, "contributor"),
      member("ivy", users.ivy.name, "viewer"),
    );
    e.photos = ids.map((n, i) => ({
      id: "pic" + n,
      owner: i % 2 ? "leo" : "mia",
      url: sample(n),
      thumb: sample(n),
    }));
    e.closed = e.editable = events.length !== 1;
    e.passes = Number(!events.length);
    allocate(e);
    events.push(e);
  }
  add(
    "Amalfi days",
    "Positano",
    "Italy",
    40.63,
    14.48,
    "09-12",
    [0, 6, 7, 8, 9, 10, 11, 12, 13],
    "Holiday",
    "",
    "09-17",
  );
  add(
    "Barcelona weekend",
    "Barcelona",
    "Spain",
    41.39,
    2.17,
    "08-21",
    [1, 14, 16, 17],
    "Trip",
    "",
    "08-23",
  );
  add(
    "Tapas at sunset",
    "Barcelona",
    "Spain",
    41.38,
    2.18,
    "08-22",
    [2, 15],
    "Night Out",
    "El Born",
  );
  add(
    "Summer in Paris",
    "Paris",
    "France",
    48.86,
    2.35,
    "07-05",
    [3, 18],
    "Birthday",
  );
  add(
    "Lisbon on film",
    "Lisbon",
    "Portugal",
    38.72,
    -9.14,
    "05-18",
    [4, 19],
    "Trip",
  );
  add(
    "Into the Alps",
    "Grindelwald",
    "Switzerland",
    46.62,
    8.04,
    "02-08",
    [5, 20],
    "Family",
  );
  users.mia.notifications = [
    "Leo joined Barcelona weekend",
    "Ivy joined Amalfi days",
  ];
  return {
    users,
    events,
    now,
    books: {},
    guests: {},
    transactions: [],
    reports: [],
    warned: [],
  };
}
function requireThat(
  ok: unknown,
  msg = "This action is unavailable.",
): asserts ok {
  if (!ok) throw Error(msg);
}
function notify(db: DB, e: EventData, msg: string) {
  for (const m of e.members) {
    const u = db.users[m.id];
    if (!u) continue;
    u.notifications = [msg, ...u.notifications.filter((n) => n !== msg)].slice(
      0,
      60,
    );
  }
}
export function sweep(db: DB) {
  db.now = Math.max(db.now, Date.now());
  db.events = db.events.filter((e) => {
    if (e.expires <= iso(db.now)) {
      for (const k in db.books) if (k.endsWith(":" + e.id)) delete db.books[k];
      return false;
    }
    const key = e.id + e.expires;
    if (e.expires <= iso(db.now + 30 * day) && !db.warned.includes(key)) {
      notify(db, e, e.title + " expires on " + e.expires);
      db.warned.push(key);
    }
    return true;
  });
  for (const u of Object.values(db.users)) {
    const { month } = planFor(u, db.now);
    u.created = u.created.filter((t) => iso(t).startsWith(month));
    if (u.proCreditPeriod !== month) {
      u.monthlyProCreditsUsed = 0;
      u.proCreditPeriod = month;
    }
    if (u.subscriptionExpiresAt && u.subscriptionExpiresAt <= iso(db.now)) {
      u.subscriptionTier = "free";
      delete u.subscriptionExpiresAt;
    }
    if (u.projects?.length) u.projects = view(db, u.id).user.projects;
  }
}
function visible(e: EventData, u: User) {
  return e.photos.filter(
    (p) =>
      !u.hidden.includes(p.id) && (!p.owner || !u.blocked.includes(p.owner)),
  );
}
function personal(db: DB, e: EventData, u: User) {
  const b = db.books[u.id + ":" + e.id] ?? blank(),
    ids = visible(e, u).map((p) => p.id);
  b.excluded = b.excluded.filter((id) => ids.includes(id));
  const eligible = ids.filter((id) => !b.excluded.includes(id));
  if (b.postDraft?.photos)
    b.postDraft.photos = b.postDraft.photos.filter((id) =>
      eligible.includes(id),
    );
  if (b.pinPhoto && !eligible.includes(b.pinPhoto)) delete b.pinPhoto;
  if (!eligible.includes(b.fav)) b.fav = "";
  b.order = Array.from(
    new Set([...b.order.filter((id) => eligible.includes(id)), ...eligible]),
  );
  for (const id in b.styles) if (!ids.includes(id)) delete b.styles[id];
  if (b.coverCrops)
    for (const id in b.coverCrops)
      if (!ids.includes(id)) delete b.coverCrops[id];
  return b;
}
// Local demo only. Existing offline albums need stable codes even before the
// next IndexedDB write. The cloud always issues and validates its own codes.
function demoCodes(events: EventData[]) {
  const used = new Set(events.flatMap((e) => [e.joinCode, e.viewerCode]));
  for (const e of events) {
    for (const [i, key] of (["joinCode", "viewerCode"] as const).entries()) {
      if (e[key]) continue;
      let n = (parseInt(e.links[i]?.slice(0, 8), 16) || 0) % 100000000;
      while (used.has(String(n).padStart(8, "0"))) n = (n + 1) % 100000000;
      e[key] = String(n).padStart(8, "0");
      used.add(e[key]);
    }
  }
}
export function view(db: DB, id: string): View {
  const u = db.users[id];
  requireThat(u, "Choose a demo account.");
  demoCodes(db.events);
  const events = db.events
    .filter((e) => e.members.some((m) => m.id === id))
    .map((e) => {
      const host = e.members.some((m) => m.id === id && m.role === "host");
      return {
        ...e,
        joinCode: host ? e.joinCode : undefined,
        viewerCode: host ? e.viewerCode : undefined,
        pin: host ? e.pin : "",
        links: host ? e.links : [],
        photos: visible(e, u),
        total: e.photos.length,
        book: personal(db, e, u),
      };
    });
  const projects = u.projects
    ?.map((p) => cleanProject(p, events))
    .filter((p) => p.pages.length);
  return {
    plan: planFor(u, db.now),
    user: { ...u, projects },
    today: iso(db.now),
    accounts: Object.values(db.users).map(({ id, name }) => ({ id, name })),
    events,
  };
}
function room(e: EventData, role: Role, except = "") {
  const viewer = role === "viewer";
  requireThat(
    e.passes ||
      e.members.filter(
        (m) => m.id !== except && (m.role === "viewer") === viewer,
      ).length < (viewer ? 2 : 4),
    "All " + (viewer ? "viewer" : "contributor") + " seats are taken.",
  );
}
function leave(db: DB, e: EventData, m: Member) {
  delete db.books[m.id + ":" + e.id];
  e.members = e.members.filter((x) => x !== m);
  if (m.role === "host") {
    e.links = [uid(), uid()];
    delete e.viewerCode;
    delete e.joinCode;
    e.pin = pin();
    const next = e.members.find((x) => !x.guest && x.role === "contributor");
    if (next) next.role = "host";
    else e.closed = e.editable = true;
  }
  if (m.role !== "viewer") allocate(e);
  for (const k in db.guests) if (db.guests[k] === m.id) delete db.guests[k];
}
function pass(db: DB, e: EventData, tx?: string) {
  requireThat(
    tx && !db.transactions.includes(tx),
    "This pass is already applied.",
  );
  for (const m of e.members) {
    const user = db.users[m.id];
    if (user)
      user.notifications = user.notifications.filter(
        (n) => n !== e.title + " expires on " + e.expires,
      );
  }
  const before = cap(e);
  db.transactions.push(tx);
  e.passes++;
  allocate(e, cap(e) - before);
  e.expires = expiry(db.now);
  notify(db, e, e.title + " upgraded to " + cap(e) + " photos");
}
export function act(db: DB, actor: string, a: Action) {
  const { type, id = "", text = "", value = "", token = "" } = a;
  const u = db.users[actor];
  // Local demo only. No client-supplied tier belongs in the cloud adapter.
  if (type === "demoPlan") {
    requireThat(u && (value === "free" || value === "plus" || value === "pro"));
    u.subscriptionTier = value;
    if (value === "free") delete u.subscriptionExpiresAt;
    else {
      const until = new Date(db.now);
      until.setUTCFullYear(until.getUTCFullYear() + 1);
      u.subscriptionExpiresAt = iso(+until);
    }
    return;
  }
  if (type === "signup") {
    requireThat(text.trim() && id && !db.users[id]);
    db.users[id] = user(id, text.trim());
    return;
  }
  if (type === "join" || type === "guest" || type === "joinCode") {
    const byCode = type === "joinCode";
    const code = value.replace(/[\s-]/g, "");
    if (byCode) demoCodes(db.events);
    const e = db.events.find((x) =>
      byCode
        ? x.joinCode === code || x.viewerCode === code
        : x.links.includes(id),
    );
    requireThat(
      e && (byCode || e.pin === value),
      byCode
        ? "Check the eight-digit event code."
        : "Check the link and four-digit passcode.",
    );
    const guest = type === "guest",
      viewer = byCode ? e.viewerCode === code : e.links[1] === id,
      role = viewer ? "viewer" : "contributor";
    requireThat(
      !guest || (role === "contributor" && text.trim() && token),
      "Open a viewer invitation in the app.",
    );
    const mid = guest ? db.guests[token] || uid() : actor;
    if (e.members.some((m) => m.id === mid)) return byCode ? e.id : undefined;
    requireThat(guest || u);
    room(e, role);
    const m = member(mid, guest ? text.trim() : u.name, role, guest);
    if (guest) db.guests[token] = mid;
    e.members.push(m);
    if (role === "contributor") allocate(e);
    notify(db, e, m.name + " joined " + e.title);
    return byCode ? e.id : undefined;
  }
  if (type === "deleteAccount") {
    requireThat(u);
    for (const e of db.events) {
      const m = e.members.find((m) => m.id === actor);
      if (m) leave(db, e, m);
      e.photos.forEach((p) => {
        if (p.owner === actor) p.owner = "";
      });
    }
    for (const key in db.books)
      if (key.startsWith(actor + ":")) delete db.books[key];
    for (const x of Object.values(db.users))
      x.notifications = x.notifications.filter(
        (n) => !n.startsWith(u.name + " joined "),
      );
    db.reports = db.reports.filter((r) => !r.startsWith(actor + ":"));
    delete db.users[actor];
    return;
  }
  if (type === "profile") {
    requireThat(u && text.trim());
    u.name = text.trim();
    if (value) u.avatar = value;
    for (const e of db.events)
      for (const m of e.members) if (m.id === actor) m.name = u.name;
    return;
  }
  if (
    type === "wifi" ||
    type === "dark" ||
    type === "plainPins" ||
    type === "developer"
  ) {
    requireThat(u);
    u[type] = !u[type];
    return;
  }
  if (type === "savePreset") {
    const preset = a.preset;
    requireThat(u?.developer && preset && preset.title.trim() && preset.id);
    u.presets = [
      { ...preset, page: rebind(preset.page) },
      ...(u.presets ?? []).filter((p) => p.id !== preset.id),
    ];
    return;
  }
  if (type === "deleteProject" || type === "deletePreset") {
    requireThat(u);
    if (type === "deleteProject")
      u.projects = u.projects?.filter((p) => p.id !== id);
    else u.presets = u.presets?.filter((p) => p.id !== id);
    return;
  }
  if (type === "saveProject") {
    const project = a.project;
    requireThat(
      u &&
        project &&
        project.id &&
        project.title.trim() &&
        project.pages.length &&
        ["Scrapbook", "Post"].includes(project.kind),
    );
    const mine = view(db, actor),
      pool = mine.events.filter((e) => project.events.includes(e.id));
    requireThat(
      pool.length === project.events.length &&
        new Set(project.pages.map((s) => s.id)).size === project.pages.length,
    );
    const old = mine.user.projects?.find((p) => p.id === project.id);
    requireThat(!old || old.kind === project.kind);
    for (const e of pool) {
      const group = project.pages.filter((s) => s.event === e.id);
      if (!canEditPage(e, mine)) {
        const previous = old?.pages.filter((s) => s.event === e.id);
        const expected = old?.events.includes(e.id)
          ? previous
          : eventPages(e, project.kind);
        requireThat(
          JSON.stringify(group) === JSON.stringify(expected),
          "An event pass, Plus or Pro is needed to edit this page.",
        );
      }
    }
    for (const s of project.pages) {
      const base = pool.find((e) => e.id === s.event);
      requireThat(
        base && new Set(s.items.map((it) => it.id)).size === s.items.length,
      );
      const unchanged =
        JSON.stringify(old?.pages.find((p) => p.id === s.id)) ===
        JSON.stringify(s);
      for (const it of s.items) {
        requireThat(
          [it.x, it.y, it.w, it.h, it.angle].every(Number.isFinite) &&
            it.w > 0 &&
            it.h > 0,
        );
        if (it.photos) {
          const source = pool.find((e) => e.id === it.source);
          requireThat(
            source &&
              (canEditPage(source, mine) || !base.passes || unchanged) &&
              it.photos.every((id) => !id || source.book.order.includes(id)),
            "Choose included photos from an available event.",
          );
        }
      }
    }
    u.projects = [
      project,
      ...(u.projects ?? []).filter((p) => p.id !== project.id),
    ];
    return;
  }
  if (type === "read") {
    requireThat(u);
    u.notifications = [];
    return;
  }
  if (type === "create" || type === "edit") {
    const d = a.details;
    requireThat(
      u &&
        d &&
        d.title.trim() &&
        d.date &&
        (!d.end || d.end >= d.date) &&
        ((d.lat === null && d.lng === null) ||
          (mapped(d) &&
            d.city.trim() &&
            d.country.trim() &&
            Number.isFinite(d.lat) &&
            Number.isFinite(d.lng) &&
            Math.abs(d.lat) <= 90 &&
            Math.abs(d.lng) <= 180)),
      "Check your title, location and dates.",
    );
    if (type === "create") {
      const e = make(d, u, db.now);
      const plan = planFor(u, db.now);
      const choice =
        value ||
        (id
          ? "event_pass"
          : plan.freeRemaining
            ? "free"
            : plan.proRemaining
              ? "credit"
              : "event_pass");
      if (choice === "past") {
        requireThat(u.past < 2);
        u.past++;
      } else if (choice === "credit") {
        requireThat(
          plan.proRemaining > 0,
          "No Premium Event credits left this month.",
        );
        u.proCreditPeriod = plan.month;
        u.monthlyProCreditsUsed = monthlyPro - plan.proRemaining + 1;
        e.passes = 1;
        allocate(e);
      } else if (choice === "free") {
        requireThat(plan.freeRemaining > 0, "No free events left this month.");
        u.created.push(db.now);
      } else {
        requireThat(
          choice === "event_pass" && id,
          "Choose an available credit or buy an Event Pass.",
        );
        pass(db, e, id);
      }
      db.events.unshift(e);
      return;
    }
  }
  const e = db.events.find((e) => e.id === a.event);
  requireThat(e, "Event unavailable.");
  const m = e.members.find((m) => m.id === actor);
  requireThat(m, "You no longer belong to this event.");
  const host = m.role === "host",
    p = e.photos.find((p) => p.id === id);
  if (type === "claim") {
    const guest = e.members.find((x) => x.guest && x.id === db.guests[token]);
    requireThat(guest && db.users[id] && guest === m);
    const existing = e.members.find((x) => x.id === id);
    e.photos.forEach((p) => {
      if (p.owner === actor) p.owner = id;
    });
    if (existing) {
      if (existing.role === "viewer") existing.role = "contributor";
      leave(db, e, m);
    } else {
      m.id = id;
      m.name = db.users[id].name;
      m.guest = false;
    }
    delete db.guests[token];
    return;
  }
  if (type === "upload") {
    const photo = a.photo;
    requireThat(photo);
    if (e.photos.some((p) => p.id === photo.id)) return;
    requireThat(!e.closed, "Uploads closed.");
    requireThat(free(e) > 0, "Event full.");
    requireThat(slots(e, m) > 0, "Personal allowance reached.");
    requireThat(
      [photo.url, photo.thumb].every((s) =>
        s.startsWith("data:image/jpeg;base64,"),
      ),
    );
    e.photos.push({ ...photo, owner: actor });
    if (e.mode === "person") m.left--;
    notify(db, e, "New photos in " + e.title);
    return;
  }
  if (type === "deletePhoto") {
    requireThat(p && (host || p.owner === actor));
    e.photos = e.photos.filter((x) => x !== p);
    allocate(e, 1);
    for (const key in db.books)
      if (key.endsWith(":" + e.id)) {
        const b = db.books[key];
        b.order = b.order.filter((x) => x !== id);
        b.excluded = b.excluded.filter((x) => x !== id);
        if (b.pinPhoto === id) delete b.pinPhoto;
        if (b.postDraft?.photos)
          b.postDraft.photos = b.postDraft.photos.filter((x) => x !== id);
        if (b.fav === id) b.fav = "";
        delete b.styles[id];
        if (b.coverCrops) delete b.coverCrops[id];
      }
    return;
  }
  requireThat(u);
  if (type === "pass") {
    requireThat(m.role !== "viewer");
    pass(db, e, id);
    return;
  }
  if (type === "leave") {
    leave(db, e, m);
    return;
  }
  if (type === "report") {
    requireThat(p && text);
    u.hidden.push(id);
    db.reports.push(actor + ":" + id + ":" + text);
    return;
  }
  if (type === "block") {
    requireThat(id && id !== actor);
    u.blocked.push(id);
    return;
  }
  if (type === "pinPhoto") {
    const b = personal(db, e, u);
    requireThat(
      !id || b.order.includes(id),
      "Choose a visible, included photo.",
    );
    b.pinPhoto = id;
    db.books[actor + ":" + e.id] = b;
    return;
  }
  if (type === "postDraft") {
    const b = personal(db, e, u),
      draft = a.postDraft;
    requireThat(
      draft && ["Postcard", "Mosaic", "Single"].includes(draft.layout),
    );
    const ids = draft.photos;
    requireThat(
      !ids ||
        (ids.length <= 4 &&
          new Set(ids).size === ids.length &&
          ids.every((id) => b.order.includes(id))),
      "Choose up to four included photos.",
    );
    b.postDraft = {
      layout: draft.layout,
      photos: ids,
      caption: draft.caption?.slice(0, 2200),
    };
    db.books[actor + ":" + e.id] = b;
    return;
  }
  if (type === "book") {
    const b = a.book,
      old = personal(db, e, u);
    requireThat(b);
    const next = e.editable
      ? b
      : { ...old, fav: b.fav, excluded: b.excluded, interest: b.interest };
    next.postDraft = old.postDraft;
    if (!premium(e, planFor(u, db.now).tier)) {
      // Keep existing work after cancellation, including its original styling.
      next.font = old.font;
      next.bg = old.bg;
      if (next.template > 1) next.template = old.template;
    }
    db.books[actor + ":" + e.id] = next;
    personal(db, e, u);
    return;
  }
  requireThat(host, "Only the host can do this.");
  if (type === "edit" && a.details) {
    const mode = e.mode;
    const {
      city,
      country,
      venue,
      address,
      postcode,
      lat,
      lng,
      title,
      date,
      end,
      tag,
      mode: next,
    } = a.details;
    Object.assign(e, {
      city,
      country,
      venue,
      address,
      postcode,
      lat,
      lng,
      title,
      date,
      end,
      tag,
      mode: next,
    });
    if (mode !== next) allocate(e);
  } else if (type === "close") {
    e.closed = !e.closed;
    e.editable = true;
    notify(db, e, e.title + (e.closed ? " closed" : " reopened"));
  } else if (type === "rotateCode" || type === "rotateViewerCode") {
    demoCodes(db.events);
    let code = pin() + pin();
    while (db.events.some((x) => x.joinCode === code || x.viewerCode === code))
      code = pin() + pin();
    e[type === "rotateCode" ? "joinCode" : "viewerCode"] = code;
  } else if (type === "rotate") {
    if (id === "pin") e.pin = pin();
    else e.links[Number(id)] = uid();
  } else if (type === "role" || type === "remove") {
    const target = e.members.find((x) => x.id === id);
    requireThat(target && target !== m);
    if (type === "remove") leave(db, e, target);
    else {
      requireThat(!target.guest);
      const role = target.role === "viewer" ? "contributor" : "viewer";
      room(e, role, id);
      target.role = role;
      allocate(e);
    }
  } else throw Error("Unknown operation.");
}
