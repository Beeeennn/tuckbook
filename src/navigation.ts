import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

// The URL stays intact for invitations and standalone files. Only the number
// of steps is stored in history, never credentials, photos or editor drafts.
const order = [
  "home",
  "page",
  "tab",
  "intro",
  "tutorial",
  "auth",
  "otp",
  "dialog",
  "picker",
] as const;
type Level = (typeof order)[number];
type Layer = { level: Level; steps: number; back: () => void };
const layers = new Set<Layer>();
let scheduled = false;
let rewinding = false;

function depth() {
  return history.state?.snapestryDepth ?? 0;
}

// Batch the unmount and mount when one dialog replaces another. If an in-app
// close button was used, consume its browser entries without closing twice.
function sync() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    if (rewinding) return;
    let wanted = 0;
    for (const layer of layers) wanted += layer.steps;
    const current = depth();
    if (current > wanted) {
      rewinding = true;
      history.go(wanted - current);
    } else {
      for (let i = current + 1; i <= wanted; i++)
        history.pushState({ ...history.state, snapestryDepth: i }, "");
    }
  });
}

window.addEventListener("popstate", () => {
  if (rewinding) {
    rewinding = false;
    sync();
    return;
  }
  // Use each screen's own exit action so editor confirmation and autosave
  // work exactly as they do when the user presses Close.
  let remaining = 0;
  for (const layer of layers) remaining += layer.steps;
  const count = remaining - depth();
  for (let i = 0; i < count; i++) {
    const top = [...layers]
      .sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level))
      .at(-1);
    if (!top) break;
    const before = top.steps;
    flushSync(top.back);
    if (layers.has(top) && top.steps === before) break;
  }
  sync();
});

export function useBack(
  level: Level,
  steps: number | boolean,
  back: () => void,
) {
  const ref = useRef<Layer>({ level, steps: 0, back });
  useLayoutEffect(() => {
    ref.current.back = back;
  });
  useLayoutEffect(() => {
    if (!steps) return;
    const layer = ref.current;
    layer.steps = Number(steps);
    layers.add(layer);
    sync();
    return () => {
      layers.delete(layer);
      sync();
    };
  }, [steps]);
}
