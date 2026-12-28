import { build } from "vite";
import fs from "node:fs";
const images = {};
for (const f of fs.readdirSync("public/photos"))
  images[f] =
    "data:image/jpeg;base64," + fs.readFileSync("public/photos/" + f, "base64");
const icon =
  "data:image/svg+xml;base64," + fs.readFileSync("public/icon.svg", "base64");
const bundle = await build({
  define: {
    __photos: JSON.stringify(images),
    "import.meta.env.VITE_USE_CLOUD": "false",
  },
  build: {
    assetsInlineLimit: 600000,
    cssCodeSplit: false,
    write: false,
    rollupOptions: { output: { format: "iife", inlineDynamicImports: true } },
  },
});
const script = bundle.output.find((f) => f.type === "chunk").code;
const css = bundle.output.find((f) => f.fileName.endsWith("css")).source;
const html = fs
  .readFileSync("index.html", "utf8")
  .replace("/icon.svg", icon)
  .replace("</head>", "<style>" + css + "</style></head>")
  .replace(
    /<script.*?<\/script>/,
    () =>
      "<script>" +
      script
        .replaceAll("/icon.svg", icon)
        .replaceAll(/<\/script/gi, "<\\/script") +
      "</script>",
  );
fs.writeFileSync("Snapestry.html", html);
fs.writeFileSync("Snapestry-Demo.htm", html);
