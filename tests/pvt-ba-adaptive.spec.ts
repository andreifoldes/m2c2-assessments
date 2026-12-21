import { test, expect, type Page } from "@playwright/test";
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

  test("a long run that may not stop yet stays defined", () => {
    const algorithm = new AdaptiveAlgorithm();
    for (let i = 0; i < 60; i++) algorithm.update(true, 1, false);
    algorithm.update(false, 1, false);

    expect(algorithm.shouldStop()).toBe(false);
    expect(algorithm.getTrialCount()).toBe(61);
    expect(algorithm.getPosteriors()).toEqual({ HIGH: 0, MEDIUM: 0, LOW: 1 });
    expect(algorithm.getClassification()).toBe("LOW");

    algorithm.update(false, 1); // the minimum duration has passed
    expect(algorithm.shouldStop()).toBe(true);
  });
});

type Trial = {
  cumulative_lpfs: number;
  elapsed_test_time_ms: number;
  classification: string | null;
};

/** Run the task in debug mode, tapping every 250 ms, and return its trials. */
async function tapThrough(page: Page, params: string): Promise<Trial[]> {
  await page.goto(`/assessments/pvt-ba/?tutorial=false&${params}`);
  // Long inter-stimulus intervals make every tap a false start.
  // The START button sits in the middle of the game's lower part; the same
  // point then serves as the response tap.
  const { width, height } = page.viewportSize()!;
  const results = page.locator("pre");
  await expect(async () => {
    await page.mouse.click(width / 2, height * (670 / 800));
    await expect(results).toBeVisible({ timeout: 250 });
  }).toPass({ intervals: [0], timeout: 45_000 });
  return JSON.parse((await results.textContent()) ?? "[]");
}

test.describe("PVT-BA min_duration_seconds", () => {
  const SLOW_ISI = "min_isi_ms=20000&max_isi_ms=20000";

  test("by default the test stops as soon as it can decide", async ({ page }) => {
    const trials = await tapThrough(page, `${SLOW_ISI}&max_duration_seconds=30`);

    expect(trials).toHaveLength(6);
    expect(trials.at(-1)?.classification).toBe("LOW");
  });

  test("with the minimum at the maximum it runs the whole time", async ({ page }) => {
    const trials = await tapThrough(
      page,
      `${SLOW_ISI}&max_duration_seconds=10&min_duration_seconds=10`,
    );
    const last = trials.at(-1)!;

    expect(trials.length).toBeGreaterThan(6);
    expect(last.elapsed_test_time_ms).toBeGreaterThanOrEqual(8_500);
    // A full-length run is classified by its lapse and false start count.
    const count = last.cumulative_lpfs;
    expect(last.classification).toBe(count <= 6 ? "HIGH" : count <= 16 ? "MEDIUM" : "LOW");
    expect(trials.slice(0, -1).every((t) => t.classification === null)).toBe(true);
  });
});
