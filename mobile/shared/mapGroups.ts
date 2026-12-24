type Location = { id: string; lat: number; lng: number };

export function extent(points: readonly Location[]) {
  let west = Infinity,
    east = -Infinity,
    north = -Infinity,
    south = Infinity;
  for (const { lat, lng } of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
    south = Math.min(south, lat);
  }
  return {
    lng: (west + east) / 2,
    lat: (south + north) / 2,
    dx: east - west,
    dy: north - south,
  };
}

// Use spans for one marker in degrees, measured at the current scale.
// Limit the whole group's bounds so a chain of nearby events cannot swallow a distant pin.
export function groupPins<T extends Location>(
  points: readonly T[],
  width: number,
  height: number,
) {
  const groups: T[][] = [];
  // Location order stays stable across date sorting and changes to the event list.
  const ordered = [...points].sort(
    (a, b) => a.lng - b.lng || a.lat - b.lat || a.id.localeCompare(b.id),
  );
  for (const p of ordered) {
    const group = groups.find((items) =>
      items.every(
        (q) =>
          Math.abs(q.lng - p.lng) < width && Math.abs(q.lat - p.lat) < height,
      ),
    );
    if (group) group.push(p);
    else groups.push([p]);
  }
  return groups.map((items) => ({ items, ...extent(items) }));
}
