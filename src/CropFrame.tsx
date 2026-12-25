import { useEffect, useRef, useState } from "react";
import { PhotoImage } from "./PhotoImage";

import type { PhotoCrop as Frame } from "./domain";
export type { Frame };
export const centred: Frame = { x: 50, y: 50, zoom: 1 };
const bound = (n: number, max = 100) => Math.max(0, Math.min(max, n));
type Point = { x: number; y: number };
function centre(points: Map<number, Point>) {
  const [a, b] = [...points.values()];
  return b
    ? {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        d: Math.hypot(a.x - b.x, a.y - b.y),
      }
    : { ...a, d: 0 };
}
export function CropFrame({
  src,
  ratio,
  initial = centred,
  onFrame,
  paper,
}: {
  src: string;
  ratio: number;
  initial?: Frame;
  onFrame?: (frame: Frame) => void;
  paper?: string;
}) {
  const minZoom = paper ? 0.5 : 1;
  const [frame, set] = useState(initial);
  const current = useRef(initial);
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>()).current;
  function change(value: Frame) {
    current.current = value;
    set(value);
    onFrame?.(value);
  }
  function move(factor: number, dx = 0, dy = 0, anchor?: Point) {
    const el = box.current,
      img = el?.querySelector("img");
    if (!el || !img?.naturalWidth) return;
    const { width: w, height: h, left, top } = el.getBoundingClientRect();
    const old = current.current,
      z = Math.max(minZoom, bound(old.zoom * factor, 5));
    const scale = (old.fit ? Math.min : Math.max)(
      w / img.naturalWidth,
      h / img.naturalHeight,
    );
    function adjust(
      position: number,
      size: number,
      view: number,
      delta: number,
      pivot: number,
    ) {
      const offset = (position / 100) * (size * old.zoom - view);
      const overflow = size * z - view;
      return Math.abs(overflow) < 0.01
        ? 50
        : bound(
            ((((offset + pivot) * z) / old.zoom - pivot - delta) * 100) /
              overflow,
          );
    }
    change({
      ...old,
      zoom: z,
      x: adjust(
        old.x,
        img.naturalWidth * scale,
        w,
        dx,
        anchor ? anchor.x - left : w / 2,
      ),
      y: adjust(
        old.y,
        img.naturalHeight * scale,
        h,
        dy,
        anchor ? anchor.y - top : h / 2,
      ),
    });
  }
  const scroll = useRef(move);
  scroll.current = move;
  useEffect(() => {
    const el = box.current!;
    function zoom(e: WheelEvent) {
      e.preventDefault();
      scroll.current(Math.exp(-e.deltaY * 0.002), 0, 0, {
        x: e.clientX,
        y: e.clientY,
      });
    }
    el.addEventListener("wheel", zoom, { passive: false });
    return () => el.removeEventListener("wheel", zoom);
  }, []);
  return (
    <div className="framing">
      <div
        ref={box}
        className="cropFrame"
        tabIndex={0}
        role="group"
        aria-label="Photo crop. Drag or use arrow keys to reposition. Pinch or press plus or minus to zoom."
        style={{
          aspectRatio: ratio,
          backgroundColor: paper,
          width: "min(100%, 350px, " + ratio * 43 + "dvh)",
        }}
        onKeyDown={(ev) => {
          const k = ev.key;
          if (
            ![
              "ArrowLeft",
              "ArrowRight",
              "ArrowUp",
              "ArrowDown",
              "+",
              "=",
              "-",
            ].includes(k)
          )
            return;
          ev.preventDefault();
          move(
            k === "-" ? 0.8 : k === "+" || k === "=" ? 1.25 : 1,
            k === "ArrowRight" ? 10 : k === "ArrowLeft" ? -10 : 0,
            k === "ArrowDown" ? 10 : k === "ArrowUp" ? -10 : 0,
          );
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || pointers.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          if (!pointers.has(e.pointerId)) return;
          const before = centre(pointers);
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const now = centre(pointers);
          move(
            before.d > 0 ? now.d / before.d : 1,
            now.x - before.x,
            now.y - before.y,
            before,
          );
        }}
        onPointerUp={(e) => pointers.delete(e.pointerId)}
        onLostPointerCapture={(e) => pointers.delete(e.pointerId)}
        onPointerCancel={(e) => pointers.delete(e.pointerId)}
      >
        <PhotoImage
          draggable={false}
          alt="Crop preview"
          src={src}
          style={{
            width: frame.zoom * 100 + "%",
            height: frame.zoom * 100 + "%",
            objectFit: frame.fit ? "contain" : "cover",
            objectPosition: frame.x + "% " + frame.y + "%",
            left: -frame.x * (frame.zoom - 1) + "%",
            top: -frame.y * (frame.zoom - 1) + "%",
          }}
        />
        <div className="cropGuides" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      {paper && (
        <div className="frameModes">
          <button
            type="button"
            className="link"
            aria-pressed={!!frame.fit}
            onClick={() => change({ ...centred, fit: true })}
          >
            Fit whole photo
          </button>
          <button
            type="button"
            className="link"
            aria-pressed={!frame.fit}
            onClick={() => change(centred)}
          >
            Fill frame
          </button>
        </div>
      )}
      <div className="bar">
        <button
          type="button"
          aria-label="Zoom out of photo"
          disabled={frame.zoom <= minZoom}
          onClick={() => move(0.8)}
        >
          −
        </button>
        <output>{Math.round(frame.zoom * 100)}%</output>
        <button
          type="button"
          aria-label="Zoom into photo"
          disabled={frame.zoom >= 5}
          onClick={() => move(1.25)}
        >
          +
        </button>
        <button type="button" className="link" onClick={() => change(centred)}>
          Reset
        </button>
      </div>
      <small>Drag to reposition · Pinch or scroll to zoom</small>
      {!paper &&
        Object.entries({ x: frame.x, y: frame.y, zoom: frame.zoom }).map(
          ([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ),
        )}
    </div>
  );
}
