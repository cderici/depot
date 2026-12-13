import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry, ListReply } from "./api";
import { Pages, groupByLocation, searching, tileText } from "./grid";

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

test("with unknownFirst, the section without a location comes first, the others keep their order", () => {
  const es = [entry(1, "Garage"), entry(2, null), entry(3, "Attic"), entry(4, ""), entry(5, "Garage")];
  const ids = (unknownFirst: boolean) => groupByLocation(es, unknownFirst).map((s) => [s.location, s.entries.map((e) => e.id)]);
  assert.deepEqual(ids(true), [
    [null, [2, 4]],
    ["Garage", [1, 5]],
    ["Attic", [3]],
  ]);
  assert.deepEqual(ids(false), [
    ["Garage", [1, 5]],
    [null, [2, 4]],
    ["Attic", [3]],
  ]);
  assert.deepEqual(groupByLocation([entry(1, "Attic")], true).map((s) => s.location), ["Attic"]);
});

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

test("entries without a location form one section at the place of the first one", () => {
  const list = [entry(1, "Attic"), entry(2, null), entry(3, "Garage"), entry(4, ""), entry(5, "Attic")];
  assert.deepEqual(shape(list), [
    ["Attic", [1, 5]],
    [null, [2, 4]],
    ["Garage", [3]],
  ]);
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
