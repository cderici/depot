import assert from "node:assert/strict";
import { test } from "node:test";
import { chipText, emptyHome, homeAddress, homeQuery, isFiltered, listPath, offered, readHome, sortValues, toggleValue } from "./homestate";

test("readHome takes the search text and the four filters", () => {
  assert.deepEqual(readHome("?q=lamp&owner=Ada&category=Kitchen&location=Garage&tag=fragile&x=1"), {
    q: "lamp",
    owner: ["Ada"],
    category: ["Kitchen"],
    location: ["Garage"],
    tag: ["fragile"],
  });
  assert.deepEqual(readHome(""), emptyHome());
  assert.deepEqual(readHome("?q=%C3%A7ay+bardak"), { ...emptyHome(), q: "çay bardak" });
});

test("readHome takes every value of a filter, sorted, without empty ones and repeats", () => {
  assert.deepEqual(readHome("?owner=Bora&owner=&owner=ada&owner=Bora&owner=Ada").owner, ["Ada", "ada", "Bora"]);
  assert.deepEqual(readHome("?tag=%C4%B0z&tag=iz&tag=b").tag, ["b", "iz", "İz"]);
});

test("homeQuery is one canonical string: fixed order, empty values left out", () => {
  assert.equal(homeQuery(emptyHome()), "");
  assert.equal(homeQuery({ ...emptyHome(), tag: ["a&b"], q: "çay bardak" }), "q=%C3%A7ay+bardak&tag=a%26b");
  assert.equal(homeQuery(readHome("?tag=x&owner=Ada&q=lamp")), "q=lamp&owner=Ada&tag=x");
  assert.equal(homeQuery({ ...emptyHome(), owner: ["Bora", "Ada", "Bora"] }), "owner=Ada&owner=Bora");
  assert.equal(homeQuery({ ...emptyHome(), owner: ["Ada", "Bora"] }), homeQuery({ ...emptyHome(), owner: ["Bora", "Ada"] }));
});

test("homeAddress and readHome round-trip", () => {
  const s = { q: "kış lastiği", owner: ["Ada", "Bora"], category: [], location: ["Bodrum #2"], tag: ["?"] };
  const a = homeAddress(s);
  assert.equal(a, "/?q=k%C4%B1%C5%9F+lasti%C4%9Fi&owner=Ada&owner=Bora&location=Bodrum+%232&tag=%3F");
  assert.deepEqual(readHome(a.slice(1)), s);
  assert.equal(homeAddress(emptyHome()), "/");
});

test("toggleValue adds a value in order, and takes it out again", () => {
  assert.deepEqual(toggleValue([], "Bora"), ["Bora"]);
  assert.deepEqual(toggleValue(["Bora"], "Ada"), ["Ada", "Bora"]);
  assert.deepEqual(toggleValue(["Ada", "Bora"], "Bora"), ["Ada"]);
  assert.deepEqual(toggleValue(["Ada"], "Ada"), []);
  assert.deepEqual(toggleValue(["ada"], "Ada"), ["Ada", "ada"]); // two spellings are two values
});

test("sortValues orders by key, then by spelling", () => {
  assert.deepEqual(sortValues(["b", "A", "a", "", "B", "a"]), ["A", "a", "B", "b"]);
  assert.deepEqual(sortValues([]), []);
});

test("chipText names the first value and counts the others", () => {
  assert.equal(chipText("Owner", []), "Owner");
  assert.equal(chipText("Owner", ["Ada"]), "Owner: Ada");
  assert.equal(chipText("Owner", ["Ada", "Bora"]), "Owner: Ada +1");
  assert.equal(chipText("Tag", ["a", "b", "c"]), "Tag: a +2");
});

test("offered adds chosen values that no item has, with 0", () => {
  const inUse = [
    { value: "Ada", count: 2 },
    { value: "Bora", count: 1 },
  ];
  assert.deepEqual(offered(inUse, []), inUse);
  assert.deepEqual(offered(inUse, ["Bora"]), inUse);
  assert.deepEqual(offered(inUse, ["Ada", "Cem"]), [...inUse, { value: "Cem", count: 0 }]);
  assert.deepEqual(offered([], ["Cem"]), [{ value: "Cem", count: 0 }]);
});

test("listPath asks for the first page with the default size", () => {
  assert.equal(listPath("", null), "/api/items");
  assert.equal(listPath("q=lamp&tag=x", null), "/api/items?q=lamp&tag=x");
});

test("listPath asks for a later page with the cursor and 100 items", () => {
  assert.equal(listPath("", "42"), "/api/items?after=42&limit=100");
  assert.equal(listPath("owner=Ada", "a+b"), "/api/items?owner=Ada&after=a%2Bb&limit=100");
});

test("isFiltered is false only without text and filters", () => {
  assert.equal(isFiltered(emptyHome()), false);
  assert.equal(isFiltered({ ...emptyHome(), q: " " }), true);
  assert.equal(isFiltered({ ...emptyHome(), tag: ["x"] }), true);
});
