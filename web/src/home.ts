// The home page: the search box, the filter chips and the grid of items,
// one section per location.

import type { AllValues, Entry, ListReply } from "./api";
import { api, replaceAddress, session, title } from "./app";
import { answered } from "./dialog";
import { byId, checkIcon, closeIcon, h, searchIcon } from "./dom";
import { Pages, byCategory, groupByLocation, newestFirst, searching, tileText } from "./grid";
import { type Filter, chipText, filters, homeAddress, homeQuery, isFiltered, listPath, offered, readHome, toggleValue } from "./homestate";
import { choices, type ValueCount } from "./keys";
import { bestHundred, listMessage, movedElsewhere, noItems, nothingFound, pageFailedMessage, placeMessage } from "./messages";
import { orbitLights, pauseOffScreen } from "./orbit";
import { placeBox, placeChoices } from "./place";
import { Searcher } from "./search";

const label: Record<Filter, string> = { owner: "Owner", category: "Category", location: "Location", tag: "Tag" };
const plural: Record<Filter, keyof AllValues> = { owner: "owners", category: "categories", location: "locations", tag: "tags" };

export function homeView(main: HTMLElement, alive: () => boolean): void {
  document.title = title;
  const state = readHome(location.search);
  const values = api.values();
  values.catch(() => {}); // a failure shows when a chip needs the values

  const input = h("input", { type: "search", id: "search", "aria-label": "Search", placeholder: "Search", autocomplete: "off", enterkeyhint: "search" });
  input.value = state.q;
  const chips = h("div", { class: "filters" });
  const status = h("p", { class: "status", role: "status" });
  const retry = h("button", { type: "button", class: "retry", hidden: true }, "Retry");
  const sections = h("div", { class: "sections" });
  const pages = new Pages();
  let cursor: string | null = null; // the next page of a browse list that is still loading

  // "Place boxes": while it is on (kept in this browser), a tap on a box
  // asks where it is instead of opening it. busy holds the boxes whose
  // placement is being saved.
  let placing = localStorage.getItem(placingKey) === "1";
  const busy = new Set<number>();
  const placeHint = h("p", { class: "place-hint", hidden: !placing }, "Tap a box, then where it is.");

  // The grid is drawn after the first page and after the last one, not
  // after each page between, so drawing all of a browse list stays linear.
  const draw = (search: boolean) => sections.replaceChildren(...grid(pages.entries, search, busy));
  const inSearch = (query: string) => searching(new URLSearchParams(query).get("q") ?? "");

  const show = (req: { query: string; after: string | null }, reply: ListReply) => {
    if (!alive()) return;
    cursor = pages.add(req.after, reply);
    if (req.after === null || cursor === null) draw(inSearch(req.query));
    let text = "";
    if (pages.entries.length === 0) text = isFiltered(state) ? nothingFound : noItems;
    else if (reply.more) text = bestHundred;
    status.textContent = text;
    retry.hidden = true;
    if (cursor !== null) searcher.more(cursor);
  };
  const fail = (req: { query: string; after: string | null }, err: unknown) => {
    if (!alive()) return;
    if (req.after === null) {
      pages.clear();
      cursor = null;
      retry.hidden = true;
      sections.replaceChildren();
      status.textContent = listMessage(err);
      return;
    }
    // A later page failed: show what arrived, and offer to load the rest.
    draw(inSearch(req.query));
    status.textContent = pageFailedMessage(err);
    retry.hidden = false;
  };
  const searcher = new Searcher<ListReply>(
    {
      fetch: (req, signal) => api.list(listPath(req.query, req.after), signal),
      setTimer: (f, ms) => window.setTimeout(f, ms),
      clearTimer: (id) => window.clearTimeout(id),
    },
    show,
    fail,
  );
  retry.addEventListener("click", () => {
    if (cursor === null) return;
    retry.hidden = true;
    status.textContent = "";
    searcher.more(cursor);
  });

  const changed = (now: boolean) => {
    // A new list starts: the old list's next page no longer applies.
    cursor = null;
    retry.hidden = true;
    replaceAddress(homeAddress(state));
    if (now) searcher.now(homeQuery(state));
    else searcher.input(homeQuery(state));
  };
  input.addEventListener("input", () => {
    state.q = input.value;
    changed(input.value === "");
  });
  const form = h(
    "form",
    {
      class: "search-wrap",
      role: "search",
      onsubmit: (e: Event) => {
        e.preventDefault();
        state.q = input.value;
        changed(true);
        input.blur();
      },
    },
    h("div", { class: "search" }, ...orbitLights(), searchIcon(), input),
  );
  const setFilter = (f: Filter, values: string[]) => {
    state[f] = values;
    renderChips();
    changed(true);
  };
  const pick = async (f: Filter) => {
    let all: AllValues;
    try {
      all = await values;
    } catch (err) {
      if (alive()) status.textContent = listMessage(err);
      return;
    }
    if (!alive()) return;
    await pickValues(label[f], offered(all[plural[f]], state[f]), state[f], (v) => {
      if (alive()) setFilter(f, toggleValue(state[f], v));
      return state[f].includes(v);
    });
  };
  const placeToggle = h("button", { type: "button", class: "chip place-toggle", "aria-pressed": String(placing) }, "Place boxes");
  placeToggle.addEventListener("click", () => {
    placing = !placing;
    if (placing) localStorage.setItem(placingKey, "1");
    else localStorage.removeItem(placingKey);
    placeToggle.setAttribute("aria-pressed", String(placing));
    placeHint.hidden = !placing;
  });
  const place = async (e: Entry) => {
    let inUse: ValueCount[] = [];
    try {
      inUse = (await values).locations;
    } catch {
      // The configured places are enough to go on.
    }
    if (!alive()) return;
    const where = await askPlace(e, choices(session.locations, inUse));
    if (where === undefined || !alive() || where === e.location) return;
    const from = e.location;
    busy.add(e.id);
    draw(inSearch(homeQuery(state)));
    try {
      const placed = await placeBox((id, patch, version) => api.update(id, patch, version), e, where);
      const it = placed.item;
      Object.assign(e, {
        version: it.version,
        location: it.location,
        category: it.category,
        owners: it.owners,
        tags: it.tags,
        updated_at: it.updated_at,
        updated_by: it.updated_by,
      });
      status.textContent = placed.ours ? "" : movedElsewhere(e.number, it.location);
    } catch (err) {
      status.textContent = placeMessage(err, e.number);
    } finally {
      busy.delete(e.id);
    }
    if (alive()) keepInView(sections, from, () => draw(inSearch(homeQuery(state))));
  };
  sections.addEventListener("click", (ev) => {
    if (!placing) return;
    const a = (ev.target as Element).closest<HTMLElement>("a.tile");
    if (!a) return;
    ev.preventDefault(); // the router leaves a handled link alone
    const e = pages.entries.find((x) => x.id === Number(a.dataset.id));
    if (e && !busy.has(e.id)) void place(e);
  });

  const renderChips = () => {
    chips.replaceChildren(
      ...filters.map((f) =>
        state[f].length === 0
          ? h("button", { type: "button", class: "chip", onclick: () => void pick(f) }, label[f])
          : h(
              "span",
              { class: "chip-group" },
              h("button", { type: "button", class: "chip active", onclick: () => void pick(f) }, chipText(label[f], state[f])),
              h("button", { type: "button", class: "chip clear", "aria-label": `Clear ${label[f].toLowerCase()}`, onclick: () => setFilter(f, []) }, closeIcon()),
            ),
      ),
      placeToggle,
    );
  };
  renderChips();

  main.replaceChildren(form, chips, placeHint, status, retry, sections);
  pauseOffScreen(form.querySelector<HTMLElement>(".search")!, alive);
  searcher.now(homeQuery(state));
}

/** The localStorage key that keeps "Place boxes" on. */
const placingKey = "depot.placing";

/**
 * The sections of the grid: a heading with the location, then a group of
 * tiles per category, under a smaller heading. A browse list puts the
 * newest location on top, a search the best match; the boxes without a
 * location come last.
 */
function grid(entries: Entry[], inSearch: boolean, busy: Set<number>): HTMLElement[] {
  const sections = groupByLocation(entries);
  return (inSearch ? sections : newestFirst(sections)).map((s) => {
    const groups = byCategory(s.entries);
    const section = h(
      "section",
      { class: "section", "data-location": s.location ?? "" },
      h("h2", {}, s.location ?? "Unknown location"),
      ...groups.map((g) =>
        h("div", { class: "group" }, h("h3", {}, g.category ?? "No category"), h("div", { class: "tiles" }, ...g.entries.map((e) => tile(e, busy.has(e.id))))),
      ),
    );
    // The stylesheet sizes a section by its largest group (--n tiles).
    // CSSOM works under the CSP "style-src 'self'"; a style attribute
    // wouldn't.
    section.style.setProperty("--n", String(Math.max(...groups.map((g) => g.entries.length))));
    return section;
  });
}

/**
 * Redraws the grid and scrolls so that the section of location (null:
 * the boxes without one) stays where it was on the screen. A placed box
 * can start a new section above it, which would push it down; while
 * placing boxes, the next box is tapped in the section the last one left.
 */
function keepInView(sections: HTMLElement, location: string | null, redraw: () => void): void {
  const find = () => [...sections.querySelectorAll<HTMLElement>("section")].find((s) => s.dataset.location === (location ?? ""));
  const before = find()?.getBoundingClientRect().top;
  redraw();
  const after = find()?.getBoundingClientRect().top;
  if (before !== undefined && after !== undefined) window.scrollBy(0, after - before);
}

/**
 * A box is drawn like the real storage boxes: a yellow lid with the
 * number written on it in blue marker, the start of its contents on the
 * box below. An item without a number is a plain tile.
 */
function tile(e: Entry, busy: boolean): HTMLElement {
  const t = tileText(e);
  const link = { href: `/items/${e.id}`, "data-link": true, "data-id": String(e.id), ...(busy ? { "aria-busy": "true" } : {}) };
  if (t.number === null) {
    return h(
      "a",
      { class: "tile thing", ...link },
      h("p", { class: "thing-text" }, t.text ?? "No number"),
    );
  }
  return h(
    "a",
    { class: "tile box", ...link },
    h("span", { class: "box-lid" }, h("span", { class: "box-number" }, t.number)),
    t.text !== null && h("p", { class: "box-text" }, t.text),
  );
}

/**
 * Shows a filter's values; a tap on one chooses it or unchooses it at
 * once, through toggle, which answers whether it is chosen now. Done or
 * Escape closes the list.
 */
function pickValues(name: string, values: ValueCount[], chosen: string[], toggle: (v: string) => boolean): Promise<void> {
  const d = byId<HTMLDialogElement>("sheet");
  const close = byId("sheet-close");
  byId("sheet-title").textContent = name;
  close.textContent = "Done";
  return answered<void>(
    d,
    (done) => {
      byId("sheet-list").replaceChildren(
        ...(values.length === 0
          ? [h("p", { class: "note" }, "No values yet.")]
          : values.map((v) => {
              const row: HTMLButtonElement = h(
                "button",
                {
                  type: "button",
                  "aria-pressed": String(chosen.includes(v.value)),
                  onclick: () => row.setAttribute("aria-pressed", String(toggle(v.value))),
                },
                checkIcon(),
                h("span", { class: "value" }, v.value),
                h("span", { class: "count" }, String(v.count)),
              );
              return row;
            })),
      );
      const onClose = () => done();
      close.addEventListener("click", onClose);
      return () => close.removeEventListener("click", onClose);
    },
    undefined,
  );
}

/**
 * Asks where box e is: one button per place, then "Unknown location"
 * (null); its current place is marked and has the first focus. Resolves
 * the place tapped, or undefined for Cancel and Escape.
 */
function askPlace(e: Entry, places: string[]): Promise<string | null | undefined> {
  const d = byId<HTMLDialogElement>("sheet");
  const close = byId("sheet-close");
  byId("sheet-title").textContent = e.number === null ? e.excerpt || "No number" : `Box ${e.number}`;
  close.textContent = "Cancel";
  const about = [e.category, e.number === null ? null : e.excerpt].filter((x) => x !== null && x !== "").join(" · ");
  return answered<string | null | undefined>(
    d,
    (done) => {
      byId("sheet-list").replaceChildren(
        ...(about === "" ? [] : [h("p", { class: "place-about" }, about)]),
        ...placeChoices(places).map((p) =>
          // The first focus goes to the current place, not to the first one.
          h("button", { type: "button", class: "place-choice", "aria-pressed": String(p === e.location), autofocus: p === e.location, onclick: () => done(p) }, p ?? "Unknown location"),
        ),
      );
      const onClose = () => done(undefined);
      close.addEventListener("click", onClose);
      return () => close.removeEventListener("click", onClose);
    },
    undefined,
  );
}
