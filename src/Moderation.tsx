import { useEffect, useState, type ReactNode } from "react";
import { cloud, HttpError, identity, moderate } from "./cloud";
import { Logo, Modal } from "./ui";
import type { Send } from "./Upload";

const categories = {
  illegal: "Illegal content",
  harassment: "Harassment",
  unsafe: "Explicit or unsafe content",
  privacy: "Privacy or not my photo",
  other: "Other",
};
const contact = (
  <p>
    For urgent concerns, email{" "}
    <a href="mailto:support@snapestry.co.uk">support@snapestry.co.uk</a>.
  </p>
);

export function ReportPhoto({
  photoId,
  send,
}: {
  photoId: string;
  send: Send;
}) {
  const [open, show] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        onClick={() => {
          if (cloud) show(true);
          else {
            const text = prompt("Report photo and hide it. What happened?");
            if (text) void send({ type: "report", id: photoId, text });
          }
        }}
      >
        Report photo
      </button>
      {open && (
        <Modal title="Report photo" close={() => show(false)}>
          <p>
            This hides the photo for you. A moderator can review the photo and
            your note.
          </p>
          <form
            className="reportForm"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              setBusy(true);
              if (
                await send({
                  type: "report",
                  id: photoId,
                  text: String(form.get("reason")),
                  value: String(form.get("note")).trim(),
                })
              )
                show(false);
              setBusy(false);
            }}
          >
            <label>
              Reason
              <select name="reason" required defaultValue="">
                <option value="" disabled>
                  Choose a reason
                </option>
                {Object.entries(categories).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Note (optional)
              <textarea rows={3} name="note" maxLength={500} />
            </label>
            <button className="primary" disabled={busy}>
              Send report
            </button>
          </form>
          {contact}
        </Modal>
      )}
    </>
  );
}

type Report = {
  id: string;
  eventId: string;
  photoId: string;
  reason: keyof typeof categories;
  note: string | null;
  status: "open" | "dismissed" | "removed";
  createdAt: string;
  reviewedAt: string | null;
  uploaderId: string | null;
  suspended: boolean;
};
type Queue = { items: Report[]; more: boolean };
const confirmations = {
  dismiss: "Dismiss this report? The photo will stay hidden for the reporter.",
  remove:
    "Permanently remove this photo from the event and all frozen copies? This cannot be undone.",
  suspend:
    "Suspend this uploader across Snapestry? This will block uploads, joins and account writes.",
  unsuspend:
    "Restore this uploader’s ability to join, upload and make changes?",
};
type Operation = keyof typeof confirmations | "view";

export function Admin({ header }: { header?: ReactNode }) {
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const [offset, setOffset] = useState(0);
  const [queue, setQueue] = useState<Queue>();
  const [preview, setPreview] = useState<{ url: string; expiresIn: number }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const denied = "Only authorized moderators can open this page.";
  function failure(err: unknown) {
    if (
      !identity() ||
      (err instanceof HttpError && [401, 403].includes(err.status))
    ) {
      setQueue(undefined);
      setPreview(undefined);
      setMessage(denied);
    } else
      setMessage(
        err instanceof Error ? err.message : "Could not reach moderation.",
      );
  }
  useEffect(() => {
    const user = identity()?.id;
    function checkSession(event: Event) {
      if (identity()?.id !== user) location.reload();
      else if (
        event.type === "pageshow" &&
        (event as PageTransitionEvent).persisted
      )
        refresh((v) => v + 1);
    }
    function clearReports() {
      setQueue(undefined);
      setPreview(undefined);
    }
    window.addEventListener("storage", checkSession);
    window.addEventListener("pageshow", checkSession);
    window.addEventListener("pagehide", clearReports);
    return () => {
      window.removeEventListener("storage", checkSession);
      window.removeEventListener("pageshow", checkSession);
      window.removeEventListener("pagehide", clearReports);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setPreview(undefined);
    setQueue(undefined);
    setMessage("");
    if (!identity()) {
      setMessage(denied);
      return;
    }
    moderate<Queue>({ operation: "list", filter, offset }).then(
      (result) => {
        if (!active) return;
        if (!result.items.length && offset) setOffset(offset - 20);
        else setQueue(result);
      },
      (err) => {
        if (active) failure(err);
      },
    );
    return () => {
      active = false;
    };
  }, [filter, offset, revision]);
  useEffect(() => {
    if (!preview) return;
    const expiry = setTimeout(
      () => setPreview(undefined),
      preview.expiresIn * 1000,
    );
    return () => clearTimeout(expiry);
  }, [preview]);
  async function act(operation: Operation, reportId: string) {
    if (operation !== "view" && !confirm(confirmations[operation])) return;
    setBusy(true);
    setMessage("");
    try {
      if (operation === "view")
        setPreview(
          await moderate<{ url: string; expiresIn: number }>({
            operation,
            reportId,
          }),
        );
      else {
        await moderate({ operation, reportId });
        refresh((v) => v + 1);
      }
    } catch (err) {
      failure(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {header ?? (
        <header>
          <Logo />
          <a href="/">Home</a>
        </header>
      )}
      <main className="moderation">
        <h1>Photo reports</h1>
        {message && <p role="alert">{message}</p>}
        {queue ? (
          <>
            <div className="bar wrap">
              {(["open", "resolved"] as const).map((f) => (
                <button
                  key={f}
                  className={filter === f ? "primary" : "soft"}
                  aria-pressed={filter === f}
                  disabled={busy}
                  onClick={() => {
                    setOffset(0);
                    setFilter(f);
                  }}
                >
                  {f === "open" ? "Open" : "Resolved"}
                </button>
              ))}
              <button
                className="link"
                disabled={busy}
                onClick={() => refresh((v) => v + 1)}
              >
                Refresh
              </button>
            </div>
            {!queue.items.length && <p>No {filter} reports.</p>}
            {queue.items.map((r) => (
              <article key={r.id}>
                <small>
                  {new Date(r.createdAt).toLocaleString()} · {r.status}
                </small>
                <h2>{categories[r.reason]}</h2>
                {r.note && <p dir="auto">{r.note}</p>}
                <details>
                  <summary>Report details</summary>
                  <p>Event {r.eventId}</p>
                  <p>Photo {r.photoId}</p>
                  <p>Uploader {r.uploaderId ?? "unavailable"}</p>
                  {r.reviewedAt && (
                    <p>Reviewed {new Date(r.reviewedAt).toLocaleString()}</p>
                  )}
                </details>
                <div className="bar wrap">
                  {r.status === "open" && (
                    <>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => act("view", r.id)}
                      >
                        View photo
                      </button>
                      <button
                        className="soft"
                        disabled={busy}
                        onClick={() => act("dismiss", r.id)}
                      >
                        Dismiss
                      </button>
                      <button
                        className="soft danger"
                        disabled={busy}
                        onClick={() => act("remove", r.id)}
                      >
                        Remove photo
                      </button>
                    </>
                  )}
                  {r.uploaderId && r.uploaderId !== identity()?.id && (
                    <button
                      className="soft"
                      disabled={busy}
                      onClick={() =>
                        act(r.suspended ? "unsuspend" : "suspend", r.id)
                      }
                    >
                      {r.suspended ? "Unsuspend user" : "Suspend user"}
                    </button>
                  )}
                </div>
              </article>
            ))}
            <div className="bar">
              {offset > 0 && (
                <button disabled={busy} onClick={() => setOffset(offset - 20)}>
                  Previous
                </button>
              )}
              {queue.more && (
                <button disabled={busy} onClick={() => setOffset(offset + 20)}>
                  Next
                </button>
              )}
            </div>
          </>
        ) : !message ? (
          <p role="status">Checking access…</p>
        ) : (
          message !== denied && (
            <button onClick={() => refresh((v) => v + 1)}>Try again</button>
          )
        )}
        {contact}
        {preview && (
          <Modal title="Reported photo" close={() => setPreview(undefined)}>
            <img
              className="moderationPhoto"
              alt="Reported photo"
              referrerPolicy="no-referrer"
              src={preview.url}
              onError={() => {
                setPreview(undefined);
                setMessage("Preview unavailable. Try opening it again.");
              }}
            />
            <p>This preview closes after one minute.</p>
          </Modal>
        )}
      </main>
    </>
  );
}
