import { useState } from "react";
import { uid, canEditPage, type EventData, type View } from "./domain";
import { captions, type Project } from "./design";

import type { Send } from "./Upload";
import { I, Modal } from "./ui";
import { Workshop } from "./Workshop";
import { BookActions } from "./Reader";
import "./projects.css";

import { append, EventChooser } from "./EventChooser";
export function Projects({
  kind,
  index = 0,
  e,
  data,
  send,
}: {
  kind: Project["kind"];
  index?: number;
  e: EventData;
  data: View;
  send: Send;
}) {
  const [mode, show] = useState(""),
    [project, open] = useState<Project>();
  const [at, setAt] = useState(0);
  const [expanded, expand] = useState("");
  function editSaved(p: Project) {
    setAt(0);
    open(p);
    show("");
  }
  const library = data.user.projects ?? [];
  function start() {
    const fresh: Project = {
      id: uid(),
      kind,
      events: [],
      title: e.title,
      caption:
        kind === "Post" ? (e.book.postDraft?.caption ?? captions(e)[0]) : "",
      pages: [],
    };
    return fresh;
  }
  const close = () => show("");
  return (
    <>
      <div className="projectBar">
        <button onClick={() => show("Add events")}>
          <I n="plus" s={16} />
          Add events
        </button>
        <button
          onClick={() => {
            setAt(index);
            open(append(start(), [e]));
          }}
        >
          <I n={canEditPage(e, data) ? "grid" : "lock"} s={15} />
          Page editor
        </button>
        <button onClick={() => show("My projects")}>
          My projects{library.length ? " (" + library.length + ")" : ""}
        </button>
      </div>
      {mode === "Add events" && (
        <EventChooser
          data={data}
          project={start()}
          initial={e.id}
          close={close}
          apply={(p) => {
            close();
            setAt(0);
            open(p);
          }}
        />
      )}
      {mode === "My projects" && (
        <Modal title={mode} close={close}>
          <small>
            <I n="lock" s={15} /> Private scrapbooks and posts from all events
          </small>
          {!library.length && (
            <p>
              Open the page editor or add events, then choose Save project to
              keep a copy here.
            </p>
          )}
          {library.map((p) => (
            <div key={p.id}>
              <div className="row projectEntry">
                <button
                  aria-expanded={
                    p.kind === "Scrapbook" ? expanded === p.id : undefined
                  }
                  onClick={() =>
                    p.kind === "Scrapbook"
                      ? expand(expanded === p.id ? "" : p.id)
                      : editSaved(p)
                  }
                >
                  <I n={p.kind === "Post" ? "camera" : "book"} />
                  <span>
                    {p.title}
                    <small>
                      {p.kind} · {p.events.length}{" "}
                      {p.events.length === 1 ? "event" : "events"} ·{" "}
                      {p.pages.length} {p.pages.length === 1 ? "page" : "pages"}
                    </small>
                  </span>
                </button>
                <button
                  aria-label={"Delete " + p.title}
                  className="danger"
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this private project? Event photos will stay.",
                      )
                    )
                      void send({ type: "deleteProject", id: p.id });
                  }}
                >
                  <I n="x" />
                </button>
              </div>
              {p.kind === "Scrapbook" && expanded === p.id && (
                <BookActions
                  book={p}
                  events={data.events}
                  edit={() => editSaved(p)}
                />
              )}
            </div>
          ))}
        </Modal>
      )}
      {project && (
        <Workshop
          initial={project}
          start={at}
          data={data}
          send={send}
          close={() => open(undefined)}
        />
      )}
    </>
  );
}
