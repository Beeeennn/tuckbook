import { useBack } from "./navigation";
import { appName } from "../mobile/shared/brand";
import { displayByteLimit } from "../supabase/functions/_shared/limits.ts";
import { native, post } from "./native";
import { imageUrl } from "./cloud";
import { cleanJpeg } from "../supabase/functions/_shared/jpeg";
import { useEffect, useRef, type ReactNode } from "react";
import { uid, type EventData, type Photo } from "./domain";
const paths = {
  copy: "M10 8h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16H3V3h12v1",
  crop: "M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14",
  ticket: "M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6z M15 5v2m0 4v2m0 4v2",
  camera:
    "M8 5l2-2h4l2 2h3a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  calendar:
    "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M8 3v4m8-4v4M3 10h18M8 15h2m4 0h2",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2C6 7 6 17 12 22C18 17 18 7 12 2Z",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.5 M3 12h.5 M3 18h.5",
  plus: "M12 4v16 M4 12h16",
  minus: "M4 12h16",
  x: "M5 5l14 14 M19 5L5 19",
  bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 3 4 0M12 2v1",
  pin: "M12 22S4 14 4 9a8 8 0 0 1 16 0q0 5-8 13 M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  search: "M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  right: "M9 5l7 7-7 7",
  left: "M15 5l-7 7 7 7",
  down: "M6 9l6 6 6-6",
  focus:
    "M12 2v4m0 12v4M2 12h4m12 0h4 M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0 M14 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0",
  photo:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 17l6-6 6 6 3-3 3 3M16 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  book: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  people:
    "M14 20a6 6 0 0 0-12 0 M12 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0 M16 4a4 4 0 0 1 0 8 M17 15q5 1 5 5",
  heart: "M12 21 3.6 12.5C-2 5 7 0 12 6c5-6 14-1 8.4 6.5Z",
  share: "M12 15V2m-5 5 5-5 5 5 M5 10H3v11h18V10h-2",
  download: "M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5",
  more: "M4 12h.3 M12 12h.3 M20 12h.3",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3",
  check: "M4 12l5 5L20 6",
  filter: "M3 7h6m4 0h8M3 17h11m4 0h3M9 5h4v4H9zm5 10h4v4h-4z",
};
export type Icon = keyof typeof paths;
export function I({ n, s = 19 }: { n: Icon; s?: number }) {
  return (
    <svg
      aria-hidden
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={n === "more" ? 4 : 1.85}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[n]} />
    </svg>
  );
}
export function Btn({
  n,
  label,
  go,
}: {
  n: Icon;
  label: string;
  go: () => void;
}) {
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      onClick={go}
    >
      <I n={n} />
    </button>
  );
}
export function Logo() {
  return (
    <div className="logo">
      <img src="/icon.svg" alt="" />
      {appName}
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useBack("dialog", true, close);
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      onCancel={(ev) => {
        if (ev.target !== ev.currentTarget) return;
        ev.stopPropagation();
        ev.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        backdropPress.current = e.target === ref.current;
      }}
      onClick={(e) => {
        if (backdropPress.current && e.target === ref.current) close();
        backdropPress.current = false;
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <Btn n="x" label="Close" go={close} />
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function date(e: EventData) {
  const d = (s: string) =>
    new Date(s + "T12:00:00").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  return d(e.date) + (e.end ? " – " + d(e.end) : "");
}
export async function share(text: string) {
  if (native) post({ type: "invite", text });
  else if (navigator.share) await navigator.share({ text });
  else if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    alert("Copied to clipboard");
  } else prompt("Copy invitation", text);
}
export function save(url: string, name: string) {
  if (native) {
    post({ type: "save", url });
    return;
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".jpg";
  a.click();
}
export async function decode(src: string) {
  const img = new Image();
  img.src = await imageUrl(src);
  await img.decode();
  return img;
}
export function draw(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  dx = 50,
  dy = 50,
  scale = 1,
  fit = false,
) {
  const f = (fit ? Math.min : Math.max)(w / img.width, h / img.height) * scale;
  if (fit || scale < 1) {
    // Clip at the private frame boundary, leaving the paper visible in any margins.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const width = img.width * f,
      height = img.height * f;
    ctx.drawImage(
      img,
      x + ((w - width) * dx) / 100,
      y + ((h - height) * dy) / 100,
      width,
      height,
    );
    ctx.restore();
    return;
  }
  ctx.drawImage(
    img,
    ((img.width - w / f) * dx) / 100,
    ((img.height - h / f) * dy) / 100,
    w / f,
    h / f,
    x,
    y,
    w,
    h,
  );
}
export async function processPhoto(
  url: string,
  r: number,
  x = 50,
  y = 50,
  zoom = 1,
): Promise<Photo> {
  const img = await decode(url);
  function jpeg(size: number) {
    const c = document.createElement("canvas");
    c.width = Math.min(size, img.width, img.height * r, size * r);
    c.height = c.width / r;
    draw(c.getContext("2d")!, img, 0, 0, c.width, c.height, x, y, zoom);
    // Keep JPEG quality steady for detailed photos. Reduce dimensions for
    // noisy images instead of forcing the encoder down to poor quality.
    let s = c.toDataURL("image/jpeg", 0.82);
    const limit = size === 300 ? 524288 : displayByteLimit;
    while (s.length > 23 + 4 * Math.floor(limit / 3)) {
      const factor = Math.min(0.9, Math.sqrt((limit * 4) / 3 / s.length));
      c.width = Math.max(1, Math.floor(c.width * factor));
      c.height = Math.max(1, Math.floor(c.height * factor));
      draw(c.getContext("2d")!, img, 0, 0, c.width, c.height, x, y, zoom);
      s = c.toDataURL("image/jpeg", 0.78);
      if (c.width <= 1 && c.height <= 1) throw Error("JPEG encoding failed");
    }
    const prefix = "data:image/jpeg;base64,";
    if (!s.startsWith(prefix)) throw Error("JPEG encoding failed");
    const raw = Uint8Array.from(atob(s.slice(prefix.length)), (ch) =>
      ch.charCodeAt(0),
    );
    const { bytes } = cleanJpeg(raw, size);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return prefix + btoa(binary);
  }
  return { id: uid(), url: jpeg(1920), thumb: jpeg(300), owner: "" };
}
