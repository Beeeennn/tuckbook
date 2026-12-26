import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Btn, I } from "./ui";

type Props = {
  count: number;
  collapsed: boolean;
  collapse: (next: boolean) => void;
  filter: () => void;
  join: () => void;
  search: ReactNode;
  extras?: ReactNode;
  saved?: boolean;
  children: ReactNode;
  position: { current: number };
};

export function EventTray({
  count,
  collapsed,
  collapse,
  filter,
  join,
  search,
  extras,
  saved,
  children,
  position,
}: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || collapsed) return;
    const update = () => {
      position.current = el.scrollLeft;
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) =>
        prev.left === left && prev.right === right ? prev : { left, right },
      );
    };
    // Let touch and horizontal trackpads scroll natively. A mouse wheel
    // can move along the strip, without intercepting browser zoom.
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY)
        return;
      const unit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1;
      const before = el.scrollLeft;
      el.scrollLeft += event.deltaY * unit;
      if (el.scrollLeft !== before) event.preventDefault();
    };
    el.scrollLeft = position.current;
    update();
    const resize = new ResizeObserver(update);
    resize.observe(el);
    if (el.firstElementChild) resize.observe(el.firstElementChild);
    el.addEventListener("scroll", update);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", wheel);
    };
  }, [collapsed, count, position, saved]);
  function page(direction: number) {
    const el = rail.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.8,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <aside
      className={"eventTray" + (collapsed ? " folded" : "")}
      aria-label="Your events"
    >
      <div
        className="trayTop"
        onTouchStart={(e) => {
          start.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          const delta =
            e.changedTouches[0].clientY -
            (start.current ?? e.changedTouches[0].clientY);
          if (Math.abs(delta) > 24) collapse(delta > 0);
          start.current = null;
        }}
      >
        <button
          className="trayToggle"
          aria-expanded={!collapsed}
          aria-controls="event-strip"
          onClick={() => collapse(!collapsed)}
        >
          {saved ? "Frozen copies" : "Your events"} <span>{count}</span>
          <I n="down" s={18} />
        </button>
        <div className="trayActions">
          {search}
          {!extras && (
            <button className="joinTray" onClick={join}>
              Join with link
            </button>
          )}
          {!collapsed && (edges.left || edges.right) && (
            <div className="trayArrows">
              <button
                className="icon"
                aria-label="Scroll events left"
                aria-controls="event-strip"
                disabled={!edges.left}
                onClick={() => page(-1)}
              >
                <I n="left" />
              </button>
              <button
                className="icon"
                aria-label="Scroll events right"
                aria-controls="event-strip"
                disabled={!edges.right}
                onClick={() => page(1)}
              >
                <I n="right" />
              </button>
            </div>
          )}
          <Btn label="Filter events" n="filter" go={filter} />
        </div>
      </div>
      {!collapsed && extras}
      <div id="event-strip" className="cards" ref={rail} hidden={collapsed}>
        {children}
      </div>
    </aside>
  );
}
