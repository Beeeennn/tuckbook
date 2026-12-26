import { MiniMap } from "./MiniMap";
import { PhotoImage } from "./PhotoImage";
import { groupPins, extent } from "../mobile/shared/mapGroups";
import { native, post } from "./native";
import { useState, useRef, useLayoutEffect } from "react";
import { cover, type EventData, type Place } from "./domain";
import { Btn, I, Modal, date } from "./ui";
import { Atlas } from "./Atlas";
export function pinImage(e: EventData) {
  return e.photos.find((p) => p.id === e.book.pinPhoto) ?? cover(e);
}

type MappedEvent = EventData & Place;
type Camera = [number, number, number];
type Point = [number, number];
function zoomAt([dx, dy, k]: Camera, f: number, [px, py]: Point): Camera {
  const next = Math.min(65536, Math.max(0.03, k * f)),
    ratio = next / k;
  return [px + (dx - px) * ratio, py + (dy - py) * ratio, next];
}
export function World({
  events,
  open,
  choose,
  createAt,
  plain = false,
  photoScale = 1,
  centre,
}: {
  events: MappedEvent[];
  open: (id: string) => void;
  createAt?: (lat: number, lng: number) => void;
  choose?: (lat: number, lng: number) => void;
  plain?: boolean;
  photoScale?: number;
  centre?: Point;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [showCountry, chooseCountry] = useState(false);
  const hold = useRef<number | undefined>(undefined);
  const origin = useRef<Point | undefined>(undefined);
  function cancelHold() {
    window.clearTimeout(hold.current);
    origin.current = undefined;
  }
  const fingers = useRef(new Map<number, Point>());
  const [[w, h], size] = useState([900, 700]),
    [[dx, dy, k], set] = useState<Camera>([0, 0, 1]),
    [pick, select] = useState<MappedEvent[]>([]);
  useLayoutEffect(() => {
    const node = el.current!;
    const ro = new ResizeObserver(([a]) =>
      size([a.contentRect.width, a.contentRect.height]),
    );
    ro.observe(node);
    function wheel(e: WheelEvent) {
      if (!choose && (e.target as Element).closest("dialog")) return;
      cancelHold();
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      const factor = Math.exp(
        -Math.max(
          -400,
          Math.min(400, e.deltaY * (e.deltaMode === 1 ? 16 : 1)),
        ) * 0.002,
      );
      set((camera) =>
        zoomAt(camera, factor, [
          e.clientX - rect.left - rect.width / 2,
          e.clientY - rect.top - rect.height / 2,
        ]),
      );
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelHold();
      ro.disconnect();
      node.removeEventListener("wheel", wheel);
    };
  }, []);
  const xs = events.length ? events.map((e) => e.lng) : [centre?.[1] ?? 2],
    ys = events.length ? events.map((e) => e.lat) : [centre?.[0] ?? 45];
  const mid = (a: number[]) => (Math.max(...a) + Math.min(...a)) / 2,
    span = (a: number[]) => Math.max(...a) - Math.min(...a);
  // Reserve space for map controls and the tray's rounded top edge.
  const narrow = !choose && w <= 720;
  const short = narrow && h < 380;
  const verticalPadding = narrow ? (short ? 146 : 170) : 150;
  const horizontalPadding = narrow
    ? 128 + (plain ? 0 : 72 * Math.max(0, photoScale - 1))
    : w < 600
      ? 95
      : 185;
  const inset = narrow ? -22 : 0;
  const scale = Math.max(
    0.1,
    Math.min(
      (w - horizontalPadding) / Math.max(choose ? 36 : 12, span(xs)),
      (h - verticalPadding) / Math.max(11, span(ys)) / 1.37,
      52,
    ),
  );
  const z = scale * k,
    offset = choose ? 0 : narrow ? 32 : 13;
  const x = w / 2 + dx - mid(xs) * z + inset * k,
    y = h / 2 + dy + mid(ys) * z * 1.37 + offset * k;
  function zoom(f: number) {
    set((camera) => zoomAt(camera, f, [0, 0]));
  }
  function point(ev: React.PointerEvent<HTMLDivElement>): Point {
    const r = ev.currentTarget.getBoundingClientRect();
    return [ev.clientX - r.left - w / 2, ev.clientY - r.top - h / 2];
  }
  function gesture() {
    const [a, b] = Array.from(fingers.current.values());
    return b
      ? {
          x: (a[0] + b[0]) / 2,
          y: (a[1] + b[1]) / 2,
          d: Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])),
        }
      : { x: a[0], y: a[1], d: 1 };
  }
  useLayoutEffect(() => {
    function enter(ev: Event) {
      open((ev as CustomEvent<string>).detail);
    }
    window.addEventListener("openEvent", enter);
    return () => window.removeEventListener("openEvent", enter);
  }, [open]);

  const compactPins = z < 6;
  const smallPins = w <= 900 || h < 550;
  const baseWidth = compactPins
    ? 27
    : plain
      ? 38
      : w <= 720
        ? short
          ? 47
          : 60
        : smallPins
          ? 82
          : 108;
  const width = compactPins || plain ? baseWidth : baseWidth * photoScale;
  const height = width * 1.06;
  const groups = groupPins(events, width / z, height / (z * 1.37));
  const label = (group: MappedEvent[]) =>
    group.every(
      (e) => e.city === group[0].city && e.country === group[0].country,
    )
      ? group[0].city
      : group.every((e) => e.country === group[0].country)
        ? group[0].country
        : group.length + " events";
  const countryEvents =
    pick.length && pick.every((e) => e.country === pick[0].country)
      ? events.filter((e) => e.country === pick[0].country)
      : [];
  const preview = showCountry ? countryEvents : pick;
  return (
    <div
      ref={el}
      className="world"
      onContextMenu={(ev) => {
        if (createAt) ev.preventDefault();
      }}
      onPointerDown={(e) => {
        cancelHold();
        if (
          (e.target as Element).closest(choose ? "button" : "button,dialog") ||
          e.button !== 0
        )
          return;
        fingers.current.set(e.pointerId, point(e));
        e.currentTarget.setPointerCapture(e.pointerId);
        if (createAt && fingers.current.size === 1) {
          const [px, py] = point(e);
          origin.current = [px, py];
          const lat = (y - h / 2 - py) / (z * 1.37),
            lng = (w / 2 + px - x) / z;
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
            hold.current = window.setTimeout(() => {
              fingers.current.clear();
              createAt(lat, lng);
            }, 600);
        }
      }}
      onPointerMove={(e) => {
        const pointers = fingers.current;
        if (!pointers.has(e.pointerId)) return;
        const [px, py] = point(e);
        if (
          origin.current &&
          Math.hypot(px - origin.current[0], py - origin.current[1]) > 8
        )
          cancelHold();
        const before = gesture();
        pointers.set(e.pointerId, point(e));
        const after = gesture();
        if (createAt && origin.current && pointers.size === 1) return;
        set((camera) => {
          const [a, b, c] = zoomAt(camera, after.d / before.d, [
            before.x,
            before.y,
          ]);
          return [a + after.x - before.x, b + after.y - before.y, c];
        });
      }}
      onLostPointerCapture={(e) => {
        cancelHold();
        fingers.current.delete(e.pointerId);
      }}
      onPointerCancel={(e) => {
        cancelHold();
        fingers.current.delete(e.pointerId);
      }}
      onPointerUp={(e) => {
        cancelHold();
        fingers.current.delete(e.pointerId);
      }}
    >
      <Atlas {...{ x, y, z, w, h, width, height }} pins={groups} />
      {groups.map(({ items: group, lng, lat }, i) => {
        const e = group[0],
          left = x + z * lng,
          top = y - 1.37 * z * lat;
        const photo = pinImage(e);
        return (
          <button
            type="button"
            key={e.id}
            className={
              "marker" +
              (compactPins
                ? " compact"
                : plain
                  ? " plain"
                  : narrow
                    ? short
                      ? " mini"
                      : " portraitPin"
                    : smallPins
                      ? " smallPin"
                      : "")
            }
            data-anchor={e.id}
            style={{
              left,
              top,
              transform: compactPins
                ? "translate(-50%,-50%)"
                : plain
                  ? "translate(-50%,-92%)"
                  : `translate(-50%,-65%) scale(${photoScale}) rotate(var(--pin-angle, ${[-6, 6, 4, -5, 7][i % 5]}deg))`,
            }}
            title={
              group.length > 1
                ? label(group)
                : [e.title, e.address, e.postcode].filter(Boolean).join(" · ")
            }
            onClick={() => {
              chooseCountry(false);
              select(group);
            }}
            aria-label={"Explore " + label(group)}
          >
            {compactPins ? (
              <span>
                {group.length > 1 ? group.length : <I n="pin" s={15} />}
              </span>
            ) : plain ? (
              <I n="pin" s={34} />
            ) : (
              <>
                {photo ? (
                  <PhotoImage draggable={false} src={photo.thumb} />
                ) : (
                  <I n="photo" />
                )}
                <strong
                  style={{
                    fontSize:
                      e.city.length > 10 ? "min(2.4vw,12px)" : undefined,
                  }}
                >
                  {label(group)}
                </strong>
              </>
            )}
            {!compactPins && group.length > 1 && <b>{group.length}</b>}
          </button>
        );
      })}
      {choose && (
        <div className="cross">
          <I n="pin" s={32} />
        </div>
      )}
      {choose && (
        <button
          type="button"
          className="primary pickpoint"
          onClick={() =>
            choose(
              Math.max(
                -90,
                Math.min(
                  90,
                  Math.round(((y - h / 2) / (z * 1.37)) * 1000000) / 1000000,
                ),
              ),
              Math.max(
                -180,
                Math.min(
                  180,
                  Math.round(((w / 2 - x) / z) * 1000000) / 1000000,
                ),
              ),
            )
          }
        >
          Use this area
        </button>
      )}
      <div className="controls">
        {native && !choose && (
          <Btn
            label="Open device map"
            n="map"
            go={() =>
              post({
                type: "map",
                pins: events.map((e) => ({
                  id: e.id,
                  title: e.title,
                  city: e.city,
                  country: e.country,
                  lat: e.lat,
                  lng: e.lng,
                  venue: e.venue,
                  plain,
                  photoScale,
                  image:
                    !plain && pinImage(e)
                      ? new URL(pinImage(e)!.thumb, location.href).href
                      : undefined,
                })),
              })
            }
          />
        )}
        <Btn n="plus" label="Zoom in" go={() => zoom(1.65)} />
        <Btn n="minus" label="Zoom out" go={() => zoom(0.606)} />
        <Btn
          n="globe"
          label="Show whole world"
          go={() => {
            const k = Math.min((w - 20) / 360, (h - 30) / 246.6) / scale;
            set([
              (mid(xs) * scale - inset) * k,
              (-mid(ys) * scale * 1.37 - offset) * k,
              k,
            ]);
          }}
        />
        <Btn n="focus" label="Fit all events" go={() => set([0, 0, 1])} />
      </div>
      {pick.length > 0 && (
        <Modal
          title={
            showCountry
              ? pick[0].country
              : pick.length === 1
                ? pick[0].title
                : label(pick)
          }
          close={() => select([])}
        >
          {countryEvents.length > pick.length && (
            <button
              className="link"
              onClick={() => chooseCountry(!showCountry)}
            >
              {showCountry
                ? "Back to this marker"
                : "All events in " + pick[0].country}
            </button>
          )}
          {preview.map((e) => (
            <button key={e.id} className="preview" onClick={() => open(e.id)}>
              {createAt && <MiniMap point={e} />}
              <div className="strip">
                {e.photos.map((p) => (
                  <PhotoImage key={p.id} src={p.thumb} />
                ))}
              </div>
              <div className="row">
                {e.title}
                <I n="right" />
              </div>
              <small>
                {[e.venue, e.address, e.city, e.postcode]
                  .filter(Boolean)
                  .join(", ")}{" "}
                · {date(e)}
              </small>
            </button>
          ))}
          {!showCountry && (
            <button
              className="soft"
              onClick={() => {
                const { dx, dy, lat, lng } = extent(pick);
                const spread = Math.max(
                  (dx * scale) / width,
                  (dy * scale * 1.37) / height,
                );
                const f = Math.min(
                  65536,
                  spread > 0 ? Math.max(k * 1.2, 1.45 / spread) : k * 2,
                );
                set([
                  ((mid(xs) - lng) * scale - inset) * f,
                  ((lat - mid(ys)) * scale * 1.37 - offset) * f,
                  f,
                ]);
                select([]);
              }}
            >
              Zoom to location
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
