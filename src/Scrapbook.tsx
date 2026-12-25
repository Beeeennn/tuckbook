import { appName } from "../mobile/shared/brand";
import { watermarkNote } from "./lib/entitlements";
import { ScrapbookCrop } from "./ScrapbookCrop";
import { PhotoImage } from "./PhotoImage";
import { native, post } from "./native";
import { useEffect, useRef, useState } from "react";
import { cover, type EventData, type Book, type Photo } from "./domain";
import { Btn, Modal, I, save } from "./ui";
import { bookSheet, templates } from "./design";
import { jpeg } from "./art";
async function render(
  e: EventData,
  b: Book,
  photos: Photo[],
  page: number,
  hd: boolean,
  story = false,
  exporting = false,
) {
  return jpeg(
    bookSheet({ ...e, book: b }, page, photos),
    [e],
    exporting ? (hd ? 2160 : 1080) : 850,
    !hd && exporting,
    story,
  );
}
export function Scrapbook({
  hd,
  projects,
  e,
  update,
  upgrade,
}: {
  projects: (index: number) => React.ReactNode;
  hd: boolean;
  e: EventData;
  update: (b: Book) => void;
  upgrade: () => void;
}) {
  const canStyle = hd || !!e.planTier;
  const b = e.book,
    [index, set] = useState(0),
    [slot, select] = useState(-1),
    [modal, show] = useState(""),
    [src, image] = useState(""),
    [story, tall] = useState(false),
    [selected, pick] = useState<number[]>([]),
    [busy, wait] = useState(false);
  const start = useRef(0),
    fav = cover(e),
    photos = b.order
      .map((id) => e.photos.find((p) => p.id === id))
      .filter((p): p is Photo => !!p);
  const pages = 1 + Math.ceil(photos.length / 4),
    page = Math.min(index, pages - 1);
  const group = (n: number) => (n ? photos.slice((n - 1) * 4, n * 4) : [fav!]);
  const current = group(page),
    photo = current[slot],
    signature = JSON.stringify([
      e.title,
      e.city,
      e.date,
      e.end,
      e.country,
      b,
      hd,
      page,
      fav?.id,
    ]);
  const frames = bookSheet(e, page, current).items.filter((i) => i.photos);
  const frame = frames[slot];
  const cropEditor = photo && frame && (
    <ScrapbookCrop
      key={photo.id + "-" + page + "-" + b.template}
      item={frame}
      src={photo.url}
      paper={b.bg}
      editCaption={page !== 0}
      apply={(crop, caption) => {
        if (page === 0)
          update({ ...b, coverCrops: { ...b.coverCrops, [photo.id]: crop } });
        else
          update({
            ...b,
            styles: { ...b.styles, [photo.id]: { ...crop, caption } },
          });
        select(-1);
        show("");
      }}
    />
  );
  function openCrop(i: number) {
    select(i);
    show("Crop & resize");
  }
  useEffect(() => {
    let active = true;
    if (fav)
      render(e, b, current, page, hd).then((s) => {
        if (active) image(s);
      });
    return () => {
      active = false;
    };
  }, [signature]);
  function jump(n: number) {
    set(Math.max(0, Math.min(n, pages - 1)));
    select(-1);
  }
  function change(i: number) {
    if (slot < 0 || slot === i) {
      select(i === slot ? -1 : i);
      return;
    }
    const order = [...b.order],
      a = (page - 1) * 4 + i,
      c = (page - 1) * 4 + slot;
    [order[a], order[c]] = [order[c], order[a]];
    update({ ...b, order });
    select(-1);
  }
  async function output(share = false) {
    wait(true);
    try {
      const files: File[] = [];
      for (const n of selected) {
        const url = await render(e, b, group(n), n, hd, story, true);
        if (share && native) post({ type: "share", url });
        else if (share)
          files.push(
            new File([await (await fetch(url)).blob()], `${appName}-${n}.jpg`, {
              type: "image/jpeg",
            }),
          );
        else save(url, `${appName}-${n}`);
      }
      if (share && !native) await navigator.share({ files });
      show("");
    } catch {
      alert("Sharing unavailable. Try saving instead.");
    } finally {
      wait(false);
    }
  }
  const content = () => {
    if (!fav)
      return (
        <p>
          No included photos yet. Add or re-include a photo to start your book.
        </p>
      );
    return (
      <div className="studio">
        <div className="paper">
          <div
            className="bookPreview"
            onTouchStart={(ev) => (start.current = ev.touches[0].clientX)}
            onTouchEnd={(ev) => {
              const d = ev.changedTouches[0].clientX - start.current;
              if (Math.abs(d) > 35) jump(page + (d < 0 ? 1 : -1));
            }}
          >
            <PhotoImage
              src={src || undefined}
              alt={page ? "Page " + page : "Your cover"}
            />
            {e.editable &&
              frames.map((it, i) => (
                <button
                  key={it.id}
                  className="cropTarget"
                  aria-label={
                    page ? "Crop photo " + (i + 1) : "Crop cover photo"
                  }
                  style={{
                    left: (it.x - it.w / 2) / 10 + "%",
                    top: (it.y - it.h / 2) / 12.5 + "%",
                    width: it.w / 10 + "%",
                    height: it.h / 12.5 + "%",
                    transform: "rotate(" + it.angle + "deg)",
                  }}
                  onClick={() => openCrop(i)}
                >
                  <span>
                    <I n="crop" s={17} />
                  </span>
                </button>
              ))}
          </div>
          <div className="bar">
            <Btn label="Previous page" n="left" go={() => jump(page - 1)} />
            {page ? "Page " + page : "Cover"} / {pages - 1}{" "}
            <Btn label="Next page" n="right" go={() => jump(page + 1)} />
          </div>
        </div>
        <div className="tools">
          <h2>Your scrapbook</h2>
          <small>
            <I n="lock" s={14} /> Only you can see these edits
          </small>
          {!e.editable ? (
            <p>Preview · Editing opens when the host closes uploads.</p>
          ) : (
            <>
              <h3>Page style</h3>
              <div className="choices">
                {templates.map((t, i) => (
                  <button
                    key={t}
                    className={b.template === i ? "primary" : "soft"}
                    onClick={() => {
                      if (i > 1 && !canStyle) return upgrade();
                      update({ ...b, template: i });
                      if (!page) jump(1);
                    }}
                  >
                    {t}
                    {i > 1 && !canStyle && <I n="lock" s={14} />}
                  </button>
                ))}
              </div>
              {canStyle ? (
                <div className="bar">
                  {["#fff9ec", "#e3ecdc", "#f6ded4", "#dceafa", "#ffffff"].map(
                    (bg) => (
                      <button
                        key={bg}
                        aria-label={"Paper " + bg}
                        style={{ background: bg }}
                        className="swatch"
                        onClick={() => update({ ...b, bg })}
                      >
                        {b.bg === bg && <I n="check" s={15} />}
                      </button>
                    ),
                  )}
                  <select
                    aria-label="Title font"
                    value={b.font}
                    onChange={(ev) => update({ ...b, font: ev.target.value })}
                  >
                    {["Georgia", "Arial", "Segoe Print", "Courier New"].map(
                      (f) => (
                        <option key={f}>{f}</option>
                      ),
                    )}
                  </select>
                </div>
              ) : (
                <button className="link" onClick={upgrade}>
                  Unlock paper colours and fonts
                </button>
              )}
              {page === 0 ? (
                <>
                  <button className="soft" onClick={() => openCrop(0)}>
                    <I n="crop" s={16} />
                    Crop &amp; resize cover
                  </button>
                  <p>Choose a favourite in Explore to change your covers.</p>
                </>
              ) : (
                <>
                  <label>
                    Page caption
                    <input
                      key={page}
                      maxLength={90}
                      defaultValue={b.captions[page]}
                      onBlur={(ev) =>
                        update({
                          ...b,
                          captions: { ...b.captions, [page]: ev.target.value },
                        })
                      }
                    />
                  </label>
                  <p>
                    Tap a page photo to crop or resize it. Pick two thumbnails
                    to swap.
                  </p>
                  <div className="strip">
                    {current.map((p, i) => (
                      <button
                        key={p.id}
                        aria-label={"Edit photo " + (i + 1)}
                        onClick={() => change(i)}
                        className={slot === i ? "selected" : ""}
                      >
                        <PhotoImage src={p.thumb} />
                      </button>
                    ))}
                  </div>
                  {!modal && cropEditor}
                </>
              )}
            </>
          )}
          <button
            className="primary"
            onClick={() => {
              pick([page]);
              show("Export pages");
            }}
          >
            <I n="share" />
            Export pages
          </button>
          <button className="soft" onClick={() => show("Order Printed Book")}>
            Order Printed Book
          </button>
        </div>
        {modal && (
          <Modal
            title={modal}
            close={() => {
              if (modal === "Crop & resize") select(-1);
              show("");
            }}
          >
            {modal === "Crop & resize" ? (
              cropEditor
            ) : modal === "Export pages" ? (
              <>
                <select
                  aria-label="Export size"
                  value={Number(story)}
                  onChange={(ev) => tall(ev.target.value === "1")}
                >
                  <option value="0">Post · 4:5</option>
                  <option value="1">Story / TikTok · 9:16</option>
                </select>
                <div className="choices">
                  {Array.from({ length: pages }, (_, n) => (
                    <button
                      key={n}
                      className={selected.includes(n) ? "primary" : "soft"}
                      onClick={() =>
                        pick(
                          selected.includes(n)
                            ? selected.filter((x) => x !== n)
                            : [...selected, n].sort((a, b) => a - b),
                        )
                      }
                    >
                      {n ? "Page " + n : "Cover"}
                    </button>
                  ))}
                </div>
                <p>
                  {hd
                    ? "HD · No watermark"
                    : e.planTier
                      ? watermarkNote
                      : `Standard · ${appName} watermark`}
                </p>
                <button
                  className="primary"
                  disabled={busy || !selected.length}
                  onClick={() => output()}
                >
                  Save images
                </button>
                {(native || typeof navigator.share === "function") && (
                  <button
                    className="soft"
                    disabled={
                      !selected.length ||
                      busy ||
                      (native && selected.length > 1)
                    }
                    onClick={() => output(true)}
                  >
                    Share
                  </button>
                )}
              </>
            ) : (
              <>
                <p>Coming soon</p>
                <button
                  className="primary"
                  disabled={b.interest}
                  onClick={() => update({ ...b, interest: true })}
                >
                  {b.interest ? "Interest saved" : "Notify me"}
                </button>
              </>
            )}
          </Modal>
        )}
      </div>
    );
  };
  return (
    <>
      {projects(page)}
      {content()}
    </>
  );
}
