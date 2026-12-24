import { launch } from "../tests/launch.mjs";
import fs from "node:fs";
const b = await launch();
const page = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(
  "<style>body{margin:0;display:grid;place-items:center;background:#fffcf6;height:100vh}svg{width:82%}</style>" +
    fs.readFileSync("public/icon.svg", "utf8"),
);
await page.screenshot({ path: "mobile/icon.png" });
await b.close();
