import { useRef, useState, useLayoutEffect } from "react";
import { Atlas } from "./Atlas";
import type { Place } from "./domain";
export function MiniMap({ point }: { point: Pick<Place, "lat" | "lng"> }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  const [[w, h], resize] = useState([250, 105]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize([entry.contentRect.width, entry.contentRect.height]),
    );
    observer.observe(box.current!);
    const viewport = new IntersectionObserver(
      ([entry]) => show(entry.isIntersecting),
      { rootMargin: "100px" },
    );
    viewport.observe(box.current!);
    return () => {
      observer.disconnect();
      viewport.disconnect();
    };
  }, []);
  const z = w < 180 ? 9 : 22;
  return (
    <div
      className="miniMap"
      ref={box}
      role="img"
      aria-label="Event location on map"
    >
      {visible && (
        <Atlas
          w={w}
          h={h}
          x={w / 2 - point.lng * z}
          y={h / 2 + point.lat * z * 1.37}
          z={z}
          pins={[point]}
          width={24}
          height={28}
        />
      )}
      <span className="mapPin" aria-hidden="true" />
    </div>
  );
}
