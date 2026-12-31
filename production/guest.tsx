import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  guestApi,
  guestSecret,
  HttpError,
  queueOwner,
  validateCloud,
} from "../src/cloud";
import { slots, free, type Action, type UploadEvent } from "../src/domain";
import { Upload, useQueue } from "../src/Upload";
import icon from "../public/icon.svg";
import "./guest.css";

const unavailable =
  "This invitation is no longer active. Ask your host for a new link.";

function Invitation() {
  if (new URLSearchParams(location.search).has("viewer"))
    return (
      <>
        <h1>Viewer invitation</h1>
        <p>
          Open Snapestry to view this event. Ask the host for a contributor link
          to add photos.
        </p>
        <a className="primary" href="snapestry:///">
          Open Snapestry
        </a>
      </>
    );
  const code =
    /^\/e\/([a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i.exec(
      location.pathname,
    )?.[1];
  if (!code) return <p role="alert">{unavailable}</p>;
  try {
    validateCloud();
  } catch {
    return (
      <p role="alert">
        Photo uploads are unavailable on this site. Please contact support.
      </p>
    );
  }
  try {
    return <Guest code={code} token={guestSecret(code)} />;
  } catch {
    return (
      <p role="alert">
        Allow site storage and reopen your invitation to upload photos.
      </p>
    );
  }
}

function Guest({ code, token }: { code: string; token: string }) {
  const [event, show] = useState<UploadEvent | null>();
  const [message, warn] = useState("");
  const [busy, setBusy] = useState(false);
  // Serialize status checks and changes. The first successful status may issue a one-time code.
  const tail = useRef(Promise.resolve(true));
  const request = useCallback(
    (action?: Action) => {
      tail.current = tail.current.then(async () => {
        setBusy(true);
        try {
          const result = await guestApi(code, token, action);
          show(result);
          warn(result ? "" : unavailable);
          return !!result;
        } catch (error) {
          if (error instanceof HttpError && error.status === 403) {
            show(null);
            warn(unavailable);
          } else {
            warn(
              error instanceof HttpError
                ? error.message
                : "Could not connect. Check your connection and try again.",
            );
          }
          return false;
        } finally {
          setBusy(false);
        }
      });
      return tail.current;
    },
    [code, token],
  );
  useEffect(() => {
    void request();
  }, [request]);
  const expired = event === null;
  useEffect(() => {
    if (expired) return;
    function refresh(e: Event) {
      if (e instanceof PageTransitionEvent && !e.persisted) return;
      if (!document.hidden && navigator.onLine) void request();
    }
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [expired, request]);

  return (
    <>
      {message && (
        <div className="notice" role="alert">
          {message}
          {event !== null && (
            <button
              className="link"
              disabled={busy}
              onClick={() => void request()}
            >
              Refresh invitation
            </button>
          )}
        </div>
      )}
      {!event && !message && <p role="status">Opening your invitation…</p>}
      {event && (
        <Collection event={event} token={token} request={request} busy={busy} />
      )}
    </>
  );
}

function Collection({
  event,
  token,
  request,
  busy,
}: {
  event: UploadEvent;
  token: string;
  request: (action?: Action) => Promise<boolean>;
  busy: boolean;
}) {
  const queue = useQueue(queueOwner(token), false, request, token);
  const member = event.members[0];
  const remaining = Math.max(
    0,
    Math.min(free(event), slots(event, member)) -
      queue.pending.filter((row) => row.event === event.id).length,
  );
  const count = event.uploaded ?? 0;
  return (
    <>
      <p className="invitation">
        {event.hostName || "Your host"} invited you to
      </p>
      <h1>{event.title}</h1>
      <p className="allowance" role="status">
        {event.closed
          ? "Uploads closed"
          : remaining === 0
            ? "No spaces left"
            : `${remaining} photo${remaining === 1 ? "" : "s"} left to add`}
      </p>
      {!event.closed && remaining > 0 && (
        <p className="contribution">
          The host and invited members can save your photos and use them in
          their scrapbooks. Copies saved to their devices can’t be recalled.
        </p>
      )}
      <Upload e={event} actor={member.id} queue={queue} remaining={remaining} />
      {!!queue.pending.length && (
        <p className="hint">
          Keep this page open until your photos finish uploading.
        </p>
      )}
      {count > 0 && (
        <section className="receipt">
          <h2>
            {count} {count === 1 ? "photo" : "photos"} added by you
          </h2>
          {event.claimCode && <Claim code={event.claimCode} />}
          {event.ownPhotos?.map((photo, i) => (
            <div className="row photo" key={photo.id}>
              <span>
                Photo {i + 1} ·{" "}
                <time dateTime={photo.createdAt}>
                  {new Date(photo.createdAt).toLocaleTimeString("en-GB")}
                </time>
              </span>
              <button
                className="danger"
                disabled={busy}
                aria-label={`Delete photo ${i + 1}`}
                onClick={() => {
                  if (
                    confirm(
                      "Remove your photo from the live event? Existing frozen copies will keep this photo.",
                    )
                  )
                    void request({
                      type: "deletePhoto",
                      event: event.id,
                      id: photo.id,
                    });
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </section>
      )}
      <p className="hint">
        People invited to this event can keep saved copies even after you delete
        a photo.
      </p>
      <aside>
        Already have the app? <a href="snapestry:///account">Open Snapestry</a>
      </aside>
    </>
  );
}

function Claim({ code }: { code: string }) {
  const [label, setLabel] = useState("Copy code");
  return (
    <div className="claim">
      <p>
        Keep this code private. In Snapestry, go to Account → Move uploads to
        your account. Use it once to claim your photos.
      </p>
      <strong>{code}</strong>
      <button
        className="soft"
        aria-live="polite"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setLabel("Copied");
          } catch {
            setLabel("Select the code above to copy");
          }
        }}
      >
        {label}
      </button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <main>
    <header>
      <img src={icon} alt="" width="38" height="38" />
      Snapestry
    </header>
    <article>
      <div className="prints" aria-hidden="true">
        <i />
        <i />
      </div>
      <Invitation />
    </article>
    <footer>
      Need help or want to report a concern?{" "}
      <a href="mailto:support@snapestry.co.uk">support@snapestry.co.uk</a>
      <nav aria-label="Guest help">
        <a href="/support">Support</a>
        <a href="/privacy">Privacy</a>
      </nav>
    </footer>
  </main>,
);
