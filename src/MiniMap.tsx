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
      <svg
        className="pushpin"
        aria-hidden="true"
        width="36"
        height="38"
        viewBox="0 0 36 38"
      >
        <g transform="rotate(24 18 36)">
          <path d="M18 36l-1.7-17h3.4z" fill="#494437" />
          <path
            d="M11 6h14l-2 8q6 2 6 7c-5 3-17 3-22 0q0-5 6-7z"
            fill="currentColor"
          />
          <path
            d="M7 20q11 4 22 0v2q-11 5-22 0zM18 7h7l-2 7q-2 1-5 1z"
            fill="#582312"
            opacity=".4"
          />
          <ellipse
            cx="18"
            cy="6"
            rx="8.5"
            ry="4"
            fill="currentColor"
            stroke="#873d29"
          />
          <path
            d="M13 5q3-2 7-1M11 18l3-2"
            stroke="#fff2d8"
            strokeLinecap="round"
            strokeWidth="1.7"
            opacity=".75"
          />
        </g>
      </svg>
    </div>
  );
}
