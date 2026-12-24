import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Btn, I } from "./ui";

type Props = {
  count: number;
  collapsed: boolean;
  collapse: (next: boolean) => void;
  filter: () => void;
  join: () => void;
  search: ReactNode;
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
  children,
  position,
}: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [limits, setLimits] = useState({ first: true, last: true });
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || collapsed) return;
    el.scrollLeft = position.current;
    function update() {
      if (!el) return;
      position.current = el.scrollLeft;
      const first = el.scrollLeft <= 1,
        last = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setLimits((old) =>
        old.first === first && old.last === last ? old : { first, last },
      );
    }
    function wheel(e: WheelEvent) {
      if (
        !el ||
        e.ctrlKey ||
        e.shiftKey ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) ||
        el.scrollWidth <= el.clientWidth
      )
        return;
      e.preventDefault();
      el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update);
    el.addEventListener("wheel", wheel, { passive: false });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", wheel);
    };
  }, [collapsed, count, position]);
  function scroll(direction: number) {
    const el = rail.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.8,
        behavior: "smooth",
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
          Your events <span>{count}</span>
          <I n="down" s={18} />
        </button>
        <div className="trayActions">
          {search}
          <button className="joinTray" onClick={join}>
            Join with link
          </button>
          {!collapsed && (!limits.first || !limits.last) && (
            <div className="trayArrows">
              <button
                className="icon"
                aria-label="Previous events"
                disabled={limits.first}
                onClick={() => scroll(-1)}
              >
                <I n="left" />
              </button>
              <button
                className="icon"
                aria-label="Next events"
                disabled={limits.last}
                onClick={() => scroll(1)}
              >
                <I n="right" />
              </button>
            </div>
          )}
          <Btn label="Filter events" n="filter" go={filter} />
        </div>
      </div>
      <div id="event-strip" className="cards" ref={rail} hidden={collapsed}>
        {children}
      </div>
    </aside>
  );
}
