import { Spotlight, type Stage } from "./Spotlight";
import { EventTabs } from "./EventTabs";
import { useRef, useState } from "react";
import { CloudSignIn } from "./CloudSignIn";
import { identity, joinIntro, saveIntro } from "./cloud";
import { locations } from "./Atlas";
import { sample, iso, uid, type Photo, type Details } from "./domain";
import { I, Logo, processPhoto, decode } from "./ui";
import { format } from "./design";
import { UploadPrivacy } from "./Upload";
import { eventPlans } from "./lib/entitlements";
import "./onboarding.css";

export const introKey = "spoolbox:intro:v1";
const samples = [0, 6, 7, 8, 9, 10].map(sample);
const trip = "Amalfi days";
const tips: Record<Stage, string> = {
  start: "Tap + at the top of your map to create an event.",
  1: "Give your trip a name and a date. A rough area is optional and helps place it on your map.",
  event:
    "Find your albums in Your events below the map. Tap your event to open it.",
  2: "Use Add photos to try your own pictures, or preview the sample photos below.",
  3: "Tap My scrapbook to make a private book from the shared photos. Only you can see your edits.",
  4: "Use Invite at the top of the event to share it. Your link and code unlock when you save.",
  5: "Enter your email to save this event and unlock your invite link.",
};
const sampleDetails: Details = {
  title: trip,
  date: "2026-09-12",
  end: "",
  city: "Positano",
  country: "Italy",
  lat: 40.63,
  lng: 14.49,
  venue: "",
  tag: "General",
  mode: "person",
};

function BookPreview({
  title = trip,
  photos = samples,
  date = "2026-09-12",
}: {
  title?: string;
  photos?: string[];
  date?: string;
}) {
  const [page, turn] = useState(0);
  const count = Math.ceil(photos.length / 2);
  const at = (i: number) => photos[(page * 2 + i) % photos.length];
  function flip(delta: number) {
    turn((n) => (n + delta + count) % count);
  }
  return (
    <div className="sampleBook">
      <button
        aria-disabled={count === 1}
        className="sampleSpread"
        type="button"
        onClick={() => flip(1)}
        aria-label={count === 1 ? "Scrapbook page" : "Turn scrapbook page"}
      >
        <span key={page} className="sampleLeaf">
          <img src={at(0)} alt="" />
          {page * 2 + 1 < photos.length && <img src={at(1)} alt="" />}
        </span>
        <strong>{title}</strong>
        <small>{format(date)}</small>
      </button>
      {count > 1 && (
        <div className="bar">
          <button
            className="icon"
            aria-label="Previous scrapbook page"
            onClick={() => flip(-1)}
          >
            <I n="left" />
          </button>
          <small aria-live="polite">
            Page {page + 1} of {count}
          </small>
          <button
            className="icon"
            aria-label="Next scrapbook page"
            onClick={() => flip(1)}
          >
            <I n="right" />
          </button>
        </div>
      )}
    </div>
  );
}

export function FirstAlbum({
  start,
  look,
  join,
}: {
  start: () => void;
  look: () => void;
  join: () => void;
}) {
  return (
    <div className="panel firstAlbum">
      <I n="book" s={38} />
      <h1>Start your first album</h1>
      <p>Bring your group’s photos together and make your own private book.</p>
      <button className="primary" onClick={start}>
        <I n="plus" />
        Start your first album
      </button>
      <button className="soft" onClick={look}>
        Look at a sample trip
      </button>
      <button className="link" onClick={join}>
        Have a code?
      </button>
    </div>
  );
}

export function Onboarding({
  initial,
  saveDemo,
  exit,
  create,
  join,
}: {
  initial: "welcome" | "empty" | "sample";
  saveDemo?: (details: Details, photos: Photo[]) => Promise<void>;
  exit?: () => void;
  create?: () => void;
  join?: () => void;
}) {
  const [screen, view] = useState<
    "welcome" | "empty" | "sample" | "login" | "auth" | "join"
  >(initial);
  const [step, advance] = useState<Stage | 0>(0);
  const [name, setName] = useState("");
  const [date, setDate] = useState(iso(Date.now()));
  const [area, setArea] = useState("");
  const [files, setFiles] = useState<Photo[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [notice, notify] = useState("");
  const [showSample, setShowSample] = useState(false);
  const [code, setCode] = useState("");
  const [introId] = useState(uid);
  const picker = useRef<HTMLInputElement>(null);
  const signed = !!saveDemo || !!identity();
  const images = files.length ? files.map((p) => p.url) : samples;
  const title = name.trim() || trip;
  const match = locations.find(
    ([city]) => city.toLowerCase() === area.trim().toLowerCase(),
  );
  const samplePlace =
    area.trim().toLowerCase() === sampleDetails.city.toLowerCase()
      ? sampleDetails
      : undefined;
  const details: Details = {
    title,
    date,
    end: "",
    city: match?.[0] || area.trim(),
    country: match?.[1] || samplePlace?.country || "",
    lat: match?.[2] ?? samplePlace?.lat ?? null,
    lng: match?.[3] ?? samplePlace?.lng ?? null,
    venue: "",
    tag: "General",
    mode: "person",
  };
  function dismiss() {
    localStorage.setItem(introKey, "skipped");
    fail("");
    advance(0);
    if (exit) exit();
    else view("empty");
  }
  function explore() {
    localStorage.setItem(introKey, "completed");
    advance(0);
    setShowSample(true);
    notify(
      "This draft isn’t saved. Your photos stay only in this browser tab until you leave or reload.",
    );
    view("sample");
  }
  async function addPhotos(selected: FileList | null) {
    if (!selected?.length || busy) return;
    const incoming = Array.from(selected);
    const limit = saveDemo ? 24 : eventPlans.free.photos;
    if (files.length + incoming.length > limit) {
      fail(
        `A Free album holds up to ${limit} photos. Choose fewer photos to continue.`,
      );
      return;
    }
    wait(true);
    fail("");
    try {
      for (const file of incoming) {
        const url = URL.createObjectURL(file);
        try {
          const img = await decode(url);
          const photo = await processPhoto(
            url,
            Math.max(0.75, Math.min(4 / 3, img.width / img.height)),
          );
          setFiles((prev) => [...prev, photo]);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    } catch {
      fail("Could not read this photo. Try a JPEG, PNG or WebP.");
    } finally {
      wait(false);
      if (picker.current) picker.current.value = "";
    }
  }
  async function finish() {
    if (code) await joinIntro(code);
    else {
      if (saveDemo) {
        await saveDemo({ ...details, tag: "Trip" }, files);
        localStorage.setItem(introKey, "completed");
        return;
      }
      await saveIntro(
        { type: "create", value: "free", details, introId },
        files,
      );
    }
    localStorage.setItem(introKey, "completed");
    location.reload();
  }
  async function save() {
    if (!signed) {
      view("auth");
      return;
    }
    wait(true);
    fail("");
    try {
      await finish();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Please try again.");
      wait(false);
    }
  }
  function joinByCode() {
    if (join) join();
    else {
      setCode("");
      view("join");
    }
  }
  if (screen === "login") return <CloudSignIn back={() => view(initial)} />;
  if (screen === "auth")
    return (
      <CloudSignIn
        finish={finish}
        back={() => view(code ? "join" : "welcome")}
      />
    );
  if (screen === "welcome" || step !== 0)
    return (
      <Spotlight
        stage={step}
        advance={advance}
        details={step === "event" || step === 5 ? details : sampleDetails}
        image={files[0]?.thumb || samples[0]}
        tip={
          step === 5 && signed
            ? saveDemo
              ? "This is the offline demo. Save to this demo profile only."
              : "Save this album to unlock your invite link."
            : step
              ? tips[step]
              : ""
        }
        skip={step === 5 ? explore : dismiss}
      >
        {(prompt) => (
          <>
            {step === 0 && (
              <div className="welcomeWidget">
                <div className="row">
                  {!signed ? (
                    <button className="link" onClick={() => view("login")}>
                      Sign in
                    </button>
                  ) : (
                    <span />
                  )}
                  <button className="link" onClick={dismiss}>
                    Skip tutorial
                  </button>
                </div>
                <div className="welcome">
                  <div className="welcomeText">
                    <h1 id="welcomeTitle">
                      One trip. <br />
                      Everyone’s photos.
                    </h1>
                    <p>
                      Collect photos in an invite-only album and turn your
                      favourites into a private scrapbook.
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        setCode("");
                        advance("start");
                      }}
                    >
                      Start a free album <I n="right" s={16} />
                    </button>
                    <button className="link" onClick={joinByCode}>
                      Have a code?
                    </button>
                  </div>
                  <BookPreview />
                </div>
                <aside className="founderNote">
                  <b aria-hidden="true">B</b>
                  <p>
                    Hi, I’m Ben. I built Spoolbox in the UK to give our holiday
                    photos a home. There are no ads or public profiles. Only you
                    can see your scrapbooks.
                  </p>
                </aside>
              </div>
            )}
            {step === 1 && (
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (name.trim()) advance("event");
                }}
              >
                <label>
                  Event name
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={65}
                    placeholder="A weekend away"
                  />
                </label>
                <label>
                  Start date
                  <input
                    required
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label>
                  Rough area (optional)
                  <input
                    list="introCities"
                    placeholder="Town, city, or rough area (optional)"
                    value={area}
                    maxLength={90}
                    onChange={(e) => setArea(e.target.value)}
                  />
                </label>
                <datalist id="introCities">
                  {locations
                    .filter(([c]) =>
                      c.toLowerCase().includes(area.toLowerCase()),
                    )
                    .slice(0, 30)
                    .map(([c, r], i) => (
                      <option key={i} value={c}>
                        {r}
                      </option>
                    ))}
                </datalist>
                <button className="primary" disabled={!name.trim()}>
                  Next
                </button>
                <button
                  className="link"
                  type="button"
                  onClick={() => {
                    setName(trip);
                    setArea(sampleDetails.city);
                    setDate(sampleDetails.date);
                    advance("event");
                  }}
                >
                  Try a demo trip
                </button>
              </form>
            )}
            {(step === 2 || step === 3 || step === 4) && (
              <main className="event tourEvent tourFocus spotTarget" key={step}>
                <div className="row">
                  <button className="link" inert>
                    <I n="left" />
                    Your events
                  </button>
                  <div className="bar">
                    <button
                      className={"soft" + (step === 4 ? " tourRing" : "")}
                      onClick={() => advance(5)}
                      inert={step !== 4}
                    >
                      <I n="people" /> Invite
                    </button>
                    <button className="icon" inert aria-label="Manage event">
                      <I n="more" />
                    </button>
                  </div>
                </div>
                <div className="eventDetails">
                  <div className="eventInfo">
                    <h1>{title}</h1>
                    <p>
                      {area.trim() && area.trim() + " · "}
                      {format(date)}
                    </p>
                  </div>
                </div>
                <div className="row wrap">
                  <div className="bar">
                    <I n="people" />
                    <small>
                      1 person · {files.length}{" "}
                      {files.length === 1 ? "photo" : "photos"}
                    </small>
                  </div>
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    multiple
                    ref={picker}
                    onChange={(ev) => void addPhotos(ev.target.files)}
                  />
                  <button
                    className={"primary" + (step === 2 ? " tourRing" : "")}
                    disabled={busy}
                    inert={step !== 2}
                    onClick={() => picker.current?.click()}
                  >
                    <I n="plus" />
                    {busy ? "Preparing photos..." : "Add photos"}
                  </button>
                  {step !== 4 && <UploadPrivacy />}
                </div>
                <nav className="tabs" inert={step !== 3}>
                  <EventTabs
                    tab={step === 4 ? "My scrapbook" : "Explore"}
                    page={() => advance(4)}
                  />
                </nav>
                {step === 2 && prompt}
                {step === 2 && error && <p role="alert">{error}</p>}
                {step !== 4 ? (
                  <div
                    className="introStack"
                    onDragOver={(ev) => ev.preventDefault()}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      if (step === 2) void addPhotos(ev.dataTransfer.files);
                    }}
                  >
                    <small>
                      {files.length
                        ? "Your photos in this draft"
                        : "Sample photos only. These won’t be uploaded."}
                    </small>
                    <div className="introGrid">
                      {images.map((src, i) =>
                        files.length ? (
                          <button
                            key={files[i].id}
                            aria-label={"Remove photo " + (i + 1)}
                            disabled={busy}
                            onClick={() =>
                              setFiles(files.filter((_, n) => n !== i))
                            }
                          >
                            <img src={files[i].thumb} alt="" />
                            <I n="x" s={18} />
                          </button>
                        ) : (
                          <img key={src} src={src} alt="Sample trip" />
                        ),
                      )}
                    </div>

                    {step === 2 && (
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => {
                          fail("");
                          advance(3);
                        }}
                      >
                        {files.length
                          ? "Preview with my photos"
                          : "Preview with sample photos"}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <BookPreview title={title} date={date} photos={images} />
                    {prompt}
                    <div className="inviteActions">
                      <button
                        className="previewInvite"
                        onClick={() => advance(5)}
                      >
                        <span aria-hidden="true">•••• ••••</span>
                        <b>Preview — unlocks when you save</b>
                      </button>
                      <button className="primary" onClick={() => advance(5)}>
                        Next
                      </button>
                    </div>
                  </>
                )}
              </main>
            )}
            {step === 5 && (
              <>
                <button className="primary" disabled={busy} onClick={save}>
                  {saveDemo
                    ? "Save demo album"
                    : signed
                      ? "Save & share this event"
                      : "Enter your email to save & share this event"}
                </button>
                <button className="link" disabled={busy} onClick={explore}>
                  Keep exploring without saving
                </button>
              </>
            )}
            {step === 5 && error && <p role="alert">{error}</p>}
          </>
        )}
      </Spotlight>
    );
  return (
    <>
      <header className="introHeader">
        <Logo />
        <div className="bar">
          {!signed && (
            <button className="link" onClick={() => view("login")}>
              Sign in
            </button>
          )}
          {exit && (
            <button className="soft" onClick={exit}>
              Your events
            </button>
          )}
        </div>
      </header>
      <main className="intro">
        {screen === "empty" ? (
          <FirstAlbum
            start={() => {
              setCode("");
              advance("start");
            }}
            look={() => view("sample")}
            join={joinByCode}
          />
        ) : screen === "join" ? (
          <form
            className="panel"
            onSubmit={(ev) => {
              ev.preventDefault();
              setCode(code.replace(/[ -]/g, ""));
              view("auth");
            }}
          >
            <h1>Join with event code</h1>
            <label>
              Event code
              <input
                required
                inputMode="numeric"
                value={code}
                pattern="[0-9]{4}( |\-)?[0-9]{4}"
                maxLength={9}
                placeholder="4829 1037"
                onChange={(ev) => setCode(ev.target.value)}
              />
            </label>
            <small>
              Your host’s code gives you either view-only access or permission
              to add photos.
            </small>
            <button className="primary">Sign in to join</button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setCode("");
                view(initial);
              }}
            >
              Back
            </button>
          </form>
        ) : screen === "sample" ? (
          <div className="panel introSample">
            {notice && <p role="status">{notice}</p>}
            <h1>{notice && !showSample ? title : "A sample trip"}</h1>
            <BookPreview
              key={showSample ? "sample" : "draft"}
              title={notice && !showSample ? title : trip}
              photos={notice && !showSample ? images : samples}
              date={notice && !showSample ? date : undefined}
            />
            {notice && files.length > 0 && (
              <button
                className="soft"
                onClick={() => setShowSample(!showSample)}
              >
                {showSample ? "View my draft" : "Look at a sample trip"}
              </button>
            )}
            <button
              className="primary"
              onClick={() => {
                if (notice) advance(5);
                else if (create) create();
                else advance("start");
              }}
            >
              {notice ? "Back to saving" : "Start a free album"}
            </button>
            <button
              className="link"
              onClick={() => (exit ? exit() : view("empty"))}
            >
              Back
            </button>
          </div>
        ) : null}
      </main>
    </>
  );
}
