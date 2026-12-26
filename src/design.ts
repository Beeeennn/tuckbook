import type {
  EventData,
  Photo,
  PhotoCrop,
  PostDraft,
  Style,
  Tier,
} from "./domain";
export type PieceType =
  | "Photo"
  | "Polaroid"
  | "Film across"
  | "Film down"
  | "Text"
  | "Date"
  | "Circle"
  | "Square"
  | "Heart"
  | "Star"
  | "Tape"
  | "Sun"
  | "Pen"
  | "String"
  | "Strip";
export type Point = { x: number; y: number };
export type Piece = Point & {
  id: string;
  type: PieceType;
  w: number;
  h: number;
  angle: number;
  colour: string;
  source?: string;
  photos?: string[];
  text?: string;
  font?: string;
  bold?: boolean;
  align?: "left" | "center";
  style?: Style;
  // Per placement, including independent cells within a film strip.
  crops?: Record<number, PhotoCrop>;
  line?: Point[];
  ends?: [string, string];
  size?: number;
  field?: "title" | "place" | "date" | "city";
};
export type Sheet = { id: string; event: string; bg: string; items: Piece[] };
export type Project = {
  fromScratch?: boolean;
  id: string;
  kind: "Scrapbook" | "Post";
  title: string;
  events: string[];
  pages: Sheet[];
  caption: string;
};
export type Preset = { id: string; title: string; page: Sheet };
export function piece(
  id: string,
  type: PieceType,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: Partial<Piece> = {},
): Piece {
  return { id, type, x, y, w, h, angle: 0, colour: "#243b31", ...opts };
}
type Box = [number, number, number, number];
export const templates = [
  "Classic grid",
  "Polaroids",
  "Film strip",
  "Editorial",
];
function boxes(n: number, t: number): Box[] {
  if (n === 1) return [[60, 130, 880, 940]];
  if (t === 2)
    return Array.from({ length: n }, (_, i) => [
      105,
      110 + (i * 980) / n,
      790,
      980 / n - 24,
    ]);
  if (t === 3 && n > 2)
    return [
      [55, 100, 890, 550],
      ...Array.from(
        { length: n - 1 },
        (_, i): Box => [55 + (910 * i) / (n - 1), 680, 910 / (n - 1) - 20, 432],
      ),
    ];
  if (n === 2)
    return [
      [58, 110, 884, 475],
      [58, 615, 884, 475],
    ];
  if (n === 3)
    return [
      [54, 110, 430, 990],
      [510, 110, 435, 480],
      [510, 620, 435, 480],
    ];
  return Array.from({ length: 4 }, (_, i) => [
    55 + 455 * (i % 2),
    110 + 510 * Math.floor(i / 2),
    435,
    486,
  ]);
}

type Frame = [number, number, number, number];
function frames(n: number, card: boolean): Frame[] {
  const margin = card ? 42 : 0,
    gap = card ? 16 : 10,
    w = 1080 - 2 * margin,
    h = card ? 1072 : 1350;
  const half = (w - gap) / 2,
    side = (h - gap) / 2;
  if (n === 1) return [[margin, margin, w, h]];
  if (n === 2)
    return [
      [margin, margin, w, side],
      [margin, margin + side + gap, w, side],
    ];
  if (n === 4 && !card)
    return [
      [0, 0, half, side],
      [half + gap, 0, half, side],
      [0, side + gap, half, side],
      [half + gap, side + gap, half, side],
    ];
  const count = n - 1,
    col = (w - (count - 1) * gap) / count,
    top = h - gap - col;
  return [
    [margin, margin, w, top],
    ...Array.from(
      { length: count },
      (_, i): Frame => [margin + i * (col + gap), margin + top + gap, col, col],
    ),
  ];
}

export function format(value: string, year = true) {
  return new Date(value + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
}
export function rangeLabel({ from, to }: { from: string; to: string }) {
  if (!from && !to) return "All dates";
  if (!from) return "Until " + format(to);
  if (!to) return "From " + format(from);
  if (from === to) return format(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  if (sameYear && from.endsWith("-01-01") && to.endsWith("-12-31"))
    return from.slice(0, 4);
  const start =
    from.slice(0, 7) === to.slice(0, 7)
      ? String(Number(from.slice(-2)))
      : format(from, !sameYear);
  return start + " – " + format(to);
}

// One included photo from a paid event covers the entire carousel.
export function postNeedsWatermark(
  pages: Sheet[],
  events: EventData[],
  tier: Tier = "free",
) {
  if (tier !== "free") return false;
  const paid = new Map(
    events.filter((e) => e.passes > 0).map((e) => [e.id, e]),
  );
  return !pages.some((page) =>
    page.items.some((item) => {
      const e = item.source && paid.get(item.source);
      return (
        e &&
        item.photos?.some(
          (id) =>
            id &&
            e.book.order.includes(id) &&
            !e.book.excluded.includes(id) &&
            e.photos.some((p) => p.id === id),
        )
      );
    }),
  );
}
export function scrapbookPageHD(page: Sheet, events: EventData[], tier: Tier) {
  if (tier !== "free") return true;
  const upgraded = (id: string) =>
    events.some((e) => e.id === id && e.passes > 0);
  return (
    upgraded(page.event) &&
    page.items.every((it) => !it.source || upgraded(it.source))
  );
}

export function postPhotos(e: EventData) {
  const ids = [...new Set([e.book.fav, ...e.book.order])];
  const pool = new Map(e.photos.map((p) => [p.id, p]));
  return ids
    .filter((id) => !e.book.excluded.includes(id))
    .map((id) => pool.get(id))
    .filter((p): p is Photo => !!p);
}

export function captions(e: EventData) {
  const place = [e.city, e.country].filter(Boolean).join(", ");
  const stamp = new Date(e.date + "T12:00:00Z").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const emoji: Record<string, string> = {
    Birthday: "🎂",
    Holiday: "☀️",
    Trip: "📷",
    "Night Out": "🌙",
    Family: "🤍",
  };
  return [
    e.title + " " + (emoji[e.tag] || "✨") + (place ? "\n\n📍 " + place : ""),
    "A few favourites from " + (e.city || e.title) + " 🤍\n" + stamp,
    "One for the camera roll. 📸\n\n" + e.title + " · " + stamp,
  ];
}

export function fieldText(field: Piece["field"], e: EventData) {
  const dates = rangeLabel({ from: e.date, to: e.end || e.date });
  switch (field) {
    case "date":
      return dates;
    case "title":
      return e.title;
    case "place":
      return [e.city, e.country].filter(Boolean).join("   /   ").toUpperCase();
    case "city":
      return [e.city.toUpperCase(), dates].filter(Boolean).join("   /   ");
    default:
      return "";
  }
}
function sheet(e: EventData, index: number, bg: string, items: Piece[]): Sheet {
  return { id: e.id + "." + index, event: e.id, bg, items };
}
export function postSheet(
  e: EventData,
  layout: PostDraft["layout"],
  photos: Photo[],
) {
  const card = layout === "Postcard",
    r = 1000 / 1080;
  const items = frames(photos.length, card).map(([x, y, w, h], i) =>
    piece("p" + i, "Photo", (x + w / 2) * r, (y + h / 2) * r, w * r, h * r, {
      source: e.id,
      photos: [photos[i]?.id || ""],
    }),
  );
  if (card)
    items.push(
      piece("title", "Text", 463 * r, 1192 * r, 842 * r, 84 * r, {
        text: e.title,
        field: "title",
        font: "Georgia",
        bold: true,
        align: "left",
        colour: "#173e32",
      }),
      piece("stamp", "Date", 456 * r, 1281 * r, 820 * r, 32 * r, {
        text: fieldText("city", e),
        field: "city",
        font: "Arial",
        align: "left",
        colour: "#173e32",
      }),
      piece("sun", "Sun", 966 * r, 1213 * r, 136 * r, 136 * r, {
        colour: "#da673f",
      }),
    );
  return sheet(e, 0, card ? "#fff8e9" : "#ffffff", items);
}
// Shared by the crop preview and the canvas, including borders and captions.
export function photoWindow(
  item: Piece,
  slot: number,
  caption = item.style?.caption,
) {
  const { w, h, type } = item;
  if (type === "Film across" || type === "Film down") {
    const vertical = type === "Film down";
    const cell = (vertical ? h : w) / (item.photos?.length || 1);
    const pad = (vertical ? w : h) * 0.022;
    const offset = slot * cell + pad;
    return vertical
      ? { x: w * 0.12, y: offset, w: w * 0.76, h: cell - 2 * pad }
      : { x: offset, y: h * 0.12, w: cell - 2 * pad, h: h * 0.76 };
  }
  const pol = type === "Polaroid",
    pad = pol ? w * 0.027 : 0;
  const cap = pol ? h * 0.105 : caption ? h * 0.14 : 0;
  return { x: pad, y: pad, w: w - 2 * pad, h: h - cap - pad };
}
export function cropFor(item: Piece, slot: number): PhotoCrop {
  const style = item.style;
  return (
    item.crops?.[slot] ?? {
      x: style?.x ?? 50,
      y: style?.y ?? 50,
      zoom: style?.zoom ?? (style ? 1.15 : 1),
      fit: style?.fit,
    }
  );
}
export function bookSheet(e: EventData, page: number, photos: Photo[]) {
  const b = e.book;
  const label = (
    id: string,
    text: string,
    y: number,
    h: number,
    field?: Piece["field"],
  ) =>
    piece(id, field === "date" ? "Date" : "Text", 500, y, 880, h, {
      text,
      field,
      font: b.font,
    });
  if (!page)
    return sheet(e, 0, b.bg, [
      {
        ...label("where", fieldText("place", e), 96, 24, "place"),
        font: "Arial",
      },
      piece("cover", "Polaroid", 500, 546, 840, 760, {
        source: e.id,
        photos: [photos[0]?.id || ""],
        crops:
          photos[0] && b.coverCrops?.[photos[0].id]
            ? { 0: b.coverCrops[photos[0].id] }
            : undefined,
        angle: -2.4,
      }),
      piece("tape", "Tape", 478, 166, 210, 68, {
        colour: "#dcc99a",
        angle: -2.4,
      }),
      label("title", e.title, 1020, 89, "title"),
      label("when", fieldText("date", e), 1110, 33, "date"),
    ]);
  const items = [label("title", e.title, 55, 34, "title")];
  if (b.template === 2)
    items.push(piece("border", "Strip", 500, 589, 904, 1004));
  const pol = b.template === 1;
  boxes(photos.length, b.template).forEach(([x, y, w, h], i) => {
    const p = photos[i],
      style = b.styles[p.id];
    items.push(
      piece("p" + i, pol ? "Polaroid" : "Photo", x + w / 2, y + h / 2, w, h, {
        angle: pol ? (i % 2 ? 3.6 : -3.6) : 0,
        source: e.id,
        photos: [p.id],
        style,
      }),
    );
  });
  items.push(
    label(
      "number",
      b.captions[page] || String(page).padStart(2, "0"),
      1159,
      33,
    ),
  );
  return sheet(e, page, b.bg, items);
}
export function eventPages(e: EventData, kind: Project["kind"]) {
  const pool = postPhotos(e);
  if (kind === "Post") {
    const draft = e.book.postDraft;
    const photos =
      draft?.photos?.flatMap((id) => pool.find((p) => p.id === id) ?? []) ??
      pool;
    return [
      postSheet(
        e,
        draft?.layout ?? "Postcard",
        photos.slice(0, draft?.layout === "Single" ? 1 : 4),
      ),
    ];
  }
  const ordered = e.book.order.flatMap(
    (id) => pool.find((p) => p.id === id) ?? [],
  );
  return [
    bookSheet(e, 0, pool.slice(0, 1)),
    ...Array.from({ length: Math.ceil(ordered.length / 4) }, (_, i) =>
      bookSheet(e, i + 1, ordered.slice(i * 4, i * 4 + 4)),
    ),
  ];
}
export function rebind(page: Sheet, e?: EventData): Sheet {
  const pool = e ? postPhotos(e) : [];
  let index = 0;
  return {
    ...page,
    event: e?.id ?? "",
    items: page.items.map((item) => {
      if (item.photos)
        return {
          ...item,
          source: e?.id ?? "",
          style: undefined,
          crops: undefined,
          photos: item.photos.map(() => pool[index++ % pool.length]?.id ?? ""),
        };
      if (item.field)
        return { ...item, text: e ? fieldText(item.field, e) : "" };
      return item;
    }),
  };
}
export function cleanProject(p: Project, events: EventData[]): Project {
  const sources = new Map(events.map((e) => [e.id, new Set(e.book.order)]));
  const ids = p.events.filter((id) => sources.has(id));
  return {
    ...p,
    events: ids,
    pages: p.pages
      .filter((s) => ids.includes(s.event))
      .map((s) => {
        const items = s.items
          .filter((it) => !it.source || ids.includes(it.source))
          .map((it) =>
            it.photos
              ? {
                  ...it,
                  photos: it.photos.map((id) =>
                    sources.get(it.source!)?.has(id) ? id : "",
                  ),
                }
              : it,
          );
        const keys = new Set(items.map((i) => i.id));
        return {
          ...s,
          items: items.filter(
            (it) => !it.ends || it.ends.every((id) => keys.has(id)),
          ),
        };
      }),
  };
}
