import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, act, view } from "../src/domain.ts";
import { demo } from "../src/demo.ts";
import { eventPages, rebind, postNeedsWatermark } from "../src/design.ts";
test("a carousel only loses its watermark when it contains an included paid photo", () => {
  const events = view(seed(), "mia").events;
  const [paid, free] = events;
  const slide = eventPages(free, "Post")[0];
  const second = eventPages(paid, "Post")[0];
  const layer = second.items.find((i) => i.photos);
  const id = layer.photos[0];
  assert(postNeedsWatermark([slide], events));
  assert(
    postNeedsWatermark(
      [{ ...second, items: second.items.filter((i) => !i.photos) }],
      events,
    ),
  );
  assert(!postNeedsWatermark([slide, second], events));
  const film = { ...layer, type: "Film across", photos: ["", id, ""] };
  slide.items.push(film);
  assert(!postNeedsWatermark([slide], events));
  paid.book.excluded.push(id);
  assert(postNeedsWatermark([slide], events));
  paid.book.excluded = [];
  paid.photos = paid.photos.filter((p) => p.id !== id);
  assert(postNeedsWatermark([slide], events));
});
test("private multi-event projects enforce access and clean withdrawn photos", () => {
  const db = seed(),
    [paid, free] = view(db, "leo").events;
  const project = {
    kind: "Post",
    id: "trip",
    events: [paid.id, free.id],
    title: "Italy & Spain",
    caption: "Private",
    pages: [...eventPages(paid, "Post"), ...eventPages(free, "Post")],
  };
  const save = (project) => act(db, "leo", { type: "saveProject", project });
  save(project);
  assert.equal(view(db, "mia").user.projects, undefined);
  assert.equal(view(db, "ivy").user.projects, undefined);
  const changed = structuredClone(project);
  changed.pages[1].items[0].angle = 45;
  assert.throws(() => save(changed), /pass/);
  changed.pages[1] = project.pages[1];
  changed.pages[0].items[0].source = free.id;
  changed.pages[0].items[0].photos = [free.photos[0].id];
  assert.throws(() => save(changed));
  const preset = { id: "one", page: project.pages[0], title: "Summer" };
  assert.throws(() => act(db, "leo", { type: "savePreset", preset }));
  act(db, "leo", { type: "developer" });
  act(db, "leo", { type: "savePreset", preset });
  const saved = view(db, "leo").user.presets[0];
  assert.equal(saved.page.items[0].photos[0], "");
  assert.equal(rebind(saved.page, free).items[0].photos[0], free.photos[0].id);
  assert.equal(view(db, "mia").user.presets, undefined);
  save(changed);
  act(db, "leo", { type: "developer" });
  save({ ...changed, title: "New name" });
  act(db, "leo", {
    type: "book",
    book: { ...free.book, excluded: [free.photos[0].id] },
    event: free.id,
  });
  const read = () => view(db, "leo").user.projects[0];
  assert.equal(read().pages[0].items[0].photos[0], "");
  act(db, "leo", { type: "leave", event: free.id });
  assert.deepEqual(read().events, [paid.id]);
  assert.equal(read().pages.length, 1);
  assert.throws(() => save(project));
  act(db, "leo", { type: "deleteProject", id: project.id });
  assert.equal(view(db, "leo").user.projects.length, 0);
});
test("post drafts are private and only allow included photos", () => {
  const db = seed();
  const e = view(db, "leo").events[0],
    event = e.id;
  const [a, b] = e.book.order;
  const save = (photos) =>
    act(db, "leo", {
      type: "postDraft",
      event,
      postDraft: { layout: "Mosaic", photos, caption: "Private words" },
    });
  save([a, b]);
  const read = (id) => view(db, id).events.find((x) => x.id === event).book;
  assert.equal(read("mia").postDraft, undefined);
  assert.equal(read("leo").postDraft.caption, "Private words");
  act(db, "leo", {
    type: "book",
    event,
    book: { ...e.book, excluded: [a], postDraft: undefined },
  });
  assert.deepEqual(read("leo").postDraft.photos, [b]);
  assert.throws(() => save([a]));
  assert.throws(() => save([b, b]));
  assert.throws(() => save(["other-event"]));
});
test("last seat race, role-bound invites and rotated codes", () => {
  const db = seed(),
    e = db.events[1],
    event = e.id;
  const id = e.links[0];
  act(db, "mia", { type: "rotate", event, id: "0" });
  assert.throws(() =>
    act(db, "", { type: "guest", token: "g", id, text: "G", value: e.pin }),
  );
  assert.throws(() =>
    act(db, "", {
      type: "guest",
      token: "g",
      id: e.links[1],
      text: "G",
      value: e.pin,
    }),
  );
  for (const token of ["first", "last"])
    act(db, "", {
      type: "guest",
      token,
      id: e.links[0],
      text: token,
      value: e.pin,
    });
  assert.throws(() => act(db, "mia", { type: "role", id: "ivy", event }));
  assert.throws(() => act(db, "leo", { type: "remove", id: "ivy", event }));
});
test("guest reads return only their own records and no invite secrets", () => {
  const db = seed(),
    e = db.events[1],
    token = "g";
  const { result } = demo(db, 1, {
    token,
    action: { type: "guest", id: e.links[0], text: "G", value: e.pin },
  });
  for (const key of [
    "pin",
    "links",
    "address",
    "postcode",
    "venue",
    "city",
    "lat",
    "lng",
  ])
    assert(!(key in result.guest), key);
  assert.equal(result.guest.photos.length, 0);
  assert.equal(result.guest.members.length, 1);
  assert.equal(result.data, undefined);
});
test("reports and blocks are private and never replenish shared slots", () => {
  const db = seed(),
    event = db.events[0].id;
  act(db, "ivy", { type: "report", event, id: "pic0", text: "Unwanted" });
  act(db, "ivy", { type: "block", event, id: "leo" });
  const ivy = view(db, "ivy").events[0],
    mia = view(db, "mia").events[0];
  assert.equal(ivy.total, mia.photos.length);
  assert(!ivy.photos.some((p) => p.id === "pic0" || p.owner === "leo"));
  assert(mia.photos.some((p) => p.id === "pic0"));
});
test("two requests compete for the last slot and failed requests do not mutate the store", () => {
  let db = seed();
  const e = db.events[1];
  e.mode = "overall";
  e.photos = Array.from({ length: 23 }, (_, id) => ({
    id: String(id),
    owner: "leo",
    url: "",
    thumb: "",
  }));
  const upload = (id) => ({
    actor: id,
    action: {
      type: "upload",
      event: e.id,
      photo: {
        id,
        url: "data:image/jpeg;base64,a",
        thumb: "data:image/jpeg;base64,b",
      },
    },
  });
  db = demo(db, 1, upload("mia")).db;
  assert.throws(() => demo(db, 2, upload("leo")), /full/);
  assert.equal(db.events[1].photos.length, 24);
});
