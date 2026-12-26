import { appName } from "../mobile/shared/brand";
import { PhotoImage } from "./PhotoImage";
import { EventTray } from "./EventTray";
import { code as inviteCode, api as localApi, base, joinLink } from "./local";
import {
  cloud,
  cloudApi,
  guestSecret,
  identity,
  queueOwner,
  resumeClaim,
  resumingInvite,
  takeIntroInvite,
  remember,
  takeEvent,
  validateCloud,
} from "./cloud";
import { MiniMap } from "./MiniMap";
import { EntryHeader, CloudSignIn } from "./CloudSignIn";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  type Action,
  mapped,
  type View,
  type EventData,
  cover,
  iso,
  slots,
  uid,
} from "./domain";
import { I, Logo, Btn, Modal } from "./ui";
import { World } from "./World";
import { Settings, SignIn, Editor } from "./Forms";
import { Upload, useQueue } from "./Upload";
import { EventScreen } from "./EventScreen";
import { Library } from "./Library";
import {
  DateRangePicker,
  rangeLabel,
  matchesRange,
  allDates,
} from "./DateRange";
import { post } from "./native";
import type { Theme } from "./Forms";
import { Onboarding, FirstAlbum, introKey } from "./Onboarding";
import "./style.css";
import "./themes.css";
const params = new URLSearchParams(location.search);
const viewer = cloud && inviteCode && params.has("viewer");
const code = viewer ? "" : inviteCode;
const tokenKey = "guest-" + code;
const token = code
  ? cloud
    ? guestSecret(code)
    : (localStorage[tokenKey] ||= uid())
  : "";
const api: typeof localApi = cloud
  ? (payload) => cloudApi(payload, code)
  : localApi;
const actor = sessionStorage.account ?? "mia";
const account = cloud ? identity()?.id : actor;
const mapSizeKey = "tuckbook:mapPhotoSize:" + account;
const themeKey = "spoolbox:appearance:" + account;
import type { Reply } from "./demo";
function App() {
  const [intro, setIntro] = useState<"welcome" | "empty" | "sample" | null>(
    () =>
      cloud && !code && !viewer && !identity() && !resumingInvite()
        ? localStorage.getItem(introKey)
          ? "empty"
          : "welcome"
        : null,
  );
  const [browse, setBrowse] = useState(false);
  const [reveal, setReveal] = useState("");
  const [mapEdit, setMapEdit] = useState("");

  const [mapPhotoSize, setMapPhotoSize] = useState(() => {
    const saved = Number(localStorage.getItem(mapSizeKey));
    return saved >= 70 && saved <= 150 ? saved : 100;
  });
  const [dropped, drop] = useState<[number, number]>();
  const [saved, showSaved] = useState(false);
  const [folded, collapse] = useState(false);
  const railPosition = useRef(0);
  const [range, setRange] = useState(allDates);
  const [response, set] = useState<Reply>({ version: 0 }),
    [error, warn] = useState(""),
    [event, setEvent] = useState(""),
    [modal, show] = useState("");
  const [library, setLibrary] = useState(false);
  function open(id: string) {
    setLibrary(false);
    setEvent(id);
  }
  const [list, layout] = useState(false),
    [query, search] = useState(""),
    [tag, filter] = useState("All"),
    [sort, order] = useState(false);
  const version = useRef(0),
    lastReadDay = useRef(""),
    tail = useRef(Promise.resolve(true));
  const data = response.data,
    u = data?.user,
    g = response.guest,
    close = () => {
      setMapEdit("");
      drop(undefined);
      show("");
    };
  async function request(action?: Action) {
    try {
      const today = iso(Date.now());
      const result = await api({
        actor,
        token,
        action,
        version: lastReadDay.current === today ? version.current : undefined,
      });
      if (result.error) throw Error(result.error);
      if (
        result.version >= version.current &&
        ("data" in result || "guest" in result)
      ) {
        if (
          !cloud &&
          result.data &&
          !version.current &&
          !result.data.events.length &&
          !params.has("join") &&
          !localStorage.getItem(introKey)
        )
          setIntro("welcome");
        if (cloud && result.data && !version.current) {
          const id = takeEvent();
          open(id);
          if (takeIntroInvite(id)) setReveal(id);
          if (
            !viewer &&
            !result.data.events.length &&
            !localStorage.getItem(introKey)
          )
            setIntro("welcome");
        }
        version.current = result.version;
        lastReadDay.current = today;
        set(result);
        if (
          cloud &&
          (action?.type === "create" ||
            action?.type === "join" ||
            action?.type === "snapshot" ||
            action?.type === "joinCode" ||
            action?.type === "claimCode")
        )
          open(takeEvent());
      }
      if (action) warn("");
      return true;
    } catch (e) {
      if (action || !version.current) {
        const message = e instanceof Error ? e.message : "Connection lost";
        if (document.querySelector("dialog[open]")) alert(message);
        else warn(message);
      }
      return false;
    }
  }
  function send(a: Action) {
    if (cloud)
      try {
        remember(a);
      } catch {
        warn("This browser could not store a recovery copy.");
      }
    tail.current = tail.current.then(() => request(a));
    return tail.current;
  }
  const queue = useQueue(
    cloud ? queueOwner(token) : token || actor,
    !!u?.wifi,
    send,
    token,
  );
  useEffect(() => {
    if (cloud && !code && !account) return;
    let reading = false;
    async function refresh() {
      if (reading || document.hidden) return;
      reading = true;
      if (cloud) {
        tail.current = tail.current.then(() => request());
        await tail.current;
      } else await request();
      reading = false;
    }
    void refresh();
    const t = setInterval(refresh, cloud ? 10000 : 3500);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (error && (!cloud || version.current)) {
      const t = setTimeout(() => warn(""), 5500);
      return () => clearTimeout(t);
    }
  }, [error]);
  // Keep the account's existing dark-mode setting. The two daylight
  // styles are a per-device choice, like the map photo size.
  const [initialTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(themeKey);
    return saved === "light" || saved === "dark" ? saved : "scrapbook";
  });
  const [dayTheme, setDayTheme] = useState<Theme>(
    initialTheme === "light" ? "light" : "scrapbook",
  );
  const [pendingTheme, setPendingTheme] = useState<Theme>();
  const theme =
    pendingTheme ?? (!u ? initialTheme : u.dark ? "dark" : dayTheme);
  async function changeTheme(next: Theme) {
    if (next === theme || pendingTheme) return;
    if ((next === "dark") !== !!u?.dark) {
      setPendingTheme(next);
      const updated = await send({ type: "dark" });
      setPendingTheme(undefined);
      if (!updated) return;
    }
    if (next !== "dark") setDayTheme(next);
  }
  useEffect(() => {
    // Cache the last confirmed style for the loading screen.
    if (!u || pendingTheme) return;
    try {
      if (localStorage.getItem(themeKey) !== theme)
        localStorage.setItem(themeKey, theme);
    } catch {
      warn("Appearance changed for this session only.");
    }
  }, [!!u, pendingTheme, theme]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    post({ type: "theme", theme });
  }, [theme]);
  function login(id: string) {
    sessionStorage.account = id;
    location.replace(
      base + (location.search.includes("join=") ? location.search : ""),
    );
  }
  const toast = error && (
    <div className="toast" onClick={() => warn("")}>
      {error}
    </div>
  );
  if (intro)
    return (
      <Onboarding
        initial={intro}
        saveDemo={
          cloud
            ? undefined
            : async (details, photos) => {
                const result = await api({
                  actor,
                  action: { type: "create", details, value: "free" },
                });
                const created = result.data?.events[0];
                if (result.error || !created)
                  throw Error(
                    result.error || "Could not save this demo album.",
                  );
                set(result);
                version.current = result.version;
                for (const photo of photos) await queue.put(created.id, photo);
                open(created.id);
                setReveal(created.id);
                setIntro(null);
              }
        }
        exit={data ? () => setIntro(null) : undefined}
        create={
          data
            ? () => {
                setIntro(null);
                show("new");
              }
            : undefined
        }
        join={
          data
            ? () => {
                setIntro(null);
                show(cloud ? "Event code" : "Join event");
              }
            : undefined
        }
      />
    );
  if (cloud && !code && !data) {
    try {
      validateCloud();
    } catch (err) {
      return (
        <main className="center">
          <EntryHeader />
          <p>{(err as Error).message}</p>
        </main>
      );
    }
    if (identity() && !response.version)
      return (
        <main className="center">
          <Logo />
          <p>{error || "Opening your events…"}</p>
        </main>
      );
    return <CloudSignIn profile={!!identity() && !data} />;
  }
  if (code)
    return (
      <>
        {cloud && (
          <EntryHeader
            guest={g?.uploaded ? g.id : undefined}
            pending={queue.pending.length > 0}
          />
        )}
        <main className={cloud ? "center entryBody" : "center"}>
          {!cloud && <Logo />}
          <div className="panel">
            {g ? (
              <>
                <h1>
                  {cloud
                    ? (g.hostName || "Your host") +
                      ' invited you to "' +
                      g.title +
                      '"'
                    : g.title}
                </h1>
                <p>
                  {g.members[0].name} ·{" "}
                  {g.closed
                    ? "Uploads closed"
                    : slots(g, g.members[0]) + " spaces left"}
                </p>
                {cloud && (
                  <small>
                    People invited to this event can keep frozen copies even
                    after you remove photos here.
                  </small>
                )}
                <Upload e={g} actor={g.members[0].id} queue={queue} />
                {!!g.photos.length && (
                  <>
                    <p>
                      Photos added! Download the app to view the finished
                      scrapbook and map
                    </p>
                    <small>
                      App Store and Google Play links available at launch.
                    </small>
                    <div className="grid">
                      {g.photos.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            if (confirm("Delete your photo?"))
                              send({
                                type: "deletePhoto",
                                event: g.id,
                                id: p.id,
                              });
                          }}
                        >
                          <PhotoImage src={p.thumb} />
                          <small>Delete</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {cloud ? (
                  <>
                    {!!g.uploaded && g.claimCode && (
                      <div className="planSummary">
                        <p>
                          Uploaded! Want to manage or delete these from another
                          device later? Save this code
                        </p>
                        <strong className="claimCode">{g.claimCode}</strong>
                        <button
                          className="soft"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(g.claimCode!);
                              warn("Code copied");
                            } catch {
                              prompt(
                                "Copy your private claim code",
                                g.claimCode,
                              );
                            }
                          }}
                        >
                          Copy code
                        </button>
                        <small>
                          Keep it private. It works once in Settings.
                        </small>
                      </div>
                    )}
                    {g.ownPhotos?.map((p, i) => (
                      <div className="row" key={p.id}>
                        <span>
                          Photo {i + 1} ·{" "}
                          {new Date(p.createdAt).toLocaleTimeString()}
                        </span>
                        <button
                          className="danger"
                          aria-label={"Delete photo " + (i + 1)}
                          onClick={() => {
                            if (
                              confirm(
                                "Remove your photo from the live event? Existing frozen copies will keep this photo.",
                              )
                            )
                              void send({
                                type: "deletePhoto",
                                event: g.id,
                                id: p.id,
                              });
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                    {!!g.uploaded && (
                      <>
                        <p>
                          {g.uploaded || 0}{" "}
                          {g.uploaded === 1 ? "photo" : "photos"} added by you
                        </p>
                        <button
                          className="soft"
                          disabled={queue.pending.length > 0}
                          onClick={() => resumeClaim(g.id)}
                        >
                          Verify your email to claim your photos
                        </button>
                      </>
                    )}
                    {queue.pending.length > 0 && (
                      <small>
                        Finish or remove pending uploads to claim your photos.
                      </small>
                    )}
                  </>
                ) : (
                  <button
                    className="soft"
                    disabled={queue.pending.length > 0}
                    onClick={async () => {
                      const name = prompt(
                        "Create a demo profile to claim your uploads. Enter your display name.",
                      );
                      if (
                        !name?.trim() ||
                        !confirm(
                          "Accept demo terms? Share only photos you have permission to use.",
                        )
                      )
                        return;
                      const id = uid();
                      const res = await api({
                        action: { type: "signup", id, text: name },
                      });
                      if (
                        !res.error &&
                        (await send({ type: "claim", event: g.id, id }))
                      )
                        login(id);
                    }}
                  >
                    Register & claim photos
                  </button>
                )}
              </>
            ) : cloud ? (
              <p role="status">
                {error ||
                  (response.version
                    ? "This invitation is no longer active. Ask the host for a new link."
                    : "Opening the photo collection...")}
              </p>
            ) : (
              <form
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget);
                  await send({
                    type: "guest",
                    id: code,
                    text: String(f.get("name")),
                    value: String(f.get("pin")),
                  });
                }}
              >
                <h2>Join the photo collection</h2>
                <label>
                  Display name
                  <input name="name" required />
                </label>
                <label>
                  Passcode
                  <input
                    required
                    name="pin"
                    inputMode="numeric"
                    pattern="[0-9]{4}"
                  />
                </label>
                <button className="primary">Continue as guest</button>
                <a href={joinLink}>Open in app to join or view</a>
              </form>
            )}
          </div>
          {g && toast}
        </main>
      </>
    );
  if (!data || !u)
    return (
      <main className="center">
        <Logo />
        {response.version ? (
          <SignIn
            accounts={response.accounts || []}
            login={login}
            send={send}
          />
        ) : (
          <p>Opening your events…</p>
        )}
        {toast}
      </main>
    );
  const firstAlbum =
    !browse && !data.events.length && !viewer && !params.has("join");
  const current = data.events.find((e) => e.id === event);
  const live = data.events.filter((e) => !e.snapshotAt);
  const snapshots = data.events.filter((e) => e.snapshotAt);
  const homeActions = cloud ? (
    <div className="homeActions">
      <button className="joinTicket" onClick={() => show("Event code")}>
        <I n="ticket" s={17} />
        <span>Join with event code</span>
      </button>
      <button
        className="snapshotTag"
        title="Stays safe if photos are removed"
        aria-pressed={saved}
        onClick={() => {
          showSaved(!saved);
          search("");
          filter("All");
          setRange(allDates);
        }}
      >
        <I n={saved ? "map" : "camera"} s={17} />
        <span>{saved ? "Your events" : "Frozen copy"}</span>
        <b>{saved ? live.length : snapshots.length}</b>
      </button>
    </div>
  ) : null;
  const events = (saved ? snapshots : live)
    .filter(
      (e) =>
        matchesRange(e, range) &&
        (tag === "All" || tag === e.tag) &&
        [e.title, e.country, e.city, e.venue, e.address || "", e.postcode || ""]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date) * (sort ? -1 : 1));
  const join =
    viewer && location.search.includes("viewer")
      ? inviteCode
      : new URLSearchParams(location.search).get("join");
  const toggle = (
    <div className="switch">
      {["Map", "List"].map((v, i) => (
        <button
          key={v}
          onClick={() => {
            layout(!!i);
            open("");
          }}
          aria-pressed={!!i === list}
          className={!!i === list ? "on" : ""}
        >
          <I n={i ? "list" : "map"} s={17} />
          {v}
        </button>
      ))}
    </div>
  );
  const searchField = (
    <label className="search">
      <I n="search" />
      <input
        placeholder="Search events or places"
        type="search"
        value={query}
        onChange={(ev) => search(ev.target.value)}
      />
    </label>
  );
  const cardContent = (
    <>
      {saved && !snapshots.length ? (
        <div className="empty">
          <h2>Frozen copy</h2>
          <p>
            Save a frozen copy in an event. It stays safe if photos are removed.
          </p>
        </div>
      ) : (
        !events.length && (
          <div className="empty">
            <h2>
              {(saved ? snapshots : live).length
                ? "No matching events"
                : "Start your map"}
            </h2>
            {(saved ? snapshots : live).length ? (
              <button
                className="soft"
                onClick={() => {
                  search("");
                  filter("All");
                  setRange(allDates);
                }}
              >
                Clear filters
              </button>
            ) : (
              <>
                {(cloud || u.past < 2) && (
                  <button className="soft" onClick={() => show("past")}>
                    {cloud ? "Add past memory" : "Add up to 2 past memories"}
                  </button>
                )}
                <button className="primary" onClick={() => show("new")}>
                  Create event
                </button>
              </>
            )}
          </div>
        )
      )}
      {events.map((e) => {
        const canPlace =
          !mapped(e) &&
          !e.snapshotAt &&
          e.members.some((m) => m.id === u.id && m.role === "host");
        const content = (
          <>
            {cover(e) ? (
              <PhotoImage src={cover(e)?.thumb} />
            ) : (
              <div className="placeholder">
                <I n="photo" />
              </div>
            )}
            <div>
              <strong>
                {canPlace ? (
                  <button className="openPinless" onClick={() => open(e.id)}>
                    {e.title}
                  </button>
                ) : (
                  e.title
                )}
              </strong>
              {e.snapshotAt && <small>Private &middot; Frozen copy</small>}
              {canPlace ? (
                <button
                  className="link addMarker"
                  onClick={() => {
                    setMapEdit(e.id);
                    show("edit");
                  }}
                >
                  <I n="pin" s={13} />
                  Add to map
                </button>
              ) : (
                <small>
                  {mapped(e) && <I n="pin" s={list ? 14 : 12} />}
                  {[e.city, e.country].filter(Boolean).join(", ") ||
                    "No map marker"}
                </small>
              )}
              <small>
                {rangeLabel({ from: e.date, to: e.end || e.date })}
                {list && (
                  <>
                    <em /> <I n="photo" s={14} />
                    {e.total}
                  </>
                )}
              </small>
            </div>
            {list && cloud && mapped(e) && <MiniMap point={e} />}
            {list && <I n="right" s={16} />}
          </>
        );
        return canPlace ? (
          <article className="card pinless" key={e.id}>
            {content}
          </article>
        ) : (
          <button className="card" key={e.id} onClick={() => open(e.id)}>
            {content}
          </button>
        );
      })}
    </>
  );
  const create = (
    <button
      className="primary create"
      title="New event"
      aria-label="New event"
      onClick={() => show("new")}
    >
      <I n="plus" />
    </button>
  );
  return (
    <>
      <header>
        <button onClick={() => open("")}>
          <Logo />
        </button>
        {!current && !library && !firstAlbum && (
          <div className="homeTools">
            {toggle}
            <button
              className={
                "dateButton" + (range.from || range.to ? " active" : "")
              }
              aria-label={"Date range, " + rangeLabel(range)}
              aria-haspopup="dialog"
              onClick={() => show("Date range")}
            >
              <I n="calendar" s={17} />
              <span>{rangeLabel(range)}</span>
              <I n="down" s={14} />
            </button>
          </div>
        )}
        <div className="actions">
          {!current && (
            <button
              className="icon libraryButton"
              aria-label="Scrapbooks"
              title="Scrapbooks and posts"
              aria-pressed={library}
              onClick={() => setLibrary(!library)}
            >
              <I n="book" s={22} />
            </button>
          )}
          {!current && create}
          <button
            className="icon notify"
            title="Notifications"
            aria-label="Notifications"
            onClick={() => show("Notifications")}
          >
            <I n="bell" s={22} />
            {!!u.notifications.length && <i />}
          </button>
          <button
            className="avatar"
            aria-label="Settings"
            title={cloud ? "Settings" : "Settings · Local demo"}
            onClick={() => show("Settings")}
          >
            {u.avatar ? <PhotoImage src={u.avatar} /> : u.name[0]}
          </button>
        </div>
      </header>
      {library ? (
        <Library data={data} send={send} back={() => open("")} />
      ) : current ? (
        <EventScreen
          key={current.id}
          inviteOnOpen={reveal === current.id}
          e={current}
          data={data}
          send={send}
          back={() => {
            setReveal("");
            open("");
          }}
          edit={() => show("edit")}
          queue={queue}
        />
      ) : firstAlbum ? (
        <main className="intro">
          <FirstAlbum
            start={() => show("new")}
            look={() => setIntro("sample")}
            join={() => show(cloud ? "Event code" : "Join event")}
          />
          <button className="link" onClick={() => setBrowse(true)}>
            Explore map
          </button>
        </main>
      ) : (
        <div className={list ? "home list" : "home"}>
          {list ? (
            <aside>
              <div className="asideTitle">
                <h1>
                  {saved ? "Frozen copy" : "Your events"}{" "}
                  <small>{events.length}</small>
                </h1>
                <Btn
                  label="Filter events"
                  n="filter"
                  go={() => show("Filter events")}
                />
              </div>
              {searchField}
              {homeActions}
              <div className="cards">{cardContent} </div>
              <footer>
                <span>{cloud ? appName : "Local demo"}</span>
                {!cloud && (
                  <button onClick={() => show("Join event")}>
                    Join with link
                  </button>
                )}
              </footer>
            </aside>
          ) : (
            <>
              <World
                key={range.from + "/" + range.to}
                events={events.filter(mapped)}
                open={open}
                plain={u.plainPins}
                photoScale={mapPhotoSize / 100}
                createAt={
                  cloud
                    ? (lat, lng) => {
                        drop([lat, lng]);
                        show("Start an event in this area?");
                      }
                    : undefined
                }
              />
              <EventTray
                count={events.length}
                extras={homeActions}
                saved={saved}
                collapsed={folded}
                collapse={collapse}
                filter={() => show("Filter events")}
                join={() => show("Join event")}
                search={searchField}
                position={railPosition}
              >
                {cardContent}
              </EventTray>
            </>
          )}
        </div>
      )}
      {modal === "Date range" && (
        <DateRangePicker
          initial={range}
          today={data.today}
          close={close}
          apply={(next) => {
            setRange(next);
            close();
          }}
        />
      )}
      {["new", "edit", "past"].includes(modal) && (
        <Editor
          addArea={!!mapEdit}
          d={
            modal === "edit"
              ? data.events.find((e) => e.id === mapEdit) || current
              : undefined
          }
          initialPoint={dropped}
          data={data}
          send={async (a) => {
            const ok = await send(a);
            if (ok && a.type === "create") {
              showSaved(false);
              filter("All");
              search("");
              setRange(allDates);
              if (!cloud) {
                const res = await api({ actor });
                if (res.data) open(res.data.events[0].id);
              }
            }
            return ok;
          }}
          close={close}
          past={modal === "past"}
        />
      )}
      {modal === "Settings" && (
        <Settings
          replay={() => {
            close();
            setIntro("welcome");
          }}
          theme={theme}
          changeTheme={changeTheme}
          themePending={!!pendingTheme}
          data={data}
          mapPhotoSize={mapPhotoSize}
          changeMapPhotoSize={(value) => {
            setMapPhotoSize(value);
            try {
              localStorage.setItem(mapSizeKey, String(value));
            } catch {
              warn("Photo size changed for this session only.");
            }
          }}
          send={send}
          login={login}
          close={close}
          past={() => show("past")}
        />
      )}
      {modal === "Notifications" && (
        <Modal title={modal} close={close}>
          {u.notifications.map((n) => (
            <p key={n}>{n}</p>
          ))}
          {!u.notifications.length ? (
            "You’re all caught up."
          ) : (
            <button className="soft" onClick={() => send({ type: "read" })}>
              Mark all read
            </button>
          )}
        </Modal>
      )}
      {modal === "Filter events" && (
        <Modal title={modal} close={close}>
          {!list && searchField}
          <label>
            Category
            <select value={tag} onChange={(ev) => filter(ev.target.value)}>
              {[
                "All",
                "General",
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
          <label>
            Order
            <select value={+sort} onChange={(ev) => order(!!+ev.target.value)}>
              <option value="0">Newest first</option>
              <option value="1">Oldest first</option>
            </select>
          </label>
          {!list && !cloud && (
            <button className="link" onClick={() => show("Join event")}>
              Join with link
            </button>
          )}
          <button
            className="primary"
            onClick={() => {
              collapse(false);
              close();
            }}
          >
            Show events
          </button>
        </Modal>
      )}
      {modal === "Start an event in this area?" && dropped && (
        <Modal title={modal} close={close}>
          <p>You can move this marker or skip it entirely.</p>
          <MiniMap point={{ lat: dropped[0], lng: dropped[1] }} />
          <button className="primary" onClick={() => show("new")}>
            Start event
          </button>
          <button
            className="link"
            onClick={() => {
              drop(undefined);
              show("new");
            }}
          >
            Skip map marker
          </button>
          <button className="soft" onClick={close}>
            Cancel
          </button>
        </Modal>
      )}
      {modal === "Event code" && (
        <Modal title="Join with event code" close={close}>
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const input = ev.currentTarget.elements.namedItem(
                "eventCode",
              ) as HTMLInputElement;
              const value = input.value.replace(/[\s-]/g, "");
              if (!/^[0-9]{8}$/.test(value)) {
                input.setCustomValidity(
                  "Enter the eight digits from your host.",
                );
                input.reportValidity();
                return;
              }
              if (await send({ type: "joinCode", value })) {
                showSaved(false);
                close();
              }
            }}
          >
            <label>
              Event code
              <input
                name="eventCode"
                required
                autoFocus
                inputMode="numeric"
                autoComplete="off"
                placeholder="4829 1037"
                maxLength={24}
                onChange={(ev) => ev.target.setCustomValidity("")}
              />
            </label>
            <small>
              People who sign in with this code can add and view photos.
            </small>
            <button className="primary">Join event</button>
          </form>
        </Modal>
      )}
      {(modal === "Join event" || join) && (
        <Modal
          title="Join event"
          close={() => {
            history.replaceState({}, "", base);
            show("none");
          }}
        >
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const f = new FormData(ev.currentTarget);
              if (
                await send({
                  type: "join",
                  id: String(f.get("link"))
                    .trim()
                    .split("?")[0]
                    .split("/")
                    .pop(),
                  value: String(f.get("pin")),
                })
              ) {
                history.replaceState({}, "", base);
                show("done");
              }
            }}
          >
            <label>
              Invite link
              <input name="link" defaultValue={join || ""} required />
            </label>
            <label>
              Passcode
              <input name="pin" required pattern="[0-9]{4}" />
            </label>
            <button className="primary">Join</button>
          </form>
        </Modal>
      )}
      {toast}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
