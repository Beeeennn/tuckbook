import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { uid, type EventData } from "./domain";
import { piece, type Piece, type Point, type Sheet } from "./design";
import { loadImages, paintSheet, slotAt, sources, type Images } from "./art";

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const direction = (a: Point, b: Point) =>
  (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
function rotate(p: Point, deg: number) {
  const a = (deg * Math.PI) / 180;
  return {
    x: p.x * Math.cos(a) - p.y * Math.sin(a),
    y: p.x * Math.sin(a) + p.y * Math.cos(a),
  };
}
const local = (it: Piece, p: Point) =>
  rotate({ x: p.x - it.x, y: p.y - it.y }, -it.angle);
export function resize(it: Piece, f: number): Piece {
  const ratio = clamp(
    f,
    32 / Math.max(it.w, it.h),
    2600 / Math.max(it.w, it.h),
  );
  return {
    ...it,
    w: it.w * ratio,
    h: it.h * ratio,
    line: it.line?.map((p) => ({ x: p.x * ratio, y: p.y * ratio })),
  };
}
type Gesture = {
  item: Piece;
  mode: "move" | "rotate" | "resize" | "pinch";
  start: Point;
  second?: Point;
  changed?: Piece;
};
function stroke(line: Point[], colour: string, size: number) {
  const xs = line.map((p) => p.x),
    ys = line.map((p) => p.y);
  const l = Math.min(...xs),
    t = Math.min(...ys),
    w = Math.max(...xs) - l + size,
    h = Math.max(...ys) - t + size;
  const x = l + (w - size) / 2,
    y = t + (h - size) / 2;
  return piece(uid(), "Pen", x, y, w, h, {
    colour,
    size,
    line: line.map((p) => ({ x: p.x - x, y: p.y - y })),
  });
}
export function CanvasEditor({
  page,
  events,
  selected,
  select,
  change,
  tool,
  colour,
  size,
  replace,
  connect,
  editable,
  watermark,
}: {
  page: Sheet;
  events: EventData[];
  selected: string;
  select: (id: string) => void;
  change: (page: Sheet) => void;
  tool: string;
  colour: string;
  size: number;
  replace: (p: Piece, slot: number) => void;
  connect: (p: Piece) => void;
  editable: boolean;
  watermark: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>()).current;
  const gesture = useRef<Gesture | null>(null);
  const pen = useRef<Point[]>([]);
  const [moving, move] = useState<Piece>();
  const [line, setLine] = useState<Point[]>([]);
  const urls = sources(page, events),
    key = JSON.stringify([...urls.keys()]);
  const [cache, cacheImages] = useState<{
    key: string;
    images: Images;
    failed?: boolean;
  }>();
  useEffect(() => {
    let active = true;
    loadImages(urls).then(
      (images) => {
        if (active) cacheImages({ key, images });
      },
      () => {
        if (active) cacheImages({ key, images: new Map(), failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [key]);
  const items = page.items.map((p) => (p.id === moving?.id ? moving : p));
  const current = items.find((i) => i.id === selected);
  useLayoutEffect(() => {
    const c = canvas.current!.getContext("2d")!;
    paintSheet(
      c,
      { ...page, items },
      cache?.key === key ? cache.images : new Map(),
      watermark,
    );
    if (line.length) {
      c.lineWidth = size;
      c.strokeStyle = colour;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      line.forEach((p) => c.lineTo(p.x, p.y));
      c.stroke();
    }
    if (editable && current && !current.ends) {
      c.save();
      c.translate(current.x, current.y);
      c.rotate((current.angle * Math.PI) / 180);
      const x = current.w / 2,
        y = current.h / 2;
      c.lineWidth = 4;
      c.strokeStyle = "#c74a28";
      c.fillStyle = "#fffaf2";
      c.strokeRect(-x, -y, 2 * x, 2 * y);
      c.beginPath();
      c.moveTo(0, -y);
      c.lineTo(0, -y - 52);
      c.stroke();
      for (const [a, b] of [
        [0, -y - 52],
        [x, y],
      ]) {
        c.beginPath();
        c.arc(a, b, 21, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
      c.restore();
    }
  });
  function location(ev: PointerEvent<HTMLCanvasElement>) {
    const r = ev.currentTarget.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) * 1000) / r.width,
      y: ((ev.clientY - r.top) * 1250) / r.height,
    };
  }
  function down(ev: PointerEvent<HTMLCanvasElement>) {
    if (!editable || ev.button !== 0 || pointers.size >= 2) return;
    const at = location(ev);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, at);
    if (tool === "Pen") {
      if (pointers.size === 1) {
        pen.current = [at];
        setLine([at]);
      }
      return;
    }
    if (pointers.size === 2) {
      const item = moving ?? gesture.current?.item ?? current;
      if (item && !item.ends)
        gesture.current = {
          mode: "pinch",
          item,
          start: [...pointers.values()][0],
          second: at,
        };
      return;
    }
    if (current && !current.ends && tool === "Move") {
      const p = local(current, at);
      const handle =
        distance(p, { x: 0, y: -current.h / 2 - 52 }) < 42
          ? "rotate"
          : distance(p, { x: current.w / 2, y: current.h / 2 }) < 45
            ? "resize"
            : null;
      if (handle) {
        gesture.current = { mode: handle, item: current, start: at };
        return;
      }
    }
    const item = [...items].reverse().find((i) => {
      if (i.ends || (tool === "String" && !i.photos)) return false;
      const p = local(i, at);
      return Math.abs(p.x) <= i.w / 2 + 4 && Math.abs(p.y) <= i.h / 2 + 4;
    });
    if (tool === "String") {
      if (item) connect(item);
      return;
    }
    select(item?.id ?? "");
    if (item) gesture.current = { item, mode: "move", start: at };
  }
  function drag(ev: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.has(ev.pointerId)) return;
    const p = location(ev);
    pointers.set(ev.pointerId, p);
    if (tool === "Pen") {
      if (pen.current.length && distance(pen.current.at(-1)!, p) > 3) {
        pen.current.push(p);
        setLine([...pen.current]);
      }
      return;
    }
    const g = gesture.current;
    if (!g) return;
    const { start, item, mode, second } = g;
    let changed = { ...item };
    if (mode === "pinch" && second) {
      const [a, b] = [...pointers.values()];
      if (!b) return;
      const before = midpoint(start, second),
        after = midpoint(a, b);
      const turn = direction(a, b) - direction(start, second);
      changed = resize(
        item,
        distance(a, b) / Math.max(10, distance(start, second)),
      );
      const offset = rotate(
        { x: item.x - before.x, y: item.y - before.y },
        turn,
      );
      changed.x = after.x + (offset.x * changed.w) / item.w;
      changed.y = after.y + (offset.y * changed.w) / item.w;
      changed.angle += turn;
    } else if (mode === "rotate")
      changed.angle += direction(item, p) - direction(item, start);
    else if (mode === "resize")
      changed = resize(
        item,
        distance(item, p) / Math.max(1, distance(item, start)),
      );
    else {
      if (!g.changed && distance(start, p) < 9) return;
      changed.x += p.x - start.x;
      changed.y += p.y - start.y;
    }
    changed.x = clamp(changed.x, 0, 1000);
    changed.y = clamp(changed.y, 0, 1250);
    g.changed = changed;
    move(changed);
  }
  function end(ev: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.has(ev.pointerId)) return;
    const g = gesture.current;
    pointers.clear();
    gesture.current = null;
    move(undefined);
    setLine([]);
    if (ev.type === "pointercancel") {
      pen.current = [];
      return;
    }
    if (pen.current.length) {
      const points = pen.current;
      pen.current = [];
      if (points.length === 1)
        points.push({ ...points[0], x: points[0].x + 1 });
      const ink = stroke(points, colour, size);
      change({ ...page, items: [...page.items, ink] });
      return;
    }
    if (!g) return;
    if (g.changed)
      change({
        ...page,
        items: page.items.map((i) => (i.id === g.item.id ? g.changed! : i)),
      });
    else if (g.mode === "move" && g.item.photos)
      replace(g.item, slotAt(g.item, local(g.item, g.start)));
  }
  return (
    <>
      <canvas
        ref={canvas}
        width={1000}
        height={1250}
        aria-label="Page canvas"
        style={{
          touchAction: editable ? "none" : "auto",
          cursor: tool === "Move" ? "grab" : "crosshair",
        }}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={end}
        onPointerCancel={end}
      />
      {cache?.failed && (
        <small>Some photos couldn’t load. Try reopening this page.</small>
      )}
    </>
  );
}
