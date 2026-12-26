import {
  seed,
  sweep,
  view,
  act,
  type DB,
  type Action,
  type UploadEvent,
  type View,
} from "./domain.ts";
export type RequestData = {
  actor?: string;
  token?: string;
  action?: Action;
  version?: number;
};
export type Reply = {
  version: number;
  error?: string;
  opened?: string;
  data?: View | null;
  guest?: UploadEvent | null;
  accounts?: View["accounts"];
};
export function demo(
  db: DB,
  revision: number,
  { actor = "", token = "", action, version }: RequestData,
): { db: DB; result: Reply } {
  let opened: string | undefined;
  const who = () => (token ? db.guests[token] : actor);
  if (!action && version === revision) return { db, result: { version } };
  // Standalone data can be reopened in a different calendar month.
  // Preserve an explicitly advanced demo clock and refresh before charging.
  const now = Math.max(db.now, Date.now());
  if (!action) db = { ...db, now };
  if (action) {
    if (
      token &&
      !["guest", "upload", "deletePhoto", "claim"].includes(action.type)
    )
      throw Error("Guest access only");
    const next = action.type === "reset" ? seed() : structuredClone(db);
    if (action.type !== "reset") next.now = now;
    if (action.type === "advance") next.now += 86400000 * Number(action.value);
    else if (action.type !== "reset")
      opened = act(next, who(), { ...action, token });
    sweep(next);
    db = next;
    revision++;
  }
  if (token) {
    const e = db.events.find((e) => e.members.some((m) => m.id === who()));
    return {
      db,
      result: {
        version: revision,
        guest: e
          ? {
              id: e.id,
              title: e.title,
              closed: e.closed,
              mode: e.mode,
              passes: e.passes,
              total: e.photos.length,
              members: e.members.filter((m) => m.id === who()),
              photos: e.photos.filter((p) => p.owner === who()),
            }
          : null,
      },
    };
  }
  const id = action?.type === "signup" ? action.id! : actor;
  return {
    db,
    result: {
      version: revision,
      opened,
      data: db.users[id] ? view(db, id) : null,
      accounts: Object.values(db.users).map(({ id, name }) => ({ id, name })),
    },
  };
}
