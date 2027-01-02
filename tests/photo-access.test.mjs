import { test } from "node:test";
import assert from "node:assert/strict";
import { photoAccess } from "../supabase/functions/photo-access/handler.ts";
import { cleanJpeg } from "../supabase/functions/_shared/jpeg.ts";
import { tagged } from "./jpeg-fixture.mjs";

const eventId = crypto.randomUUID(),
  photoId = crypto.randomUUID(),
  user = crypto.randomUUID(),
  attempt = crypto.randomUUID();
const prefix = [eventId, photoId, attempt, ""].join("/");
const origin = "https://photos.example.org",
  token = "ab".repeat(32);
const member = {
    authorization: "Bearer session",
    "cf-connecting-ip": "192.0.2.1",
  },
  guest = { "x-guest-token": token };
function setup(
  respond = () => ({ error: "forbidden" }),
  storage = () => new Response(null, { status: 404 }),
  otp,
) {
  const calls = [],
    signed = [];
  const handler = photoAccess({
    origins: [origin],
    supabase: "https://db.test",
    serviceKey: "secret",
    cleanupSecret: "scheduled-only",
    publicKey: "public",
    async sign(method, key, seconds, headers) {
      signed.push({ method, key, seconds, headers });
      return "https://r2.test/" + key;
    },
    async request(url, options) {
      if (url.startsWith("https://r2.test/")) return storage(url, options);
      if (url.endsWith("/auth/v1/user"))
        return options.headers.authorization === member.authorization
          ? Response.json({ id: user })
          : new Response(null, { status: 401 });
      if (url.endsWith("/auth/v1/otp")) return otp(options);
      assert.equal(options.headers.get("apikey"), "secret");
      const params = JSON.parse(options.body);
      calls.push(params);
      return Response.json(respond(params));
    },
  });
  const send = (action, extra = {}, headers = member) =>
    handler(
      new Request("https://edge.test", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...headers },
        body: JSON.stringify({ action, eventId, photoId, ...extra }),
      }),
    );
  return { calls, signed, send, handler };
}

test("every moderation operation checks Auth and live admin membership, including native callers", async () => {
  const ids = {
    member: user,
    host: crypto.randomUUID(),
    admin: crypto.randomUUID(),
  };
  let authorized = true,
    lookups = 0,
    writes = 0;
  const signatures = [];
  const handler = photoAccess({
    origins: [origin],
    supabase: "https://db.test",
    publicKey: "public",
    serviceKey: "server",
    async request(url, options) {
      if (url.endsWith("/auth/v1/user")) {
        const role = options.headers.authorization.split(" ")[1];
        return ids[role]
          ? Response.json({ id: ids[role], user_metadata: { admin: true } })
          : new Response(null, { status: 401 });
      }
      assert.equal(options.headers.get("apikey"), "server");
      if (url.includes("/rest/v1/admin_users?")) {
        lookups++;
        const actor = new URL(url).searchParams.get("user_id");
        return Response.json(
          authorized && actor === "eq." + ids.admin
            ? [{ user_id: ids.admin }]
            : [],
        );
      }
      assert(url.endsWith("/rest/v1/rpc/moderate"));
      const body = JSON.parse(options.body);
      assert.equal(body.p_user, ids.admin);
      assert(!body.key && !body.uploaderId);
      writes++;
      if (body.p_action === "list")
        return Response.json({ items: [], more: false });
      assert.equal(body.p_report, attempt);
      if (body.p_action === "view")
        return Response.json({ full: "photos/" + prefix + "full.jpg" });
      return Response.json({ ok: true });
    },
    async sign(method, key, seconds) {
      signatures.push({ method, key, seconds });
      return "https://r2.test/temporary";
    },
  });
  const call = (role, operation, headers = {}, extra = {}) =>
    handler(
      new Request("https://edge.test", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(role ? { authorization: "Bearer " + role } : {}),
          ...headers,
        },
        body: JSON.stringify({
          action: "moderate",
          operation,
          filter: "open",
          reportId: attempt,
          userId: ids.admin,
          key: "photos/forged",
          ...extra,
        }),
      }),
    );
  for (const operation of [
    "list",
    "view",
    "dismiss",
    "remove",
    "suspend",
    "unsuspend",
  ]) {
    for (const role of ["", "invalid", "member", "host", "admin"]) {
      const response = await call(role, operation);
      assert.equal(
        response.status,
        role === "admin" ? 200 : ids[role] ? 403 : 401,
      );
      assert.equal(response.headers.get("cache-control"), "no-store");
      if (role !== "admin")
        assert.deepEqual(await response.json(), {
          error: ids[role] ? "forbidden" : "invalid_session",
        });
      else if (operation === "view")
        assert.deepEqual(await response.json(), {
          url: "https://r2.test/temporary",
          expiresIn: 60,
        });
    }
  }
  assert.equal(lookups, 18);
  assert.equal(writes, 6);
  assert.deepEqual(signatures, [
    { method: "GET", key: "photos/" + prefix + "full.jpg", seconds: 60 },
  ]);
  assert.equal(
    (await call("admin", "list", { origin: "https://bad.test" })).status,
    403,
  );
  assert.equal((await call("admin", "list", { origin: "null" })).status, 403);
  assert.equal(
    (await call("admin", "list", { origin }, { filter: "all" })).status,
    400,
  );
  assert.equal(
    (await call("admin", "remove", { origin }, { reportId: "bad" })).status,
    400,
  );
  authorized = false;
  assert.equal((await call("admin", "list", { origin })).status, 403);
  assert.equal(writes, 6);
});

test("suspended accounts cannot reserve, complete, join or write", async () => {
  const { send, signed } = setup(() => ({ error: "suspended" }));
  for (const [action, data] of [
    ["reserve", { bytes: 100, thumbBytes: 20 }],
    ["complete", { attempt }],
    ["join-event-by-code", { code: "12345678" }],
    ["member", { command: { type: "close", event: eventId } }],
  ]) {
    const response = await send(action, data);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "suspended" });
  }
  assert.deepEqual(signed, []);
});

test("claim requires authenticated identity and guest proof, separate from guest-only status", async () => {
  const { send, calls } = setup(() => ({ eventId }));
  const command = { type: "claim", event: eventId, id: crypto.randomUUID() };
  assert.equal(
    (await send("member", { command, proof: token }, guest)).status,
    401,
  );
  assert.equal((await send("member", { command })).status, 401);
  assert.equal((await send("guestStatus")).status, 401);
  assert.equal(
    (
      await send(
        "member",
        { command, proof: token },
        { authorization: "Bearer fake" },
      )
    ).status,
    401,
  );
  assert.equal(calls.length, 0);
  assert.equal((await send("guestStatus", {}, guest)).status, 200);
  assert.equal((await send("member", { command, proof: token })).status, 200);
  assert.equal(calls[0].p_user, null);
  assert.equal(calls[1].p_user, user);
  assert.notEqual(calls[1].p_user, command.id);
  assert.equal(calls[1].p_guest_hash, calls[0].p_guest_hash);
  assert(!JSON.stringify(calls).includes(token));
});

test("member joins share trusted IP protection and malformed PIN creation is rejected", async () => {
  const { send, calls } = setup(() => ({ error: "rate_limited" }));
  const command = { type: "join", id: eventId, value: "1234" };
  assert.equal(
    (await send("member", { command }, { authorization: "Bearer session" }))
      .status,
    503,
  );
  assert.equal(
    (await send("member", { command: { type: "create", pin: "bad" } })).status,
    400,
  );
  assert.equal(
    (
      await send(
        "member",
        { command },
        { ...member, "cf-connecting-ip": "192.0.2.7" },
      )
    ).status,
    429,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].p_address, "192.0.2.7");
  assert.equal(calls[0].p_user, user);
});
test("EXIF GPS, comments, XMP and trailing data are stripped, dimensions are bounded", () => {
  assert(tagged.includes("Exif"));
  const { bytes } = cleanJpeg(tagged, 2048);
  assert.doesNotMatch(
    Buffer.from(bytes).toString("latin1"),
    /Exif|private-|GPSLatitude/,
  );
  assert.deepEqual(cleanJpeg(bytes, 2048).bytes, bytes);
  assert.throws(() => cleanJpeg(tagged, 1));
  assert.throws(() => cleanJpeg(bytes.slice(0, -1), 2048));
  assert.throws(() => cleanJpeg(Buffer.from("<svg/>"), 2048));
});
test("authentication, CORS and object ownership fail closed", async () => {
  const { send, signed, calls, handler } = setup();
  const get = {
    variant: "full",
    userId: crypto.randomUUID(),
    key: "arbitrary",
  };
  assert.equal((await send("get", get, {})).status, 401);
  assert.equal(
    (await send("get", get, { authorization: "Bearer forged" })).status,
    401,
  );
  assert.equal((await send("get", get, guest)).status, 403);
  assert.equal((await send("get", get, { ...member, ...guest })).status, 400);
  assert.equal(
    (await send("get", get, { ...member, origin: "https://untrusted.test" }))
      .status,
    403,
  );
  assert.equal((await send("finish")).status, 400);
  assert.equal(
    (await send("reserve", { bytes: 614401, thumbBytes: 13 })).status,
    413,
  );
  assert.equal(calls.length, 0);
  assert.equal((await send("get", get)).status, 403);
  assert.equal(calls[0].p_user, user);
  assert.equal(signed.length, 0);
  const preflight = await handler(
    new Request(origin, { method: "OPTIONS", headers: { origin } }),
  );
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
});
test("PIN attempts use only the trusted IP and a digest, return 429 on the shared limit", async () => {
  const { send, calls } = setup(() => ({ error: "rate_limited" }));
  const form = {
    inviteCode: eventId,
    pin: "0123",
    name: "Alice",
    ip: "192.0.2.4",
  };
  const headers = { ...guest, "x-forwarded-for": "192.0.2.5" };
  assert.equal((await send("guest", form, headers)).status, 503);
  const r = await send("guest", form, {
    ...headers,
    "cf-connecting-ip": "192.0.2.6",
  });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "900");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].p_address, "192.0.2.6");
  assert.equal(calls[0].p_pin, "0123");
  assert.notEqual(calls[0].p_token_hash, token);
  assert.match(calls[0].p_token_hash, /^[a-f0-9]{64}$/);
});
test("only the reserved pair is signed, with bounded size and no overwrite", async () => {
  const { send, calls, signed } = setup(({ p_action }) =>
    p_action === "reserve"
      ? {
          prefix,
          attempt,
          state: "pending",
          expiresAt: new Date(Date.now() + 600000).toISOString(),
        }
      : { full: "db-key" },
  );
  const r = await send(
    "reserve",
    {
      bytes: 200,
      thumbBytes: 50,
      photoId: photoId.replaceAll("-", ""),
      key: "fake",
    },
    guest,
  );
  assert.equal(r.status, 200);
  assert.equal(calls[0].p_user, null);
  assert.equal(calls[0].p_photo, photoId);
  assert.deepEqual(
    signed.map((s) => s.key),
    ["pending/" + prefix + "full.jpg", "pending/" + prefix + "thumb.jpg"],
  );
  assert.equal(signed[0].seconds, 120);
  assert.equal(signed[0].headers["If-None-Match"], "*");
  assert.equal(signed[1].headers["Content-Length"], "50");
  assert.equal(signed[1].headers["Content-Type"], "image/jpeg");
  await send("get", { variant: "full", key: "fake" });
  assert.deepEqual(signed[2], {
    method: "GET",
    key: "db-key",
    seconds: 60,
    headers: {},
  });
});
test("completion validates both objects before publication and is retryable", async () => {
  const tiny = Buffer.from(tagged);
  // Reduce the dimensions in the fixture's frame header for the thumbnail scan.
  const marker = Math.max(
    tiny.indexOf(Buffer.from([255, 192])),
    tiny.indexOf(Buffer.from([255, 194])),
  );
  assert(marker > 0);
  tiny.writeUInt16BE(100, marker + 5);
  tiny.writeUInt16BE(100, marker + 7);
  let ready = false,
    complete = false;
  const writes = [];
  const { send, calls, signed } = setup(
    ({ p_action }) => {
      if (p_action === "finish") complete = true;
      return complete
        ? { state: "complete" }
        : { prefix, bytes: tagged.length, thumbBytes: tiny.length };
    },
    (url, init) => {
      if (init.method === "PUT") {
        assert(!Buffer.from(init.body).includes("Exif"));
        writes.push(url);
        return new Response(null, { status: 200 });
      }
      const thumb = url.endsWith("thumb.jpg");
      if (thumb && !ready) return new Response(null, { status: 404 });
      return new Response(thumb ? tiny : tagged, {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(tagged.length),
        },
      });
    },
  );
  assert.equal((await send("complete", { attempt })).status, 409);
  assert.equal(writes.length, 0);
  ready = true;
  assert.equal((await send("complete", { attempt })).status, 200);
  assert.equal(writes.length, 2);
  assert(writes.every((x) => x.startsWith("https://r2.test/photos/" + prefix)));
  const count = signed.length;
  assert.equal((await send("complete", { attempt })).status, 200);
  assert.equal(
    (await send("reserve", { bytes: 10, thumbBytes: 10 })).status,
    200,
  );
  assert.equal(signed.length, count);
  assert.equal(calls.filter((x) => x.p_action === "finish").length, 1);
  assert.equal(
    calls.find((x) => x.p_action === "finish").p_bytes,
    cleanJpeg(tagged, 2048).bytes.length,
  );
});
test("corrupt uploads release their own attempt and never publish", async () => {
  const { send, calls, signed } = setup(
    () => ({ prefix, bytes: 4 }),
    () =>
      new Response("oops", {
        headers: { "Content-Length": "4", "Content-Type": "image/jpeg" },
      }),
  );
  assert.equal((await send("complete", { attempt })).status, 422);
  assert.equal(calls[1].p_action, "cancel");
  assert.equal(calls[1].p_attempt, attempt);
  assert(!signed.some((s) => s.method === "PUT"));
});

test("claim codes are generated once, normalised and never sent in plaintext to Postgres", async () => {
  let issued = false;
  const { send, calls } = setup((args) => {
    if (args.p_request.type === "guestStatus") {
      const fresh = !issued;
      issued = true;
      return { guest: { uploaded: 1 }, issued: fresh };
    }
    return { eventId };
  });
  const first = await (await send("guestStatus", {}, guest)).json();
  const code = first.guest.claimCode;
  assert.match(code, /^SNAPESTRY-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(
    (await (await send("guestStatus", {}, guest)).json()).guest.claimCode,
    undefined,
  );
  const command = { type: "claim" };
  assert.equal(
    (await send("member", { command, claimCode: code }, {})).status,
    401,
  );
  assert.equal(
    (await send("member", { command, claimCode: code.toLowerCase() })).status,
    200,
  );
  assert.equal(calls.at(-1).p_code_hash, calls[0].p_code_hash);
  assert.match(calls[0].p_code_hash, /^[a-f0-9]{64}$/);
  assert(!JSON.stringify(calls).includes(code));
});
test("member saves pass revisions, conflicts and narrow preferences through the Edge handler", async () => {
  const revision = crypto.randomUUID();
  const { send, calls } = setup(({ p_request }) => {
    if (p_request.type === "photoPreference") return {};
    return p_request.baseRevision === ""
      ? { revision }
      : { error: "book_conflict" };
  });
  const command = {
    type: "saveBook",
    event: eventId,
    baseRevision: "",
    book: {},
  };
  assert.deepEqual(await (await send("member", { command })).json(), {
    revision,
  });
  const stale = await send("member", {
    command: { ...command, baseRevision: "stale" },
  });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error, "book_conflict");
  const preference = {
    type: "photoPreference",
    event: eventId,
    id: photoId,
    text: "fav",
    value: "on",
  };
  assert.equal((await send("member", { command: preference })).status, 200);
  assert.equal(calls.at(-1).p_user, user);
  assert.deepEqual(calls.at(-1).p_request, preference);
});
test("guest and member deletions require ownership checks before deleting the R2 pair", async () => {
  const { send, signed, calls } = setup(
    () => ({
      full: "photos/approved/full.jpg",
      thumb: "photos/approved/thumb.jpg",
    }),
    () => new Response(null, { status: 204 }),
  );
  for (const headers of [guest, member]) {
    const r = await send("deletePhoto", { key: "untrusted" }, headers);
    assert.deepEqual(await r.json(), { deleted: true });
  }
  assert.equal(calls[0].p_user, null);
  assert.equal(calls[1].p_user, user);
  assert.equal(signed.length, 4);
  assert(
    signed.every(
      (x) => x.method === "DELETE" && x.key.startsWith("photos/approved/"),
    ),
  );
  const denied = setup();
  assert.equal((await denied.send("deletePhoto", {}, guest)).status, 403);
  assert.equal(denied.signed.length, 0);
});

test("PIN-free preview and admission pass only the contributor token and trusted IP", async () => {
  const { send, calls } = setup(() => ({ eventId }));
  const headers = { ...guest, "cf-connecting-ip": "192.0.2.42" };
  for (const action of ["preview", "guest"]) {
    const response = await send(action, { inviteCode: eventId }, headers);
    assert.equal(response.status, 200);
  }
  assert.equal(calls[0].p_name, null);
  assert.equal(calls[1].p_name, "Guest");
  assert.equal(calls[1].p_pin, null);
  assert.equal(calls[1].p_address, "192.0.2.42");
  assert.equal(calls[1].p_invite, eventId);
  assert.equal(
    (await send("preview", { inviteCode: eventId }, guest)).status,
    503,
  );
});
test("event codes bind to the authenticated user, preserve zeroes, and throttle invalid guesses", async () => {
  const { send, calls } = setup(({ p_code }) =>
    p_code ? { eventId } : { error: "rate_limited" },
  );
  const action = "join-event-by-code";
  assert.equal((await send(action, { code: "0123-4567" }, guest)).status, 401);
  assert.equal((await send(action, { code: "0123-4567" }, {})).status, 401);
  assert.equal(
    (await send(action, { code: "0123- 4567", userId: photoId })).status,
    200,
  );
  assert.deepEqual(calls[0], {
    p_user: user,
    p_address: "192.0.2.1",
    p_code: "01234567",
  });
  const limited = await send(action, { code: "SNAPESTRY-ABCD-1234" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "900");
  assert.equal(calls[1].p_code, "");
});
test("snapshot references prevent R2 deletes and only the service can sweep released objects", async () => {
  const { send, signed, calls } = setup((args) =>
    args.p_done
      ? {
          items: [
            { full: "photos/held/full.jpg", thumb: "photos/held/thumb.jpg" },
          ],
        }
      : { retained: true },
  );
  assert.equal((await send("deletePhoto")).status, 200);
  assert.equal(signed.length, 0);
  assert.equal((await send("cleanup")).status, 403);
  assert.equal(
    (await send("cleanup", {}, { "x-cleanup-token": "scheduled-only" })).status,
    200,
  );
  assert.deepEqual(calls.at(-1).p_done, ["photos/held/full.jpg"]);
  assert.deepEqual(
    signed.map((s) => s.method),
    ["DELETE", "DELETE"],
  );
});

test("600 KB ceiling applies before signing and again to pending uploads", async () => {
  const { send, signed, calls } = setup(() => ({
    prefix,
    attempt,
    expiresAt: new Date(Date.now() + 300000).toISOString(),
    bytes: 614401,
  }));
  const response = await send("reserve", { bytes: 614401, thumbBytes: 100 });
  assert.equal(response.status, 413);
  assert.match((await response.json()).message, /600 KB/);
  assert.equal(calls.length, 0);
  assert.equal((await send("complete", { attempt })).status, 413);
  assert.equal(signed.length, 0);
  assert.equal(
    (await send("reserve", { bytes: 614400, thumbBytes: 100 })).status,
    200,
  );
  assert.equal(signed[0].headers["Content-Length"], "614400");
});
test("bulk downloads use the server gate, single saves remain available", async () => {
  const { send, signed } = setup((args) =>
    args.p_action === "get" ? { full: "single" } : { error: "plan_required" },
  );
  assert.equal(
    (await send("get", { variant: "full", bulk: true, preBeta: true })).status,
    403,
  );
  assert.equal(signed.length, 0);
  assert.equal((await send("get", { variant: "full" })).status, 200);
});
test("an invite email requires an event OTP slot before contacting Auth", async () => {
  let sent = 0,
    full = false;
  const { send, calls } = setup(
    () => (full ? { error: "event_otp_limit" } : {}),
    undefined,
    (options) => {
      assert.equal(options.headers.apikey, "public");
      assert.equal(JSON.parse(options.body).email, "a@example.org");
      sent++;
      return Response.json({});
    },
  );
  const data = { inviteCode: attempt, email: "a@example.org" };
  assert.equal((await send("eventOtp", data, {})).status, 200);
  assert.deepEqual(calls[0], { p_invite: attempt });
  full = true;
  assert.equal((await send("eventOtp", data, {})).status, 429);
  assert.equal(sent, 1);
});

test("legacy size backfill is service-only, reads R2 metadata and skips missing objects", async () => {
  const items = [
    { id: user, r2_key: "known" },
    { id: photoId, r2_key: "missing" },
  ];
  const { send, signed, calls } = setup(
    (args) => ({ items: args.p_after ? [] : items }),
    (url, init) => {
      assert.equal(init.method, "HEAD");
      return url.endsWith("known")
        ? new Response(null, { headers: { "Content-Length": "799999" } })
        : new Response(null, { status: 404 });
    },
  );
  assert.equal((await send("measure")).status, 403);
  assert.equal(calls.length, 0);
  const response = await send(
    "measure",
    { bytes: 1, key: "fake" },
    { "x-cleanup-token": "scheduled-only" },
  );
  assert.deepEqual(await response.json(), {
    measured: 1,
    failed: 1,
    next: null,
  });
  assert.deepEqual(
    signed.map((s) => s.key),
    ["known", "missing"],
  );
  assert.deepEqual(calls[1], {
    p_after: photoId,
    p_measured: [{ id: user, bytes: 799999 }],
  });
});
