import type { Piece, Point, Sheet } from "./design";
import type { EventData } from "./domain";
import { decode, draw } from "./ui";

type Context = CanvasRenderingContext2D;
export const keyOf = (source: string, id: string) =>
  JSON.stringify([source, id]);
export type Images = Map<string, HTMLImageElement>;
export function sources(page: Sheet, events: EventData[], thumbnail = false) {
  const urls = new Map<string, string>();
  for (const item of page.items) {
    const e = events.find((e) => e.id === item.source);
    if (e)
      for (const id of item.photos ?? []) {
        const photo = e.photos.find((p) => p.id === id);
        if (photo && !e.book.excluded.includes(id))
          urls.set(keyOf(e.id, id), thumbnail ? photo.thumb : photo.url);
      }
  }
  return urls;
}
export async function loadImages(urls: Map<string, string>) {
  const images: Images = new Map();
  await Promise.all(
    [...urls].map(async ([id, url]) => images.set(id, await decode(url))),
  );
  return images;
}
export function slotAt(it: Piece, local: Point) {
  const n = it.photos?.length ?? 1;
  const v = it.type === "Film down" ? local.y / it.h : local.x / it.w;
  return Math.max(0, Math.min(n - 1, Math.floor((v + 0.5) * n)));
}
function paint(c: Context, i: Piece, images: Images, guides: boolean) {
  const { w, h, type, colour } = i,
    l = -w / 2,
    t = -h / 2;
  c.fillStyle = c.strokeStyle = colour;
  c.textAlign = "center";
  c.textBaseline = "middle";
  function photo(
    n: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const image = images.get(keyOf(i.source!, i.photos![n]));
    if (image)
      draw(
        c,
        image,
        x,
        y,
        width,
        height,
        i.style?.x,
        i.style?.y,
        i.style?.zoom ?? (i.style ? 1.15 : 1),
      );
    else {
      c.fillStyle = "#e0dfd4";
      c.fillRect(x, y, width, height);
      c.fillStyle = "#646e62";
      c.font = "32px Georgia";
      if (guides)
        c.fillText("Choose photo", x + width / 2, y + height / 2, width * 0.85);
    }
  }
  if (type === "Photo" || type === "Polaroid") {
    const pol = type === "Polaroid",
      pad = pol ? w * 0.027 : 0,
      cap = pol ? h * 0.105 : i.style?.caption ? h * 0.14 : 0;
    if (pol) {
      c.shadowColor = "#30221545";
      c.shadowBlur = 14;
      c.shadowOffsetY = 5;
      c.fillStyle = "white";
      c.fillRect(l, t, w, h);
      c.shadowColor = "transparent";
    }
    photo(0, l + pad, t + pad, w - 2 * pad, h - cap - pad);
    if (i.style?.caption) {
      c.fillStyle = "#243b31";
      c.font = Math.min(cap * 0.6, w * 0.08) + 'px "Segoe Print",cursive';
      c.fillText(i.style.caption, 0, (h - cap) / 2, w * 0.94);
    }
  } else if (
    type === "Film across" ||
    type === "Film down" ||
    type === "Strip"
  ) {
    const vertical = type !== "Film across",
      length = vertical ? h : w,
      thick = vertical ? w : h;
    const holes = Math.max(
        3,
        Math.round(length / (type === "Strip" ? 44 : thick * 0.16)),
      ),
      step = length / holes;
    c.fillStyle = "#23221e";
    c.fillRect(l, t, w, h);
    c.fillStyle = "#fff9ec";
    for (let n = 0; n < holes; n++) {
      const pos = -length / 2 + (n + 0.22) * step;
      for (const edge of [-1, 1]) {
        const side =
          edge * thick * (type === "Strip" ? 0.47 : 0.438) - step * 0.25;
        if (vertical) c.fillRect(side, pos, step * 0.5, step * 0.56);
        else c.fillRect(pos, side, step * 0.56, step * 0.5);
      }
    }
    if (type !== "Strip") {
      const count = i.photos!.length,
        cell = length / count,
        p = thick * 0.022;
      for (let a = 0; a < count; a++) {
        const off = -length / 2 + a * cell + p;
        if (vertical) photo(a, -w * 0.38, off, w * 0.76, cell - p * 2);
        else photo(a, off, -h * 0.38, cell - p * 2, h * 0.76);
      }
    }
  } else if (type === "Text" || type === "Date") {
    c.textAlign = i.align ?? "center";
    const lines = (i.text ?? "").split("\n"),
      font = h / lines.length;
    c.font = (i.bold ? "bold " : "") + font + "px " + (i.font || "Georgia");
    lines.forEach((s, n) =>
      c.fillText(
        s,
        i.align === "left" ? l : 0,
        (n - (lines.length - 1) / 2) * font,
        w,
      ),
    );
  } else if (type === "Pen") {
    c.lineWidth = i.size ?? 7;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    for (const p of i.line ?? []) c.lineTo(p.x, p.y);
    c.stroke();
  } else if (type === "Tape") {
    c.globalAlpha = 0.78;
    c.fillRect(l, t, w, h);
    c.strokeStyle = "#ffffff55";
    c.lineWidth = 3;
    for (let x = l; x < w / 2 - h * 0.32; x += w / 16) {
      c.beginPath();
      c.moveTo(x, h / 2);
      c.lineTo(x + h * 0.32, t);
      c.stroke();
    }
  } else if (type === "Square") c.fillRect(l, t, w, h);
  else {
    c.scale(w / 2, h / 2);
    c.beginPath();
    if (type === "Circle" || type === "Sun")
      c.arc(0, 0, type === "Circle" ? 1 : 0.44, 0, Math.PI * 2);
    if (type === "Heart") {
      c.moveTo(0, 0.92);
      c.bezierCurveTo(-1.95, -0.32, -0.52, -1.48, 0, -0.56);
      c.bezierCurveTo(0.52, -1.48, 1.95, -0.32, 0, 0.92);
    }
    if (type === "Star")
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 0.46 : 1,
          a = (k * Math.PI) / 5;
        c.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
      }
    c.fill();
    if (type === "Sun") {
      c.lineWidth = 0.085;
      for (let k = 0; k < 16; k++) {
        c.rotate(Math.PI / 8);
        c.beginPath();
        c.moveTo(0, 0.6);
        c.lineTo(0, k % 2 ? 0.84 : 1);
        c.stroke();
      }
    }
  }
}
export function paintSheet(
  c: Context,
  page: Sheet,
  images: Images,
  watermark = false,
  guides = true,
) {
  const scale = c.canvas.width / 1000,
    height = c.canvas.height / scale;
  c.save();
  c.scale(scale, scale);
  c.fillStyle = page.bg;
  c.fillRect(0, 0, 1000, height);
  c.translate(0, (height - 1250) / 2);
  for (const i of page.items) {
    c.save();
    if (i.ends) {
      const [a, b] = i.ends.map((id) => page.items.find((p) => p.id === id));
      if (a && b) {
        const pin = (p: Piece) => ({
          x: p.x + Math.sin((p.angle * Math.PI) / 180) * p.h * 0.4,
          y: p.y - Math.cos((p.angle * Math.PI) / 180) * p.h * 0.4,
        });
        const u = pin(a),
          v = pin(b);
        c.strokeStyle = c.fillStyle = i.colour;
        c.lineWidth = i.size || 6;
        c.shadowColor = "#45262160";
        c.shadowOffsetY = 3;
        c.shadowBlur = 4;
        c.beginPath();
        c.moveTo(u.x, u.y);
        c.quadraticCurveTo((u.x + v.x) / 2, (u.y + v.y) / 2 + 120, v.x, v.y);
        c.stroke();
        for (const p of [u, v]) {
          c.beginPath();
          c.arc(p.x, p.y, 14, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#ffffffaa";
          c.beginPath();
          c.arc(p.x - 4, p.y - 4, 4, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = i.colour;
        }
      }
    } else {
      c.translate(i.x, i.y);
      c.rotate((i.angle * Math.PI) / 180);
      paint(c, i, images, guides);
    }
    c.restore();
  }
  if (watermark) {
    c.font = "bold 24px Georgia";
    c.textAlign = "right";
    c.fillStyle = "#ffffff";
    c.shadowColor = "#222";
    c.shadowBlur = 5;
    c.fillText("Tuckbook", 972, 600 + height / 2);
  }
  c.restore();
}
export async function jpeg(
  page: Sheet,
  events: EventData[],
  width: number,
  watermark: boolean,
  story = false,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width * (story ? 16 / 9 : 1.25);
  const images = await loadImages(sources(page, events));
  paintSheet(canvas.getContext("2d")!, page, images, watermark, false);
  return canvas.toDataURL("image/jpeg", 0.94);
}
