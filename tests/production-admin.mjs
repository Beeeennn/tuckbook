import assert from "node:assert/strict";

export async function checkAdmin({ browser, output, origin, api }) {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  page.setDefaultTimeout(8000);
  const errors = [],
    operations = [];
  const staffId = crypto.randomUUID();
  const report = {
    id: crypto.randomUUID(),
    eventId: crypto.randomUUID(),
    photoId: crypto.randomUUID(),
    reason: "privacy",
    note: "Review this contribution",
    status: "open",
    createdAt: "2026-12-29T10:30:00Z",
    reviewedAt: null,
    uploaderId: crypto.randomUUID(),
    suspended: false,
  };
  const session = (role) => ({
    user: { id: staffId, user_metadata: { admin: true } },
    access_token: "test-" + role,
    refresh_token: "refresh-" + role,
    expires_in: 3600,
  });
  let role = "member",
    revoked = false,
    previews = 0,
    refreshes = 0;
  const image = "https://objects.test/temporary-preview";
  page.on("pageerror", (err) => errors.push(err.message));
  // A prototype login and a leftover invitation must never authorize or redirect staff.
  await page.addInitScript(
    (scope) => {
      localStorage.setItem(
        scope + "session",
        JSON.stringify({ user: { id: "prototype" } }),
      );
      sessionStorage.setItem(scope + "signInInvite", "unrelated");
    },
    "snapestry:" + api + ":",
  );
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      h = req.headers();
    const json = (data, status = 200) =>
      route.fulfill({
        status,
        json: data,
        headers: { "access-control-allow-origin": origin },
      });
    try {
      if (url.origin === origin) {
        const file = ["/admin", "/admin/"].includes(url.pathname)
          ? "admin.html"
          : url.pathname.slice(1);
        const asset = output.find((f) => f.fileName === file);
        assert.ok(
          asset && !file.includes("guest"),
          "Unexpected staff resource",
        );
        return route.fulfill({
          contentType: file.endsWith(".html")
            ? "text/html"
            : file.endsWith(".css")
              ? "text/css"
              : "application/javascript",
          body: asset.code ?? asset.source,
        });
      }
      assert.ok(!h.referer && !h["x-guest-token"]);
      if (req.url() === image) {
        assert.ok(!h.authorization && !h.apikey);
        previews++;
        return route.fulfill({
          path: "public/photos/8.jpg",
          contentType: "image/jpeg",
        });
      }
      assert.equal(url.origin, api);
      assert.equal(h.apikey, "sb_publishable_fixture");
      if (url.pathname === "/auth/v1/logout") {
        assert.equal(url.search, "?scope=local");
        assert.equal(h.authorization, "Bearer test-" + role);
        return json({});
      }
      const data = req.postDataJSON();
      if (url.pathname === "/auth/v1/otp") {
        assert.deepEqual(data, {
          email: role + "@example.test",
          create_user: false,
        });
        return json({});
      }
      if (url.pathname === "/auth/v1/verify") {
        assert.equal(data.type, "email");
        return data.token === "123456"
          ? json(session(role))
          : json({ error: "invalid" }, 400);
      }
      if (url.pathname === "/auth/v1/token") {
        assert.equal(data.refresh_token, "refresh-admin");
        refreshes++;
        return json(session(role));
      }
      assert.equal(url.pathname, "/functions/v1/photo-access");
      assert.equal(h.authorization, "Bearer test-" + role);
      assert.equal(data.action, "moderate");
      operations.push(data.operation);
      if (role !== "admin" || revoked) return json({ error: "forbidden" }, 403);
      if (data.operation === "list") {
        assert.equal(data.offset, 0);
        return json({
          items:
            (data.filter === "open") === (report.status === "open")
              ? [report]
              : [],
          more: false,
        });
      }
      assert.deepEqual(data, {
        action: "moderate",
        operation: data.operation,
        reportId: report.id,
      });
      switch (data.operation) {
        case "view":
          return json({ url: image, expiresIn: 1 });
        case "suspend":
          report.suspended = true;
          break;
        case "unsuspend":
          report.suspended = false;
          break;
        case "dismiss":
          report.status = "dismissed";
          break;
        case "remove":
          report.status = "removed";
          break;
        default:
          throw Error("Unexpected action");
      }
      return json({ ok: true });
    } catch (error) {
      errors.push(error.message);
      return json({}, 500);
    }
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const press = (name) => button(name).click();
  const confirm = async (name, yes = true) => {
    page.once("dialog", (d) => (yes ? d.accept() : d.dismiss()));
    await press(name);
  };
  const login = async () => {
    await page.getByLabel("Email address").fill(role + "@example.test");
    await press("Send code");
    const code = page.getByLabel("Email code");
    if (role === "member") {
      await code.fill("000000");
      await press("Verify code");
      await page.getByRole("alert").waitFor();
      assert.equal(operations.length, 0);
    }
    await code.fill("123456");
    await press("Verify code");
  };
  const denied = async () => {
    await page.getByText(/Only authorized moderators/).waitFor();
    assert.equal(
      await page.locator("article,.moderationPhoto,[aria-pressed]").count(),
      0,
    );
    assert.ok(!(await page.locator("body").innerText()).includes(report.note));
  };
  const logout = async () => {
    await press("Sign out");
    await page.getByLabel("Email address").waitFor();
    assert.equal(await page.locator("article").count(), 0);
  };
  try {
    await page.goto(origin + "/admin/");
    await page.getByLabel("Email address").waitFor();
    assert.equal(operations.length, 0);
    if (process.env.ADMIN_SCREENSHOTS)
      await page.screenshot({ path: ".local/admin-login.png" });
    for (role of ["member", "host"]) {
      await login();
      await denied();
      await logout();
    }
    assert.deepEqual(operations, ["list", "list"]);
    role = "admin";
    await login();
    await page.getByText(report.note).waitFor();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    if (process.env.ADMIN_SCREENSHOTS)
      await page.screenshot({ path: ".local/admin-queue.png", fullPage: true });
    await page.evaluate(
      (scope) => {
        const key = scope + "staff-session";
        const session = JSON.parse(sessionStorage.getItem(key));
        session.expires_at = 1;
        sessionStorage.setItem(key, JSON.stringify(session));
      },
      "snapestry:" + api + ":",
    );
    await page.reload();
    await page.getByText(report.note).waitFor();
    assert.equal(refreshes, 1);
    assert.equal(previews, 0);
    await press("View photo");
    const photo = page.getByRole("img", { name: "Reported photo" });
    await photo.waitFor();
    await photo.waitFor({ state: "detached" });
    assert.equal(previews, 1);
    const before = operations.length;
    await confirm("Remove photo", false);
    assert.equal(operations.length, before);
    await confirm("Suspend user");
    await confirm("Unsuspend user");
    await button("Suspend user").waitFor();
    await confirm("Dismiss");
    await page.getByText("No open reports.").waitFor();
    await press("Resolved");
    await page.getByText(report.note).waitFor();
    assert.equal(report.status, "dismissed");
    report.status = "open";
    await press("Open");
    await confirm("Remove photo");
    await page.getByText("No open reports.").waitFor();
    assert.equal(report.status, "removed");
    await press("Resolved");
    await page.getByText(report.note).waitFor();
    revoked = true;
    await confirm("Suspend user");
    await denied();
    assert.ok(!report.suspended);
    await logout();
    assert.ok(
      await page.evaluate(
        (scope) =>
          !sessionStorage.getItem(scope + "staff-session") &&
          !!localStorage.getItem(scope + "session") &&
          sessionStorage.getItem(scope + "signInInvite") === "unrelated",
        "snapestry:" + api + ":",
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Staff OTP, member and host denial, admin actions, expiry, revocation and logout passed",
    );
  } finally {
    await page.close();
  }
}
