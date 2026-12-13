// The home page's grid: the list split into one section per location, the
// text of each tile, and the pages of a browse list collected into one
// list. No DOM here; home.ts draws the result.

import type { Entry, ListReply } from "./api";

/** One location's entries; location null holds the entries without one. */
export interface Section {
  location: string | null;
  entries: Entry[];
}

/**
 * Splits the list into sections by the exact stored location, as the
 * location filter matches it. A section stands at the place of its first
 * entry, so a search starts with the section of the best match; the
 * section without a location comes last. Entries keep the list's order.
 */
export function groupByLocation(entries: Entry[]): Section[] {
  const byLocation = new Map<string | null, Section>();
  for (const e of entries) {
    const location = e.location === null || e.location === "" ? null : e.location;
    let s = byLocation.get(location);
    if (s === undefined) {
      s = { location, entries: [] };
      byLocation.set(location, s);
    }
    s.entries.push(e);
  }
  const sections = [...byLocation.values()];
  return [...sections.filter((s) => s.location !== null), ...sections.filter((s) => s.location === null)];
}

/**
 * Orders the sections of a browse list newest first, by the earliest
 * change among a section's entries: a location goes on top when its
 * first box arrives, and keeps its place when more boxes follow. Equal
 * times keep their order; the section without a location stays last.
 */
export function newestFirst(sections: Section[]): Section[] {
  const since = new Map(sections.map((s) => [s, Math.min(...s.entries.map((e) => Date.parse(e.updated_at)))]));
  const located = sections.filter((s) => s.location !== null).sort((a, b) => since.get(b)! - since.get(a)!);
  return [...located, ...sections.filter((s) => s.location === null)];
}

/** Whether the search text makes the list a search; the server browses for whitespace. */
export function searching(q: string): boolean {
  return q.trim() !== "";
}

/** What a tile shows; null means "leave it out". */
export interface TileText {
  number: string | null;
  category: string | null;
  text: string | null;
}

/**
 * A box shows its number and category, and in a search also the excerpt
 * (the contents around the match). An item without a number shows the
 * excerpt always, as its name: when browsing, that is the start of its
 * contents.
 */
export function tileText(e: Entry, inSearch: boolean): TileText {
  const excerpt = e.excerpt === "" ? null : e.excerpt;
  return {
    number: e.number === null ? null : String(e.number),
    category: e.category === null || e.category === "" ? null : e.category,
    text: e.number === null || inSearch ? excerpt : null,
  };
}

/**
 * The entries of a list collected from its pages. A browse list comes in
 * pages, and the grid needs all of them to fill each location's section.
 */
export class Pages {
  entries: Entry[] = [];
  private seen = new Set<number>();

  /** Empties the list, for a first page that failed. */
  clear(): void {
    this.entries = [];
    this.seen.clear();
  }

  /**
   * Adds a reply: a first page (no cursor) starts the list over, a later
   * page appends. An item already in the list is skipped: when its number
   * grows between two pages, the later page lists it again. Returns the
   * cursor of the next page, or null when the list is complete.
   */
  add(after: string | null, reply: ListReply): string | null {
    if (after === null) this.clear();
    for (const e of reply.items) {
      if (this.seen.has(e.id)) continue;
      this.seen.add(e.id);
      this.entries.push(e);
    }
    return reply.next;
  }
}
