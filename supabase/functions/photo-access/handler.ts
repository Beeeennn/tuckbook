import { displayByteLimit } from "../_shared/limits.ts";
import { cleanJpeg } from "../_shared/jpeg.ts";

export type Sign = (
  method: "GET" | "PUT" | "DELETE" | "HEAD",
  key: string,
  seconds: number,
  headers: Record<string, string>,
) => Promise<string>;
export type Settings = {
  preBeta?: boolean;
  claimSecret?: string;
  cleanupSecret?: string;
  origins: string[];
  supabase: string;
  publicKey: string;
  serviceKey: string;
  sign: Sign;
  request?: typeof fetch;
};
type Fields = Record<string, unknown>;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
class Failure extends Error {
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
  status: number;
}
function check(
  valid: unknown,
  status = 400,
  reason = "invalid",
): asserts valid {
  if (!valid) throw new Failure(status, reason);
}
function id(value: unknown) {
  // The persistent upload queue already uses compact, 16-byte random IDs.
  if (typeof value === "string" && /^[a-f0-9]{32}$/i.test(value))
    value = value.replace(
      /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
      "$1-$2-$3-$4-$5",
    );
  check(typeof value === "string" && uuid.test(value));
  return value.toLowerCase();
}
async function readBounded(r: Request | Response, limit: number) {
  const reader = r.body?.getReader();
  check(reader);
  const out = new Uint8Array(limit);
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return out.subarray(0, length);
      if (length + value.length > limit) {
        await reader.cancel();
        throw new Failure(413, "too_large");
      }
      out.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}
async function digest(token: string) {
  check(/^[a-f0-9]{64}$/.test(token), 401, "invalid_session");
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const writeHeaders = (size: number) => ({
  "Content-Type": "image/jpeg",
  "Content-Length": String(size),
  "If-None-Match": "*",
});

export function photoAccess(settings: Settings) {
  const { origins, supabase, publicKey, serviceKey, sign } = settings;
  const request = settings.request ?? fetch;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  async function codeHash(code: string) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(settings.claimSecret || serviceKey),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const result = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode("snapestry-claim-v1:" + code),
    );
    return Array.from(new Uint8Array(result), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  }
  function serviceHeaders() {
    const headers = new Headers({
      "Content-Type": "application/json",
      apikey: serviceKey,
    });
    if (serviceKey.startsWith("eyJ"))
      headers.set("Authorization", "Bearer " + serviceKey);
    return headers;
  }
  async function rpc(
    name:
      | "moderate"
      | "photo_guest"
      | "photo_slot"
      | "snapestry_action"
      | "join_event_by_code"
      | "photo_sizes"
      | "photo_cleanup"
      | "event_otp_slot",
    params: Fields,
  ) {
    const response = await request(supabase + "/rest/v1/rpc/" + name, {
      method: "POST",
      redirect: "error",
      headers: serviceHeaders(),
      body: JSON.stringify(params),
    });
    check(response.ok, 502, "database_unavailable");
    const data = await response.json();
    if (data.error) {
      const status: Record<string, number> = {
        forbidden: 403,
        suspended: 403,
        not_found: 404,
        rate_limited: 429,
        event_otp_limit: 429,
        photo_too_large: 413,
        plan_required: 403,
        invalid: 400,
      };
      throw new Failure(status[data.error] ?? 409, data.error);
    }
    return data;
  }
  async function session(req: Request) {
    const auth = req.headers.get("authorization");
    check(auth && /^Bearer [^\s]+$/i.test(auth), 401, "invalid_session");
    const r = await request(supabase + "/auth/v1/user", {
      headers: { apikey: publicKey, authorization: auth },
      redirect: "error",
    });
    check(r.ok, 401, "invalid_session");
    return id((await r.json()).id);
  }
  async function moderate(req: Request, data: Fields) {
    const actor = await session(req);
    const lookup = await request(
      supabase + "/rest/v1/admin_users?select=user_id&user_id=eq." + actor,
      { headers: serviceHeaders(), redirect: "error", cache: "no-store" },
    );
    check(lookup.ok, 502, "database_unavailable");
    const admins = await lookup.json();
    check(
      Array.isArray(admins) && admins[0]?.user_id === actor,
      403,
      "forbidden",
    );
    const op = data.operation;
    if (op === "list") {
      const offset = data.offset ?? 0;
      check(
        typeof offset === "number" &&
          Number.isSafeInteger(offset) &&
          offset >= 0 &&
          offset <= 2147483647,
      );
      check(data.filter === "open" || data.filter === "resolved");
      return rpc("moderate", {
        p_user: actor,
        p_action: op,
        p_resolved: data.filter === "resolved",
        p_offset: offset,
      });
    }
    check(
      op === "view" ||
        op === "dismiss" ||
        op === "remove" ||
        op === "suspend" ||
        op === "unsuspend",
    );
    const result = await rpc("moderate", {
      p_user: actor,
      p_action: op,
      p_report: id(data.reportId),
    });
    if (op === "view") {
      check(
        typeof result.full === "string" && result.full.startsWith("photos/"),
        502,
        "unavailable",
      );
      return { url: await sign("GET", result.full, 60, {}), expiresIn: 60 };
    }
    return { ok: true };
  }
  // Only pending/ is writable by clients. Never sign a public PUT to photos/.
  async function staged(key: string, size: number, maxEdge: number) {
    if (maxEdge === 2048)
      check(size <= displayByteLimit, 413, "photo_too_large");
    const r = await request(await sign("GET", "pending/" + key, 60, {}), {
      redirect: "error",
    });
    check(r.status !== 404, 409, "incomplete");
    if (maxEdge === 2048)
      check(
        Number(r.headers.get("content-length")) <= displayByteLimit,
        413,
        "photo_too_large",
      );
    check(r.ok, 502, "storage_unavailable");
    check(
      r.headers.get("content-type") === "image/jpeg" &&
        Number(r.headers.get("content-length")) === size,
      422,
      "invalid_image",
    );
    const raw = await readBounded(r, size);
    check(raw.length === size, 422, "invalid_image");
    try {
      return cleanJpeg(raw, maxEdge);
    } catch {
      throw new Failure(422, "invalid_image");
    }
  }
  async function publish(key: string, body: Uint8Array<ArrayBuffer>) {
    const headers = writeHeaders(body.length);
    const url = await sign("PUT", "photos/" + key, 60, headers);
    const r = await request(url, {
      method: "PUT",
      body,
      headers,
      redirect: "error",
    });
    // A simultaneous finalize or a retry after a lost response already wrote
    // the same immutable object for this lease.
    check(r.ok || r.status === 412, 502, "storage_unavailable");
  }

  async function removePair(row: { full: string; thumb: string }) {
    await Promise.all(
      [row.full, row.thumb].map(async (key) => {
        const response = await request(await sign("DELETE", key, 60, {}), {
          method: "DELETE",
          redirect: "error",
        });
        check(
          response.ok || response.status === 404,
          502,
          "storage_unavailable",
        );
      }),
    );
  }

  async function handle(req: Request) {
    check(req.method === "POST", 405, "post_required");
    check(
      req.headers.get("content-type")?.split(";")[0].trim() ===
        "application/json",
      415,
      "json_required",
    );
    const bytes = await readBounded(req, 512 * 1024);
    let data: Fields;
    try {
      data = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Failure(400, "invalid");
    }
    check(data && typeof data === "object" && !Array.isArray(data));
    const guest = req.headers.get("x-guest-token");
    const action = data.action;
    check(
      !guest || !req.headers.has("authorization"),
      400,
      "ambiguous_session",
    );
    if (action === "moderate") return moderate(req, data);
    if (action === "eventOtp") {
      check(
        !guest && !req.headers.has("authorization"),
        400,
        "ambiguous_session",
      );
      check(
        typeof data.email === "string" &&
          data.email.length <= 320 &&
          /^[^\s@]+@[^\s@]+$/.test(data.email),
      );
      await rpc("event_otp_slot", { p_invite: id(data.inviteCode) });
      const response = await request(supabase + "/auth/v1/otp", {
        method: "POST",
        headers: { apikey: publicKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.email, create_user: true }),
        redirect: "error",
      });
      check(response.status !== 429, 429, "event_otp_limit");
      check(response.ok, 502, "otp_unavailable");
      return { sent: true };
    }
    if (action === "cleanup" || action === "measure") {
      check(
        !guest &&
          !!settings.cleanupSecret &&
          req.headers.get("x-cleanup-token") === settings.cleanupSecret,
        403,
        "forbidden",
      );
      if (action === "measure") {
        const after = data.after == null ? null : id(data.after);
        const { items } = await rpc("photo_sizes", {
          p_after: after,
          p_measured: [],
        });
        if (!items.length) return { measured: 0, failed: 0, next: null };
        const measured: { id: string; bytes: number }[] = [];
        // Neither object keys nor byte counts come from the caller.
        for (const item of items) {
          try {
            const url = await sign("HEAD", item.r2_key, 60, {});
            const response = await request(url, {
              method: "HEAD",
              redirect: "error",
            });
            const bytes = Number(response.headers.get("content-length"));
            if (
              response.status === 200 &&
              Number.isInteger(bytes) &&
              bytes > 0 &&
              bytes <= 2147483647
            )
              measured.push({ id: item.id, bytes });
          } catch {
            // Missing objects stay unmeasured and can be retried later.
          }
        }
        const last = items[items.length - 1].id;
        const more = await rpc("photo_sizes", {
          p_after: last,
          p_measured: measured,
        });
        return {
          measured: measured.length,
          failed: items.length - measured.length,
          next: more.items.length ? last : null,
        };
      }
      const batch = await rpc("photo_cleanup", { p_done: [] });
      const done: string[] = [];
      for (const item of batch.items) {
        try {
          await removePair(item);
          done.push(item.full);
        } catch {
          /* retry on the next sweep */
        }
      }
      if (done.length) await rpc("photo_cleanup", { p_done: done });
      return { removed: done.length, failed: batch.items.length - done.length };
    }
    if (action === "join-event-by-code") {
      check(!guest, 401, "invalid_session");
      const actor = await session(req);
      const address = req.headers.get("cf-connecting-ip");
      check(
        address && /^[0-9a-f:.]{2,45}$/i.test(address),
        503,
        "no_trusted_ip",
      );
      const code =
        typeof data.code === "string" ? data.code.replace(/[\s-]/g, "") : "";
      // Invalid formats count against the same database limit.
      return rpc("join_event_by_code", {
        p_user: actor,
        p_address: address,
        p_code: /^[0-9]{8}$/.test(code) ? code : "",
      });
    }
    if (action === "guestStatus") {
      check(guest, 401, "invalid_session");
      const raw = Array.from(
        crypto.getRandomValues(new Uint8Array(8)),
        (b) => alphabet[b % 32],
      ).join("");
      const status = await rpc("snapestry_action", {
        p_request: { type: "guestStatus", event: id(data.eventId) },
        p_user: null,
        p_guest_hash: await digest(guest),
        p_code_hash: await codeHash(raw),
        p_address: null,
      });
      if (status.issued && status.guest?.uploaded > 0)
        status.guest.claimCode =
          "SNAPESTRY-" + raw.slice(0, 4) + "-" + raw.slice(4);
      return { guest: status.guest };
    }
    if (action === "deletePhoto") {
      const row = await rpc("snapestry_action", {
        p_request: {
          type: "deletePhoto",
          event: id(data.eventId),
          id: id(data.photoId),
        },
        p_user: guest ? null : await session(req),
        p_guest_hash: guest ? await digest(guest) : null,
        p_address: null,
      });
      if (!row.retained) await removePair(row);
      return { deleted: true };
    }
    if (action === "member") {
      check(!guest, 401, "invalid_session");
      const actor = await session(req);
      const command = data.command as Fields;
      check(
        command &&
          typeof command.type === "string" &&
          command.type !== "guestStatus" &&
          command.type !== "deletePhoto",
      );
      let address = null,
        proof = null;
      let manual = null;
      if (command.type === "claim") {
        const token = data.guestSessionToken ?? data.proof;
        check(
          (typeof token === "string") !== (typeof data.claimCode === "string"),
          401,
          "invalid_session",
        );
        if (typeof token === "string") proof = await digest(token);
        else {
          const code = String(data.claimCode)
            .trim()
            .toUpperCase()
            .replace(/[-\s]/g, "")
            .replace(/^SNAPESTRY(?=.{8}$)/, "");
          manual = await codeHash(code.length === 8 ? code : "invalid");
        }
      }
      if (command.type === "join" || command.type === "claim") {
        address = req.headers.get("cf-connecting-ip");
        check(
          address && /^[0-9a-f:.]{2,45}$/i.test(address),
          503,
          "no_trusted_ip",
        );
        if (command.type === "join") id(command.id);
      }
      if (
        command.type === "create" ||
        (command.type === "rotate" && command.id === "pin")
      )
        check(typeof command.pin === "string" && /^\d{4}$/.test(command.pin));
      return rpc("snapestry_action", {
        p_request:
          command.type === "claim"
            ? { type: "claim", event: command.event ? id(command.event) : null }
            : command,
        p_user: actor,
        p_guest_hash: proof,
        p_code_hash: manual,
        p_pre_beta: settings.preBeta === true,
        p_address: address,
      });
    }
    if (action === "guest" || action === "preview") {
      check(guest, 401, "invalid_session");
      // Only trust the single address set by the managed Cloudflare ingress.
      // Never use a caller-supplied X-Forwarded-For chain or a JSON field.
      const address = req.headers.get("cf-connecting-ip");
      check(
        address && /^[0-9a-f:.]{2,45}$/i.test(address),
        503,
        "no_trusted_ip",
      );
      const name = data.name ?? "Guest";
      check(
        typeof name === "string" && name.trim().length > 0 && name.length <= 80,
      );
      check(
        data.pin === undefined ||
          (typeof data.pin === "string" && /^\d{4}$/.test(data.pin)),
      );
      return rpc("photo_guest", {
        p_invite: id(data.inviteCode),
        p_pin: data.pin ?? null,
        p_address: address,
        p_token_hash: await digest(guest),
        p_name: action === "preview" ? null : name.trim(),
      });
    }
    check(
      action === "get" ||
        action === "reserve" ||
        action === "complete" ||
        action === "cancel",
    );
    check(!(guest && action === "get"), 403, "forbidden");
    const eventId = id(data.eventId),
      photoId = id(data.photoId);
    const actor = {
      p_event: eventId,
      p_photo: photoId,
      p_user: guest ? null : await session(req),
      p_token_hash: guest ? await digest(guest) : null,
    };
    const slot = (p_action: string, extra: Fields = {}) =>
      rpc("photo_slot", { ...actor, p_action, ...extra });
    if (action === "get") {
      check(data.variant === "full" || data.variant === "thumb");
      const row = await slot(
        data.bulk === true && !settings.preBeta ? "bulk" : "get",
      );
      return {
        url: await sign("GET", row[data.variant], 60, {}),
        expiresIn: 60,
      };
    }
    if (action === "reserve") {
      const size = Number(data.bytes),
        thumb = Number(data.thumbBytes);
      check(Number.isInteger(size) && size === data.bytes && size >= 1);
      check(
        Number.isInteger(thumb) &&
          thumb === data.thumbBytes &&
          thumb >= 1 &&
          thumb <= 524288,
      );
      check(size <= displayByteLimit, 413, "photo_too_large");
      const row = await slot("reserve", {
        p_bytes: size,
        p_thumb_bytes: thumb,
      });
      if (row.state === "complete") return row;
      const expiresIn = Math.min(
        120,
        Math.floor((Date.parse(row.expiresAt) - Date.now()) / 1000),
      );
      check(expiresIn > 0, 409, "stale");
      const put = (file: string, n: number) =>
        sign("PUT", "pending/" + row.prefix + file, expiresIn, writeHeaders(n));
      return {
        state: "pending",
        attempt: row.attempt,
        expiresAt: row.expiresAt,
        expiresIn,
        full: await put("full.jpg", size),
        thumb: await put("thumb.jpg", thumb),
        headers: { "Content-Type": "image/jpeg", "If-None-Match": "*" },
      };
    }
    const lease = { p_attempt: id(data.attempt) };
    if (action === "cancel") return slot("cancel", lease);
    const row = await slot("inspect", lease);
    if (row.state === "complete") return row;
    const full = row.prefix + "full.jpg",
      thumb = row.prefix + "thumb.jpg";
    try {
      const image = await staged(full, row.bytes, 2048);
      const small = await staged(thumb, row.thumbBytes, 300);
      check(image.bytes.length <= displayByteLimit, 413, "photo_too_large");
      await publish(full, image.bytes);
      await publish(thumb, small.bytes);
      return await slot("finish", {
        ...lease,
        p_ratio: image.width / image.height,
        p_bytes: image.bytes.length,
      });
    } catch (error) {
      // Missing uploads can be retried. Invalid immutable objects need a new attempt.
      if (error instanceof Failure && [413, 422].includes(error.status))
        await slot("cancel", lease);
      throw error;
    }
  }

  return async (req: Request) => {
    const origin = req.headers.get("origin");
    const headers = new Headers({
      "Cache-Control": "no-store",
      Vary: "Origin",
    });
    if (origin !== null) {
      if (origin === "null" || !origins.includes(origin))
        return new Response(null, { status: 403, headers });
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set(
        "Access-Control-Allow-Headers",
        "authorization, apikey, content-type, x-guest-token, x-client-info",
      );
    }
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    try {
      return Response.json(await handle(req), { headers });
    } catch (error) {
      const failure =
        error instanceof Failure ? error : new Failure(502, "unavailable");
      if (failure.status === 429) headers.set("Retry-After", "900");
      return Response.json(
        {
          error: failure.message,
          ...(failure.message === "photo_too_large"
            ? {
                message:
                  "Photo exceeds the optimised upload limit of 600 KB (614400 bytes). Please resize it and retry.",
              }
            : {}),
        },
        { status: failure.status, headers },
      );
    }
  };
}
