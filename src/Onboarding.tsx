import { useBack } from "./navigation";
import { Spotlight, stages, type Stage } from "./Spotlight";
import { EventTabs } from "./EventTabs";
import { useRef, useState } from "react";
import { CloudSignIn } from "./CloudSignIn";
import { identity, joinIntro, saveIntro } from "./cloud";
import { locations } from "./Atlas";
import { sample, uid, type Photo, type Details } from "./domain";
import { I, Logo, processPhoto, decode } from "./ui";
import { format } from "./design";
import { UploadPrivacy } from "./Upload";
import { eventPlans } from "./lib/entitlements";
import "./onboarding.css";

export const introKey = "snapestry:intro:v1";
const samples = [3, 18, 17, 12, 2, 21].map(sample);
const trip = "Weekend trip";
const tips: Record<Stage, string> = {
  start:
    "We?ve added a sample trip so you can practise. Tap + to try creating an event.",
  1: "We filled in a weekend in Paris. Try changing the details or tap Next to use the example.",
  event:
    "Find your albums in Your events below the map. Tap your event to open it.",
  2: "Tap Preview with sample photos. You don?t need to upload anything.",
  3: "Tap My scrapbook to make a private book from the shared photos. Only you can see your edits.",
  4: "Invite shares a private link or code in a real event. This code is an example. Tap Next.",
  5: "The tour is complete! Sign in to start your own album. The example stays in the tutorial.",
};
const sampleDetails: Details = {
  title: trip,
  date: "2026-09-12",
  end: "",
  city: "Paris",
  country: "France",
  lat: 48.86,
  lng: 2.35,
  venue: "",
  tag: "General",
  mode: "person",
};

function BookPreview({
  title = trip,
  photos = samples,
  date = sampleDetails.date,
  area = sampleDetails.city,
}: {
  title?: string;
  photos?: string[];
  date?: string;
  area?: string;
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
        <small>
          {area && area + " · "}
          {format(date)}
        </small>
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
  initial: "welcome" | "login" | "sample";
  saveDemo?: (details: Details, photos: Photo[]) => Promise<void>;
  exit?: () => void;
  create?: () => void;
  join?: () => void;
}) {
  const [screen, view] = useState<
    "welcome" | "sample" | "login" | "auth" | "join"
  >(initial);
  const [step, advance] = useState<Stage | 0>(0);
  const [name, setName] = useState(sampleDetails.title);
  const [date, setDate] = useState(sampleDetails.date);
  const [area, setArea] = useState(sampleDetails.city);
  const [files, setFiles] = useState<Photo[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [code, setCode] = useState("");
  const [introId, setIntroId] = useState(uid);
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
  const exampleOnly =
    !files.length &&
    title === sampleDetails.title &&
    date === sampleDetails.date &&
    details.city === sampleDetails.city;
  function dismiss() {
    localStorage.setItem(introKey, step === 5 ? "completed" : "skipped");
    fail("");
    if (exit) exit();
    else view("login");
  }
  function repeat() {
    setName(sampleDetails.title);
    setArea(sampleDetails.city);
    setDate(sampleDetails.date);
    setFiles([]);
    setIntroId(uid());
    fail("");
    setCode("");
    advance(0);
    view("welcome");
  }
  function backFromAuth() {
    view(screen === "auth" && code ? "join" : "welcome");
  }
  useBack("tutorial", step === 0 ? 0 : stages.indexOf(step) + 1, () => {
    if (step && !busy) {
      fail("");
      advance(stages[stages.indexOf(step) - 1] ?? 0);
    }
  });
  useBack("auth", screen === "join" || (screen === "auth" && !!code), repeat);
  useBack("auth", screen === "login" || screen === "auth", backFromAuth);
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
  if (screen === "login")
    return (
      <CloudSignIn back={step ? backFromAuth : undefined} repeat={repeat} />
    );
  if (screen === "auth")
    return <CloudSignIn finish={finish} back={backFromAuth} />;
  if (screen === "welcome" || step !== 0)
    return (
      <Spotlight
        stage={step}
        advance={advance}
        details={step === "event" || step === 5 ? details : sampleDetails}
        image={files[0]?.thumb || samples[0]}
        tip={
          step === 5 && exampleOnly && signed
            ? "The tour is complete. This example stays in the tutorial. You can now create your own event."
            : step === 5 && !exampleOnly
              ? saveDemo
                ? "Save your changes to this offline demo profile. Sample photos stay in the tutorial."
                : "Only photos you added will be saved."
              : step === 2 && files.length
                ? "Tap Preview with my photos to try your draft."
                : step
                  ? tips[step]
                  : ""
        }
        skip={dismiss}
      >
        {() => (
          <>
            {step === 0 && (
              <div className="welcomeWidget">
                <div className="row">
                  {!signed ? (
                    <button className="link" onClick={dismiss}>
                      Sign in with email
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
                      An event is a shared photo album. Turn its photos into
                      your private scrapbook. Nothing is saved automatically.
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        setCode("");
                        advance("start");
                      }}
                    >
                      See how Snapestry works <I n="right" s={16} />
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
                    Hi, I’m Ben. I built Snapestry in the UK to give our holiday
                    photos a home. There are no ads or public profiles. Only you
                    can see your scrapbooks.
                  </p>
                </aside>
              </div>
            )}
            {step === 1 && (
              <form
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={(ev) => {
                  ev.preventDefault();
                  void addPhotos(ev.dataTransfer.files);
                }}
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!busy && name.trim()) advance("event");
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
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  multiple
                  ref={picker}
                  onChange={(ev) => void addPhotos(ev.target.files)}
                />

                <button
                  type="button"
                  className="soft"
                  disabled={busy}
                  onClick={() => picker.current?.click()}
                >
                  {busy ? "Preparing photos..." : "Add photos (optional)"}
                </button>
                {files.length > 0 && (
                  <div className="introGrid">
                    {files.map((file, i) => (
                      <button
                        type="button"
                        key={file.id}
                        aria-label={"Remove photo " + (i + 1)}
                        disabled={busy}
                        onClick={() =>
                          setFiles(files.filter((_, n) => n !== i))
                        }
                      >
                        <img src={file.thumb} alt="" />
                        <I n="x" s={18} />
                      </button>
                    ))}
                  </div>
                )}
                {error && <p role="alert">{error}</p>}
                <button className="primary" disabled={busy || !name.trim()}>
                  Next
                </button>
              </form>
            )}
            {(step === 2 || step === 3 || step === 4) && (
              <main className="event tourEvent spotTarget" key={step}>
                <div className="row">
                  <button className="link" inert>
                    <I n="left" />
                    Your events
                  </button>
                  <div className="bar">
                    <button className="soft" inert>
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
                      1 person · {images.length}{" "}
                      {images.length === 1 ? "photo" : "photos"}
                    </small>
                  </div>
                  <button className="soft" inert>
                    <I n="plus" /> Add photos (optional)
                  </button>
                  {step !== 4 && <UploadPrivacy />}
                </div>
                <nav className="tabs" inert={step !== 3}>
                  <EventTabs
                    tab={step === 4 ? "My scrapbook" : "Explore"}
                    page={() => advance(4)}
                  />
                </nav>
                {step !== 4 ? (
                  <div className="introStack">
                    <small>
                      {files.length
                        ? "Your photos in this draft"
                        : "Sample photos only. These won’t be uploaded."}
                    </small>
                    <div className="introGrid">
                      {images.map((src, i) => (
                        <img
                          key={src}
                          src={files[i]?.thumb || src}
                          alt={files.length ? "Draft photo" : "Sample trip"}
                        />
                      ))}
                    </div>

                    {step === 2 && (
                      <button
                        className="primary previewPhotos"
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
                    <BookPreview
                      title={title}
                      date={date}
                      area={area.trim()}
                      photos={images}
                    />
                    <div className="inviteActions">
                      <div className="previewInvite">
                        <span aria-hidden="true">•••• ••••</span>
                        <b>Example invite code</b>
                      </div>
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
                {!exampleOnly && (
                  <button className="primary" disabled={busy} onClick={save}>
                    {saveDemo
                      ? "Save demo album"
                      : signed
                        ? "Save as a real event"
                        : "Sign in and save my draft"}
                  </button>
                )}
                {exampleOnly && create && (
                  <button
                    className="primary"
                    onClick={() => {
                      localStorage.setItem(introKey, "completed");
                      create();
                    }}
                  >
                    Create my own event
                  </button>
                )}
                <button
                  className={exampleOnly && !signed ? "primary" : "soft"}
                  disabled={busy}
                  onClick={dismiss}
                >
                  {signed
                    ? "Your events"
                    : exampleOnly
                      ? "Sign in with email"
                      : "Sign in without saving my draft"}
                </button>
                <button className="link" disabled={busy} onClick={repeat}>
                  Repeat tutorial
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
        {screen === "join" ? (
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
            <h1>A sample trip</h1>
            <BookPreview />
            <button className="primary" onClick={create ?? repeat}>
              Start a free album
            </button>
            <button
              className="link"
              onClick={() => (exit ? exit() : view("welcome"))}
            >
              Back
            </button>
          </div>
        ) : null}
      </main>
    </>
  );
}
