import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../production/", import.meta.url));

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
    mode: "guest",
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
        name: "guest-invitation",
        configurePreviewServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (/^\/e\/[^/?]+\/?(?:\?|$)/.test(req.url ?? ""))
              req.url = "/guest.html";
            next();
          });
        },
      },
    ],
    build: {
      outDir: "../dist-production",
      emptyOutDir: true,
      rollupOptions: {
        input: [resolve(root, "index.html"), resolve(root, "guest.html")],
      },
    },
  };
}
