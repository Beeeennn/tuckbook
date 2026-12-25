import { appName, plusName } from "../mobile/shared/brand";
import {
  eventPlans,
  tripUpgradePrice,
  canUseMonthlyPlusUpgrade,
  freeSlots,
} from "./lib/entitlements";
import { PhotoImage } from "./PhotoImage";
import { LocationPicker, placeAt } from "./LocationPicker";
import { AddressLookup } from "./AddressLookup";
import { cloud, preBeta, signOut } from "./cloud";
import { World, pinImage } from "./World";
import { useState } from "react";
import { type Details, type View, type User, uid, prices } from "./domain";
import { I, Modal, processPhoto } from "./ui";
import type { Send } from "./Upload";
import { purge } from "./Upload";
import { locations } from "./Atlas";
export function Editor({
  d,
  initialPoint,
  data,
  past,
  send,
  close,
}: {
  initialPoint?: [number, number];
  d?: Details & { id: string };
  data: View;
  past: boolean;
  send: Send;
  close: () => void;
}) {
  const [point, choosePoint] = useState<import("./domain").Place | undefined>(
    () =>
      d ||
      (initialPoint ? { ...placeAt(...initialPoint), venue: "" } : undefined),
  );
  const [missing, setMissing] = useState(false);
  const [city, set] = useState(d?.city || ""),
    [country, nation] = useState(d?.country || ""),
    [lat, y] = useState(String(d?.lat ?? "")),
    [lng, x] = useState(String(d?.lng ?? ""));
  const [map, pin] = useState(false);
  const [address, setAddress] = useState(d?.address || ""),
    [postcode, setPostcode] = useState(d?.postcode || "");
  const [position, setPosition] = useState(d ? "Saved pin" : "City centre");
  function manual() {
    setPosition("Custom pin");
  }
  const coords = lat !== "" && lng !== "";
  const { freeRemaining, proRemaining } = data.plan;
  const [useCredit, spend] = useState(false);
  const available = cloud
    ? canUseMonthlyPlusUpgrade(data.user)
    : proRemaining > 0;
  const credit =
    !d &&
    (!past || cloud) &&
    available &&
    (useCredit || (!freeRemaining && !(cloud && preBeta)));
  const paid =
    !d && (!past || cloud) && !credit && !freeRemaining && !(cloud && preBeta);
  return (
    <Modal
      title={d ? "Edit event" : past ? "Add a past memory" : "New event"}
      close={close}
    >
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget),
            s = (k: string) => String(f.get(k)).trim();
          if (cloud && !point) {
            setMissing(true);
            return;
          }
          const details: Details = {
            title: s("title"),
            date: s("date"),
            end: s("end"),
            city: city.trim(),
            country: country.trim(),
            lat: +lat,
            address: address.trim(),
            postcode: postcode.trim(),
            lng: +lng,
            ...(cloud && point
              ? {
                  city: point.city,
                  country: point.country,
                  lat: point.lat,
                  lng: point.lng,
                  address: point.address,
                  postcode: point.postcode,
                }
              : {}),
            venue: s("venue"),
            mode: s("mode") === "person" ? "person" : "overall",
            tag: s("tag"),
          };
          if (
            await send({
              type: d ? "edit" : "create",
              event: d?.id,
              details,
              value: d
                ? ""
                : credit
                  ? "credit"
                  : past
                    ? "past"
                    : !cloud && paid
                      ? "event_pass"
                      : "free",
              id: paid ? uid() : "",
            })
          )
            close();
        }}
      >
        <label>
          Event title
          <input
            required
            name="title"
            maxLength={65}
            defaultValue={d?.title}
            placeholder="A weekend away"
          />
        </label>
        <div className="choices">
          <label>
            Start date
            <input
              name="date"
              type="date"
              required
              defaultValue={d?.date || data.today}
            />
          </label>
          <label>
            End date (optional)
            <input name="end" type="date" defaultValue={d?.end} />
          </label>
        </div>
        {cloud ? (
          <>
            <LocationPicker
              value={point}
              onChange={(p) => {
                choosePoint(p);
                setMissing(false);
              }}
            />
            {missing && (
              <small role="alert">Choose a location for this event.</small>
            )}
          </>
        ) : (
          <>
            <label>
              City
              <input
                required
                list="places"
                placeholder="Search cities or enter your own"
                value={city}
                onChange={(ev) => {
                  set(ev.target.value);
                  setPosition("City centre");
                  pin(false);
                  const place = locations.find(
                    ([c]) =>
                      c.toLowerCase() === ev.target.value.trim().toLowerCase(),
                  );
                  nation(place?.[1] || "");
                  y(String(place?.[2] ?? ""));
                  x(String(place?.[3] ?? ""));
                }}
              />
            </label>
            <datalist id="places">
              {locations
                .filter(([c]) => c.toLowerCase().includes(city.toLowerCase()))
                .slice(0, 50)
                .map(([c, country], i) => (
                  <option key={i} value={c}>
                    {country}
                  </option>
                ))}
            </datalist>
            <label>
              Country
              <input
                required
                value={country}
                onChange={(ev) => nation(ev.target.value)}
              />
            </label>
            <label>
              Street address (optional)
              <input
                autoComplete="off"
                value={address}
                maxLength={180}
                placeholder="Building number and street"
                onChange={(ev) => {
                  setAddress(ev.target.value);
                  if (coords) setPosition("Existing pin · check location");
                }}
              />
            </label>
            <label>
              Postcode / ZIP (optional)
              <input
                autoComplete="off"
                maxLength={24}
                value={postcode}
                placeholder="Postal code"
                onChange={(ev) => {
                  setPostcode(ev.target.value);
                  if (coords) setPosition("Existing pin · check location");
                }}
              />
            </label>
            <small>
              Event members can see this address and pin. Leave the address and
              postcode blank for a city-only location.
            </small>
            <AddressLookup
              query={[address, postcode, city, country]
                .map((s) => s.trim())
                .filter(Boolean)
                .join(", ")}
              onPick={(match) => {
                if (match.city) set(match.city);
                if (match.country) nation(match.country);
                if (!address && match.street) setAddress(match.street);
                if (!postcode && match.postcode) setPostcode(match.postcode);
                y(String(match.lat));
                x(String(match.lng));
                pin(false);
                setPosition("Selected search result");
              }}
            />
            <small>
              {coords
                ? position
                : "Select a result, enter coordinates or choose on map."}
            </small>
            <div className="choices">
              <label>
                Latitude
                <input
                  required
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  placeholder="Latitude"
                  value={lat}
                  onChange={(ev) => {
                    manual();
                    y(ev.target.value);
                  }}
                />
              </label>
              <label>
                Longitude
                <input
                  required
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  placeholder="Longitude"
                  value={lng}
                  onChange={(ev) => {
                    manual();
                    x(ev.target.value);
                  }}
                />
              </label>
            </div>
            <button type="button" className="link" onClick={() => pin(!map)}>
              {map
                ? "Hide map"
                : lat && lng
                  ? "Adjust approximate pin"
                  : "Choose on map"}
            </button>
            {map && (
              <>
                <small>
                  Pan and zoom to centre the pin. For street precision, use a
                  search result or coordinates.
                </small>
                <div className="picker">
                  <World
                    events={[]}
                    centre={coords ? [+lat, +lng] : undefined}
                    open={() => {}}
                    choose={(a, b) => {
                      manual();
                      y(String(a));
                      x(String(b));
                      pin(false);
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}
        <label>
          Neighbourhood or public venue (optional)
          <input
            name="venue"
            defaultValue={d?.venue}
            placeholder="Visible to all members"
          />
        </label>
        <details className="advanced" open={!cloud}>
          <summary>Advanced settings</summary>
          <div className="locationPicker">
            <label>
              Category
              <select
                name="tag"
                defaultValue={d?.tag || (cloud ? "General" : "Trip")}
              >
                {cloud && <option>General</option>}
                {[
                  "Trip",
                  "Holiday",
                  "Birthday",
                  "Night Out",
                  "Family",
                  "Other",
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <small>
              Helps organize your events and choose matching scrapbook
              templates.
            </small>
            <label>
              Photo allowance
              <select name="mode" defaultValue={d?.mode}>
                <option value="person">Per person</option>
                <option value="overall">Overall</option>
              </select>
            </label>
            <small>
              Per person sets the maximum number of photos each guest can upload
              so one person doesn't fill the whole event. Overall shares the
              whole allowance.
            </small>
          </div>
        </details>
        {!d && (
          <div className="planSummary">
            {cloud ? (
              <>
                {preBeta ? (
                  <strong>
                    Pre-Beta &middot; Free event slots are unlimited
                  </strong>
                ) : (
                  <strong>
                    {freeRemaining} of {freeSlots} Free event slots available
                  </strong>
                )}
                {(!past || cloud) && available && (
                  <label className="row">
                    Use this month's {plusName} upgrade
                    <input
                      type="checkbox"
                      checked={credit}
                      disabled={!freeRemaining && !preBeta}
                      onChange={(ev) => spend(ev.target.checked)}
                    />
                  </label>
                )}
                <small>
                  {credit
                    ? "500 photos, unlimited uploaders and 10 years of storage."
                    : "30 photos, 6 uploaders including you and 2 years of storage."}
                </small>
              </>
            ) : past ? (
              <small>
                Past memory · This won’t use a monthly event or credit.
              </small>
            ) : (
              <>
                <strong>
                  {freeRemaining} of 2 free events left this month
                </strong>
                {data.plan.tier === "pro" && (
                  <small>
                    {proRemaining} of 2 Premium Event credits left this month
                  </small>
                )}
                {!!proRemaining && !!freeRemaining && (
                  <label className="row">
                    Use a Premium Event credit
                    <input
                      type="checkbox"
                      checked={useCredit}
                      onChange={(ev) => spend(ev.target.checked)}
                    />
                  </label>
                )}
                <small>
                  {credit
                    ? "Uses one Pro credit for 120 photos and unlimited participants."
                    : paid
                      ? "An Event Pass creates a 120-photo event with unlimited participants. Demo only."
                      : "24 photos · 4 contributors including you · 2 viewers"}
                </small>
              </>
            )}
          </div>
        )}
        <button className="primary" disabled={cloud && paid}>
          {d
            ? "Save changes"
            : cloud && paid
              ? "Free event slots in use"
              : paid
                ? "Simulate " + prices.eventPass + " pass & create"
                : credit
                  ? cloud
                    ? "Use upgrade & create"
                    : "Use credit & create"
                  : "Create event"}
        </button>
      </form>
    </Modal>
  );
}
const themes = ["scrapbook", "light", "dark"] as const;
export type Theme = (typeof themes)[number];
export function Settings({
  theme,
  changeTheme,
  themePending,
  data,
  mapPhotoSize,
  changeMapPhotoSize,
  send,
  login,
  close,
  past,
}: {
  data: View;
  theme: Theme;
  changeTheme: (value: Theme) => void;
  themePending: boolean;
  mapPhotoSize: number;
  changeMapPhotoSize: (value: number) => void;
  send: Send;
  login: (id: string) => void;
  close: () => void;
  past: () => void;
}) {
  const u = data.user,
    [avatar, set] = useState(u.avatar);
  const [eventId, pick] = useState("");
  const event = data.events.find((e) => e.id === eventId) ?? data.events[0];
  const preview = event && pinImage(event);
  const choices =
    event?.photos.filter((p) => !event.book.excluded.includes(p.id)) ?? [];
  return (
    <Modal title="Settings" close={close}>
      {cloud && (
        <form
          className="planSummary"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const value = String(
              new FormData(ev.currentTarget).get("claimCode"),
            ).trim();
            if (await send({ type: "claimCode", value })) close();
          }}
        >
          <label>
            Have a guest claim code?
            <input
              required
              name="claimCode"
              placeholder="TB-XXXX-XXXX"
              autoCapitalize="characters"
              maxLength={20}
              autoComplete="off"
            />
          </label>
          <button className="soft">Claim photos</button>
        </form>
      )}
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (
            await send({
              type: "profile",
              text: String(new FormData(ev.currentTarget).get("name")),
              value: avatar,
            })
          )
            close();
        }}
      >
        <div className="row">
          <label className="avatar">
            {avatar ? <PhotoImage src={avatar} /> : u.name[0]}
            <input
              hidden
              type="file"
              accept="image/*"
              onChange={async (ev) => {
                if (ev.target.files?.[0])
                  set(
                    (
                      await processPhoto(
                        URL.createObjectURL(ev.target.files[0]),
                        1,
                      )
                    ).thumb,
                  );
              }}
            />
          </label>
          <input
            name="name"
            aria-label="Display name"
            required
            defaultValue={u.name}
          />
          <button className="soft">Save</button>
        </div>
      </form>
      <fieldset className="appearance" disabled={themePending}>
        <legend>Appearance</legend>
        <div>
          {themes.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="appearance"
                value={value}
                checked={theme === value}
                onChange={() => changeTheme(value)}
              />
              <span className={"sample " + value} aria-hidden="true">
                <I n="photo" s={24} />
              </span>
              {value[0].toUpperCase() + value.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <h3>Map pins</h3>
      <div className="choices">
        {["Photos", "Plain pins"].map((text, i) => (
          <button
            key={text}
            aria-pressed={!!u.plainPins === !!i}
            className={!!u.plainPins === !!i ? "primary" : "soft"}
            onClick={() => {
              if (!!u.plainPins !== !!i) send({ type: "plainPins" });
            }}
          >
            {text}
          </button>
        ))}
      </div>
      {!u.plainPins && (
        <div className="mapPhotoSize">
          <div className="mapSizePreview" aria-hidden="true">
            <div
              style={{
                transform: `rotate(var(--pin-angle, -6deg)) scale(${mapPhotoSize / 100})`,
              }}
            >
              {preview ? (
                <PhotoImage src={preview.thumb} alt="" />
              ) : (
                <I n="photo" />
              )}
              <strong>{event?.city || appName}</strong>
            </div>
          </div>
          <div>
            <div className="row">
              <label htmlFor="mapPhotoSize">Map photo size</label>
              <output htmlFor="mapPhotoSize">{mapPhotoSize}%</output>
            </div>
            <input
              id="mapPhotoSize"
              type="range"
              min={70}
              max={150}
              step={5}
              value={mapPhotoSize}
              aria-valuetext={mapPhotoSize + "%"}
              onChange={(ev) => changeMapPhotoSize(ev.target.valueAsNumber)}
            />
            <button
              type="button"
              className="link"
              disabled={mapPhotoSize === 100}
              onClick={() => changeMapPhotoSize(100)}
            >
              Reset to 100%
            </button>
          </div>
        </div>
      )}
      {!u.plainPins && event && (
        <details>
          <summary>Choose a pin photo</summary>
          <label>
            Event
            <select value={event.id} onChange={(ev) => pick(ev.target.value)}>
              {data.events.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
          </label>
          <small>
            Only you see this choice. Your event and scrapbook covers stay the
            same.
          </small>
          <div className="pinChoices">
            {choices.map((p, i) => (
              <button
                key={p.id}
                aria-label={"Pin photo " + (i + 1)}
                aria-pressed={event.book.pinPhoto === p.id}
                onClick={() =>
                  send({ type: "pinPhoto", event: event.id, id: p.id })
                }
              >
                <PhotoImage src={p.thumb} />
              </button>
            ))}
          </div>
          {!choices.length ? (
            <p>No included photos.</p>
          ) : (
            <button
              className="link"
              onClick={() =>
                send({ type: "pinPhoto", event: event.id, id: "" })
              }
            >
              {event.book.pinPhoto
                ? "Use event cover instead"
                : "Using event cover"}
            </button>
          )}
        </details>
      )}
      <label className="row">
        Upload on Wi-Fi only
        <input
          type="checkbox"
          checked={u.wifi}
          onChange={() => send({ type: "wifi" })}
        />
      </label>
      {u.wifi && (
        <small>Uploads wait if this browser cannot confirm Wi-Fi.</small>
      )}
      {!cloud && (
        <button
          className="soft"
          onClick={() =>
            alert("Demo purchases are already reflected in event limits.")
          }
        >
          Restore purchases
        </button>
      )}
      <details>
        <summary>Offline map credits</summary>
        <small>
          Generalised borders and coastlines adapted from Natural Earth. Country
          and city positions are approximate.
        </small>
        <a
          href="https://simplemaps.com/data/world-cities"
          target="_blank"
          rel="noreferrer"
        >
          SimpleMaps World Cities
        </a>
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 4.0 · Selected, rounded and combined with other city data
        </a>
        <small>
          Additional locations from Google DSPL, IANA time zones and
          country-capitals data.
        </small>
      </details>
      <div className="planSummary">
        <h3>Plans &amp; usage</h3>
        {cloud ? (
          <strong>
            {preBeta && data.plan.tier === "plus"
              ? "Pre-Beta · Plus unlocked"
              : "Current plan · " +
                (data.plan.tier === "plus" ? plusName : "Free")}
          </strong>
        ) : (
          <label>
            Demo plan
            <select
              value={data.plan.tier}
              onChange={(ev) =>
                send({ type: "demoPlan", value: ev.target.value })
              }
            >
              <option value="free">Free</option>
              <option value="plus">Plus · {prices.plus}/year</option>
              <option value="pro">Pro · {prices.pro}/year</option>
            </select>
          </label>
        )}
        {cloud ? (
          <>
            {!preBeta && (
              <strong>
                {data.plan.freeRemaining} of {freeSlots} Free event slots
                available
              </strong>
            )}
            <small>
              Editing and saving scrapbooks and posts is free on every plan.
            </small>
            {canUseMonthlyPlusUpgrade(data.user) && (
              <strong>One {plusName} upgrade available this month</strong>
            )}
            {!preBeta && (
              <>
                {Object.values(eventPlans).map((plan) => (
                  <div key={plan.name}>
                    <b>
                      {plan.name} &middot; {plan.price}
                    </b>
                    <br />
                    <small>
                      {plan.photos} photos &middot;{" "}
                      {plan.uploaders ?? "Unlimited"} uploaders &middot;{" "}
                      {plan.years} years
                    </small>
                  </div>
                ))}
                <small>
                  Trip Pass credit reduces a Big Event upgrade to{" "}
                  {tripUpgradePrice}. {plusName} includes one event upgrade each
                  UTC month. Unused upgrades expire.
                </small>
                <small>
                  Big Event and {plusName} events include ZIP downloads and
                  private snapshots for everyone. Subscribers get both across
                  all events.
                </small>
              </>
            )}
          </>
        ) : (
          <>
            <strong>
              {data.plan.freeRemaining} of 2 free events left this month
            </strong>
            {data.plan.tier === "pro" && (
              <strong>
                {data.plan.proRemaining} of 2 Premium Event credits left
              </strong>
            )}
            <small>
              Monthly allowances reset on the first day of each month (UTC).
            </small>
            <p>
              Plus unlocks the page editor, all templates and fonts, and
              watermark-free HD exports across your events. Pro adds two
              120-photo Premium Events each month.
            </p>
            <p>
              An Event Pass ({prices.eventPass}) upgrades one event for
              everyone. The first pass allows 120 photos. Each additional pass
              adds 120.
            </p>
          </>
        )}
        {!cloud && (
          <small>
            Simulated plans only · No charge
            {data.plan.tier !== "free"
              ? " · Active until " +
                u.subscriptionExpiresAt +
                ". Select Free to end the demo plan. Upgraded events and saved projects stay."
              : ""}
          </small>
        )}
      </div>
      {cloud ? (
        <button className="soft" onClick={() => void signOut()}>
          Sign out
        </button>
      ) : (
        <>
          <h3>Local demo · {data.today}</h3>
          <label className="row">
            Developer mode
            <input
              type="checkbox"
              checked={!!u.developer}
              onChange={() => send({ type: "developer" })}
            />
          </label>
          <small>
            Try the page editor on free events and save private layout presets.
          </small>
          <label>
            Switch account
            <select value={u.id} onChange={(ev) => login(ev.target.value)}>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button className="soft" onClick={() => login("")}>
            Sign out / try empty account
          </button>
        </>
      )}
      {(cloud || u.past < 2) && (
        <button className="soft" onClick={past}>
          {cloud
            ? "Add past memory"
            : "Add past memory (" + (2 - u.past) + " left)"}
        </button>
      )}
      {!cloud && (
        <>
          <button
            className="soft"
            onClick={async () => {
              const value = prompt(
                "Advance demo clock by how many days? Expired events will be removed.",
                "1",
              );
              if (
                value &&
                Number.isInteger(+value) &&
                +value > 0 &&
                +value < 10000
              )
                await send({ type: "advance", value });
            }}
          >
            Advance demo clock
          </button>
          <button
            className="soft"
            onClick={async () => {
              if (
                confirm("Replace all local demo data with sample events?") &&
                (await send({ type: "reset" }))
              ) {
                await purge();
                login("mia");
              }
            }}
          >
            Reset demo
          </button>
          <small>Demo support · support@{appName}.example (placeholder)</small>
          <button
            className="danger"
            onClick={async () => {
              if (
                confirm(
                  "Your account and personal details will be deleted. Photos you contributed to shared events will remain in those events unless you delete them first.",
                ) &&
                (await send({ type: "deleteAccount" }))
              ) {
                await purge(u.id);
                login("");
              }
            }}
          >
            Delete account
          </button>
        </>
      )}
    </Modal>
  );
}
export function SignIn({
  accounts,
  login,
  send,
}: {
  accounts: Pick<User, "id" | "name">[];
  login: (id: string) => void;
  send: Send;
}) {
  const [email, set] = useState(false);
  return (
    <div className="panel">
      <h1>Welcome to {appName}</h1>
      <p>
        Local demo · Choose a profile or create an empty one. Sign-in providers
        are simulated.
      </p>
      {accounts.map((a) => (
        <button className="soft" key={a.id} onClick={() => login(a.id)}>
          {a.name}
        </button>
      ))}
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          const id = uid();
          if (
            await send({
              type: "signup",
              id,
              text: String(new FormData(ev.currentTarget).get("name")),
            })
          )
            login(id);
        }}
      >
        <label>
          Display name
          <input required name="name" />
        </label>
        <label>
          <input required type="checkbox" /> I accept the demo terms. I’ll only
          upload photos I have permission to share and won’t post abusive
          content.
        </label>
        {email ? (
          <>
            <label>
              Email
              <input required type="email" />
            </label>
            <label>
              Demo verification code · 246810
              <input required pattern="246810" />
            </label>
            <button className="primary">Verify & join</button>
          </>
        ) : (
          <>
            <button className="primary" type="button" onClick={() => set(true)}>
              Use email code
            </button>
            <div className="choices">
              <button className="soft">Apple</button>
              <button className="soft">Google</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
