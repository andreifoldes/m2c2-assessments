import { test, expect } from "@playwright/test";
import { AdaptiveAlgorithm, LIKELIHOOD_RATIOS } from "../assessments/pvt-ba/adaptive-algorithm.js";

/** Feed outcomes (true = lapse or false start) in one time bin until it stops. */
function run(outcomes: boolean[], timeBin = 0) {
  const algorithm = new AdaptiveAlgorithm();
  for (const isLpfs of outcomes) {
    algorithm.update(isLpfs, timeBin);
    if (algorithm.shouldStop()) break;
  }
  return algorithm;
}

test.describe("PVT-BA adaptive algorithm", () => {
  test("likelihood ratios span the ranges stated in Basner 2022", () => {
    const span = (values: number[]) => [Math.min(...values), Math.max(...values)];
    const column = (outcome: "lpfs" | "nonLpfs", category: "HIGH" | "LOW") =>
      span(LIKELIHOOD_RATIOS.map((bin) => bin[outcome][category]));

    expect(column("lpfs", "LOW")).toEqual([3.09, 4.921]); // 3- to 5-fold
    expect(column("lpfs", "HIGH")).toEqual([0.144, 0.246]); // down 75-85%
    expect(column("nonLpfs", "LOW")).toEqual([0.574, 0.776]); // down 22-43%
    expect(column("nonLpfs", "HIGH")).toEqual([1.22, 1.403]); // up 22-40%
  });

  test("six lapses and one valid response in the first 30 s stop as LOW", () => {
    const algorithm = run([true, true, true, false, true, true, true]);
    expect(algorithm.shouldStop()).toBe(true);
    expect(algorithm.getClassification()).toBe("LOW");
    expect(algorithm.getTrialCount()).toBe(7);
  });

  test("five lapses are not enough to stop", () => {
    expect(run([true, true, true, true, true]).shouldStop()).toBe(false);
  });
});
