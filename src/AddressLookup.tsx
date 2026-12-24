import { useState, useRef, useEffect } from "react";
type Match = {
  street: string;
  city: string;
  postcode: string;
  country: string;
  label: string;
  lat: number;
  lng: number;
};
type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string>;
};
function parse({ geometry, properties: p }: Feature): Match {
  const [lng, lat] = geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const city =
    p.city || p.town || p.village || (p.type === "city" ? p.name : "");
  const label = [
    ...new Set(
      [p.name, street, p.district, city, p.postcode, p.state, p.country].filter(
        Boolean,
      ),
    ),
  ].join(", ");
  return {
    street,
    city,
    postcode: p.postcode,
    country: p.country,
    label,
    lat,
    lng,
  };
}
export function AddressLookup({
  query,
  onPick,
}: {
  query: string;
  onPick: (m: Match) => void;
}) {
  const [matches, list] = useState<Match[]>([]),
    [message, info] = useState(""),
    [busy, wait] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    list([]);
    info("");
    wait(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [query]);
  async function find() {
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 10000);
    wait(true);
    info("");
    list([]);
    try {
      const response = await fetch(
        "https://photon.komoot.io/api/?" +
          new URLSearchParams({ q: query, limit: "5", lang: "en" }),
        {
          signal: controller.signal,
          referrerPolicy: "no-referrer",
          credentials: "omit",
        },
      );
      if (!response.ok) throw Error();
      const data = (await response.json()) as { features: Feature[] };
      if (request.current !== controller) return;
      const places = data.features
        .map(parse)
        .filter(
          (m) => m.label && Number.isFinite(m.lat) && Number.isFinite(m.lng),
        );
      list(places);
      info(
        places.length
          ? "Select a result to move the pin."
          : "No matches. Try a different address or adjust the pin manually.",
      );
    } catch {
      if (request.current === controller)
        info(
          "Search unavailable. You can still enter the address and set the pin manually.",
        );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) wait(false);
    }
  }
  return (
    <>
      <button
        className="soft"
        type="button"
        disabled={busy || !query}
        onClick={find}
      >
        {busy ? "Looking up location…" : "Find address or postcode"}
      </button>
      <small>
        Search sends the location fields to Photon. Map data © OpenStreetMap
        contributors.
      </small>
      {message && <small role="status">{message}</small>}
      {matches.map((m, i) => (
        <button
          className="addressOption"
          type="button"
          key={i}
          onClick={() => {
            onPick(m);
            list([]);
            info("");
          }}
        >
          {m.label}
          <small>
            {m.lat}, {m.lng}
          </small>
        </button>
      ))}
    </>
  );
}
