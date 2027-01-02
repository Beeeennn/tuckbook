import { useBack } from "./navigation";
import { EventTabs } from "./EventTabs";
import { appName, plusName } from "../mobile/shared/brand";
import {
  canExportWatermarkFree,
  canCreatePrivateSnapshot,
  canUseBulkZip,
  eventPlans,
  canUseMonthlyPlusUpgrade,
} from "./lib/entitlements";
import { MiniMap } from "./MiniMap";
import { BulkDownload } from "./BulkDownload";
import { PhotoImage } from "./PhotoImage";
import { native, post } from "./native";
import { inviteRoot } from "./local";
import { cloud, imageUrl } from "./cloud";
import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { useState, useRef } from "react";
import {
  mapped,
  type EventData,
  type Action,
  type View,
  cap,
  premium,
  prices,
  slots,
  uid,
} from "./domain";
import { date, Btn, I, share, save, Modal, decode, draw } from "./ui";
import { Upload, type Send, type useQueue } from "./Upload";
import { Scrapbook } from "./Scrapbook";
import { Post } from "./Post";
import { Projects } from "./Projects";
import { ReportPhoto } from "./Moderation";
function PrivateHint() {
  return (
    <small className="privateHint">
      <I n="lock" s={14} />
      Only you can see this. Even the event host can’t see your edits.
    </small>
  );
}
export function EventScreen({
  inviteOnOpen,
  e,
  data,
  send,
  back,
  edit,
  queue,
}: {
  inviteOnOpen?: boolean;
  e: EventData;
  data: View;
  send: Send;
  back: () => void;
  edit: () => void;
  queue: ReturnType<typeof useQueue>;
}) {
  const [copied, copy] = useState("");
  const [saving, freeze] = useState(false);

  const frozen = !!e.snapshotAt;
  const [tabs, setTabs] = useState(["Explore"]);
  const tab = tabs.at(-1)!;
  function page(next: string) {
    setTabs((prev) =>
      prev.includes(next)
        ? prev.slice(0, prev.indexOf(next) + 1)
        : [...prev, next],
    );
  }
  useBack("tab", tabs.length - 1, () => setTabs((prev) => prev.slice(0, -1)));
  const [modal, show] = useState(inviteOnOpen ? "Invite friends" : ""),
    [photoId, select] = useState(""),
    [role, invite] = useState(0),
    [slides, slide] = useState(false);
  const start = useRef(0),
    me = data.user.id,
    b = e.book,
    m = e.members.find((m) => m.id === me)!,
    host = m.role === "host";
  const formatCode = (code?: string) =>
    code && /^\d{8}$/.test(code)
      ? code.slice(0, 4) + " " + code.slice(4)
      : undefined;
  const eventCode = m.role === "viewer" ? undefined : formatCode(e.joinCode);
  const viewerCode = formatCode(e.viewerCode);
  // Never offer an upload credential as the view-only invitation.
  const inviteCode =
    role === 0 ? eventCode : viewerCode !== eventCode ? viewerCode : undefined;
  const codeLabel = role === 1 ? "View-only event code" : "Upload event code";
  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      copy(code);
      setTimeout(() => copy(""), 2200);
    } catch {
      prompt("Copy event code", code);
    }
  }
  const pics = [...e.photos].sort(
    (p, q) =>
      Number(b.excluded.includes(p.id)) - Number(b.excluded.includes(q.id)),
  );
  const index = pics.findIndex((p) => p.id === photoId),
    p = pics[index],
    excluded = b.excluded.includes(photoId);
  const act = (a: Action) => send({ ...a, event: e.id });
  const update = (book: typeof b) => act({ type: "book", book });
  const close = () => show(""),
    upgrade = () =>
      cloud
        ? alert(
            "This option needs an upgraded event or subscription. Online purchases are coming later.",
          )
        : show("Event Pass");
  const url =
    inviteRoot + e.links[role] + (cloud && role === 1 ? "?viewer=1" : "");
  const qr = useMemo(() => {
    if (!cloud || !host || modal !== "Invite friends") return "";
    const matrix = qrcode(0, "M");
    matrix.addData(url);
    matrix.make();
    return matrix.createDataURL(5, 20);
  }, [host, url, modal]);
  const hd = cloud
    ? canExportWatermarkFree(data.user, [e])
    : premium(e, data.plan.tier);
  function switchPhoto(i: number) {
    if (pics[i]) select(pics[i].id);
  }
  async function download() {
    if (hd && !native) return save(await imageUrl(p.url), `${appName}-${p.id}`);
    const img = await decode(p.url),
      canvas = document.createElement("canvas"),
      f = Math.min((hd ? 2048 : 1080) / Math.max(img.width, img.height), 1);
    canvas.width = img.width * f;
    canvas.height = img.height * f;
    draw(canvas.getContext("2d")!, img, 0, 0, canvas.width, canvas.height);
    save(canvas.toDataURL("image/jpeg", 0.86), `${appName}-${p.id}`);
  }
  const members = (
    <>
      {e.members.map((x) => (
        <div className="row member" key={x.id}>
          <div>
            {x.name}
            <small>{x.guest ? "Guest" : x.role}</small>
          </div>
          {host && x.id !== me && (
            <>
              {!x.guest && (
                <button onClick={() => act({ type: "role", id: x.id })}>
                  Make {x.role === "viewer" ? "contributor" : "viewer"}
                </button>
              )}
              <button
                onClick={() => {
                  if (confirm("Remove " + x.name + "? Their photos will stay."))
                    act({ type: "remove", id: x.id });
                }}
              >
                Remove
              </button>
            </>
          )}
          {x.id !== me && !(cloud && x.guest) && (
            <button
              disabled={!cloud && data.user.blocked.includes(x.id)}
              onClick={() => {
                if (cloud && data.user.blocked.includes(x.id)) {
                  if (
                    confirm("Show this person’s photos again in shared events?")
                  )
                    act({ type: "unblock", id: x.id });
                  return;
                }
                if (confirm("Hide this person’s photos?"))
                  act({ type: "block", id: x.id });
              }}
            >
              {data.user.blocked.includes(x.id)
                ? cloud
                  ? "Unblock"
                  : "Blocked"
                : "Block"}
            </button>
          )}
        </div>
      ))}
    </>
  );
  return (
    <main className="event">
      <div className="row">
        <button className="link" onClick={back}>
          <I n="left" />
          Your events
        </button>
        <div className="bar">
          {host && (
            <button className="soft" onClick={() => show("Invite friends")}>
              <I n="people" />
              Invite
            </button>
          )}
          {!frozen && (
            <Btn
              n="more"
              label="Manage event"
              go={() => show("Manage event")}
            />
          )}
        </div>
      </div>
      <div className="eventDetails">
        {cloud && eventCode && (
          <div className="eventCode" role="group" aria-label="Event invitation">
            <div className="codePrint">
              <div className="codePhoto">
                <b>Event code</b>
                <strong>{eventCode}</strong>
              </div>
              <button className="link" onClick={() => copyCode(eventCode)}>
                <I n={copied === eventCode ? "check" : "copy"} s={16} />
                <span aria-live="polite">
                  {copied === eventCode ? "Copied!" : "Copy code"}
                </span>
              </button>
            </div>
            <small>
              People who sign in with this code can add and view photos.
            </small>
          </div>
        )}
        <div className="eventInfo">
          {frozen && (
            <strong className="frozen">
              Frozen copy &middot; Saved on{" "}
              {new Date(e.snapshotAt!).toLocaleDateString()}
            </strong>
          )}
          <h1>{e.title}</h1>
          {cloud && mapped(e) && <MiniMap point={e} />}
          <p>
            {e.venue && e.venue + " · "}
            {[e.address, e.city, e.postcode, e.country]
              .filter(Boolean)
              .join(", ")}
            {(e.city || e.country || e.address) && " · "}
            {date(e)}
          </p>
        </div>
      </div>
      {cloud && canUseBulkZip(e, data.user) && (
        <div className="bar wrap keepsakes">
          {!frozen && canCreatePrivateSnapshot(e, data.user) && (
            <button
              className="soft"
              disabled={saving}
              onClick={async () => {
                freeze(true);
                try {
                  await act({ type: "snapshot" });
                } finally {
                  freeze(false);
                }
              }}
            >
              {saving ? "Saving..." : "Save frozen copy"}
            </button>
          )}
          <BulkDownload event={e} hd={hd} />
          {!frozen && canCreatePrivateSnapshot(e, data.user) && (
            <small>A frozen copy stays safe if photos are removed.</small>
          )}
        </div>
      )}
      {!frozen && (
        <div className="row wrap">
          <div className="bar">
            <button
              className="link"
              aria-label={"People in this event, " + e.members.length}
              title="People in this event"
              onClick={() => show("People in this event")}
            >
              <I n="people" />
              {e.members.length}
            </button>
            <small>
              {e.total} / {cap(e)} photos ·{" "}
              {e.closed
                ? "Closed"
                : m.role === "viewer"
                  ? "Viewing"
                  : slots(e, m) + " available"}
            </small>
            {!cloud && m.role !== "viewer" && (
              <button className="link accent" onClick={upgrade}>
                Upgrade
              </button>
            )}
          </div>
          <Upload e={e} actor={me} queue={queue} />
        </div>
      )}
      <nav className="tabs">
        <EventTabs tab={tab} page={page} />
        {tab === "Explore" && (
          <button
            className="viewToggle"
            aria-label={slides ? "Grid" : "Swipe"}
            style={{ marginLeft: "auto" }}
            onClick={() => slide(!slides)}
          >
            <I n={slides ? "grid" : "photo"} />
            <span>{slides ? "Grid" : "Swipe"}</span>
          </button>
        )}
      </nav>

      {tab !== "Explore" && <PrivateHint />}
      {tab === "Explore" ? (
        <div className={slides ? "slides" : "grid"}>
          {!pics.length && <p>No photos yet.</p>}
          {pics.map((q) => (
            <button key={q.id} onClick={() => select(q.id)}>
              <PhotoImage src={slides ? q.url : q.thumb} />
              {b.fav === q.id && <b>♥</b>}
              {b.excluded.includes(q.id) && <small>Hidden from my book</small>}
            </button>
          ))}
        </div>
      ) : tab === "Post" ? (
        <Post
          hd={hd}
          projects={(draft) => (
            <Projects
              kind="Post"
              data={data}
              send={send}
              e={{ ...e, book: { ...e.book, postDraft: draft } }}
            />
          )}
          e={e}
          persist={(postDraft) => act({ type: "postDraft", postDraft })}
          explore={() => page("Explore")}
        />
      ) : (
        <Scrapbook
          {...{ e, update, upgrade, hd }}
          projects={(index) => (
            <Projects kind="Scrapbook" {...{ index, e, data, send }} />
          )}
        />
      )}
      {p && (
        <Modal
          wide
          title={index + 1 + " / " + pics.length}
          close={() => select("")}
        >
          <PrivateHint />
          <div className="lightbox">
            <Btn
              n="left"
              label="Previous photo"
              go={() => switchPhoto(index - 1)}
            />
            <PhotoImage
              src={p.url}
              onTouchStart={(ev) => (start.current = ev.touches[0].clientX)}
              onTouchEnd={(ev) => {
                const d = ev.changedTouches[0].clientX - start.current;
                if (Math.abs(d) > 30) switchPhoto(index + (d < 0 ? 1 : -1));
              }}
            />
            <Btn
              n="right"
              label="Next photo"
              go={() => switchPhoto(index + 1)}
            />
          </div>
          <div className="bar wrap">
            <button
              className={b.fav === p.id ? "primary" : "soft"}
              disabled={excluded}
              onClick={() =>
                cloud
                  ? act({
                      type: "photoPreference",
                      id: p.id,
                      text: "fav",
                      value: b.fav === p.id ? "off" : "on",
                    })
                  : update({ ...b, fav: b.fav === p.id ? "" : p.id })
              }
            >
              <I n="heart" />
              {b.fav === p.id ? "Favourite cover" : "Favourite"}
            </button>
            <button
              className="soft"
              onClick={() =>
                cloud
                  ? act({
                      type: "photoPreference",
                      id: p.id,
                      text: "excluded",
                      value: excluded ? "off" : "on",
                    })
                  : update({
                      ...b,
                      excluded: excluded
                        ? b.excluded.filter((id) => id !== p.id)
                        : [...b.excluded, p.id],
                    })
              }
            >
              {excluded ? "Show in my book" : "Hide from my book"}
            </button>
            <button className="soft" onClick={download}>
              <I n="download" />
              Download
            </button>
          </div>
          {!frozen && (
            <div className="bar wrap">
              <small>
                {e.members.find((x) => x.id === p.owner)?.name ||
                  "Former participant"}
              </small>
              {(host || p.owner === me) && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        cloud
                          ? "Remove this photo from the live event? Existing frozen copies will keep this photo."
                          : "Delete for everyone?",
                      )
                    )
                      act({ type: "deletePhoto", id: p.id });
                  }}
                >
                  Delete
                </button>
              )}
              <ReportPhoto key={p.id} photoId={p.id} send={act} />
              {p.owner &&
                p.owner !== me &&
                !(
                  cloud && e.members.some((x) => x.id === p.owner && x.guest)
                ) && (
                  <button
                    onClick={() => {
                      if (confirm("Hide all photos from this contributor?"))
                        act({ type: "block", id: p.owner });
                    }}
                  >
                    Block user
                  </button>
                )}
            </div>
          )}
        </Modal>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === "Event Pass" && (
            <>
              <p>
                Raise this event’s limit to {(e.passes + 1) * 120} photos. This
                Event Pass unlocks unlimited participants, manual editing, all
                templates, fonts and papers, HD downloads and watermark-free
                exports for everyone in this event.
              </p>
              {m.role !== "viewer" ? (
                <button
                  className="primary"
                  onClick={async () => {
                    if (await act({ type: "pass", id: uid() })) close();
                  }}
                >
                  Simulate {prices.eventPass} purchase
                </button>
              ) : (
                <p>A contributor can upgrade this event.</p>
              )}
              <small>Demo only · No charge</small>
            </>
          )}
          {modal === "Invite friends" && (
            <>
              <small>
                This event is invite-only. There’s no public feed or automatic
                posting, and nothing leaves this event unless you choose to
                export or share it.
              </small>
              <div className="choices">
                {["Upload link & QR", "View-only link"].map((r, i) => (
                  <button
                    key={r}
                    className={role === i ? "primary" : "soft"}
                    onClick={() => invite(i)}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {inviteCode ? (
                <>
                  <div
                    className="planSummary inviteCode"
                    role="group"
                    aria-label={codeLabel}
                  >
                    <small>{codeLabel}</small>
                    <div className="row">
                      <strong>{inviteCode}</strong>
                      <button
                        className="link"
                        onClick={() => copyCode(inviteCode)}
                      >
                        <I
                          n={copied === inviteCode ? "check" : "copy"}
                          s={16}
                        />
                        <span aria-live="polite">
                          {copied === inviteCode ? "Copied!" : "Copy code"}
                        </span>
                      </button>
                    </div>
                    <small>
                      {role === 1
                        ? "People who sign in with this code can view photos only."
                        : "People who sign in with this code can add and view photos."}
                    </small>
                  </div>
                  <button
                    className="soft"
                    onClick={() => {
                      if (
                        confirm(
                          role === 1
                            ? "Replace the eight-digit viewer code?"
                            : "Replace the eight-digit event code?",
                        )
                      )
                        act({
                          type: role === 1 ? "rotateViewerCode" : "rotateCode",
                        });
                    }}
                  >
                    Regenerate event code
                  </button>
                </>
              ) : (
                <div className="planSummary inviteCode" role="status">
                  <b>{codeLabel}</b>
                  <small>
                    {role === 1
                      ? "The eight-digit viewer code is unavailable. Share the view-only link and its passcode instead."
                      : "The eight-digit upload code is unavailable."}
                  </small>
                </div>
              )}
              {cloud && role === 0 && (
                <>
                  <button
                    className="soft"
                    onClick={() =>
                      act({
                        type: e.invitePaused ? "resumeInvite" : "pauseInvite",
                      })
                    }
                  >
                    {e.invitePaused
                      ? "Resume invite link"
                      : "Pause invite link"}
                  </button>
                  <small>
                    {e.invitePaused
                      ? "Guest uploads are paused."
                      : "Anyone with this link can add photos (no sign-in needed)."}
                  </small>
                </>
              )}
              {!(cloud && role === 0 && e.invitePaused) && (
                <>
                  {qr && (
                    <PhotoImage
                      src={qr}
                      alt="Scan invitation QR code"
                      style={{
                        width: 190,
                        maxWidth: "100%",
                        alignSelf: "center",
                      }}
                    />
                  )}
                  {(!cloud || role === 1) && (
                    <div className="linkPasscode">
                      <small>
                        {cloud ? "Link and QR passcode" : "Link passcode"}
                      </small>
                      {e.pin ? (
                        <strong>{e.pin}</strong>
                      ) : (
                        <small>
                          Only the tab that created this passcode can display
                          it. Regenerate it here if you need a new one.
                        </small>
                      )}
                    </div>
                  )}
                  <input
                    readOnly
                    value={url}
                    onFocus={(ev) => ev.target.select()}
                  />
                  <button
                    className="primary"
                    onClick={() =>
                      share(
                        "Join " +
                          e.title +
                          ` on ${appName} ` +
                          url +
                          (e.pin && (!cloud || role === 1)
                            ? " · Link passcode " + e.pin
                            : "") +
                          (inviteCode
                            ? "\n" +
                              (role === 1 ? "View-only" : "Upload") +
                              " event code: " +
                              inviteCode
                            : ""),
                      )
                    }
                  >
                    <I n="share" />
                    Share invitation
                  </button>
                  <a href={url} target="_blank" rel="noreferrer">
                    Open invitation
                  </a>
                </>
              )}
              {(cloud && role === 0 ? ["link"] : ["link", "Passcode"]).map(
                (s, i) => (
                  <button
                    className="soft"
                    key={s}
                    onClick={() => {
                      if (confirm("Invalidate the previous " + s + "?"))
                        act({ type: "rotate", id: i ? "pin" : String(role) });
                    }}
                  >
                    Regenerate {s}
                  </button>
                ),
              )}
            </>
          )}
          {modal === "People in this event" && members}
          {modal === "Manage event" && (
            <>
              <small>
                {e.tag} ·{" "}
                {e.mode === "overall"
                  ? "First come, first served"
                  : "Share evenly"}{" "}
                · Expires {e.expires}
              </small>
              {cloud && e.planTier && (
                <small>
                  {eventPlans[e.planTier].name} &middot; {cap(e)} photos
                  &middot; {e.uploaderLimit ?? "Unlimited"} uploaders
                </small>
              )}
              {members}
              {host &&
                cloud &&
                !e.isArchived &&
                e.planTier === "free" &&
                canUseMonthlyPlusUpgrade(data.user) && (
                  <button
                    className="soft"
                    onClick={() => {
                      if (
                        confirm(
                          `Use this month's ${plusName} upgrade for this event?`,
                        )
                      )
                        act({ type: "monthlyUpgrade" });
                    }}
                  >
                    Use monthly {plusName} upgrade
                  </button>
                )}
              {host && (
                <>
                  <button
                    className="soft"
                    onClick={() => {
                      close();
                      edit();
                    }}
                  >
                    Edit event
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      if (
                        confirm(
                          e.closed
                            ? "Reopen uploads?"
                            : "Close uploads and unlock personal editing?",
                        ) &&
                        (await act({ type: "close" }))
                      )
                        close();
                    }}
                  >
                    {e.closed ? "Reopen uploads" : "Close uploads"}
                  </button>
                </>
              )}
              <button
                className="danger"
                onClick={async () => {
                  if (
                    confirm(
                      "Leave this event? Your photos will stay. Delete any you want removed before leaving.",
                    ) &&
                    (await act({ type: "leave" }))
                  )
                    back();
                }}
              >
                Leave event
              </button>
            </>
          )}
        </Modal>
      )}
    </main>
  );
}
