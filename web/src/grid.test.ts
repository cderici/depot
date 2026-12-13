import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry, ListReply } from "./api";
import { Pages, groupByLocation, newestFirst, searching, tileText } from "./grid";

function entry(id: number, location: string | null, more: Partial<Entry> = {}): Entry {
  return {
    id,
    version: 1,
    number: id,
    excerpt: "",
    category: null,
    owners: [],
    tags: [],
    location,
    cover_photo: null,
    photo_count: 0,
    updated_at: "2026-01-01T00:00:00Z",
    updated_by: null,
    ...more,
  };
}

/** The sections as [location, ids] pairs. */
function shape(entries: Entry[]): [string | null, number[]][] {
  return groupByLocation(entries).map((s) => [s.location, s.entries.map((e) => e.id)]);
}

test("no entries make no sections", () => {
  assert.deepEqual(groupByLocation([]), []);
});

test("sections follow their first entry, and entries keep their order", () => {
  const list = [entry(5, "Garage"), entry(2, "Attic"), entry(9, "Garage"), entry(1, "Attic"), entry(3, "Basement")];
  assert.deepEqual(shape(list), [
    ["Garage", [5, 9]],
    ["Attic", [2, 1]],
    ["Basement", [3]],
  ]);
});

test("entries without a location form one section, the last", () => {
  const list = [entry(1, "Attic"), entry(2, null), entry(3, "Garage"), entry(4, ""), entry(5, "Attic")];
  assert.deepEqual(shape(list), [
    ["Attic", [1, 5]],
    ["Garage", [3]],
    [null, [2, 4]],
  ]);
  assert.deepEqual(shape([entry(1, null)]), [[null, [1]]]);
});

/** An entry changed at the given minute of one day. */
const at = (id: number, location: string | null, minute: number) =>
  entry(id, location, { updated_at: `2026-01-01T00:${String(minute).padStart(2, "0")}:00Z` });

test("newestFirst puts the location whose first box came last on top, and no location last", () => {
  // Attic got its first box at minute 3, Garage at 5, Patio at 9.
  const list = [at(1, "Attic", 3), at(2, null, 1), at(3, "Garage", 5), at(4, "Attic", 30), at(5, "Patio", 9), at(6, null, 40)];
  assert.deepEqual(
    newestFirst(groupByLocation(list)).map((s) => [s.location, s.entries.map((e) => e.id)]),
    [
      ["Patio", [5]],
      ["Garage", [3]],
      ["Attic", [1, 4]],
      [null, [2, 6]],
    ],
  );
});

test("newestFirst keeps the order of equal times, and compares times, not their text", () => {
  const list = [at(1, "Attic", 2), at(2, "Garage", 2)];
  assert.deepEqual(newestFirst(groupByLocation(list)).map((s) => s.location), ["Attic", "Garage"]);
  // 0.5 s is later than 0.25 s, though the text sorts the other way.
  const half = entry(3, "Patio", { updated_at: "2026-01-01T00:00:00.5Z" });
  const quarter = entry(4, "Shed", { updated_at: "2026-01-01T00:00:00.25Z" });
  assert.deepEqual(newestFirst(groupByLocation([quarter, half])).map((s) => s.location), ["Patio", "Shed"]);
  assert.deepEqual(newestFirst([]), []);
});

test("two spellings of a location are two sections, as in the filter chips", () => {
  assert.deepEqual(shape([entry(1, "Garage"), entry(2, "garage")]), [
    ["Garage", [1]],
    ["garage", [2]],
  ]);
});

test("box 0 is grouped like any box", () => {
  assert.deepEqual(shape([entry(0, "Attic", { number: 0 }), entry(1, "Attic")]), [["Attic", [0, 1]]]);
});

test("searching means search text that isn't only whitespace", () => {
  assert.equal(searching(""), false);
  assert.equal(searching("  \t "), false);
  assert.equal(searching(" lamp "), true);
  assert.equal(searching("0"), true);
});

test("a box tile shows its number and category; the text only in a search", () => {
  const box = entry(42, "Attic", { category: "Books", excerpt: "Old notebooks" });
  assert.deepEqual(tileText(box, false), { number: "42", category: "Books", text: null });
  assert.deepEqual(tileText(box, true), { number: "42", category: "Books", text: "Old notebooks" });
});

test("box 0 has the number 0", () => {
  assert.deepEqual(tileText(entry(0, null, { number: 0 }), false), { number: "0", category: null, text: null });
});

test("an item without a number shows the start of its contents", () => {
  const thing = entry(7, "Hall", { number: null, category: "Lamps", excerpt: "Floor lamp" });
  assert.deepEqual(tileText(thing, false), { number: null, category: "Lamps", text: "Floor lamp" });
  assert.deepEqual(tileText(thing, true), { number: null, category: "Lamps", text: "Floor lamp" });
});

test("an empty category or excerpt shows nothing", () => {
  assert.deepEqual(tileText(entry(3, null, { category: "", excerpt: "" }), true), { number: "3", category: null, text: null });
  assert.deepEqual(tileText(entry(4, null, { number: null, excerpt: "" }), false), { number: null, category: null, text: null });
});

function reply(ids: number[], next: string | null = null): ListReply {
  return { items: ids.map((id) => entry(id, null)), next, more: false };
}

const ids = (p: Pages) => p.entries.map((e) => e.id);

test("a first page starts the list and asks for the next page", () => {
  const p = new Pages();
  assert.equal(p.add(null, reply([1, 2], "2:2")), "2:2");
  assert.deepEqual(ids(p), [1, 2]);
});

test("a later page appends, and the last page asks for nothing", () => {
  const p = new Pages();
  p.add(null, reply([1, 2], "2:2"));
  assert.equal(p.add("2:2", reply([3, 4], "4:4")), "4:4");
  assert.equal(p.add("4:4", reply([5])), null);
  assert.deepEqual(ids(p), [1, 2, 3, 4, 5]);
});

test("an item already shown is skipped, for example after its number grew", () => {
  const p = new Pages();
  p.add(null, reply([1, 2], "2:2"));
  p.add("2:2", reply([3, 1, 4]));
  assert.deepEqual(ids(p), [1, 2, 3, 4]);
});

test("a new first page replaces the list, also its seen items", () => {
  const p = new Pages();
  p.add(null, reply([1, 2], "2:2"));
  assert.equal(p.add(null, reply([2, 7])), null);
  assert.deepEqual(ids(p), [2, 7]);
  p.add("7:7", reply([1]));
  assert.deepEqual(ids(p), [2, 7, 1]);
});

test("clear empties the list and forgets the seen items", () => {
  const p = new Pages();
  p.add(null, reply([1, 2], "2:2"));
  p.clear();
  assert.deepEqual(ids(p), []);
  p.add("2:2", reply([1]));
  assert.deepEqual(ids(p), [1]);
});
