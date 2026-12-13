// The home page: the search box, the filter chips and the grid of items,
// one section per location.

import type { AllValues, Entry, ListReply } from "./api";
import { api, replaceAddress, title } from "./app";
import { answered } from "./dialog";
import { byId, checkIcon, closeIcon, h, searchIcon } from "./dom";
import { Pages, groupByLocation, searching, tileText } from "./grid";
import { type Filter, chipText, filters, homeAddress, homeQuery, isFiltered, listPath, offered, readHome, toggleValue } from "./homestate";
import type { ValueCount } from "./keys";
import { bestHundred, listMessage, noItems, nothingFound, pageFailedMessage } from "./messages";
import { orbitLights, pauseOffScreen } from "./orbit";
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

  // The grid is drawn after the first page and after the last one, not
  // after each page between, so drawing all of a browse list stays linear.
  const draw = (search: boolean) => sections.replaceChildren(...grid(pages.entries, search));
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
    );
  };
  renderChips();

  main.replaceChildren(form, chips, status, retry, sections);
  pauseOffScreen(form.querySelector<HTMLElement>(".search")!, alive);
  searcher.now(homeQuery(state));
}

/** The sections of the grid: a heading with the location, then its tiles. */
function grid(entries: Entry[], inSearch: boolean): HTMLElement[] {
  return groupByLocation(entries).map((s) => {
    const section = h(
      "section",
      { class: "section" },
      h("h2", {}, s.location ?? "No location"),
      h("div", { class: "tiles" }, ...s.entries.map((e) => tile(e, inSearch))),
    );
    // The stylesheet sizes a section by its number of tiles (--n). CSSOM
    // works under the CSP "style-src 'self'"; a style attribute wouldn't.
    section.style.setProperty("--n", String(s.entries.length));
    return section;
  });
}

/**
 * A box is drawn like the real storage boxes: a yellow lid with the
 * number written on it in blue marker, the category on the box below. An
 * item without a number is a plain tile.
 */
function tile(e: Entry, inSearch: boolean): HTMLElement {
  const t = tileText(e, inSearch);
  const link = { href: `/items/${e.id}`, "data-link": true };
  if (t.number === null) {
    return h(
      "a",
      { class: "tile thing", ...link },
      h("p", { class: "thing-text" }, t.text ?? "No number"),
      t.category !== null && h("span", { class: "thing-category" }, t.category),
    );
  }
  return h(
    "a",
    { class: "tile box", ...link },
    h("span", { class: "box-lid" }, h("span", { class: "box-number" }, t.number)),
    t.category !== null && h("span", { class: "box-category" }, t.category),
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
