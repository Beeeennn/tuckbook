import { store } from "./uploadStore";
import { centred, CropFrame } from "./CropFrame";
import { native, post } from "./native";
import { cloud, cancelUpload } from "./cloud";
import { useState, useEffect, useRef } from "react";
import type { Action, Photo, UploadEvent } from "./domain";
import { cap, slots } from "./domain";
import { I, Modal, processPhoto } from "./ui";
export type Send = (a: Action) => Promise<boolean>;
type Pending = {
  key: string;
  actor: string;
  event: string;
  photo: Photo;
  error?: string;
  retryAt?: number;
  attempts?: number;
};
export async function purge(actor?: string) {
  const db = await store("readwrite");
  if (!actor) {
    db.clear();
    return;
  }
  const all = db.getAll();
  all.onsuccess = () =>
    all.result
      .filter((i: Pending) => i.actor === actor)
      .forEach((i: Pending) => db.delete(i.key));
}
export function useQueue(
  actor: string,
  wifi: boolean,
  send: Send,
  token?: string,
) {
  const sending = useRef(new Set<string>());
  const [pending, list] = useState<Pending[]>([]),
    [refresh, tick] = useState(0);
  const sender = useRef(send);
  sender.current = send;
  const reload = () => tick((i) => i + 1);
  async function put(event: string, photo: Photo) {
    const db = await store("readwrite");
    db.put({ key: photo.id, event, actor, photo }).onsuccess = reload;
  }
  async function remove(id: string) {
    (await store("readwrite")).delete(id).onsuccess = reload;
  }
  async function discard(item: Pending) {
    if (cloud && sending.current.has(item.key)) return;
    if (cloud) void cancelUpload(item.event, item.key, token).catch(() => {});
    await remove(item.key);
  }
  useEffect(() => {
    let stopped = false,
      busy = false;
    async function sync() {
      if (busy || stopped) return;
      busy = true;
      const r = (await store("readonly")).getAll();
      r.onsuccess = async () => {
        if (stopped) return;
        const items: Pending[] = r.result.filter(
          (i: Pending) => i.actor === actor,
        );
        list(items);
        const network = (
          navigator as Navigator & { connection?: { type?: string } }
        ).connection;
        const next = items.find(
          (i) => !i.error || (cloud && !!i.retryAt && Date.now() >= i.retryAt),
        );
        if (
          next &&
          !sending.current.has(next.key) &&
          navigator.onLine &&
          document.visibilityState === "visible" &&
          (!wifi || window.snapestryWifi || network?.type === "wifi")
        ) {
          sending.current.add(next.key);
          const ok = await sender.current({
            type: "upload",
            event: next.event,
            photo: next.photo,
          });
          sending.current.delete(next.key);
          if (ok) await remove(next.key);
          else if (navigator.onLine) {
            next.error = "Upload paused";
            if (cloud) {
              next.attempts = (next.attempts ?? 0) + 1;
              if (next.attempts <= 4)
                next.retryAt = Date.now() + 4000 * 2 ** next.attempts;
              else delete next.retryAt;
            }
            (await store("readwrite")).put(next).onsuccess = reload;
          }
        }
        busy = false;
      };
    }
    sync();
    const timer = setInterval(sync, 4000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [actor, wifi, refresh]);
  return { pending, put, discard, actor, sending };
}
export function UploadPrivacy() {
  return (
    <small className="uploadPrivacy">
      {cloud &&
        "Only share photos you have permission to post. No illegal, explicit, unsafe or harassing content. "}
      Location data (EXIF/GPS) is stripped from every photo automatically. We
      never guess where your event happened from your photos.
    </small>
  );
}
export function Upload({
  e,
  actor,
  queue,
}: {
  e: UploadEvent;
  actor: string;
  queue: ReturnType<typeof useQueue>;
}) {
  const [files, set] = useState<string[]>([]),
    [ratio, crop] = useState(1),
    [frame, reframe] = useState(centred),
    [busy, wait] = useState(false);
  const m = e.members.find((m) => m.id === actor)!;
  useEffect(() => {
    function pick(ev: Event) {
      set((ev as CustomEvent<string[]>).detail);
    }
    window.addEventListener("picked", pick);
    return () => window.removeEventListener("picked", pick);
  }, []);
  const left = slots(e, m),
    items = queue.pending.filter(
      (i) => i.event === e.id && i.actor === queue.actor,
    );
  function clear(n: number) {
    files.slice(0, n).forEach(URL.revokeObjectURL);
    set(files.slice(n));
    reframe(centred);
  }
  async function add(n: number) {
    wait(true);
    try {
      for (const file of files.slice(0, n))
        await queue.put(
          e.id,
          await processPhoto(file, ratio, frame.x, frame.y, frame.zoom),
        );
      clear(n);
    } catch {
      alert("Cannot process this image. Try a JPEG, PNG or WebP file.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {!e.closed && m.role !== "viewer" && (
        <label className={"primary " + (!left ? "disabled" : "")}>
          <I n="plus" />
          {left ? "Add photos" : "No slots left"}
          <input
            hidden
            disabled={!left}
            type="file"
            onClick={(ev) => {
              if (native) {
                ev.preventDefault();
                post({ type: "pick" });
              }
            }}
            accept="image/*"
            multiple
            onChange={(ev) => {
              set(
                Array.from(ev.target.files || []).map((f) =>
                  URL.createObjectURL(f),
                ),
              );
              ev.target.value = "";
            }}
          />
        </label>
      )}
      {!e.closed && m.role !== "viewer" && <UploadPrivacy />}
      {items.map((i) => (
        <div className="pending" key={i.key}>
          <img src={i.photo.thumb} />
          <small>
            {i.error
              ? e.closed
                ? "Closed"
                : (e.total ?? 0) >= cap(e)
                  ? "Event full"
                  : !left
                    ? "Allowance reached"
                    : "Paused"
              : "Waiting to upload"}
          </small>
          {i.error && (
            <button onClick={() => queue.put(i.event, i.photo)}>Retry</button>
          )}
          <button
            disabled={cloud && queue.sending.current.has(i.key)}
            onClick={() => queue.discard(i)}
          >
            Remove
          </button>
        </div>
      ))}
      {files.length > 0 && (
        <Modal title="Frame your photo" close={() => clear(files.length)}>
          <CropFrame
            key={files[0]}
            src={files[0]}
            ratio={ratio}
            onFrame={reframe}
          />
          <div className="bar">
            {[1, 0.75, 4 / 3].map((r, i) => (
              <button
                key={r}
                className={r === ratio ? "primary" : "soft"}
                onClick={() => crop(r)}
              >
                {["Square", "Portrait", "Landscape"][i]}
              </button>
            ))}
          </div>
          <button className="primary" disabled={busy} onClick={() => add(1)}>
            Add photo
          </button>
          {files.length > 1 && (
            <button
              className="soft"
              disabled={busy}
              onClick={() => add(files.length)}
            >
              Apply to all {files.length}
            </button>
          )}
        </Modal>
      )}
    </>
  );
}
