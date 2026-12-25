import { appName } from "../mobile/shared/brand";
import { useEffect, useRef, useState } from "react";
import type { EventData } from "./domain";
import { downloadBlob } from "./cloud";
import { photoZip, zipEntry } from "./photoZip";

async function webSize(blob: Blob) {
  const img = await createImageBitmap(blob);
  const ratio = 1080 / Math.max(img.width, img.height);
  try {
    if (ratio >= 1) return blob;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error())),
        "image/jpeg",
        0.88,
      ),
    );
  } finally {
    img.close();
  }
}
export function BulkDownload({ event, hd }: { event: EventData; hd: boolean }) {
  const current = useRef<AbortController | null>(null);
  const [progress, show] = useState("");
  const [running, setRunning] = useState(false);
  useEffect(() => () => current.current?.abort(), []);
  async function start() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    const photos = event.photos,
      total = photos.length;
    const title = event.title.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || appName;
    const size = 50;
    let done = 0;
    setRunning(true);
    show("Downloading 0 of " + total + " photos…");
    try {
      for (let from = 0; from < total; from += size) {
        const files = [];
        const part =
          total > size
            ? " Part " +
              (from / size + 1) +
              " (" +
              (from + 1) +
              "-" +
              Math.min(total, from + size) +
              ")"
            : "";
        for (let i = from; i < Math.min(total, from + size); i += 4) {
          files.push(
            ...(await Promise.all(
              photos
                .slice(i, Math.min(i + 4, from + size))
                .map(async (photo, j) => {
                  const blob = await downloadBlob(photo.url, signal);
                  signal.throwIfAborted();
                  const entry = await zipEntry(
                    "Photo-" + String(i + j + 1).padStart(3, "0") + ".jpg",
                    hd ? blob : await webSize(blob),
                  );
                  signal.throwIfAborted();
                  show("Downloading " + ++done + " of " + total + " photos…");
                  return entry;
                }),
            )),
          );
        }
        signal.throwIfAborted();
        const link = document.createElement("a");
        const url = URL.createObjectURL(photoZip(files));
        link.href = url;
        link.download = title + part + ".zip";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      show(
        total > size
          ? "Sent " +
              Math.ceil(total / size) +
              " ZIP parts to your browser. Allow multiple downloads."
          : "ZIP sent to your browser.",
      );
    } catch {
      show(
        signal.aborted
          ? "Download cancelled."
          : "A photo could not be downloaded. Check your connection and try again.",
      );
      controller.abort();
    } finally {
      current.current = null;
      setRunning(false);
    }
  }
  return (
    <div className="bulkDownload">
      {running ? (
        <button className="soft" onClick={() => current.current?.abort()}>
          Cancel
        </button>
      ) : (
        <button
          className="soft"
          disabled={!event.photos.length}
          onClick={start}
        >
          Download all photos
        </button>
      )}
      {progress && <small role="status">{progress}</small>}
      {!progress && event.photos.length > 50 && (
        <small>
          Allow multiple downloads for ZIP parts of up to 50 photos each.
        </small>
      )}
    </div>
  );
}
