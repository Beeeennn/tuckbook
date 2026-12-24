import { useLayoutEffect, useRef, type ReactNode } from "react";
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
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || collapsed) return;
    el.scrollTop = position.current;
    const update = () => {
      position.current = el.scrollTop;
    };
    el.addEventListener("scroll", update);
    return () => el.removeEventListener("scroll", update);
  }, [collapsed, count, position]);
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
          {saved ? "Snapshots" : "Your events"} <span>{count}</span>
          <I n="down" s={18} />
        </button>
        <div className="trayActions">
          {search}
          {!extras && (
            <button className="joinTray" onClick={join}>
              Join with link
            </button>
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
