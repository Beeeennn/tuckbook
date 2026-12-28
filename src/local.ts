import { demo, type RequestData, type Reply } from "./demo";
import { seed, type DB } from "./domain";
export const offline = location.protocol === "file:";
export const base = offline
  ? location.href.split(/[?#]/)[0]
  : location.origin + "/";
export const inviteRoot = base + (offline ? "#" : "") + "e/";
export const code =
  (offline ? location.hash : location.pathname).split("/e/")[1] ||
  location.hash.split("#e/")[1] ||
  "";
export const joinLink = offline ? base + "?join=" + code : "/?join=" + code;
if (offline) window.addEventListener("hashchange", () => location.reload());
export async function api(payload: RequestData): Promise<Reply> {
  if (!offline) {
    const response = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return response.json();
  }
  return new Promise((ok, no) => {
    const request = indexedDB.open("snapestry-demo", 1);
    request.onerror = () => no(request.error);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => {
      const tx = request.result.transaction("state", "readwrite"),
        store = tx.objectStore("state"),
        get = store.get("demo");
      let reply: Reply;
      tx.oncomplete = () => {
        request.result.close();
        ok(reply);
      };
      tx.onabort = () => no(tx.error);
      get.onsuccess = () => {
        try {
          const old = get.result as { db: DB; version: number } | undefined;
          const { db, result } = demo(
            old?.db ?? seed(),
            old?.version ?? 1,
            payload,
          );
          reply = result;
          if (!old || payload.action)
            store.put({ db, version: result.version }, "demo");
        } catch (error) {
          no(error);
        }
      };
    };
  });
}
