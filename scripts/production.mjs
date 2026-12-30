import { build, loadEnv, preview } from "vite";
import { productionConfig } from "./production-config.mjs";

if (process.argv[2] === "build") {
  const env = loadEnv("cloud", process.cwd(), "VITE_SUPABASE_");
  if (
    !env.VITE_SUPABASE_URL ||
    !(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY)
  )
    console.warn(
      "Guest uploads unavailable until public Supabase settings are configured.",
    );
  await build(productionConfig(env));
} else if (process.argv[2] === "preview") {
  const server = await preview({
    ...productionConfig({}),
    preview: { host: "127.0.0.1", port: 4174, strictPort: true },
  });
  server.printUrls();
} else {
  throw new Error("Choose build or preview.");
}
