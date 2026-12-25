import { appName } from "../mobile/shared/brand";
import { watermarkNote } from "./lib/entitlements";
import { PhotoImage } from "./PhotoImage";
import { useEffect, useRef, useState } from "react";
import { cloud, remember } from "./cloud";
import type { EventData, Photo, PostDraft } from "./domain";
import { native, post } from "./native";
import { I, Modal, save } from "./ui";
import { captions, generatePost, postPhotos } from "./postImage";

function PhotoPicker({
  photos,
  selected,
  single,
  close,
  apply,
}: {
  photos: Photo[];
  selected: string[];
  single: boolean;
  close: () => void;
  apply: (ids?: string[]) => void;
}) {
  const [ids, set] = useState(selected);
  const picked = ids.filter((id) => photos.some((p) => p.id === id));
  return (
    <Modal title="Choose photos" close={close}>
      <p>
        {single
          ? "Pick one photo."
          : "Pick up to four in order. Tap a number to remove a photo."}
      </p>
      <div className="pinChoices postPicker">
        {photos.map((p, i) => {
          const index = picked.indexOf(p.id);
          return (
            <button
              key={p.id}
              aria-label={"Photo " + (i + 1)}
              aria-pressed={index >= 0}
              disabled={!single && picked.length === 4 && index < 0}
              onClick={() =>
                set(
                  single
                    ? [p.id]
                    : index < 0
                      ? [...picked, p.id]
                      : picked.filter((id) => id !== p.id),
                )
              }
            >
              <PhotoImage src={p.thumb} alt="" />
              {index >= 0 && <b>{index + 1}</b>}
            </button>
          );
        })}
      </div>
      <div className="row">
        <button className="link" onClick={() => apply()}>
          Use automatic picks
        </button>
        <button
          disabled={!picked.length}
          className="primary"
          onClick={() => apply(picked)}
        >
          Done
        </button>
      </div>
    </Modal>
  );
}

type Preview = Awaited<ReturnType<typeof generatePost>>;
export function Post({
  hd,
  projects,
  e,
  persist,
  explore,
}: {
  projects: (draft: PostDraft) => React.ReactNode;
  hd: boolean;
  e: EventData;
  persist: (draft: PostDraft) => Promise<boolean>;
  explore: () => void;
}) {
  const [draft, set] = useState<PostDraft>(
    e.book.postDraft ?? { layout: "Postcard" },
  );
  const [picker, show] = useState(false);
  const [preview, render] = useState<{ key: string; image?: Preview }>();
  const [feedback, tell] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const timed = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timed.current), []);
  const pool = postPhotos(e);
  const photos = draft.photos?.flatMap(
    (id) => pool.find((p) => p.id === id) ?? [],
  );
  const single = draft.layout === "Single";
  const chosen = (photos ?? pool).slice(0, single ? 1 : 4);
  const ids = chosen.map((p) => p.id);
  const options = captions(e),
    caption = draft.caption ?? options[0];
  const key = JSON.stringify([
    e.id,
    e.title,
    e.city,
    e.date,
    e.end,
    hd,
    draft.layout,
    ids,
  ]);
  const ready = preview?.key === key;
  const image = ready ? preview.image : undefined;
  const canShare =
    native || !!(image && navigator.canShare?.({ files: [image.file] }));
  useEffect(() => {
    if (!chosen.length) return;
    let active = true;
    generatePost(e, draft.layout, chosen, hd).then(
      (image) => {
        if (active) render({ key, image });
      },
      () => {
        if (active) render({ key });
      },
    );
    return () => {
      active = false;
    };
    // Photo IDs are immutable. Refresh only when the rendered content changes.
  }, [key]);
  function update(patch: Partial<PostDraft>) {
    clearTimeout(timed.current);
    const next = { ...draft, photos: photos?.map((p) => p.id), ...patch };
    set(next);
    tell("");
    void persist(next);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(caption);
      tell("Caption copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      tell(
        document.execCommand("copy")
          ? "Caption copied"
          : "Select Copy to copy the highlighted caption.",
      );
    }
  }
  async function share() {
    if (!image) return;
    if (native) return post({ type: "share", url: image.url });
    try {
      await navigator.share({ files: [image.file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        tell("Sharing unavailable. Save the image to your device.");
    }
  }
  const content = () => {
    if (!pool.length)
      return (
        <div className="tools">
          <h2>Instagram post</h2>
          <p>
            {e.photos.length
              ? "Include a photo in Explore to create a post."
              : "Your post will appear here when the event has photos."}
          </p>
          <button className="soft" onClick={explore}>
            Back to Explore
          </button>
        </div>
      );
    return (
      <div className="studio postStudio">
        <div className="paper">
          {e.planTier && !hd && <small>{watermarkNote}</small>}
          {image ? (
            <PhotoImage alt="Instagram post preview" src={image.url} />
          ) : (
            <div className="postPlaceholder" role="status">
              {!chosen.length ? (
                <button
                  className="soft"
                  onClick={() => update({ photos: undefined })}
                >
                  Use automatic picks
                </button>
              ) : ready ? (
                "Couldn’t load the preview. Try another photo."
              ) : (
                "Creating your post…"
              )}
            </div>
          )}
        </div>
        <div className="tools">
          <div className="row">
            <h2>Instagram post</h2>
            <small>
              <I n="lock" s={14} /> Only you
            </small>
          </div>
          <div className="postLayouts" role="group" aria-label="Layout">
            {(["Postcard", "Mosaic", "Single"] as const).map((layout) => (
              <button
                key={layout}
                aria-pressed={layout === draft.layout}
                onClick={() => update({ layout })}
              >
                {layout}
              </button>
            ))}
          </div>
          <div className="row">
            <div className="postThumbs">
              {chosen.map((p) => (
                <PhotoImage key={p.id} src={p.thumb} alt="" />
              ))}
            </div>
            <button className="link" onClick={() => show(true)}>
              Choose photos
            </button>
          </div>
          <div className="row">
            <label htmlFor="instacaption">
              <strong>Caption</strong>
            </label>
            <button
              className="link"
              onClick={() =>
                update({
                  caption:
                    options[(options.indexOf(caption) + 1) % options.length],
                })
              }
            >
              New suggestion
            </button>
          </div>
          <textarea
            id="instacaption"
            rows={4}
            maxLength={2200}
            ref={field}
            value={caption}
            onChange={(ev) => {
              tell("");
              const next = { ...draft, caption: ev.target.value };
              set(next);
              if (cloud) {
                clearTimeout(timed.current);
                timed.current = setTimeout(() => void persist(next), 700);
                try {
                  remember({ type: "postDraft", event: e.id, postDraft: next });
                } catch {
                  tell(
                    "Browser storage full. Keep this page open until saved.",
                  );
                }
              }
            }}
            onBlur={() => {
              if (draft.caption !== e.book.postDraft?.caption)
                update({ caption });
            }}
          />
          <div className="bar postActions">
            <button disabled={!caption} className="soft" onClick={copy}>
              Copy caption
            </button>
            <button
              disabled={!image}
              className="primary"
              onClick={() => image && save(image.url, `${appName}-post`)}
            >
              <I n="download" />
              Save image
            </button>
          </div>
          {canShare && (
            <button className="primary" disabled={!image} onClick={share}>
              <I n="share" />
              Share image
            </button>
          )}
          <small role="status">
            {feedback ||
              "Copy your caption, then paste it when you post the image on Instagram."}
          </small>
        </div>
        {picker && (
          <PhotoPicker
            photos={pool}
            selected={ids}
            single={single}
            close={() => show(false)}
            apply={(photos) => {
              show(false);
              update({ photos });
            }}
          />
        )}
      </div>
    );
  };
  return (
    <>
      {projects(draft)}
      {content()}
    </>
  );
}
