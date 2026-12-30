import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

// Keep the prototype's entry point, public photos and cloud settings out of this build.
const config = {
  root: fileURLToPath(new URL("../production/", import.meta.url)),
  configFile: false,
  envFile: false,
  appType: "mpa",
  publicDir: false,
  build: {
    outDir: "../dist-production",
    emptyOutDir: true,
  },
};

if (process.argv[2] === "build") {
  await build(config);
} else if (process.argv[2] === "preview") {
  const server = await preview({
    ...config,
    preview: { host: "127.0.0.1", port: 4174, strictPort: true },
  });
  server.printUrls();
} else {
  throw new Error("Choose build or preview.");
}
