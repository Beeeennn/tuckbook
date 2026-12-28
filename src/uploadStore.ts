export function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return new Promise((ok, no) => {
    const r = indexedDB.open("snapestry", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("uploads", { keyPath: "key" });
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("uploads", mode);
      tx.oncomplete = () => r.result.close();
      ok(tx.objectStore("uploads"));
    };
  });
}

export async function hasPendingUploads(actor: string) {
  const db = await store("readonly");
  return new Promise<boolean>((resolve, reject) => {
    const rows = db.openCursor();
    rows.onerror = () => reject(rows.error);
    rows.onsuccess = () => {
      const cursor = rows.result;
      if (!cursor || cursor.value.actor === actor) resolve(!!cursor);
      else cursor.continue();
    };
  });
}
