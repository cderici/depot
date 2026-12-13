// The home page's grid: the list split into one section per location and
// one group per category inside it, the text of each tile, and the pages
// of a browse list collected into one list. No DOM here; home.ts draws
// the result.

import type { Entry, ListReply } from "./api";

/** One location's entries; location null holds the entries without one. */
export interface Section {
  location: string | null;
  entries: Entry[];
}

/** One category's entries in a section; category null holds the entries without one. */
export interface Group {
  category: string | null;
  entries: Entry[];
}

/**
 * Splits entries by the exact stored value of field, as the filters match
 * it; "" counts as no value. A part stands at the place of its first
 * entry, and the part without a value comes last. Entries keep their
 * order.
 */
function split(entries: Entry[], field: "location" | "category"): { value: string | null; entries: Entry[] }[] {
  const parts = new Map<string | null, Entry[]>();
  for (const e of entries) {
    const v = e[field] === "" ? null : e[field];
    const part = parts.get(v);
    if (part === undefined) parts.set(v, [e]);
    else part.push(e);
  }
  const all = [...parts].map(([value, entries]) => ({ value, entries }));
  return [...all.filter((p) => p.value !== null), ...all.filter((p) => p.value === null)];
}

/**
 * Splits the list into sections by location. A search starts with the
 * section of the best match; the section without a location comes last.
 */
export function groupByLocation(entries: Entry[]): Section[] {
  return split(entries, "location").map((p) => ({ location: p.value, entries: p.entries }));
}

/**
 * Splits a section's entries into groups by category. A browse list (by
 * number) starts with the group of the lowest number, a search with the
 * group of the best match; the group without a category comes last.
 */
export function byCategory(entries: Entry[]): Group[] {
  return split(entries, "category").map((p) => ({ category: p.value, entries: p.entries }));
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
  text: string | null;
}

/**
 * A tile shows the item's number and its excerpt: the start of its
 * contents when browsing, the contents around the match in a search. Its
 * category is the heading of its group.
 */
export function tileText(e: Entry): TileText {
  return {
    number: e.number === null ? null : String(e.number),
    text: e.excerpt === "" ? null : e.excerpt,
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
