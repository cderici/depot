// The home page's state: the search text and the filters. The page keeps
// it in its own address (/?q=lamp&owner=Ada&owner=Bora), so Back from an
// item shows the same list. An item matches when it has any chosen value
// of any filter, and the search text narrows that.

import { type ValueCount, valueKey } from "./keys";

export interface HomeState {
  q: string;
  owner: string[];
  category: string[];
  location: string[];
  tag: string[];
}

/** The filters, in the order the address and the chips use. */
export const filters = ["owner", "category", "location", "tag"] as const;
export type Filter = (typeof filters)[number];

export function emptyHome(): HomeState {
  return { q: "", owner: [], category: [], location: [], tag: [] };
}

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A filter's values in the order of the value lists (by key, then by
 * spelling), without empty values and repeats.
 */
export function sortValues(values: string[]): string[] {
  return [...new Set(values.filter((v) => v !== ""))].sort((a, b) => order(valueKey(a), valueKey(b)) || order(a, b));
}

/** The filter's values with v added, or without v when it is there. */
export function toggleValue(values: string[], v: string): string[] {
  return sortValues(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
}

/** Reads the state from an address's query ("?q=lamp"); other parameters are ignored. */
export function readHome(search: string): HomeState {
  const p = new URLSearchParams(search);
  const s = emptyHome();
  s.q = p.get("q") ?? "";
  for (const f of filters) s[f] = sortValues(p.getAll(f));
  return s;
}

/**
 * Returns the state as a query string without "?": q, then each filter's
 * values in the order of sortValues, empty ones left out. Two states with
 * the same text and values give the same string, so the search compares
 * requests by it.
 */
export function homeQuery(s: HomeState): string {
  const p = new URLSearchParams();
  if (s.q !== "") p.set("q", s.q);
  for (const f of filters) for (const v of sortValues(s[f])) p.append(f, v);
  return p.toString();
}

/** The home page's address for a state: "/" or "/?q=lamp". */
export function homeAddress(s: HomeState): string {
  const q = homeQuery(s);
  return q === "" ? "/" : `/?${q}`;
}

/** The size of a later browse page; the server's largest. */
export const laterPageSize = 100;

/**
 * The list request for a query string and a cursor. A request with a
 * cursor is always browsing (the server refuses one for a search), so it
 * asks for the largest page; the first page keeps the default size.
 */
export function listPath(query: string, after: string | null): string {
  const p = new URLSearchParams(query);
  if (after !== null) {
    p.set("after", after);
    p.set("limit", String(laterPageSize));
  }
  const q = p.toString();
  return q === "" ? "/api/items" : `/api/items?${q}`;
}

/** Whether the state narrows the list: any search text or filter. */
export function isFiltered(s: HomeState): boolean {
  return s.q !== "" || filters.some((f) => s[f].length > 0);
}

/** A filter chip's text: "Owner", "Owner: Ada", or "Owner: Ada +2" for three values. */
export function chipText(name: string, values: string[]): string {
  if (values.length === 0) return name;
  return `${name}: ${values[0]}` + (values.length > 1 ? ` +${values.length - 1}` : "");
}

/**
 * The values a filter's list offers: the values in use, then the chosen
 * values that no item has any more, with a count of 0, so they can be
 * unchosen too.
 */
export function offered(inUse: ValueCount[], chosen: string[]): ValueCount[] {
  const there = new Set(inUse.map((v) => v.value));
  return [...inUse, ...chosen.filter((v) => !there.has(v)).map((value) => ({ value, count: 0 }))];
}
