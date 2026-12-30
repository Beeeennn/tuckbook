import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const root = fileURLToPath(new URL("../production/", import.meta.url));
const publicPages = ["index", "privacy", "support", "delete-account"];

function isPublicKey(key) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  try {
    const [, payload] = key.split(".");
    return (
      JSON.parse(Buffer.from(payload, "base64url").toString()).role === "anon"
    );
  } catch {
    return false;
  }
}

export function productionConfig(env) {
  const url = env.VITE_SUPABASE_URL || "";
  const key =
    env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  if (key && !isPublicKey(key))
    throw Error(
      "Only a Supabase publishable or legacy anon key can be bundled.",
    );
  if (url && !/^https:\/\/[\w.-]+(:\d+)?\/?$/.test(url))
    throw Error("Expected a Supabase HTTPS origin.");
  return {
    root,
    mode: "site",
    configFile: false,
    envFile: false,
    appType: "mpa",
    // Only the two public connection settings cross into the browser.
    define: {
      "import.meta.env.VITE_USE_CLOUD": JSON.stringify("true"),
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(url),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(key),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(""),
    },
    esbuild: { jsx: "automatic" },
    plugins: [
      {
        name: "production-routes",
        // Render shared navigation at build time so support works without JavaScript.
        transformIndexHtml: {
          order: "pre",
          handler(html, { path }) {
            const current = publicPages.find(
              (name) => path === "/" + name + ".html",
            );
            if (!current) return html;
            const [header, footer] = readFileSync(
              resolve(root, "layout.html"),
              "utf8",
            ).split("<!-- content -->");
            const href = current === "index" ? "/" : "/" + current;
            const page = html
              .replace("<body>", "<body>" + header)
              .replace("</body>", footer + "</body>");
            return page.replaceAll(
              'href="' + href + '"',
              'aria-current="page" href="' + href + '"',
            );
          },
        },
        configurePreviewServer(server) {
          server.middlewares.use((req, _res, next) => {
            const route = req.url?.split("?")[0].replace(/\/$/, "").slice(1);
            if (/^\/e\/[^/?]+\/?(?:\?|$)/.test(req.url ?? ""))
              req.url = "/guest.html";
            else if (/^\/admin\/?(?:\?|$)/.test(req.url ?? ""))
              req.url = "/admin.html";
            else if (route && publicPages.includes(route))
              req.url = "/" + route + ".html";
            next();
          });
        },
      },
    ],
    build: {
      outDir: "../dist-production",
      emptyOutDir: true,
      rollupOptions: {
        input: [...publicPages, "guest", "admin"].map((page) =>
          resolve(root, page + ".html"),
        ),
      },
    },
  };
}
