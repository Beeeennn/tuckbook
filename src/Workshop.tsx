import { appName } from "../mobile/shared/brand";
import {
  canExportWatermarkFree,
  selectedPhotoEvents,
  watermarkNote,
} from "./lib/entitlements";
import { PhotoImage } from "./PhotoImage";
import { ScrapbookCrop } from "./ScrapbookCrop";
import { useState, useRef, useEffect } from "react";
import { cloud, remember } from "./cloud";
import { uid, canEditPage, type View, type EventData } from "./domain";
import {
  cleanProject,
  postNeedsWatermark,
  scrapbookPageHD,
  fieldText,
  piece,
  postPhotos,
  rebind,
  type Project,
  type Sheet,
  type Piece,
  type PieceType,
} from "./design";
import { CanvasEditor, resize } from "./CanvasEditor";
import { jpeg } from "./art";
import { I, Modal, save } from "./ui";
import type { Send } from "./Upload";
import { EventChooser } from "./EventChooser";

const toolPaths: Partial<Record<PieceType, string>> = {
  Polaroid: "M3 2h18v20H3z M6 5h12v11H6z M10 19h4",
  "Film across":
    "M1 4h22v16H1z M1 8h22M1 16h22M8 8v8M16 8v8 M5 6h1m5 0h1m5 0h1M5 18h1m5 0h1m5 0h1",
  "Film down":
    "M4 1h16v22H4z M8 1v22M16 1v22M8 8h8M8 16h8 M6 5v1m0 5v1m0 5v1M18 5v1m0 5v1m0 5v1",
  Text: "M4 7V4h16v3M12 4v16M8 20h8",
  Tape: "M2 10l16-7 3 2-1 2 2 2-1 2 2 2-17 7-2-2 1-2-2-1 1-2z M7 8l3 9m2-11 3 9",
  Star: "M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z",
  Square: "M4 4h16v16H4z",
  Circle: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
  Sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  Pen: "M3 21l2-6L18 2l4 4L9 19z M5 15l4 4M15 5l4 4",
  String:
    "M6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 15a2 2 0 1 1-4 0 2 2 0 1 1 4 0M4 8c0 16 15 16 10 4C11 5 5 19 18 15",
};
function ToolIcon({ type }: { type: PieceType }) {
  if (type === "Photo" || type === "Heart" || type === "Date")
    return (
      <I
        s={17}
        n={type === "Photo" ? "photo" : type === "Heart" ? "heart" : "calendar"}
      />
    );
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      strokeWidth="1.7"
      stroke="currentColor"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={toolPaths[type]} />
    </svg>
  );
}
const fonts = [
  "Georgia",
  "Arial",
  "Courier New",
  "Segoe Print",
  "Comic Sans MS",
  "Impact",
  "cursive",
  "monospace",
];
const tools: PieceType[] = [
  "Photo",
  "Polaroid",
  "Film across",
  "Film down",
  "Text",
  "Date",
  "Tape",
  "Heart",
  "Star",
  "Circle",
  "Square",
  "Sun",
  "Pen",
  "String",
];
function newItem(type: PieceType, e: EventData, colour: string, used: number) {
  const item = (w: number, h: number, extra: Partial<Piece> = {}) =>
    piece(uid(), type, 500, 625, w, h, { colour, ...extra });
  const pool = postPhotos(e),
    photos = Array.from(
      { length: 3 },
      (_, k) => pool[(used + k) % pool.length]?.id ?? "",
    );
  switch (type) {
    case "Photo":
    case "Polaroid":
      return item(390, type === "Photo" ? 390 : 450, {
        source: e.id,
        photos: photos.slice(0, 1),
        angle: type === "Photo" ? 0 : -6,
      });
    case "Film across":
      return item(880, 275, { source: e.id, photos });
    case "Film down":
      return item(275, 880, { source: e.id, photos });
    case "Text":
      return item(680, 64, { text: "Our memories", font: "Georgia" });
    case "Date":
      return item(540, 48, {
        text: fieldText("date", e),
        field: "date",
        font: "Courier New",
      });
    case "Tape":
      return item(280, 75, { angle: -9, colour: "#d9b471" });
    default:
      return item(180, 180);
  }
}
type Props = {
  initial: Project;
  start: number;
  data: View;
  send: Send;
  close: () => void;
};
export function Workshop({ initial, start, data, send, close }: Props) {
  const [draft, set] = useState(initial),
    [saved, mark] = useState<Project | undefined>(
      data.user.projects?.find((p) => p.id === initial.id),
    );
  const [back, history] = useState<Project[]>([]),
    [forward, future] = useState<Project[]>([]);
  const [index, jump] = useState(start),
    [selected, select] = useState("");
  const [tool, mode] = useState("Move"),
    [colour, ink] = useState("#bf4f31"),
    [size, width] = useState(8);
  const [first, pin] = useState(""),
    [modal, show] = useState(""),
    [slot, frame] = useState(0);
  const [source, choose] = useState(""),
    [name, rename] = useState("");
  const [busy, wait] = useState(false),
    [notice, say] = useState("");
  const project = cleanProject(draft, data.events),
    dev = data.user.developer;
  const events = project.events.flatMap(
    (id) => data.events.find((e) => e.id === id) ?? [],
  );
  const n = Math.min(index, project.pages.length - 1),
    page = project.pages[n];
  const base = events.find((e) => e.id === page?.event);
  const allowed = events.filter((e) => canEditPage(e, data));
  const event = allowed.find((e) => e.id === source) ?? base;
  const item = page?.items.find((i) => i.id === selected);
  const dirty = saved !== draft;
  const [auto, setAuto] = useState("");
  const latest = useRef(draft);
  latest.current = draft;
  const saveRef = useRef(send);
  saveRef.current = send;
  useEffect(() => {
    if (!cloud || !dirty) return;
    const action = { type: "saveProject", project };
    try {
      remember(action);
      setAuto("Saving…");
    } catch {
      setAuto("Browser storage full");
    }
    const timer = setTimeout(async () => {
      const ok = await saveRef.current(action);
      if (latest.current !== draft) return;
      if (ok) mark(draft);
      setAuto(ok ? "Saved privately" : "Sync paused");
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, dirty]);
  const toolsPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = toolsPanel.current;
    if (!panel) return;
    const inspector = panel.querySelector(".inspector");
    if (inspector && tool === "Move") {
      panel.scrollTop +=
        inspector.getBoundingClientRect().top -
        panel.getBoundingClientRect().top -
        5;
    } else if (tool !== "Move") {
      const controls = panel.querySelector(".drawingControls");
      if (controls)
        panel.scrollTop +=
          controls.getBoundingClientRect().bottom -
          panel.getBoundingClientRect().bottom +
          54;
    } else if (!selected) panel.scrollTop = 0;
  }, [selected, tool, n]);
  function exit() {
    if (cloud) {
      if (dirty) void send({ type: "saveProject", project });
      close();
      return;
    }
    if (
      !busy &&
      (!dirty || confirm("Discard unsaved changes to this project?"))
    )
      close();
  }
  function reset() {
    frame(0);
    select("");
    mode("Move");
    pin("");
    choose("");
    say("");
  }
  function go(i: number) {
    jump(i);
    reset();
  }
  function edit(p: Project) {
    history([...back.slice(-39), draft]);
    future([]);
    set(p);
    say("");
  }
  function change(s: Sheet) {
    edit({
      ...project,
      pages: project.pages.map((p) => (p.id === s.id ? s : p)),
    });
  }
  function update(p: Partial<Piece>) {
    change({
      ...page,
      items: page.items.map((i) => (i.id === selected ? { ...i, ...p } : i)),
    });
  }
  function insert(p: Piece) {
    frame(0);
    change({ ...page, items: [...page.items, p] });
    select(p.id);
    mode("Move");
    pin("");
  }
  function add(type: PieceType) {
    if (!event) return;
    if (project.fromScratch && (type === "Photo" || type === "Polaroid")) {
      show(type);
      return;
    }
    if (type === "Pen" || type === "String") {
      mode(tool === type ? "Move" : type);
      select("");
      pin("");
      return;
    }
    const used = page.items
      .filter((i) => i.source === event.id)
      .reduce((sum, i) => sum + (i.photos?.length ?? 0), 0);
    insert(newItem(type, event, colour, used));
  }
  function connect(p: Piece) {
    if (!first || first === p.id) {
      pin(p.id);
      select(p.id);
      return;
    }
    insert(
      piece(uid(), "String", 500, 625, 1, 1, {
        colour,
        size,
        ends: [first, p.id],
      }),
    );
  }
  async function persist() {
    wait(true);
    try {
      if (await send({ type: "saveProject", project })) {
        set(project);
        mark(project);
        say("Saved in My projects");
      }
    } finally {
      wait(false);
    }
  }
  const photoEvents = selectedPhotoEvents(project.pages, events);
  const cloudClear = canExportWatermarkFree(data.user, photoEvents);
  const markPost = cloud
    ? !cloudClear
    : project.kind === "Post" &&
      postNeedsWatermark(project.pages, events, data.plan.tier);
  const isHD = (s: Sheet) =>
    cloud
      ? cloudClear
      : project.kind === "Post"
        ? !markPost
        : scrapbookPageHD(s, events, data.plan.tier);
  async function output(all: boolean, story: boolean) {
    wait(true);
    try {
      for (const s of all ? project.pages : [page]) {
        const hd = isHD(s);
        const url = await jpeg(s, events, hd ? 2160 : 1080, !hd, story);
        save(url, `${appName}-${project.kind}-${project.pages.indexOf(s) + 1}`);
      }
      show("");
      say("Export ready");
    } catch {
      say("Couldn’t export. Check your photos and try again.");
      show("");
    } finally {
      wait(false);
    }
  }
  if (!page || !base || !event)
    return (
      <Modal title="Project unavailable" close={close}>
        <p>You no longer have access to these events.</p>
      </Modal>
    );
  const editable =
    canEditPage(base, data) &&
    page.items.every(
      (i) => !i.source || allowed.some((e) => e.id === i.source),
    );
  const adding = modal === "Photo" || modal === "Polaroid" ? modal : undefined;
  const photoEvent = adding ? event : events.find((e) => e.id === item?.source);
  const cropPhoto = photoEvent?.photos.find(
    (p) => p.id === item?.photos?.[slot],
  );
  const properties = item && tool === "Move" && editable;
  const closeModal = () => show("");
  const currentColour = properties && !item.photos ? item.colour : colour;
  const colourPicker = (
    <label className="colourControl">
      Colour
      <input
        type="color"
        value={currentColour}
        onChange={(ev) => {
          ink(ev.target.value);
          if (properties && !item.photos) update({ colour: ev.target.value });
        }}
      />
    </label>
  );
  return (
    <Modal title={project.kind + " editor"} close={exit} wide>
      <div className="workshop">
        <div className="row projectHeader">
          <input
            value={project.title}
            maxLength={96}
            onChange={(ev) => edit({ ...project, title: ev.target.value })}
            aria-label="Project name"
          />
          <button
            className="primary"
            disabled={busy || !project.title.trim()}
            onClick={persist}
          >
            {!dirty ? "Saved" : "Save project"}
          </button>
        </div>
        <div className="workGrid">
          <div className="workStage">
            <div className="row workNav">
              <button
                className="icon"
                disabled={!n}
                aria-label="Previous project page"
                onClick={() => go(n - 1)}
              >
                <I n="left" />
              </button>
              <select
                aria-label="Project page"
                value={n}
                onChange={(ev) => go(+ev.target.value)}
              >
                {project.pages.map((s, k) => (
                  <option value={k} key={s.id}>
                    {k + 1} / {project.pages.length} ·{" "}
                    {events.find((e) => e.id === s.event)?.title}
                  </option>
                ))}
              </select>
              <button
                className="icon"
                disabled={n === project.pages.length - 1}
                aria-label="Next project page"
                onClick={() => go(n + 1)}
              >
                <I n="right" />
              </button>
              {editable && (
                <button
                  className="icon newPage"
                  title="Add a blank page"
                  aria-label="+ Blank page"
                  onClick={() => {
                    const pages = [...project.pages];
                    pages.splice(n + 1, 0, {
                      id: uid(),
                      event: event.id,
                      bg: page.bg,
                      items: [],
                    });
                    edit({ ...project, pages });
                    go(n + 1);
                  }}
                >
                  <I n="plus" s={18} />
                  <span>Page</span>
                </button>
              )}
            </div>
            <CanvasEditor
              key={page.id}
              watermark={markPost}
              {...{
                page,
                events,
                selected,
                select: (id: string) => {
                  if (id !== selected) frame(0);
                  select(id);
                },
                change,
                tool,
                colour,
                size,
                editable,
                connect,
              }}
              replace={(p, k) => {
                select(p.id);
                frame(k);
                show("Replace photo");
              }}
            />
            <div className="row editHistory">
              <button
                disabled={!back.length}
                onClick={() => {
                  future([draft, ...forward]);
                  set(back.at(-1)!);
                  history(back.slice(0, -1));
                  reset();
                }}
              >
                ↶ Undo
              </button>
              <small role="status">
                {notice ||
                  (cloud && auto) ||
                  (dev
                    ? "Developer mode"
                    : dirty
                      ? "Private draft"
                      : "Only you")}
              </small>
              <button
                disabled={!forward.length}
                onClick={() => {
                  history([...back, draft]);
                  set(forward[0]);
                  future(forward.slice(1));
                  reset();
                }}
              >
                Redo ↷
              </button>
            </div>
          </div>
          <div className="workTools" ref={toolsPanel}>
            <div className="row">
              <button className="soft" onClick={() => show("Add events")}>
                <I n="plus" s={15} />
                Add events ({events.length})
              </button>
              <button className="soft" onClick={() => show("Export")}>
                <I n="download" s={16} />
                Export
              </button>
            </div>
            {!editable ? (
              <p>
                <I n="lock" s={15} /> This page uses free events. Upgrade those
                events or choose Plus or Pro in Settings to edit across all
                events.
              </p>
            ) : (
              <>
                {allowed.length > 1 && (
                  <label>
                    Use photos and dates from
                    <select
                      aria-label="Source event"
                      value={event.id}
                      onChange={(ev) => choose(ev.target.value)}
                    >
                      {allowed.map((e) => (
                        <option value={e.id} key={e.id}>
                          {e.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="row">
                  <h3>Add to page</h3>
                  <button className="link" onClick={() => show("Presets")}>
                    Presets
                  </button>
                </div>
                <div className="artTools">
                  {tools.map((t) => (
                    <button
                      key={t}
                      aria-pressed={tool === t}
                      onClick={() => add(t)}
                    >
                      <ToolIcon type={t} />
                      {t === "Film across"
                        ? "Film ↔"
                        : t === "Film down"
                          ? "Film ↕"
                          : t}
                    </button>
                  ))}
                </div>
                {tool !== "Move" ? (
                  <>
                    <div className="row drawingControls">
                      {colourPicker}
                      <label>
                        Width
                        <input
                          type="range"
                          min={2}
                          max={35}
                          value={size}
                          onChange={(ev) => width(+ev.target.value)}
                        />
                      </label>
                      <button className="primary" onClick={reset}>
                        Done
                      </button>
                    </div>
                    <small>
                      {tool === "Pen"
                        ? "Draw on the page. Tap Done to move your marks."
                        : first
                          ? "Tap another photo to attach the string."
                          : "Tap the first photo to pin a string."}
                    </small>
                  </>
                ) : (
                  <>
                    <small>
                      Drag to move. Pinch and twist with two fingers, or drag
                      the corner to resize and top handle to rotate. Tap a photo
                      to crop, resize or replace it.
                    </small>
                    <select
                      aria-label="Layers"
                      value={item?.id ?? ""}
                      onChange={(ev) => {
                        frame(0);
                        select(ev.target.value);
                      }}
                    >
                      <option value="">Select a layer</option>
                      {[...page.items].reverse().map((i, k) => (
                        <option key={i.id} value={i.id}>
                          {page.items.length - k} · {i.type}
                          {i.text ? " · " + i.text.slice(0, 32) : ""}
                        </option>
                      ))}
                    </select>
                    {properties && (
                      <div className="inspector">
                        <div className="row">
                          <strong>{item.type}</strong>
                          <button className="link" onClick={() => select("")}>
                            Deselect
                          </button>
                        </div>
                        {item.text !== undefined && (
                          <>
                            <textarea
                              aria-label="Layer text"
                              value={item.text}
                              maxLength={400}
                              rows={2}
                              onChange={(ev) =>
                                update({
                                  text: ev.target.value,
                                  field: undefined,
                                })
                              }
                            />
                            <div className="row">
                              <select
                                aria-label="Font"
                                value={item.font}
                                onChange={(ev) =>
                                  update({ font: ev.target.value })
                                }
                              >
                                {fonts.map((f) => (
                                  <option key={f}>{f}</option>
                                ))}
                              </select>
                              <button
                                className="soft"
                                aria-pressed={!!item.bold}
                                onClick={() => update({ bold: !item.bold })}
                              >
                                Bold
                              </button>
                            </div>
                          </>
                        )}
                        {item.photos ? (
                          <>
                            {item.photos.length > 1 && (
                              <select
                                aria-label="Film frame"
                                value={slot}
                                onChange={(ev) => frame(+ev.target.value)}
                              >
                                {item.photos.map((_, k) => (
                                  <option key={k} value={k}>
                                    Frame {k + 1}
                                  </option>
                                ))}
                              </select>
                            )}
                            {cropPhoto && (
                              <button
                                className="primary"
                                onClick={() => show("Crop & resize")}
                              >
                                <I n="crop" s={16} />
                                Crop &amp; resize
                              </button>
                            )}
                            <button
                              className="link"
                              onClick={() => show("Replace photo")}
                            >
                              Replace photo &middot; {photoEvent?.title}
                            </button>
                          </>
                        ) : (
                          colourPicker
                        )}
                        {!item.ends && (
                          <>
                            <label>
                              Size
                              <input
                                type="range"
                                min="32"
                                max="1700"
                                value={Math.max(item.w, item.h)}
                                onChange={(ev) =>
                                  update(
                                    resize(
                                      item,
                                      +ev.target.value /
                                        Math.max(item.w, item.h),
                                    ),
                                  )
                                }
                              />
                            </label>
                            <label>
                              Rotation
                              <input
                                type="range"
                                min="-180"
                                max="180"
                                value={(((item.angle % 360) + 540) % 360) - 180}
                                onChange={(ev) =>
                                  update({ angle: +ev.target.value })
                                }
                              />
                            </label>
                          </>
                        )}
                        <div className="row">
                          <button
                            onClick={() =>
                              change({
                                ...page,
                                items: [
                                  item,
                                  ...page.items.filter((p) => p !== item),
                                ],
                              })
                            }
                          >
                            To back
                          </button>
                          <button
                            onClick={() =>
                              change({
                                ...page,
                                items: [
                                  ...page.items.filter((p) => p !== item),
                                  item,
                                ],
                              })
                            }
                          >
                            To front
                          </button>
                          <button
                            className="danger"
                            onClick={() => {
                              change({
                                ...page,
                                items: page.items.filter(
                                  (p) =>
                                    p !== item && !p.ends?.includes(item.id),
                                ),
                              });
                              select("");
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
                <div className="row">
                  <label className="colourControl">
                    Paper
                    <input
                      type="color"
                      value={page.bg}
                      onChange={(ev) =>
                        change({ ...page, bg: ev.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="row">
                  <button
                    disabled={!n}
                    onClick={() => {
                      const pages = [...project.pages];
                      pages.splice(n, 1);
                      pages.splice(n - 1, 0, page);
                      edit({ ...project, pages });
                      go(n - 1);
                    }}
                  >
                    Move earlier
                  </button>
                  <button
                    className="danger"
                    disabled={project.pages.length === 1}
                    onClick={() => {
                      const pages = project.pages.filter((p) => p !== page);
                      edit({ ...project, pages });
                      go(Math.max(0, n - 1));
                    }}
                  >
                    Delete page
                  </button>
                </div>
                {dev && (
                  <button
                    className="soft"
                    onClick={() => {
                      rename("");
                      show("Save as preset");
                    }}
                  >
                    Save as preset
                  </button>
                )}
              </>
            )}

            {project.kind === "Post" && (
              <>
                <label htmlFor="projectCaption">Instagram caption</label>
                <textarea
                  id="projectCaption"
                  rows={4}
                  maxLength={2200}
                  value={project.caption}
                  onChange={(ev) =>
                    edit({ ...project, caption: ev.target.value })
                  }
                />
                <button
                  className="link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(project.caption);
                      say("Caption copied");
                    } catch {
                      (
                        document.getElementById(
                          "projectCaption",
                        ) as HTMLTextAreaElement
                      )?.select();
                      say("Select Copy");
                    }
                  }}
                >
                  Copy caption
                </button>
              </>
            )}
          </div>
        </div>
        {modal === "Add events" && (
          <EventChooser
            {...{ data, project }}
            close={closeModal}
            apply={(p) => {
              edit(p);
              if (project.fromScratch) {
                reset();
                choose(p.events[project.events.length]);
                say("Events added");
              } else go(project.pages.length);
              closeModal();
            }}
          />
        )}
        {modal === "Crop & resize" && item?.photos && cropPhoto && (
          <Modal title={modal} close={closeModal}>
            <ScrapbookCrop
              key={item.id + "-" + slot + "-" + cropPhoto.id}
              item={item}
              src={cropPhoto.url}
              slot={slot}
              paper={page.bg}
              apply={(crop) => {
                update({ crops: { ...item.crops, [slot]: crop } });
                closeModal();
              }}
            />
          </Modal>
        )}
        {(adding || (modal === "Replace photo" && item?.photos)) &&
          photoEvent && (
            <Modal
              title={adding ? "Choose photo" : "Edit photo"}
              close={closeModal}
            >
              {!adding && cropPhoto && (
                <button
                  className="primary"
                  onClick={() => show("Crop & resize")}
                >
                  <I n="crop" s={16} />
                  Crop &amp; resize
                </button>
              )}
              {!adding && <h3>Replace photo</h3>}
              {adding && allowed.length > 1 ? (
                <select
                  aria-label="Photos from"
                  value={event.id}
                  onChange={(ev) => choose(ev.target.value)}
                >
                  {allowed.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              ) : (
                <p>
                  {photoEvent.title}
                  {!adding && item?.photos && item.photos.length > 1
                    ? " · Frame " + (slot + 1)
                    : ""}
                </p>
              )}
              <div className="pinChoices postPicker">
                {postPhotos(photoEvent).map((p, k) => (
                  <button
                    key={p.id}
                    aria-label={"Choose photo " + (k + 1)}
                    aria-pressed={!adding && item?.photos?.[slot] === p.id}
                    onClick={() => {
                      if (adding)
                        insert({
                          ...newItem(adding, photoEvent, colour, 0),
                          photos: [p.id],
                        });
                      else if (item?.photos && item.photos[slot] !== p.id) {
                        const crops = { ...item.crops };
                        delete crops[slot];
                        update({
                          crops,
                          photos: item.photos.map((id, j) =>
                            j === slot ? p.id : id,
                          ),
                          style: undefined,
                        });
                      }
                      closeModal();
                    }}
                  >
                    <PhotoImage src={p.thumb} alt="" />
                  </button>
                ))}
              </div>
              {!postPhotos(photoEvent).length && (
                <p>No included photos here yet.</p>
              )}
            </Modal>
          )}
        {modal === "Save as preset" && (
          <Modal title={modal} close={closeModal}>
            <p>
              Reuse this layout with another event’s photos. Your custom text
              and drawings stay private.
            </p>
            <input
              aria-label="Preset name"
              placeholder="Preset name"
              maxLength={80}
              value={name}
              onChange={(ev) => rename(ev.target.value)}
            />
            <button
              className="primary"
              disabled={!name.trim()}
              onClick={async () => {
                if (
                  await send({
                    type: "savePreset",
                    preset: { id: uid(), title: name, page },
                  })
                ) {
                  closeModal();
                  say("Preset saved");
                }
              }}
            >
              Save preset
            </button>
          </Modal>
        )}
        {modal === "Presets" && (
          <Modal title="My presets" close={closeModal}>
            <p>
              Apply a layout with photos from {event.title}. You can undo the
              change.
            </p>
            {!data.user.presets?.length && (
              <small>
                Save a page as a preset in Developer mode to see it here.
              </small>
            )}
            {data.user.presets?.map((p) => (
              <div key={p.id} className="row">
                <button
                  className="link"
                  onClick={() => {
                    change({
                      ...rebind(p.page, event),
                      event: page.event,
                      id: page.id,
                    });
                    reset();
                    closeModal();
                  }}
                >
                  {p.title}
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm("Delete this preset?"))
                      void send({ type: "deletePreset", id: p.id });
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </Modal>
        )}
        {modal === "Export" && (
          <Modal title="Export project" close={closeModal}>
            <p>
              {cloud
                ? cloudClear
                  ? "Your export is watermark-free."
                  : photoEvents.length
                    ? watermarkNote
                    : `Exports without photos include a small ${appName} watermark.`
                : data.plan.tier !== "free"
                  ? "Your plan includes watermark-free HD exports for every page."
                  : project.kind === "Post"
                    ? markPost
                      ? `This post includes a ${appName} watermark. Add a photo from a paid event or choose Plus or Pro for HD without a watermark.`
                      : "A photo from a paid event makes this whole post watermark-free in HD."
                    : project.pages.every(isHD)
                      ? "HD · No watermark"
                      : `Pages using free events export at standard resolution with a ${appName} watermark. Plus and Pro unlock HD across all events.`}
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => output(false, false)}
            >
              Save this page · 4:5
            </button>
            <button
              className="soft"
              disabled={busy}
              onClick={() => output(false, true)}
            >
              Save story · 9:16
            </button>
            {project.pages.length > 1 && (
              <button
                className="soft"
                disabled={busy}
                onClick={() => output(true, false)}
              >
                Save all pages ({project.pages.length})
              </button>
            )}
          </Modal>
        )}
      </div>
    </Modal>
  );
}
