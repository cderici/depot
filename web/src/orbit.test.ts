import assert from "node:assert/strict";
import { test } from "node:test";
import { dashes, far, near, type Light } from "./orbit";

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** The opacity where the given dashes overlap. */
const stacked = (ds: { opacity: number }[]) => 1 - ds.reduce((left, d) => left * (1 - d.opacity), 1);

test("two dashes: the longer covers the whole light, the shorter half of it", () => {
  const ds = dashes({ tail: 10, head: 20, peak: 0.6 }, 2);
  assert.deepEqual(ds[0]!.pattern, [0, 0, 30, 70]);
  assert.deepEqual(ds[1]!.pattern, [0, 5, 15, 80]);
  assert.ok(close(ds[0]!.opacity, 0.3));
  assert.ok(close(ds[1]!.opacity, 0.3 / 0.7));
  assert.ok(close(stacked(ds), 0.6));
});

test("the m longest dashes overlap to m/n of the peak", () => {
  for (const light of [near, far, { tail: 5, head: 5, peak: 1 }] as Light[]) {
    for (const n of [1, 6, 16]) {
      const ds = dashes(light, n);
      assert.equal(ds.length, n);
      for (let m = 1; m <= n; m++) {
        assert.ok(close(stacked(ds.slice(0, m)), (light.peak * m) / n), `m=${m} n=${n}`);
      }
    }
  }
});

test("every dash covers the brightest point and repeats once around the frame", () => {
  for (const light of [near, far]) {
    const ds = dashes(light, 16);
    for (const [i, d] of ds.entries()) {
      const [zero, gap, dash, rest] = d.pattern;
      assert.equal(zero, 0);
      assert.ok(gap! >= 0 && rest! >= 0);
      assert.ok(close(zero! + gap! + dash! + rest!, 100));
      assert.ok(gap! <= light.tail && gap! + dash! >= light.tail);
      if (i > 0) assert.ok(dash! < ds[i - 1]!.pattern[2]!, "longest first");
    }
    assert.ok(close(ds[0]!.pattern[1]!, 0));
    assert.ok(close(ds[0]!.pattern[2]!, light.tail + light.head));
  }
});

test("the lights are the homepage's: a fifth and a sixth of the round", () => {
  assert.ok(close(near.tail + near.head, 75 / 3.6));
  assert.ok(close(far.tail + far.head, 60 / 3.6));
  assert.equal(near.peak, 0.75);
  assert.ok(close(far.peak, 0.6 * 0.45));
});
