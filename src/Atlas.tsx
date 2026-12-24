import { memo, useId } from "react";
import paths from "./data/land.json";
import us from "./data/us.json";
import places from "./data/places.json";

type Place = [string, number, number];
function position([name, x, y]: (string | number)[]): Place {
  if (
    typeof name !== "string" ||
    typeof x !== "number" ||
    typeof y !== "number" ||
    Math.abs(x) > 180 ||
    Math.abs(y) > 90
  )
    throw Error("Invalid atlas position");
  return [name, x, y];
}
const countries = Object.fromEntries(
  Object.entries(places.countries).map(
    ([code, row]) => [code, position(row)] as const,
  ),
);
const cities = places.cities.map((row): [string, number, number, string] => {
  const code = row[3];
  if (typeof code !== "string" || !countries[code])
    throw Error("Unknown atlas region");
  return [...position(row), code];
});
export const locations = cities
  .map(([name, lng, lat, code]): [string, string, number, number] => [
    name,
    countries[code][0],
    lat,
    lng,
  ])
  .sort((a, b) => a[0].localeCompare(b[0], "en"));
type Label = {
  name: string;
  lng: number;
  lat: number;
  kind: "country" | "city" | "sea";
  minimum: number;
};
const labels: Label[] = [];
const levels = [
  "US CA BR RU CN IN AU AQ",
  "MX AR GL DZ ZA NG EG CD ID JP SA KZ IR PE ET SD",
  "DE FR ES GB TR UA MN PK TH NZ KE MG CO CL BO VE NE MA ML AO TZ SE NO FI PL RO IT VN PH PG NA IQ AF MY",
  "NL PT BE KR KP IE AT CU IS EC GH UZ SO SY MM KH SN MZ ZW BW ZM UG AE LY CM TD OM YE NP BD BY LK GE GR RS BD DK TN LA AM AZ KG TM RO PY UY GA GN ZW",
];
for (const [code, [name, lng, lat]] of Object.entries(countries)) {
  const level = levels.findIndex((set) => set.split(" ").includes(code));
  labels.push({
    name: name.toUpperCase(),
    lng,
    lat,
    kind: "country",
    minimum: [0.1, 2.5, 5, 9, 15][level < 0 ? 4 : level],
  });
}
const water: Place[] = [
  ["Pacific Ocean", -143, 8],
  ["Pacific Ocean", 159, 26],
  ["Atlantic Ocean", -39, 16],
  ["Indian Ocean", 79, -22],
  ["Arctic Ocean", 35, 82],
  ["South Atlantic", -12, -32],
  ["South Pacific", -144, -36],
  ["Mediterranean Sea", 17, 35],
  ["Caribbean Sea", -75, 15],
  ["Arabian Sea", 64, 14],
  ["Coral Sea", 154, -17],
  ["South China Sea", 113, 14],
  ["Bay of Bengal", 88, 13],
  ["Tasman Sea", 162, -40],
  ["Gulf of Mexico", -90, 24],
  ["North Sea", 3, 55.5],
  ["Bay of Biscay", -5, 45.6],
  ["Black Sea", 34, 43.2],
  ["Mediterranean Sea", 7, 38],
  ["Baltic Sea", 19, 57],
];
water.forEach(([name, lng, lat], i) =>
  labels.push({
    name,
    lng,
    lat,
    kind: "sea",
    minimum: i < 7 ? 1.8 : i < 14 ? 8 : 18,
  }),
);
const major = new Set(
  "New York|Toronto|Los Angeles|Mexico City|São Paulo|Rio de Janeiro|Lima|Buenos Aires|London|Paris|Istanbul|Moscow|Cairo|Cape Town|Johannesburg|Nairobi|Lagos|Dubai|Mumbai|Delhi|Tokyo|Seoul|Shanghai|Beijing|Hong Kong|Bangkok|Singapore|Jakarta|Sydney|Melbourne|Auckland|Vancouver|Honolulu|Perth|Madrid".split(
    "|",
  ),
);
cities.forEach(([name, lng, lat], i) =>
  labels.push({
    name,
    lng,
    lat,
    kind: "city",
    minimum: major.has(name) ? 2.1 : i < 180 ? 6 : i < 705 ? 13 : 9,
  }),
);
labels.sort((a, b) => a.minimum - b.minimum);

type Rect = { x: number; y: number; rx: number; ry: number };
type Viewport = { x: number; y: number; z: number; w: number; h: number };
function layout({ x, y, z, w, h }: Viewport, obstacles: Rect[]) {
  const boxes = [...obstacles];
  const result = [];
  const compact = w <= 720 || z < 5;
  for (const l of labels) {
    if (l.minimum > z) break;
    const left = x + l.lng * z,
      top = y - l.lat * z * 1.37;
    if (left < 0 || top < 5 || left > w || top > h - 4) continue;
    const city = l.kind === "city";
    if (
      city &&
      boxes.some(
        (r) =>
          Math.abs(left - r.x) < r.rx + 2 && Math.abs(top - r.y) < r.ry + 2,
      )
    )
      continue;
    const cw = city ? 6.6 : l.kind === "sea" ? 8 : compact ? 7.7 : 9.8;
    const width = cw * l.name.length + 6;
    const rx = width / 2,
      ry = city ? 9 : 11;
    const candidates = city
      ? [
          [left + rx + 4, top],
          [left - rx - 4, top],
          [left, top + 13],
          [left, top - 13],
        ]
      : l.kind === "country" && z >= 6
        ? [
            [left, top],
            [left, top + 16],
            [left, top - 16],
          ]
        : [[left, top]];
    for (const [a, b] of candidates) {
      if (a < rx || a + rx > w || b < ry || b + ry > h) continue;
      if (
        boxes.some(
          (r) => Math.abs(a - r.x) < r.rx + rx && Math.abs(b - r.y) < r.ry + ry,
        )
      )
        continue;
      boxes.push({ x: a, y: b, rx, ry });
      if (city) boxes.push({ x: left, y: top, rx: 3, ry: 3 });
      result.push(
        <g key={l.name + l.lng + l.lat}>
          {city && <circle cx={left} cy={top} r={2} className="cityDot" />}
          <text x={a} y={b} dominantBaseline="central" className={l.kind}>
            {l.name}
          </text>
        </g>,
      );
      break;
    }
  }
  return result;
}
const landPath = paths.join(" ");
const stateLines = Object.values(us.boundaries).join(" ");
const greatLakes = Object.values(us.lakes).join(" ");
// Clip the finer state boundaries to the atlas's simplified coastline.
const mainland = paths.find((path) => path.startsWith("M-94.818,49.389"));
const Geography = memo(function Geography() {
  // Render outlines in one path so zooming and panning only change the parent transform.
  return (
    <path
      d={landPath}
      fillRule="evenodd"
      fill="var(--land)"
      stroke="var(--border)"
      strokeWidth=".9"
      vectorEffect="non-scaling-stroke"
      strokeLinejoin="round"
    />
  );
});
type Props = Viewport & {
  pins: { lng: number; lat: number }[];
  width: number;
  height: number;
};
export function Atlas({ pins, width, height, ...view }: Props) {
  const { x, y, z, w, h } = view;
  const grain = useId();
  const mainlandClip = useId();
  const showUS =
    x - 125 * z < w &&
    x - 66 * z > 0 &&
    y - 1.37 * 50 * z < h &&
    y - 1.37 * 24 * z > 0;
  const avoid: Rect[] = pins.map((p) => ({
    x: x + p.lng * z,
    y: y - 1.37 * p.lat * z - height * 0.15,
    rx: width / 2,
    ry: height / 2,
  }));
  avoid.push({ x: w - 43, y: h - 100, rx: 40, ry: 100 });
  if (w <= 720) avoid.push({ x: w / 2, y: 36, rx: 178, ry: 35 });
  return (
    <svg
      width="100%"
      height="100%"
      className={"atlas" + (z < 5 ? " overview" : "")}
      aria-label="World map"
    >
      <defs>
        <clipPath id={mainlandClip}>
          <path d={mainland} />
        </clipPath>
        <filter id={grain}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".035"
            numOctaves="5"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <g
        transform={
          "translate(" + x + " " + y + ") scale(" + z + " " + -z * 1.37 + ")"
        }
      >
        <Geography />
        {showUS && z > 4 && (
          <path
            className="state-lines"
            d={stateLines}
            clipPath={`url(#${mainlandClip})`}
            fill="none"
            stroke="var(--state-line)"
            strokeWidth=".85"
            opacity={Math.min(1, (z - 4) / 4)}
            strokeDasharray="4 2"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        )}
        {showUS && (
          <path
            className="great-lakes"
            d={greatLakes}
            fill="var(--water)"
            stroke="var(--border)"
            strokeWidth=".65"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </g>
      <rect
        width={w}
        height={h}
        filter={"url(#" + grain + ")"}
        opacity=".13"
        style={{ mixBlendMode: "multiply" }}
      />
      {layout(view, avoid)}
    </svg>
  );
}
