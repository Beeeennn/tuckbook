import { test } from "node:test";
import { cropFor, eventPages, rebind } from "../src/design.ts";
import assert from "node:assert/strict";
import { act, view, seed, sweep, cap, slots, iso, day } from "../src/domain.ts";
const photo = (id) => ({
  id,
  url: "data:image/jpeg;base64,a",
  thumb: "data:image/jpeg;base64,b",
});
test("shared photos and private covers, captions and exclusions survive reopening", () => {
  const db = seed(),
    e = db.events[0],
    event = e.id;
  const book = view(db, "ivy").events[0].book;
  book.fav = "pic0";
  book.captions[1] = "Private";
  book.excluded = ["pic6"];
  act(db, "ivy", { type: "book", book, event });
  assert.equal(view(db, "mia").events[0].book.fav, "");
  assert.equal(view(db, "leo").events[0].book.captions[1], undefined);
  assert.equal(view(db, "ivy").events[0].links.length, 0);
  act(db, "mia", { event, type: "close" });
  act(db, "leo", { event, type: "upload", photo: photo("extra") });
  act(db, "mia", { event, type: "close" });
  const b = view(db, "ivy").events[0].book;
  assert.equal(b.order.at(-1), "extra");
  assert(!b.order.includes("pic6"));
  assert.equal(b.captions[1], "Private");
  act(db, "mia", { event, type: "deletePhoto", id: "pic0" });
  assert.equal(view(db, "ivy").events[0].book.fav, "");
});
test("24 to 120 to 240 to 360, retries and expiry", () => {
  const db = seed(),
    e = db.events[1],
    event = e.id;
  assert.equal(cap(e), 24);
  db.now += day * 1800;
  sweep(db);
  assert(db.warned.length);
  for (const id of ["1", "2", "3"]) {
    act(db, "leo", { type: "pass", event, id });
    assert.equal(cap(e), 120 * Number(id));
    assert.throws(() => act(db, "leo", { type: "pass", event, id }));
  }
  db.now += day * 40;
  sweep(db);
  assert.equal(db.events.length, 1);
  db.now += day * 1800;
  sweep(db);
  assert.equal(db.events.length, 0);
});
test("remainder goes to earliest, web identity retained and claim consumes no seat", () => {
  const db = seed(),
    e = db.events[1],
    event = e.id;
  act(db, "leo", { type: "leave", event });
  e.photos = Array.from({ length: 15 }, (_, i) => photo(String(i)));
  for (const token of ["a", "b", "c", "a"])
    act(db, "", {
      type: "guest",
      token,
      text: "Guest",
      id: e.links[0],
      value: e.pin,
    });
  assert.deepEqual(
    e.members.filter((m) => m.role !== "viewer").map((m) => m.left),
    [3, 2, 2, 2],
  );
  assert.throws(() =>
    act(db, "", {
      type: "guest",
      token: "d",
      text: "Guest",
      id: e.links[0],
      value: e.pin,
    }),
  );
  const g = db.guests.a;
  act(db, g, { type: "upload", event, photo: photo("guest") });
  act(db, g, { type: "claim", event, id: "leo", token: "a" });
  assert.equal(e.photos.at(-1).owner, "leo");
  assert.equal(e.members.length, 5);
  assert.equal(db.guests.a, undefined);
});
test("shared capacity cannot be overdrawn, viewers cannot upload or buy", () => {
  const db = seed(),
    e = db.events[1],
    event = e.id;
  e.mode = "overall";
  assert.throws(() =>
    act(db, "ivy", { type: "upload", event, photo: photo("bad") }),
  );
  assert.throws(() => act(db, "ivy", { type: "pass", event, id: "tx" }));
  for (let i = 0; i < 20; i++)
    act(db, i % 2 ? "mia" : "leo", {
      event,
      type: "upload",
      photo: photo(String(i)),
    });
  act(db, "mia", { event, type: "upload", photo: photo("19") });
  assert.throws(() =>
    act(db, "leo", { event, type: "upload", photo: photo("21") }),
  );
  assert.equal(e.photos.length, 24);
});
test("host deletion retains photos and passes control to a contributor", () => {
  const db = seed(),
    e = db.events[0];
  act(db, "mia", { type: "deleteAccount" });
  assert.equal(e.members[0].role, "host");
  assert.equal(e.photos[0].owner, "");
  assert.equal(e.members[0].id, "leo");
  act(db, "leo", { event: e.id, type: "leave" });
  assert.equal(e.closed, true);
  assert(db.events.includes(e));
});
test("past memories are exempt and two free creations count even after leaving", () => {
  const db = seed(),
    { title, city, country, lat, lng, date, mode, tag } = db.events[0],
    details = {
      title,
      city,
      country,
      lat,
      lng,
      date,
      mode,
      tag,
      end: "",
      venue: "",
    };
  for (let i = 0; i < 4; i++) {
    act(db, "mia", { type: "create", details, value: i < 2 ? "past" : "" });
    act(db, "mia", { type: "leave", event: db.events[0].id });
  }
  assert.throws(() => act(db, "mia", { type: "create", details }));
  act(db, "mia", { type: "create", details, id: "payment" });
  assert.equal(cap(db.events[0]), 120);
  db.now += 31 * day;
  sweep(db);
  assert.equal(db.users.mia.created.length, 0);
});

test("private page and cover crops stay independent of originals, other members and presets", () => {
  const db = seed(),
    e = db.events[0];
  const event = e.id,
    before = structuredClone(e.photos);
  const book = view(db, "ivy").events[0].book;
  const id = book.order[0];
  book.fav = id;
  const cover = { x: 20, y: 36, zoom: 0.8, fit: true };
  book.coverCrops = { [id]: cover };
  book.styles[id] = { x: 75, y: 20, zoom: 1.6, caption: "Mine" };
  act(db, "ivy", { type: "book", event, book });
  const mine = view(db, "ivy").events[0];
  const pages = eventPages(mine, "Scrapbook");
  const placed = (s) => s.items.find((i) => i.photos?.[0] === id);
  assert.deepEqual(cropFor(placed(pages[0]), 0), cover);
  assert.equal(cropFor(placed(pages[1]), 0).zoom, 1.6);
  assert.equal(cropFor(placed(eventPages(mine, "Post")[0]), 0).zoom, 1);
  const other = view(db, "mia").events[0];
  assert.equal(other.book.coverCrops, undefined);
  assert.equal(other.book.styles[id], undefined);
  assert.deepEqual(e.photos, before);
  assert.equal(
    rebind(pages[0], other).items.find((i) => i.photos).crops,
    undefined,
  );
  act(db, "mia", { type: "deletePhoto", event, id });
  assert.equal(view(db, "ivy").events[0].book.coverCrops[id], undefined);
});

test("eight-digit viewer codes are separate, rotatable, and never grant uploads", () => {
  const db = seed();
  const {
    id: event,
    viewerCode,
    joinCode,
  } = view(db, "mia").events.find((e) => !e.passes && !e.closed);
  assert.match(viewerCode, /^[0-9]{8}$/);
  assert.match(joinCode, /^[0-9]{8}$/);
  assert.notEqual(viewerCode, joinCode);
  const e = db.events.find((x) => x.id === event);
  const before = e.members.map((x) => x.left);
  for (const id of ["watch", "extra", "uploader"])
    act(db, "mia", { type: "signup", id, text: id });
  const join = (who, value) => act(db, who, { type: "joinCode", value });
  assert.equal(
    join("watch", viewerCode.slice(0, 4) + " " + viewerCode.slice(4)),
    event,
  );
  assert.equal(join("watch", joinCode), event);
  const seen = view(db, "watch").events[0];
  assert.equal(seen.members.find((x) => x.id === "watch").role, "viewer");
  assert(!seen.viewerCode && !seen.joinCode);
  assert.deepEqual(
    e.members.slice(0, before.length).map((x) => x.left),
    before,
  );
  assert.throws(() =>
    act(db, "watch", { event, type: "upload", photo: photo("no") }),
  );
  assert.throws(() => act(db, "watch", { event, type: "rotateViewerCode" }));
  assert.throws(() => join("extra", viewerCode), /viewer.*taken/);
  act(db, "mia", { event, type: "rotateViewerCode" });
  assert.notEqual(e.viewerCode, viewerCode);
  assert.throws(() => join("extra", viewerCode), /eight-digit/);
  assert.equal(join("uploader", joinCode), event);
  assert.equal(e.members.find((x) => x.id === "uploader").role, "contributor");
});
