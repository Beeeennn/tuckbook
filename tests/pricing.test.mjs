import {
  getEffectivePlan,
  canUseMonthlyPlusUpgrade,
  canUseBulkZip,
  canCreatePrivateSnapshot,
  canExportWatermarkFree,
  selectedPhotoEvents,
} from "../src/lib/entitlements.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  act,
  view,
  seed,
  sweep,
  cap,
  slots,
  canEditPage,
  premium,
  day,
} from "../src/domain.ts";
import {
  eventPages,
  postNeedsWatermark,
  scrapbookPageHD,
} from "../src/design.ts";
import { demo } from "../src/demo.ts";

const details = {
  title: "New event",
  date: "2030-01-15",
  end: "",
  country: "UK",
  city: "York",
  venue: "",
  lat: 54,
  lng: -1,
  mode: "person",
  tag: "Trip",
};
function account(db, id = "mia") {
  return {
    change: (value) => act(db, id, { type: "demoPlan", value }),
    get plan() {
      return view(db, id).plan;
    },
    create(value = "", tx = "") {
      act(db, id, { type: "create", details, value, id: tx });
      return db.events[0];
    },
  };
}
test("free and Pro allowances reset at UTC month boundaries, never on leaving or re-subscribing", () => {
  const db = seed();
  db.now = Date.parse("2030-12-31T23:59:59Z");
  const mia = account(db);
  mia.change("pro");
  assert.equal(mia.plan.proRemaining, 2);
  const first = mia.create("credit");
  assert.equal(cap(first), 120);
  assert.equal(slots(first, first.members[0]), 120);
  assert.equal(mia.plan.freeRemaining, 2);
  assert.equal(mia.plan.proRemaining, 1);
  act(db, "mia", { type: "leave", event: first.id });
  mia.change("free");
  assert.equal(mia.plan.proRemaining, 0);
  assert.throws(() => mia.create("credit"));
  mia.change("pro");
  assert.equal(mia.plan.proRemaining, 1);
  assert.equal(cap(mia.create()), 24);
  assert.equal(cap(mia.create()), 24);
  assert.throws(() => mia.create("free"));
  const second = mia.create();
  assert.equal(cap(second), 120);
  assert.equal(mia.plan.proRemaining, 0);
  assert.throws(() => mia.create());
  assert.throws(() => mia.create("credit"));
  assert.equal(cap(mia.create("event_pass", "paid")), 120);
  assert.throws(() => mia.create("event_pass", "paid"));
  assert.deepEqual(db.transactions, ["paid"]);
  assert.equal(cap(mia.create("past")), 24);
  mia.create("past");
  assert.throws(() => mia.create("past"));
  db.now += 1000;
  sweep(db);
  assert.deepEqual(mia.plan, {
    tier: "pro",
    month: "2031-01",
    freeRemaining: 2,
    proRemaining: 2,
  });
  assert.throws(() => mia.create("past"));
  assert.equal(cap(mia.create("credit")), 120);
  db.now = Date.parse("2031-02-01T00:00:00Z");
  assert.equal(mia.plan.proRemaining, 2);
  assert.equal(cap(mia.create("credit")), 120);
  assert.equal(mia.plan.proRemaining, 1);
  mia.change("free");
  assert.equal(cap(second), 120);
  act(db, "mia", { type: "pass", event: second.id, id: "stacked" });
  assert.equal(cap(second), 240);
});

test("old profiles default to Free, Plus has no credits, and guest actions cannot set plans", () => {
  const db = seed(),
    mia = account(db);
  delete db.users.mia.subscriptionTier;
  delete db.users.mia.monthlyProCreditsUsed;
  db.now = Date.parse("2030-01-31T18:00:00Z");
  db.users.mia.created = [db.now - 30 * day, db.now - day];
  assert.equal(mia.plan.freeRemaining, 0);
  assert.equal(mia.plan.tier, "free");
  mia.change("plus");
  assert.equal(mia.plan.proRemaining, 0);
  assert.throws(() => mia.create("credit"));
  assert.throws(() => mia.create());
  assert.throws(() => mia.change("invalid"));
  assert.throws(() =>
    demo(db, 1, { token: "guest", action: { type: "demoPlan", value: "pro" } }),
  );
  assert.equal(account(db, "leo").plan.freeRemaining, 2);
  assert.equal(db.users.mia.past, 0);
});

for (const tier of ["plus", "pro"]) {
  test(
    tier +
      " unlocks private work across free events and preserves it on expiry",
    () => {
      const db = seed(),
        accountA = account(db);
      accountA.change(tier);
      const data = view(db, "mia"),
        [paid, , a, b] = data.events;
      const other = view(db, "leo");
      assert.equal(cap(a), 24);
      assert(canEditPage(a, data));
      assert(!canEditPage(a, other));
      assert(premium(paid, other.plan.tier));
      const book = { ...a.book, template: 3, bg: "#ccbbaa", font: "Arial" };
      act(db, "mia", { type: "book", event: a.id, book });
      assert.equal(view(db, "mia").events[2].book.font, "Arial");
      for (const kind of ["Post", "Scrapbook"]) {
        const pages = [...eventPages(a, kind), ...eventPages(b, kind)];
        const photo = pages[0].items.find((it) => it.photos);
        photo.source = b.id;
        photo.photos = [b.photos[0].id];
        photo.angle = 28;
        const project = {
          id: kind,
          kind,
          events: [a.id, b.id],
          pages,
          title: "Keepsake",
          caption: "Private",
        };
        act(db, "mia", { type: "saveProject", project });
        assert.throws(
          () => act(db, "leo", { type: "saveProject", project }),
          /pass/,
        );
        assert.equal(postNeedsWatermark(pages, [a, b], tier), false);
        assert.equal(postNeedsWatermark(pages, [a, b], "free"), true);
        assert(pages.every((p) => scrapbookPageHD(p, [a, b], tier)));
        assert(!scrapbookPageHD(pages[0], [a, b], "free"));
      }
      const saved = structuredClone(view(db, "mia").user.projects);
      db.now = Date.parse(db.users.mia.subscriptionExpiresAt);
      sweep(db);
      const expired = view(db, "mia");
      assert.equal(expired.plan.tier, "free");
      assert.equal(expired.plan.proRemaining, 0);
      assert.deepEqual(expired.user.projects, saved);
      assert(!canEditPage(a, expired));
      assert(canEditPage(paid, expired));
      const changed = structuredClone(saved[0]);
      changed.pages[0].items[0].angle = 99;
      assert.throws(
        () => act(db, "mia", { type: "saveProject", project: changed }),
        /pass/,
      );
      act(db, "mia", {
        type: "book",
        event: a.id,
        book: { ...book, font: "Courier New", fav: a.photos[0].id },
      });
      assert.equal(view(db, "mia").events[2].book.font, "Arial");
    },
  );
}

test("pre-beta enables Plus only for free accounts and only for true", () => {
  for (const flag of ["true", "TRUE", "TrUe"]) {
    assert.equal(getEffectivePlan("free", flag), "plus");
    assert.equal(getEffectivePlan("pro", flag), "pro");
    assert.equal(getEffectivePlan("plus", flag), "plus");
  }
  for (const flag of [undefined, "false", "1", "yes", " true "])
    assert.equal(getEffectivePlan("free", flag), "free");
});

test("cloud perks follow the source tier, active subscription and trusted preview", () => {
  const now = Date.parse("2026-12-31T23:59:59Z");
  const free = { planTier: "free" },
    trip = { planTier: "trip" },
    big = { planTier: "event" },
    upgraded = { planTier: "plus" };
  const user = { subscriptionTier: "free" };
  const plus = {
    subscriptionTier: "plus",
    plusPeriodEnd: "2027-01-01T00:00:00Z",
  };
  for (const check of [canUseBulkZip, canCreatePrivateSnapshot]) {
    for (const event of [free, trip, big, upgraded]) {
      assert.equal(
        check(event, user, false, now),
        event === big || event === upgraded,
      );
      assert(check(event, user, true, now));
      assert(check(event, plus, false, now));
    }
    assert(!check(free, plus, false, now + 1000));
  }
  assert(canExportWatermarkFree(user, [trip, big, upgraded], false, now));
  assert(!canExportWatermarkFree(user, [], false, now));
  assert(!canExportWatermarkFree(user, [trip, free], false, now));
  assert(canExportWatermarkFree(user, [trip, free], true, now));
  assert(canExportWatermarkFree(plus, [free], false, now));
  assert(!canExportWatermarkFree(plus, [free], false, now + 1000));
});
test("monthly upgrade resets once at the start of the UTC month", () => {
  const now = Date.parse("2026-12-31T23:59:59Z");
  const user = {
    subscriptionTier: "plus",
    plusPeriodEnd: "2027-01-02",
    monthlyUpgradeMonth: "2026-12",
    monthlyUpgradesUsed: 1,
  };
  assert(!canUseMonthlyPlusUpgrade(user, now));
  assert(canUseMonthlyPlusUpgrade(user, now + 1000));
  assert(!canUseMonthlyPlusUpgrade(user, Date.parse(user.plusPeriodEnd)));
  assert(!canUseMonthlyPlusUpgrade({ subscriptionTier: "free" }, now));
});
test("unused sources, empty frames and excluded photos do not affect a mixed project", () => {
  const source = (id, planTier) => ({
    id,
    planTier,
    book: { order: [id], excluded: [] },
    photos: [{ id }],
  });
  const paid = source("a", "trip"),
    free = source("b", "free");
  const page = {
    event: "a",
    items: [{ photos: ["a"] }, { source: "b", photos: [""] }, {}],
  };
  const allowed = () =>
    canExportWatermarkFree(
      {},
      selectedPhotoEvents([page], [paid, free]),
      false,
    );
  assert(allowed());
  page.items.push({ source: "b", photos: ["b"] });
  assert(!allowed());
  free.book.excluded.push("b");
  assert(allowed());
});
