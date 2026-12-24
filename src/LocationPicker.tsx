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
    city = "Dropped pin",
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
    return { lat, lng, city: "Dropped pin", country: "Unspecified" };
  return { lat, lng, city: distance > 0.0025 ? "Near " + city : city, country };
}

export function LocationPicker({
  value,
  onChange,
}: {
  value?: Place;
  onChange: (p: Place) => void;
}) {
  const [postcode, setPostcode] = useState(value?.postcode || "");
  const [address, setAddress] = useState(value?.address || "");
  const [map, setMap] = useState(!value);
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
          if (id === request.current)
            pick(placeAt(coords.latitude, coords.longitude));
        },
        fail,
        { timeout: 12000, enableHighAccuracy: true },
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
      <b>Event location</b>
      {value && !map && (
        <>
          <MiniMap point={value} />
          <strong>{[value.city, value.country].join(", ")}</strong>
        </>
      )}
      <div className="choices">
        <button className="soft" type="button" onClick={locate}>
          Use my location
        </button>
        <button
          className="soft"
          type="button"
          onClick={() => {
            request.current++;
            info("");
            setMap(!map);
          }}
        >
          {map ? "Hide map" : value ? "Adjust pin" : "Choose on map"}
        </button>
      </div>
      {status && <small role="status">{status}</small>}
      {map && (
        <>
          <small>Pan and zoom until the pin is in the right place.</small>
          <div className="picker">
            <World
              events={[]}
              centre={value ? [value.lat, value.lng] : undefined}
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
      <label>
        Street address or place (optional)
        <input
          maxLength={180}
          value={address}
          placeholder="Street, venue or country"
          onChange={(e) => {
            request.current++;
            info("");
            setAddress(e.target.value);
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
      {dirty && (
        <small role="status">
          Choose a search result to replace the saved pin and address.
        </small>
      )}
      <small>Members can see the selected pin and address.</small>
    </div>
  );
}
