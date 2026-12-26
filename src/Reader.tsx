import { useBack } from "./navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type EventData } from "./domain";
import { type Project, type Sheet } from "./design";
import { loadImages, paintSheet, sources } from "./art";
import { I } from "./ui";
import "./reader.css";

function ReadingPage({ page, events }: { page: Sheet; events: EventData[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, failed] = useState(false);
  useLayoutEffect(() => {
    let active = true;
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    failed(false);
    ctx.fillStyle = page.bg;
    ctx.fillRect(0, 0, el.width, el.height);
    loadImages(sources(page, events))
      .then((images) => {
        if (active) paintSheet(ctx, page, images, false, false);
      })
      .catch(() => {
        if (active) failed(true);
      });
    return () => {
      active = false;
    };
  }, [page, events]);
  return (
    <>
      {error && <p>Couldn’t load this page.</p>}
      <canvas hidden={error} ref={canvas} width={1600} height={2000} />
    </>
  );
}
function Reader({
  book,
  events,
  close,
}: {
  book: Project;
  events: EventData[];
  close: () => void;
}) {
  useBack("dialog", true, close);
  const dialog = useRef<HTMLDialogElement>(null),
    rail = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0),
    [quiet, hide] = useState(false);
  const count = book.pages.length;
  const current = Math.min(index, count - 1);
  const position = useRef(0);
  function go(n: number) {
    const el = rail.current!;
    const next = Math.min(count - 1, Math.max(0, n));
    el.scrollTo({
      left: next * el.clientWidth,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const el = rail.current!;
    let width = el.clientWidth;
    const resize = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        el.scrollLeft = position.current * width;
      }
    });
    resize.observe(el);
    let touching = false,
      timer = 0;
    function begin() {
      touching = true;
      clearTimeout(timer);
    }
    function finish() {
      touching = false;
      settle();
    }
    function settle() {
      clearTimeout(timer);
      if (touching) return;
      timer = window.setTimeout(() => {
        const nearest = Math.round(el.scrollLeft / el.clientWidth);
        if (Math.abs(el.scrollLeft - nearest * el.clientWidth) > 1) go(nearest);
      }, 160);
    }
    function scroll() {
      if (el.clientWidth !== width) return;
      position.current = Math.max(0, Math.round(el.scrollLeft / width));
      setIndex(position.current);
      settle();
    }
    let last = 0;
    function wheel(ev: WheelEvent) {
      if (
        ev.ctrlKey ||
        ev.shiftKey ||
        Math.abs(ev.deltaX) >= Math.abs(ev.deltaY)
      )
        return;
      ev.preventDefault();
      const time = Date.now();
      if (time - last > 350)
        go(Math.round(el.scrollLeft / el.clientWidth) + Math.sign(ev.deltaY));
      last = time;
    }
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("scroll", scroll);
    el.addEventListener("touchstart", begin, { passive: true });
    el.addEventListener("touchend", finish);
    el.addEventListener("touchcancel", finish);
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      el.removeEventListener("scroll", scroll);
      el.removeEventListener("touchstart", begin);
      el.removeEventListener("touchend", finish);
      el.removeEventListener("touchcancel", finish);
      el.removeEventListener("wheel", wheel);
    };
  }, [count]);
  return createPortal(
    <dialog
      className="reader"
      ref={dialog}
      aria-label={book.title}
      onCancel={(ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        close();
      }}
      onKeyDown={(ev) => {
        if (
          ev.key === "ArrowRight" ||
          ev.key === "ArrowLeft" ||
          ev.key === "Home" ||
          ev.key === "End"
        ) {
          ev.preventDefault();
          go(
            ev.key === "Home"
              ? 0
              : ev.key === "End"
                ? count - 1
                : current + (ev.key === "ArrowRight" ? 1 : -1),
          );
        }
      }}
    >
      <div
        className="readerRail"
        ref={rail}
        tabIndex={0}
        aria-label="Scrapbook pages"
        onClick={() => hide(!quiet)}
      >
        {book.pages.map((page, i) => (
          <div
            className="readerSheet"
            key={page.id}
            role="group"
            aria-label={"Page " + (i + 1) + " of " + count}
          >
            {Math.abs(i - current) <= 1 && (
              <ReadingPage page={page} events={events} />
            )}
          </div>
        ))}
      </div>
      {!quiet && (
        <>
          <div className="readerTitle">
            <strong>{book.title}</strong>
            <button className="icon" aria-label="Close reader" onClick={close}>
              <I n="x" s={22} />
            </button>
          </div>
          <div className="readerControls">
            <button
              className="icon"
              aria-label="Previous page"
              disabled={current === 0}
              onClick={() => go(current - 1)}
            >
              <I n="left" s={22} />
            </button>
            <span aria-live="polite">
              {current + 1} / {count}
            </span>
            <button
              className="icon"
              aria-label="Next page"
              disabled={current === count - 1}
              onClick={() => go(current + 1)}
            >
              <I n="right" s={22} />
            </button>
          </div>
        </>
      )}
    </dialog>,
    document.body,
  );
}
export function BookActions({
  book,
  events,
  edit,
}: {
  book: Project;
  events: EventData[];
  edit: () => void;
}) {
  const [reading, view] = useState(false);
  return (
    <div className="bookActions">
      <button className="primary" onClick={() => view(true)}>
        View scrapbook
      </button>
      <button className="soft" onClick={edit}>
        Edit scrapbook
      </button>
      {reading && (
        <Reader book={book} events={events} close={() => view(false)} />
      )}
    </div>
  );
}
