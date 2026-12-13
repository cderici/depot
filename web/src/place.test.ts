import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./apierror";
import { type Placeable, placeBox, placeChoices } from "./place";

type Call = [number, string | null, number];

/** An update that answers from the queue, recording its calls. */
function updater(answers: (Placeable | ApiError)[]) {
  const calls: Call[] = [];
  const update = async (id: number, patch: { location: string | null }, version: number) => {
    calls.push([id, patch.location, version]);
    const a = answers.shift();
    if (a === undefined) throw new Error("no answer left");
    if (a instanceof ApiError) throw a;
    return a;
  };
  return { calls, update };
}

const conflict = (item: Placeable) => new ApiError(409, "version_conflict", "changed", undefined, undefined, undefined, item);
const seen: Placeable = { id: 7, version: 3, location: null };

test("a box is placed with the version from the list", async () => {
  const u = updater([{ id: 7, version: 4, location: "Attic" }]);
  assert.deepEqual(await placeBox(u.update, seen, "Attic"), { item: { id: 7, version: 4, location: "Attic" }, ours: true });
  assert.deepEqual(u.calls, [[7, "Attic", 3]]);
});

test("a box changed elsewhere, but not moved, is placed with the current version", async () => {
  const u = updater([conflict({ id: 7, version: 5, location: null }), { id: 7, version: 6, location: "Garage" }]);
  assert.deepEqual(await placeBox(u.update, seen, "Garage"), { item: { id: 7, version: 6, location: "Garage" }, ours: true });
  assert.deepEqual(u.calls, [
    [7, "Garage", 3],
    [7, "Garage", 5],
  ]);
});

test("a box moved elsewhere keeps that move", async () => {
  const u = updater([conflict({ id: 7, version: 5, location: "Patio" })]);
  assert.deepEqual(await placeBox(u.update, seen, "Garage"), { item: { id: 7, version: 5, location: "Patio" }, ours: false });
  assert.equal(u.calls.length, 1);
});

test("a box already moved to the same place counts as placed", async () => {
  const u = updater([conflict({ id: 7, version: 5, location: "Garage" })]);
  assert.deepEqual(await placeBox(u.update, seen, "Garage"), { item: { id: 7, version: 5, location: "Garage" }, ours: true });
  assert.equal(u.calls.length, 1);
});

test("a box can go back to unknown", async () => {
  const u = updater([{ id: 7, version: 5, location: null }]);
  const placed = await placeBox(u.update, { id: 7, version: 4, location: "Attic" }, null);
  assert.deepEqual(placed, { item: { id: 7, version: 5, location: null }, ours: true });
  assert.deepEqual(u.calls, [[7, null, 4]]);
});

test("other failures reject, and so does a second conflict", async () => {
  const gone = new ApiError(404, "not_found", "gone");
  await assert.rejects(placeBox(updater([gone]).update, seen, "Attic"), gone);
  const again = conflict({ id: 7, version: 6, location: "Patio" });
  await assert.rejects(placeBox(updater([conflict({ id: 7, version: 5, location: null }), again]).update, seen, "Attic"), again);
});

test("the places end with unknown", () => {
  assert.deepEqual(placeChoices(["In the house", "Attic"]), ["In the house", "Attic", null]);
  assert.deepEqual(placeChoices([]), [null]);
});
