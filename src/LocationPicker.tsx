import { useBack } from "./navigation";
import { useRef, useState } from "react";
import { locations } from "./Atlas";
import { AddressLookup } from "./AddressLookup";
import { World } from "./World";
import { MiniMap } from "./MiniMap";
import type { Place } from "./domain";

export function placeAt(lat: number, lng: number) {
  // Local labels keep a dropped pin and GPS fixes private. The exact point
  // stays unchanged, even if the nearest named place is some distance away.
  const k = Math.cos((lat * Math.PI) / 180);
  let distance = Infinity,
    city = "Map marker",
    country = "Unspecified";
  for (const [name, region, y, x] of locations) {
    const dx = Math.min(Math.abs(lng - x), 360 - Math.abs(lng - x));
    const d = (lat - y) ** 2 + (dx * k) ** 2;
    if (d < distance) {
      distance = d;
      city = name;
      country = region;
    }
  }
  if (distance > 4)
    return { lat, lng, city: "Map marker", country: "Unspecified" };
  return { lat, lng, city: distance > 0.0025 ? "Near " + city : city, country };
}

export function AreaHelp() {
  return (
    <small>
      Only used to place this event on the map and show a rough area label. It
      doesn’t need to be exact. Only people invited to this event can see it.
    </small>
  );
}
export function LocationPicker({
  initialLabel,
  value,
  onChange,
}: {
  initialLabel?: string;
  value?: Place;
  onChange: (p: Place) => void;
}) {
  const [postcode, setPostcode] = useState(value?.postcode || "");
  const [address, setAddress] = useState(value?.address ?? initialLabel ?? "");
  const [map, setMap] = useState(false);
  useBack("picker", map, () => setMap(false));
  const [nearby, center] = useState<[number, number]>();
  const [status, info] = useState("");
  const request = useRef(0);
  function pick(
    point: Pick<Place, "lat" | "lng" | "city" | "country">,
    street = "",
    zip = "",
  ) {
    request.current++;
    info("");
    setMap(false);
    setPostcode(zip);
    setAddress(street);
    onChange({ ...point, venue: "", address: street, postcode: zip });
  }
  function locate() {
    const id = ++request.current;
    function fail(error?: GeolocationPositionError) {
      if (id === request.current)
        info(
          error?.code === 1
            ? "Location permission denied. Allow access in your browser or search for a postcode."
            : "Location unavailable. Search for a postcode or choose on the map.",
        );
    }
    if (!navigator.geolocation) return fail();
    info("Finding your location…");
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (id === request.current) {
            center([coords.latitude, coords.longitude]);
            info(
              "Move the map to choose a rough area, then select Use this area.",
            );
          }
        },
        fail,
        { timeout: 12000, enableHighAccuracy: false },
      );
    } catch {
      fail();
    }
  }
  const dirty =
    !!value &&
    (postcode !== (value.postcode || "") || address !== (value.address || ""));
  return (
    <div className="locationPicker">
      <label>
        Rough area
        <input
          name="roughArea"
          maxLength={180}
          value={address}
          placeholder="Town, city, or rough area (optional)"
          onChange={(e) => {
            request.current++;
            info("");
            setAddress(e.target.value);
          }}
        />
      </label>
      <AreaHelp />
      {value && !map && (
        <>
          <MiniMap point={value} />
          <strong>{[value.city, value.country].join(", ")}</strong>
        </>
      )}
      <div className="choices">
        {map && (
          <button className="soft" type="button" onClick={locate}>
            Center map near me
          </button>
        )}
        <button
          className="soft"
          type="button"
          onClick={() => {
            request.current++;
            info("");
            setMap(!map);
          }}
        >
          {map ? "Hide map" : value ? "Adjust map marker" : "Choose on map"}
        </button>
      </div>
      {status && <small role="status">{status}</small>}
      {map && (
        <>
          <small>Pan and zoom until the marker is in the right place.</small>
          <div className="picker">
            <World
              events={[]}
              key={nearby?.join(",")}
              centre={nearby ?? (value ? [value.lat, value.lng] : undefined)}
              open={() => {}}
              choose={(a, b) => pick(placeAt(a, b))}
            />
          </div>
        </>
      )}
      <label>
        Postcode
        <input
          autoComplete="postal-code"
          maxLength={32}
          value={postcode}
          placeholder="SW1A 1AA or 10001"
          onChange={(e) => {
            request.current++;
            info("");
            setPostcode(e.target.value);
          }}
        />
      </label>
      <AddressLookup
        query={[address.trim(), postcode.trim()].filter(Boolean).join(", ")}
        onPick={(match) => {
          const nearby = placeAt(match.lat, match.lng);
          pick(
            {
              ...nearby,
              city: match.city || nearby.city,
              country: match.country || nearby.country,
            },
            match.street || address,
            match.postcode || postcode,
          );
        }}
      />
      {!value && address.trim() && (
        <small>Select a result for a map marker, or keep just the label.</small>
      )}
      {dirty && (
        <small role="status">
          Choose a search result to replace the saved marker and address.
        </small>
      )}
    </div>
  );
}
