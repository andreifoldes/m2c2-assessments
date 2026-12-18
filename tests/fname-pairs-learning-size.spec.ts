import { test, expect } from "@playwright/test";
import { learningPool, selectPairs, selectSubset } from "../assessments/fname-pairs/stimuli.js";

const LIST = Array.from({ length: 20 }, (_, i) => ({
  pair_id: i + 1,
  gender: i % 2 ? "F" : "M",
  name: `name${i + 1}`,
}));
const ids = (pairs: { pair_id: number }[]) => pairs.map((p) => p.pair_id);

test.describe("FNAME-Pairs learning_size", () => {
  test("learning studies a seeded subset of the list", () => {
    const pool = selectPairs(LIST, { phase: "learning", learningSize: 10, subsetSize: 20, subsetSeed: 7 });
    expect(pool).toHaveLength(10);
    expect(ids(pool)).toEqual(ids(selectPairs(LIST, { phase: "learning", learningSize: 10, subsetSize: 20, subsetSeed: 7 })));
  });

  test("delayed recall draws only from the learned pairs", () => {
    const learned = new Set(ids(selectPairs(LIST, { phase: "learning", learningSize: 10, subsetSize: 20, subsetSeed: 7 })));
    const tested = selectPairs(LIST, { phase: "delayed", learningSize: 10, subsetSize: 5, subsetSeed: 7 });
    const rest = selectPairs(LIST, { phase: "delayed", learningSize: 10, subsetSize: 5, subsetSeed: 7, complement: true });
    expect(tested).toHaveLength(5);
    expect(rest).toHaveLength(5);
    for (const id of [...ids(tested), ...ids(rest)]) expect(learned.has(id)).toBe(true);
    expect(ids(tested).filter((id) => ids(rest).includes(id))).toEqual([]);
  });

  test("the default of 20 behaves as before", () => {
    expect(ids(selectPairs(LIST, { phase: "learning", learningSize: 20, subsetSize: 20, subsetSeed: 0 }))).toEqual(ids(LIST));
    expect(ids(selectPairs(LIST, { phase: "delayed", learningSize: 20, subsetSize: 10, subsetSeed: 42 }))).toEqual(
      ids(selectSubset(LIST, 10, 42)),
    );
  });

  test("the pool stays between 4 and 20 pairs", () => {
    expect(learningPool(LIST, 2, 0)).toHaveLength(4);
    expect(learningPool(LIST, 99, 0)).toHaveLength(20);
    expect(learningPool(LIST, NaN, 0)).toHaveLength(20);
  });
});
