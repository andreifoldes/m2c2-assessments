import { test, expect, Page } from "@playwright/test";

const URL = "/assessments/dsst/index.html?test=1";
const BUTTON_Y = 640;
const digitX = (digit: number) => 200 + (digit - 5) * 42;

async function waitForGameReady(page: Page): Promise<void> {
  await page.waitForSelector("canvas", { timeout: 30_000 });
  await page.waitForFunction(() => {
    const hidden = (id: string) => {
      const el = document.getElementById(id);
      return !el || window.getComputedStyle(el).display === "none";
    };
    return hidden("m2c2kit-spinner-div") && hidden("m2c2kit-canvas-overlay-div");
  }, { timeout: 30_000 });
  await page.waitForTimeout(500);
}

/** Click at game coordinates (400x800). */
async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator("canvas").first().boundingBox())!;
  const scale = Math.min(box.width / 400, box.height / 800);
  await page.mouse.click(
    box.x + (box.width - 400 * scale) / 2 + x * scale,
    box.y + (box.height - 800 * scale) / 2 + y * scale,
  );
}

const state = (page: Page) =>
  page.evaluate(() => {
    const a = (window as any).__assessment;
    return {
      key: a._key as string[], row: a._row as string[], position: a._position as number,
      rowIndex: a._rowIndex as number, count: a._trialIndex as number,
    };
  });

const waitForBlock = (page: Page, block: string) =>
  page.waitForFunction(
    (b) => {
      const a = (window as any).__assessment;
      return a._accepting && a._block === b;
    },
    block,
    { timeout: 15_000 },
  );

/** Answer the current symbol, correctly or one digit off. */
async function answer(page: Page, correct = true) {
  const s = await state(page);
  const right = s.key.indexOf(s.row[s.position]) + 1;
  await tap(page, digitX(correct ? right : (right % 9) + 1), BUTTON_Y);
  await page.waitForFunction((n) => (window as any).__assessment._trialIndex > n, s.count);
}

async function results(page: Page) {
  const pre = page.locator("pre");
  await expect(pre).toBeVisible({ timeout: 30_000 });
  return JSON.parse((await pre.textContent()) ?? "[]");
}

test("practice, then a timed block that refills rows and scores only the test", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${URL}&duration_seconds=12`);
  await waitForGameReady(page);

  await tap(page, 200, BUTTON_Y); // Continue
  await waitForBlock(page, "practice");
  const practice = await state(page);
  for (let i = 0; i < 9; i++) await answer(page);

  await page.waitForTimeout(1000);
  await tap(page, 200, BUTTON_Y); // I am ready
  await waitForBlock(page, "test");
  const first = await state(page);
  expect(first.key.filter((s) => practice.key.includes(s))).toEqual([]);

  // 11 answers run into a second row; answers 0 and 10 are wrong
  for (let i = 0; i < 11; i++) await answer(page, i !== 0 && i !== 10);
  const second = await state(page);
  expect(second).toMatchObject({ rowIndex: 1, position: 2, key: first.key });
  expect([...second.row].sort()).toEqual([...second.key].sort());

  const trials = await results(page);
  await expect(page.getByText("Correct: 9 of 11")).toBeVisible();
  expect(errors).toEqual([]);
  const timed = trials.filter((t: any) => t.block === "test");
  expect(trials).toHaveLength(20);
  expect(timed.map((t: any) => t.correct)).toEqual(Array.from({ length: 11 }, (_, i) => i !== 0 && i !== 10));
  expect(timed.map((t: any) => t.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1]);
  for (const t of trials) {
    expect(t.correct).toBe(t.response_digit === t.correct_digit);
    expect(t.rt_ms).toBeGreaterThan(0);
  }
  // Response times add up to the time of the last response
  const total = timed.reduce((sum: number, t: any) => sum + t.rt_ms, 0);
  expect(Math.abs(total - timed[10].block_time_ms)).toBeLessThan(15);
});

test("the block ends on time and later taps are ignored", async ({ page }) => {
  await page.goto(`${URL}&tutorial=false&duration_seconds=2`);
  await waitForGameReady(page);
  await tap(page, 200, BUTTON_Y);
  await waitForBlock(page, "test");
  const deadline = Date.now() + 3500;
  while (Date.now() < deadline && !(await page.locator("pre").isVisible())) {
    await tap(page, digitX(5), BUTTON_Y);
    await page.waitForTimeout(40);
  }
  const trials = await results(page);
  expect(trials.length).toBeGreaterThan(2);
  for (const t of trials) expect(t.block_time_ms).toBeLessThanOrEqual(2000);
});

test("no answers at all still completes with a score of 0", async ({ page }) => {
  await page.goto(`${URL}&tutorial=false&duration_seconds=1`);
  await waitForGameReady(page);
  await tap(page, 200, BUTTON_Y);
  expect(await results(page)).toEqual([]);
  await expect(page.getByText("Correct: 0 of 0")).toBeVisible();
});

test("the test key is fixed by default and shuffled with randomize_key", async ({ page }) => {
  const keyFor = async (query: string) => {
    await page.goto(`${URL}&tutorial=false${query}`);
    await waitForGameReady(page);
    await tap(page, 200, BUTTON_Y);
    await waitForBlock(page, "test");
    return (await state(page)).key;
  };
  const fixed = await keyFor("");
  expect(await keyFor("")).toEqual(fixed);
  // A shuffle leaves the order unchanged once in 362,880 runs
  const random = await keyFor("&randomize_key=true");
  expect(random).not.toEqual(fixed);
  expect([...random].sort()).toEqual([...fixed].sort());
});

test("the callback POST carries the score, token and pid", async ({ page }) => {
  let body: any = null;
  await page.route((url) => url.pathname === "/fake-callback", async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.goto(`${URL}&tutorial=false&duration_seconds=5&keypad=3x3&token=t1&pid=P001&callback_url=/fake-callback`);
  await waitForGameReady(page);
  await tap(page, 200, BUTTON_Y);
  await waitForBlock(page, "test");
  for (const correct of [true, false, true]) await answer(page, correct);
  await expect(page.getByText("Assessment Complete")).toBeVisible({ timeout: 20_000 });
  expect(body).toMatchObject({
    token: "t1",
    pid: "P001",
    data: { n_correct: 2, n_responses: 3, n_errors: 1 },
  });
  expect(body.data.trials).toHaveLength(3);
  // The settings used (defaults included) are saved with the score and in every trial
  const settings = { duration_seconds: 5, randomize_key: false, keypad: "row", show_tutorial: false };
  expect(body.data.settings).toEqual(settings);
  for (const t of body.data.trials) expect(t).toMatchObject(settings);
  // The link as written, typos included, but without the upload credentials
  expect(body.data.url_parameters).toEqual({
    test: "1", tutorial: "false", duration_seconds: "5", keypad: "3x3", pid: "P001",
  });
});

test.describe("on a phone, by touch", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  for (const keypad of ["row", "grid"]) {
    test(`all 9 digits can be tapped with keypad=${keypad}, and the layout is saved`, async ({ page }) => {
      let data: any = null;
      await page.route((url) => url.pathname === "/fake-callback", async (route) => {
        data = route.request().postDataJSON().data;
        await route.fulfill({ contentType: "application/json", body: "{}" });
      });
      await page.goto(`${URL}&tutorial=false&duration_seconds=10&keypad=${keypad}&token=t1&callback_url=/fake-callback`);
      await waitForGameReady(page);
      const box = (await page.locator("canvas").first().boundingBox())!;
      const scale = box.height / 800;
      const touch = (x: number, y: number) => page.touchscreen.tap(box.x + x * scale, box.y + y * scale);
      await touch(200, 640); // I am ready
      await waitForBlock(page, "test");
      for (let i = 0; i < 9; i++) {
        const s = await state(page);
        const digit = s.key.indexOf(s.row[s.position]) + 1;
        if (keypad === "row") await touch(digitX(digit), BUTTON_Y);
        // Near a corner of the button, outside where the single row would be
        else await touch(80 + ((digit - 1) % 3) * 120 + 50, 590 + Math.floor((digit - 1) / 3) * 74 + 27);
        await page.waitForFunction((n) => (window as any).__assessment._trialIndex > n, s.count);
      }
      await expect(page.getByText("Assessment Complete")).toBeVisible({ timeout: 20_000 });
      expect(data.settings.keypad).toBe(keypad);
      const trials = data.trials;
      expect(trials.every((t: any) => t.keypad === keypad)).toBe(true);
      expect(trials.map((t: any) => t.response_digit).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(trials.every((t: any) => t.correct)).toBe(true);
    });
  }
});
