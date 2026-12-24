// Opt-in test against a dedicated, empty, one-slot test event. See TASK-1.3.md.
import { launch } from "../../tests/launch.mjs";
import assert from "node:assert/strict";

const [, , ref, inviteCode, pin] = process.argv;
if (
  !/^[a-z0-9]{20}$/.test(ref ?? "") ||
  !/^[a-f0-9-]{36}$/i.test(inviteCode ?? "") ||
  !/^\d{4}$/.test(pin ?? "")
) {
  throw Error(
    "Supply the test project reference, test invite UUID and four-digit PIN.",
  );
}
const browser = await launch();
try {
  const page = await browser.newPage();
  const origin = "http://localhost:5173/";
  await page.route(origin, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>R2 check</title>",
    }),
  );
  await page.goto(origin);
  const result = await page.evaluate(
    async ({ ref, inviteCode, pin }) => {
      const token = Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
      async function call(action, fields, expected = [200]) {
        const r = await fetch(
          "https://" + ref + ".supabase.co/functions/v1/photo-access",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-guest-token": token,
            },
            body: JSON.stringify({ action, ...fields }),
          },
        );
        const data = await r.json();
        if (!expected.includes(r.status))
          throw Error(action + " HTTP " + r.status + " " + (data.error ?? ""));
        return data;
      }
      const { eventId } = await call("guest", {
        inviteCode,
        pin,
        name: "Storage test",
      });
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#5c9583";
      ctx.fillRect(0, 0, 64, 64);
      const body = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg"),
      );
      const inputs = [0, 1].map(() => ({
        eventId,
        photoId: crypto.randomUUID(),
        bytes: body.size,
        thumbBytes: body.size,
      }));
      const leases = await Promise.all(
        inputs.map((input) => call("reserve", input, [200, 409])),
      );
      if (
        leases.filter((l) => l.error === "full").length !== 1 ||
        leases.filter((l) => l.state === "pending").length !== 1
      )
        throw Error("Expected exactly one remaining slot.");
      const i = leases.findIndex((l) => l.state === "pending");
      const lease = leases[i];
      const { photoId } = inputs[i];
      const fields = { eventId, photoId, attempt: lease.attempt };
      const replay = await call("reserve", inputs[i]);
      if (replay.attempt !== lease.attempt)
        throw Error("Reservation changed on retry.");
      for (const url of [lease.full, lease.thumb]) {
        const r = await fetch(url, {
          method: "PUT",
          headers: lease.headers,
          body,
        });
        if (!r.ok) throw Error("R2 PUT failed with HTTP " + r.status);
      }
      const first = await call("complete", fields);
      const second = await call("complete", fields);
      await call("get", { eventId, photoId, variant: "full" }, [403]);
      return { eventId, photoId, states: [first.state, second.state] };
    },
    { ref, inviteCode, pin },
  );
  assert.deepEqual(result.states, ["complete", "complete"]);
  console.log(
    "Hosted guest upload, last-slot race, retry and download denial passed.",
    result,
  );
} finally {
  await browser.close();
}
