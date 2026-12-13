// "Place boxes": one tap on a box and one on a place sets the box's
// location. A box changed on another device since the list loaded is
// placed anyway when that change left its location alone; when it moved
// the box, that move stays and the page shows it.

import { ApiError } from "./apierror";

/** What placing needs of a list entry or an item. */
export interface Placeable {
  id: number;
  version: number;
  location: string | null;
}

/** The result: the item as the server has it now, and whether this placement set its location. */
export interface Placed<T> {
  item: T;
  ours: boolean;
}

/**
 * Sets the location of the box seen in the list (null: unknown) through
 * update. On a version conflict it decides with the current item: already
 * there, done; moved elsewhere by someone else, keep that; otherwise try
 * once more with the current version. Other failures reject.
 */
export async function placeBox<T extends Placeable>(
  update: (id: number, patch: { location: string | null }, version: number) => Promise<T>,
  seen: Placeable,
  location: string | null,
): Promise<Placed<T>> {
  try {
    return { item: await update(seen.id, { location }, seen.version), ours: true };
  } catch (err) {
    if (!(err instanceof ApiError && err.code === "version_conflict" && err.item)) throw err;
    const now = err.item as T;
    if (now.location === location) return { item: now, ours: true };
    if (now.location !== seen.location) return { item: now, ours: false };
    return { item: await update(seen.id, { location }, now.version), ours: true };
  }
}

/** The places a box can go: the given ones, then null for "Unknown location". */
export function placeChoices(places: string[]): (string | null)[] {
  return [...places, null];
}
