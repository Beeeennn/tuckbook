import { launch } from "./launch.mjs";
import fs from "node:fs";
const browser = await launch();
const page = await browser.newPage();
fs.mkdirSync("public/photos", { recursive: true });
for (const [name, n, offset] of [
  ["trips", 3, 0],
  ["roll", 4, 6],
]) {
  const data =
    "data:image/png;base64," +
    fs.readFileSync(".local/" + name + ".png").toString("base64");
  const tiles = await page.evaluate(
    async ({ data, n }) => {
      const img = new Image();
      img.src = data;
      await img.decode();
      const c = document.createElement("canvas"),
        s = img.width / n;
      c.width = c.height = Math.floor(s) - 6;
      return Array.from({ length: n * (n === 3 ? 2 : 4) }, (_, i) => {
        c.getContext("2d").drawImage(
          img,
          (i % n) * s + 3,
          Math.floor(i / n) * s + 3,
          s - 6,
          s - 6,
          0,
          0,
          c.width,
          c.height,
        );
        return c.toDataURL("image/jpeg", 0.94).split(",")[1];
      });
    },
    { data, n },
  );
  tiles.forEach((v, i) =>
    fs.writeFileSync(
      "public/photos/" + (offset + i) + ".jpg",
      Buffer.from(v, "base64"),
    ),
  );
}
await browser.close();
