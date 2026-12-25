import {
  canExportWatermarkFree,
  selectedPhotoEvents,
} from "./lib/entitlements";
import { useState, useEffect, useRef } from "react";
import { uid, type View, type EventData } from "./domain";
import { postNeedsWatermark, type Project } from "./design";
import { BookActions } from "./Reader";
import { loadImages, sources, paintSheet } from "./art";
import type { Send } from "./Upload";
import { I, Modal } from "./ui";
import { EventChooser } from "./EventChooser";
import { Workshop } from "./Workshop";
import "./library.css";

function Cover({
  project,
  events,
  data,
}: {
  project: Project;
  events: EventData[];
  data: View;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const page = project.pages[0];
  const watermark = data.cloud
    ? !canExportWatermarkFree(
        data.user,
        selectedPhotoEvents(project.pages, events),
      )
    : project.kind === "Post" &&
      postNeedsWatermark(project.pages, events, data.plan.tier);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    let active = true;
    paintSheet(ctx, page, new Map(), watermark, false);
    const urls = sources(page, events, true);
    loadImages(urls)
      .then((images) => {
        if (active) paintSheet(ctx, page, images, watermark, false);
      })
      .catch(() => {
        /* Keep the paper and text when a thumbnail is unavailable. */
      });
    return () => {
      active = false;
    };
  }, [page, events, watermark]);
  return (
    <div
      className={
        "coverPreview " + (project.kind === "Scrapbook" ? "bound" : "print")
      }
    >
      <canvas ref={ref} width="400" height="500" aria-hidden />
    </div>
  );
}
function EmptyLibrary() {
  return (
    <svg className="emptyArt" aria-hidden viewBox="0 0 230 150" fill="none">
      <ellipse cx="118" cy="134" rx="90" ry="7" fill="#59412b" opacity=".08" />
      <g transform="rotate(-10 92 80)">
        <rect x="45" y="17" width="97" height="116" rx="7" fill="#153c31" />
        <rect x="49" y="20" width="91" height="110" rx="5" fill="#e2cdaa" />
        <rect x="45" y="12" width="97" height="113" rx="7" fill="#2b6552" />
        <path stroke="#194739" strokeWidth="2" d="M58 13v111" />
        <path stroke="#7ba28a" strokeDasharray="2 3" d="M64 14v110" />
        <path
          d="M78 95c7-20 4-44 41-53-6 17-12 29-30 31 20-6 20 5 33 0-7 20-29 9-38 8l-4 15M84 75Q59 48 86 36q8 21-2 39"
          fill="#ead592"
        />
        <path fill="#df754a" d="M105 124h14v18l-7-5-7 5z" />
      </g>
      <g transform="rotate(12 150 91)">
        <rect
          x="111"
          y="44"
          width="78"
          height="90"
          rx="2"
          fill="#4e3424"
          opacity=".14"
        />
        <rect
          x="113"
          y="41"
          width="78"
          height="90"
          rx="2"
          fill="#fffef9"
          stroke="#dfd8c5"
        />
        <path fill="#b8d6d9" d="M120 48h64v63h-64z" />
        <circle cx="162" cy="66" r="10" fill="#ed864e" />
        <path d="M120 92l22-23 40 42h-62" fill="#6c9281" />
        <path d="M120 101q26 0 64-23v33h-64z" fill="#245646" />
        <path fill="#efd095" opacity=".85" d="M129 36l42-4 1 15-42 4z" />
      </g>
      <path
        stroke="#d36140"
        strokeWidth="3.5"
        strokeLinecap="round"
        d="M155 25l4-11m9 16 11-8m-2 16 11-1M22 92l-9-4m9 14-9 2"
      />
    </svg>
  );
}
const filters = ["All", "Scrapbooks", "Posts"] as const;
export function Library({
  data,
  send,
  back,
}: {
  data: View;
  send: Send;
  back: () => void;
}) {
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [create, start] = useState(false);
  const [draft, pick] = useState<Project>();
  const [active, open] = useState<Project>();
  const [expanded, expand] = useState("");
  const library = data.user.projects ?? [];
  const projects = library.filter(
    (p) => filter === "All" || filter === p.kind + "s",
  );
  return (
    <main className="library">
      <div className="row">
        <button className="link" onClick={back}>
          <I n="left" />
          Your events
        </button>
        <small>
          <I n="lock" s={14} />
          Only you
        </small>
      </div>
      <div className="row libraryTitle">
        <h1>My projects</h1>
        <button className="primary" onClick={() => start(true)}>
          <I n="plus" s={17} />
          Create new
        </button>
      </div>
      <nav className="libraryTabs" aria-label="Project type">
        {filters.map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </nav>
      {projects.length ? (
        <div className="libraryGrid">
          {projects.map((p) => (
            <article key={p.id}>
              <button
                className="projectTile"
                aria-label={"Open " + p.title}
                aria-expanded={
                  p.kind === "Scrapbook" ? expanded === p.id : undefined
                }
                onClick={() =>
                  p.kind === "Scrapbook"
                    ? expand(expanded === p.id ? "" : p.id)
                    : open(p)
                }
              >
                <Cover project={p} events={data.events} data={data} />
                <small>
                  <I n={p.kind === "Post" ? "camera" : "book"} s={14} />
                  {p.kind} · {p.pages.length}{" "}
                  {p.pages.length === 1 ? "page" : "pages"}
                </small>
                <strong>{p.title}</strong>
              </button>
              {p.kind === "Scrapbook" && expanded === p.id && (
                <BookActions
                  book={p}
                  events={data.events}
                  edit={() => open(p)}
                />
              )}
              <button
                className="tileDelete"
                aria-label={"Delete " + p.title}
                title="Delete project"
                onClick={() => {
                  if (
                    confirm(
                      "Delete “" + p.title + "”? Your event photos will stay.",
                    )
                  )
                    void send({ type: "deleteProject", id: p.id });
                }}
              >
                <I n="x" s={16} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="emptyLibrary">
          <EmptyLibrary />
          <h2>
            {filter === "All"
              ? "Your first blank page awaits"
              : "No " + filter.toLowerCase() + " yet"}
          </h2>
          <p>
            Choose <strong>Create new</strong>, select your events and build a
            scrapbook or post one page at a time.
          </p>
        </div>
      )}
      {create && (
        <Modal title="Create new" close={() => start(false)}>
          {(["Scrapbook", "Post"] as const).map((kind) => (
            <button
              key={kind}
              className="kindChoice"
              aria-label={kind}
              onClick={() => {
                start(false);
                pick({
                  fromScratch: true,
                  id: uid(),
                  kind,
                  events: [],
                  pages: [],
                  title: "Untitled " + kind.toLowerCase(),
                  caption: "",
                });
              }}
            >
              <I n={kind === "Post" ? "camera" : "book"} s={27} />
              <span>
                {kind}
                <small>
                  {kind === "Post"
                    ? "A single image or a carousel with a caption"
                    : "A book with as many pages as you like"}
                </small>
              </span>
              <I n="right" s={16} />
            </button>
          ))}
        </Modal>
      )}
      {draft && (
        <EventChooser
          data={data}
          project={draft}
          close={() => {
            pick(undefined);
            start(true);
          }}
          apply={(p) => {
            pick(undefined);
            if (filter !== "All")
              setFilter(p.kind === "Post" ? "Posts" : "Scrapbooks");
            open(p);
          }}
        />
      )}
      {active && (
        <Workshop
          data={data}
          send={send}
          initial={active}
          start={0}
          close={() => open(undefined)}
        />
      )}
    </main>
  );
}
