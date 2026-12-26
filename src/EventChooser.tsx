import { PhotoImage } from "./PhotoImage";
import { useState } from "react";
import { uid, cover, canEditPage, type EventData, type View } from "./domain";
import { captions, eventPages, rangeLabel, type Project } from "./design";
import { matchesRange } from "./DateRange";

import { I, Modal } from "./ui";
export function append(project: Project, events: EventData[]): Project {
  const pages = project.fromScratch
    ? project.pages.length
      ? project.pages
      : [{ id: uid(), event: events[0].id, bg: "#fff9ec", items: [] }]
    : [...project.pages, ...events.flatMap((e) => eventPages(e, project.kind))];
  return {
    ...project,
    events: [...project.events, ...events.map((e) => e.id)],
    pages,
  };
}
export function EventChooser({
  data,
  project,
  close,
  apply,
  initial,
}: {
  data: View;
  project: Project;
  close: () => void;
  apply: (p: Project) => void;
  initial?: string;
}) {
  const events = data.events.filter((e) => !project.events.includes(e.id));
  const eligible = (e: EventData) =>
    !project.fromScratch || canEditPage(e, data);
  const starting = project.fromScratch && !project.events.length;
  const [picks, pick] = useState<string[]>(initial ? [initial] : []);
  const [query, search] = useState(""),
    [country, place] = useState(""),
    [person, who] = useState("");
  const [from, start] = useState(""),
    [to, end] = useState("");
  const people = new Map(
    events.flatMap((e) =>
      e.members.filter((m) => m.id !== data.user.id).map((m) => [m.id, m.name]),
    ),
  );
  const hits = events.filter(
    (e) =>
      matchesRange(e, { from, to }) &&
      (!country || country === e.country) &&
      (!person || e.members.some((m) => m.id === person)) &&
      [
        e.title,
        e.city,
        e.venue,
        e.country,
        e.address,
        e.tag,
        ...e.members.map((m) => m.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const selected = picks.flatMap(
    (id) => events.find((e) => e.id === id && eligible(e)) ?? [],
  );
  const matches = hits.filter(eligible);
  const all = matches.every((e) => picks.includes(e.id));
  return (
    <Modal title={starting ? "Select events" : "Add events"} close={close}>
      {!events.length ? (
        <p>
          {data.events.length
            ? "All your events are already in this project."
            : "Create or join an event first to use its photos."}
        </p>
      ) : (
        <>
          {project.fromScratch && (
            <small>
              {data.cloud || data.user.developer || data.plan.tier !== "free"
                ? "Choose the events you want to use for photos and dates."
                : "Choose events with an Event Pass, or select Plus or Pro in Settings to use any event."}
            </small>
          )}
          <input
            type="search"
            placeholder="Search events, people or places"
            aria-label="Search events"
            value={query}
            onChange={(ev) => search(ev.target.value)}
          />
          <div className="choices">
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={(ev) => start(ev.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                min={from}
                value={to}
                onChange={(ev) => end(ev.target.value)}
              />
            </label>
            <select
              aria-label="Country"
              value={country}
              onChange={(ev) => place(ev.target.value)}
            >
              <option value="">All countries</option>
              {[...new Set(events.map((e) => e.country).filter(Boolean))]
                .sort()
                .map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </select>
            <select
              aria-label="With person"
              value={person}
              onChange={(ev) => who(ev.target.value)}
            >
              <option value="">Anyone</option>
              {[...people].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <strong>{selected.length} selected</strong>
            <button
              disabled={!matches.length}
              className="link"
              onClick={() =>
                pick(
                  all
                    ? picks.filter((id) => !matches.some((e) => e.id === id))
                    : [...new Set([...picks, ...matches.map((e) => e.id)])],
                )
              }
            >
              {all && matches.length ? "Clear matches" : "Select matches"} (
              {matches.length})
            </button>
          </div>
          <div className="eventChoices">
            {hits.map((e) => (
              <button
                key={e.id}
                disabled={!eligible(e)}
                aria-pressed={picks.includes(e.id)}
                onClick={() =>
                  pick(
                    picks.includes(e.id)
                      ? picks.filter((x) => x !== e.id)
                      : [...picks, e.id],
                  )
                }
              >
                {cover(e) ? (
                  <PhotoImage src={cover(e)?.thumb} alt="" />
                ) : (
                  <I n="photo" />
                )}
                <span>
                  {e.title}
                  <small>
                    {e.country && e.country + " · "}
                    {rangeLabel({ from: e.date, to: e.end || e.date })}
                  </small>
                </span>
                {!eligible(e) ? (
                  <I n="lock" s={16} />
                ) : (
                  picks.includes(e.id) && <I n="check" />
                )}
              </button>
            ))}
            {!hits.length && <p>No matching events</p>}
          </div>
          <button
            className="primary"
            disabled={!selected.length}
            onClick={() => {
              let next = append(project, selected);
              if (!project.events.length && !project.fromScratch) {
                const first = selected[0];
                next = {
                  ...next,
                  title:
                    first.title +
                    (selected.length > 1 ? " + " + (selected.length - 1) : ""),
                  caption:
                    project.kind === "Post"
                      ? selected.length === 1
                        ? (first.book.postDraft?.caption ?? captions(first)[0])
                        : selected
                            .map((e) => e.title)
                            .join(" · ")
                            .slice(0, 2200)
                      : "",
                };
              }
              apply(next);
            }}
          >
            {starting
              ? "Start blank page"
              : initial
                ? "Create " + project.kind.toLowerCase()
                : "Add to project"}{" "}
            · {selected.length}
          </button>
        </>
      )}
    </Modal>
  );
}
