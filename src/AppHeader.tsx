import { PhotoImage } from "./PhotoImage";
import { I, Logo } from "./ui";
import { allDates, rangeLabel } from "./DateRange";
import { cloud } from "./cloud";

export function HomeActions({
  join,
  toggleSaved,
  saved = false,
  live = 0,
  snapshots = 0,
}: {
  join: () => void;
  toggleSaved: () => void;
  saved?: boolean;
  live?: number;
  snapshots?: number;
}) {
  return (
    <div className="homeActions">
      <button className="joinTicket" onClick={join}>
        <I n="ticket" s={17} />
        <span>Join with event code</span>
      </button>
      <button
        className="snapshotTag"
        title="Stays safe if photos are removed"
        aria-pressed={saved}
        onClick={toggleSaved}
      >
        <I n={saved ? "map" : "camera"} s={17} />
        <span>{saved ? "Your events" : "Frozen copy"}</span>
        <b>{saved ? live : snapshots}</b>
      </button>
    </div>
  );
}

export function AppHeader({
  home,
  show,
  layout,
  toggleLibrary,
  inEvent = false,
  library = false,
  showTools = true,
  list = false,
  range = allDates,
  avatar,
  initial,
  notifications = false,
}: {
  home: () => void;
  show: (dialog: "new" | "Date range" | "Notifications" | "Settings") => void;
  layout: (list: boolean) => void;
  toggleLibrary: () => void;
  inEvent?: boolean;
  library?: boolean;
  showTools?: boolean;
  list?: boolean;
  range?: typeof allDates;
  avatar?: string;
  initial: string;
  notifications?: boolean;
}) {
  const toggle = (
    <div className="switch">
      {["Map", "List"].map((v, i) => (
        <button
          key={v}
          onClick={() => layout(!!i)}
          aria-pressed={!!i === list}
          className={!!i === list ? "on" : ""}
        >
          <I n={i ? "list" : "map"} s={17} />
          {v}
        </button>
      ))}
    </div>
  );
  const create = (
    <button
      className="primary create"
      title="New event"
      aria-label="New event"
      onClick={() => show("new")}
    >
      <I n="plus" />
    </button>
  );
  return (
    <header>
      <button onClick={home}>
        <Logo />
      </button>
      {!inEvent && !library && showTools && (
        <div className="homeTools">
          {toggle}
          <button
            className={"dateButton" + (range.from || range.to ? " active" : "")}
            aria-label={"Date range, " + rangeLabel(range)}
            aria-haspopup="dialog"
            onClick={() => show("Date range")}
          >
            <I n="calendar" s={17} />
            <span>{rangeLabel(range)}</span>
            <I n="down" s={14} />
          </button>
        </div>
      )}
      <div className="actions">
        {!inEvent && (
          <button
            className="icon libraryButton"
            aria-label="Scrapbooks"
            title="Scrapbooks and posts"
            aria-pressed={library}
            onClick={toggleLibrary}
          >
            <I n="book" s={22} />
          </button>
        )}
        {!inEvent && create}
        <button
          className="icon notify"
          title="Notifications"
          aria-label="Notifications"
          onClick={() => show("Notifications")}
        >
          <I n="bell" s={22} />
          {notifications && <i />}
        </button>
        <button
          className="avatar"
          aria-label="Settings"
          title={cloud ? "Settings" : "Settings · Local demo"}
          onClick={() => show("Settings")}
        >
          {avatar ? <PhotoImage src={avatar} /> : initial}
        </button>
      </div>
    </header>
  );
}
