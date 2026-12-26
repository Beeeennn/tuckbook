import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AppHeader, HomeActions } from "./AppHeader";
import { EventTray } from "./EventTray";
import { World } from "./World";
import { blank, mapped, type Details, type EventData } from "./domain";
import { I } from "./ui";
import { format } from "./design";

export const stages = ["start", 1, "event", 2, 3, 4, 5] as const;
export type Stage = (typeof stages)[number];
const idle = () => {};

function TourMap({
  details,
  image,
  open,
}: {
  details: Details;
  image: string;
  open: () => void;
}) {
  const position = useRef(0);
  const event: EventData = {
    ...details,
    id: "preview",
    members: [],
    photos: [{ id: "cover", owner: "", thumb: image, url: image }],
    book: blank(),
    passes: 0,
    closed: false,
    editable: false,
    expires: "",
    pin: "",
    links: [],
  };
  return (
    <div className="home">
      <World events={mapped(event) ? [event] : []} open={idle} />
      <EventTray
        count={1}
        collapsed={false}
        collapse={idle}
        filter={idle}
        join={idle}
        search={
          <label className="search">
            <I n="search" />
            <input placeholder="Search events or places" type="search" />
          </label>
        }
        extras={<HomeActions join={idle} toggleSaved={idle} />}
        position={position}
      >
        <button
          className="card"
          onClick={open}
          aria-label={"Open " + event.title}
        >
          <img src={image} alt="" />
          <div>
            <strong>{event.title}</strong>
            <small>
              {mapped(event) && <I n="pin" s={12} />}
              {[event.city, event.country].filter(Boolean).join(", ") ||
                "No map marker"}
            </small>
            <small>{format(event.date)}</small>
          </div>
        </button>
      </EventTray>
    </div>
  );
}

// Keep the live layout visible, with only the current control and its tip interactive.
function isolate(target: HTMLElement, scene: HTMLElement) {
  const muted: HTMLElement[] = [];
  for (let el = target; el !== scene; el = el.parentElement!) {
    for (const child of el.parentElement!.children) {
      if (child !== el && child instanceof HTMLElement && !child.inert) {
        child.inert = true;
        muted.push(child);
      }
    }
  }
  return () =>
    muted.forEach((el) => {
      el.inert = false;
    });
}

export function Spotlight({
  stage,
  advance,
  details,
  image,
  skip,
  tip,
  children,
}: {
  stage: Stage | 0;
  advance: (next: Stage) => void;
  details: Details;
  image: string;
  skip: () => void;
  tip: string;
  children: (prompt: ReactNode) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const eventView = stage === 2 || stage === 3 || stage === 4;
  const anchor =
    stage === "start"
      ? ".create"
      : stage === "event"
        ? ".card"
        : stage === 3
          ? ".tabs button:nth-child(2)"
          : "";
  const number = stage === 0 ? 0 : stages.indexOf(stage) + 1;
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const layout = scene.current!;
    dialog.scrollTop = 0;
    const target = anchor ? layout.querySelector<HTMLElement>(anchor)! : null;
    const restore = isolate(
      target || layout.querySelector<HTMLElement>(".tourFocus") || layout,
      layout,
    );
    const focus =
      target ||
      dialog.querySelector<HTMLElement>(
        ".spotTarget input:not([hidden]), .spotTarget button:not([inert]), .welcomeText .primary",
      );
    focus?.focus({ preventScroll: true });
    if (!target) return restore;
    // Align the cutout and arrow after layout changes, including phone rotation.
    const pointer = dialog.querySelector<HTMLElement>(".tourPointer")!;
    const tray = target.closest(".eventTray");
    const align = () => {
      const box = target.getBoundingClientRect();
      const height = pointer.offsetHeight + 24;
      const above =
        stage === "event" ||
        (box.bottom + height > dialog.clientHeight && box.top > height);
      const trayTop = tray?.getBoundingClientRect().top;
      const edge = trayTop && trayTop > height ? trayTop : box.top;
      pointer.classList.toggle("above", above);
      pointer.style.top = (above ? edge - height : box.bottom + 23) + "px";
      const style = dialog.style;
      style.setProperty("--tour-x", box.left + "px");
      style.setProperty("--tour-y", box.top + "px");
      style.setProperty("--tour-w", box.width + "px");
      style.setProperty("--tour-h", box.height + "px");
    };
    target.scrollIntoView({
      block: stage === 3 ? "center" : "nearest",
      inline: "nearest",
      behavior: "instant",
    });
    align();
    const observer = new ResizeObserver(align);
    observer.observe(target);
    observer.observe(layout);
    observer.observe(pointer);
    dialog.addEventListener("scroll", align, true);
    window.addEventListener("resize", align);
    return () => {
      restore();
      observer.disconnect();
      dialog.removeEventListener("scroll", align, true);
      window.removeEventListener("resize", align);
    };
  }, [stage, anchor]);
  const prompt = stage !== 0 && (
    <div className="spotTip" aria-live="polite">
      <div className="row">
        <strong id="stepNumber">
          Example &middot;{" "}
          <span>
            {number} of {stages.length}
          </span>
        </strong>
        {stage !== 5 && (
          <button className="link" onClick={skip}>
            Skip tutorial
          </button>
        )}
      </div>
      <p id="stepTip">{tip}</p>
    </div>
  );
  return (
    <dialog
      ref={ref}
      className="spotlight"
      data-stage={stage}
      aria-labelledby={stage === 0 ? "welcomeTitle" : "stepNumber"}
      aria-describedby={stage === 0 ? undefined : "stepTip"}
      onCancel={(ev) => {
        // A file input also fires a bubbling cancel event when its chooser closes.
        if (ev.target !== ev.currentTarget) return;
        ev.preventDefault();
        skip();
      }}
      onKeyDown={(ev) => {
        if (ev.key !== "Tab") return;
        const controls = Array.from(
          ev.currentTarget.querySelectorAll<HTMLElement>(
            "button:enabled,input:enabled:not([hidden])",
          ),
        ).filter((el) => !el.closest("[inert]") && el.getClientRects().length);
        const first = controls[0],
          last = controls[controls.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }}
    >
      <div ref={scene} className="tourScene" inert={!anchor && !eventView}>
        <AppHeader
          home={idle}
          layout={idle}
          toggleLibrary={idle}
          initial="S"
          inEvent={eventView}
          show={(item) => {
            if (stage === "start" && item === "new") advance(1);
          }}
        />
        {eventView ? (
          children(anchor ? null : prompt)
        ) : (
          <TourMap details={details} image={image} open={() => advance(2)} />
        )}
      </div>
      {anchor ? (
        <>
          <div className="tourCutout" />
          <div className="tourPointer">{prompt}</div>
        </>
      ) : (
        !eventView && (
          <div className="tourLayer" key={stage}>
            {stage === 0 ? (
              children(null)
            ) : (
              <div className="spotContent">
                {prompt}
                <div className="spotTarget">{children(null)}</div>
              </div>
            )}
          </div>
        )
      )}
    </dialog>
  );
}
