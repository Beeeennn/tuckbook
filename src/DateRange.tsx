import { useState } from "react";
import { day, iso, type EventData } from "./domain";
import { Btn, Modal } from "./ui";

type Range = { from: string; to: string };
export const allDates: Range = { from: "", to: "" };

export function matchesRange(
  event: Pick<EventData, "date" | "end">,
  range: Range,
) {
  return (
    (!range.from || (event.end || event.date) >= range.from) &&
    (!range.to || event.date <= range.to)
  );
}
import { rangeLabel, format } from "./design";
export { rangeLabel };
export function DateRangePicker({
  initial,
  today,
  apply,
  close,
}: {
  initial: Range;
  today: string;
  apply: (range: Range) => void;
  close: () => void;
}) {
  const [{ from, to }, draft] = useState(initial);
  const [month, focus] = useState(
    (initial.from || initial.to || today).slice(0, 7),
  );
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const year = Number(today.slice(0, 4));
  const invalid = !!from && !!to && from > to;
  const presets: [string, Range][] = [
    ["Last 30 days", { from: iso(Date.parse(today) - 29 * day), to: today }],
    ["This year", { from: year + "-01-01", to: year + "-12-31" }],
    ["Last year", { from: year - 1 + "-01-01", to: year - 1 + "-12-31" }],
  ];
  function shift(n: number) {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + n);
    if (d.getUTCFullYear() >= 1 && d.getUTCFullYear() <= 9999)
      focus(iso(+d).slice(0, 7));
  }
  function choose(value: string) {
    if (!from || to) draft({ from: value, to: "" });
    else draft(value < from ? { from: value, to: from } : { from, to: value });
  }
  return (
    <Modal title="Date range" close={close}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!invalid) apply({ from, to });
        }}
      >
        <div className="presets">
          {presets.map(([name, r]) => (
            <button
              key={name}
              type="button"
              aria-pressed={r.from === from && r.to === to}
              onClick={() => {
                draft(r);
                focus(r.to.slice(0, 7));
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="choices">
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(ev) => {
                const value = ev.target.value;
                draft({ from: value, to });
                if (value) focus(value.slice(0, 7));
              }}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={(ev) => {
                const value = ev.target.value;
                draft({ from, to: value });
                if (value) focus(value.slice(0, 7));
              }}
            />
          </label>
        </div>
        <div>
          <div className="row">
            <Btn n="left" label="Previous month" go={() => shift(-1)} />
            <strong aria-live="polite">
              {first.toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </strong>
            <Btn n="right" label="Next month" go={() => shift(1)} />
          </div>
          <div className="calendar">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: 31 }, (_, i) => {
              const date = iso(+first + i * day);
              if (!date.startsWith(month)) return null;
              const edge = date === from || date === to;
              const selected =
                edge || !!(from && to && date > from && date < to);
              return (
                <button
                  type="button"
                  key={date}
                  aria-label={format(date)}
                  aria-pressed={selected}
                  className={edge ? "edge" : ""}
                  aria-current={date === today ? "date" : undefined}
                  style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  onClick={() => choose(date)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
        {invalid ? (
          <p className="accent" role="alert">
            The end date must be on or after the start date.
          </p>
        ) : (
          <small>Leave either date blank for an open-ended range.</small>
        )}
        <div className="row">
          <button
            type="button"
            className="link"
            onClick={() => apply(allDates)}
          >
            All dates
          </button>
          <button className="primary" disabled={invalid}>
            Apply dates
          </button>
        </div>
      </form>
    </Modal>
  );
}
