import { test, expect, Page } from "@playwright/test";

// Stand-in public origins: the survey page and the hosted tasks are cross-origin,
// as on Qualtrics. (Chrome blocks a faked page from reaching localhost itself.)
const SURVEY_URL = "https://survey.test/jfe/form/SV_test";
const HOSTED_ORIGIN = "https://tasks.test";
const HOSTED_BASE = `${HOSTED_ORIGIN}/assessments/`;
const FACE = "assessments/fname/assets/fname/images/";

/** Fill in the generator with one task switched on and return the QSF object. */
async function generate(page: Page, task: string, value: number, params: string) {
  await page.goto("/qualtrics/qsf-generator.html");
  for (const input of await page.locator("#sortableTasks input").all()) {
    await input.fill("0");
  }
  await page.locator(`#${task}`).fill(String(value));
  await page.locator(`#${task}_PARAMS`).fill(params);
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.locator("#autoNext").check();
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.locator("#downloadLink")).toBeVisible();
  const text = await page.evaluate(async () => {
    const link = document.getElementById("downloadLink") as HTMLAnchorElement;
    return (await fetch(link.href)).text();
  });
  return JSON.parse(text);
}

/** Run one page of the QSF against a stand-in for Qualtrics. */
async function runSurvey(page: Page, qsf: any, pageNumber = 0) {
  const block = qsf.SurveyElements.find((e: any) => e.Element === "BL").Payload[0];
  const pages: string[][] = [[]];
  for (const element of block.BlockElements) {
    if (element.Type === "Page Break") pages.push([]);
    else pages[pages.length - 1].push(element.QuestionID);
  }
  const questions = pages[pageNumber].map((id) =>
    qsf.SurveyElements.find((e: any) => e.Element === "SQ" && e.PrimaryAttribute === id),
  );
  const runner = questions[0];
  const sinks = questions.slice(1);
  const qid = runner.PrimaryAttribute;
  const flow = qsf.SurveyElements.find((e: any) => e.Element === "FL").Payload.Flow[0];
  const data: Record<string, string> = {};
  for (const entry of flow.EmbeddedData) {
    data[entry.Field] = String(entry.Value ?? "").replace("${e://Field/M2C2_PARTICIPANT_ID}", "P001");
  }

  const html = `<!DOCTYPE html><div id="${qid}"></div>
    ${sinks.map((s: any) => `<div id="${s.PrimaryAttribute}"><textarea data-field="${s.SecondaryAttribute}"></textarea></div>`).join("")}
    <button class="NextButton" onclick="window.__submitted = true">Next</button>
    <script>
      const data = ${JSON.stringify(data)};
      window.Qualtrics = { SurveyEngine: {
        addOnload: (fn) => fn.call({ questionId: "${qid}" }),
        addOnPageSubmit: () => {},
        getJSEmbeddedData: (name) => data["__js_" + name],
        setJSEmbeddedData: () => {},
      } };
    </script>`;
  await page.route(SURVEY_URL, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto(SURVEY_URL);
  await page.addScriptTag({ content: runner.Payload.QuestionJS });
}

type Point = [number, number];

/** A sweep over the whole 400x800 game area; suits every task but Grid Memory. */
const SWEEP: Point[] = [];
for (let y = 120; y <= 760; y += 40) for (const x of [100, 200, 300]) SWEEP.push([x, y]);

// Grid Memory: mark a new cell then press Done, so three dots accumulate; then
// OK / Next. Never presses Back.
const GRID: Point[] = [100, 150, 200, 250, 300].flatMap((x): Point[] => [[x, 300], [200, 700]]);
GRID.push([200, 600], [300, 700]);

/** Tap the given game coordinates in turn until the survey advances. */
async function playUntilSubmitted(page: Page, points: Point[] = SWEEP) {
  const { width, height } = page.viewportSize()!;
  const scale = Math.min(width / 400, height / 800);
  const left = (width - 400 * scale) / 2;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    for (const [x, y] of points) {
      if (await page.evaluate(() => (window as any).__submitted === true)) return;
      await page.mouse.click(left + x * scale, y * scale);
      await page.waitForTimeout(points === GRID ? 400 : 40);
    }
  }
  throw new Error("task did not finish");
}

async function fields(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("textarea")].map((t) => [t.dataset.field!, t.value]),
    ),
  );
}

const NAMES: Record<string, string> = {
  PVT_BA: "PVT-BA", SART2: "SART2", VISUAL_SEARCH: "Visual Search", PRICES: "Prices",
  FNAME: "FNAME", FNAME_PAIRS: "FNAME-Pairs", MVLT: "mVLT",
};

const CASES = [
  { task: "PVT_BA", value: 60, params: "max_duration_seconds=8,tutorial=false", rows: null },
  { task: "SART2", value: 3, params: "instructions=false", rows: 3 },
  { task: "VISUAL_SEARCH", value: 2, params: "tutorial=false,feedback_duration_ms=100,iti_ms=50", rows: 2 },
  { task: "PRICES", value: 2, params: "tutorial=false,learning_duration_ms=300", rows: 2 },
  { task: "FNAME", value: 3, params: "show_tutorial=false,learning_duration_ms=300,delay_seconds=0", rows: 15 },
  { task: "FNAME_PAIRS", value: 3, params: "phase=delayed,tutorial=false,stimuli_base_url=https://faces.test/__faces/", rows: 3 },
  {
    task: "FNAME_PAIRS", value: 3, rows: 3,
    label: "FNAME_PAIRS (percent-encoded stimuli_base_url)",
    params: "phase=delayed,tutorial=false,stimuli_base_url=https%3A%2F%2Ffaces.test%2F__faces%2F",
  },
  { task: "MVLT", value: 1, params: "tutorial=false,study_duration_ms=500,number_of_distractors=2,recognition_timeout_ms=300,inter_trial_delay_ms=100", rows: 14 },
];

test.beforeEach(async ({ context }) => {
  test.setTimeout(150_000);
  // Serve the hosted origin from the local static server.
  await context.route(`${HOSTED_ORIGIN}/**`, async (route) => {
    const url = route.request().url().replace(HOSTED_ORIGIN, "http://localhost:8192");
    const response = await route.fetch({ url });
    const headers = { ...response.headers(), "access-control-allow-origin": "*" };
    await route.fulfill({ response, headers });
  });
});

for (const { task, value, params, rows, label } of CASES) {
  test(`${label ?? task} saves its results into the Qualtrics fields`, async ({ page, context, request }) => {
    // CFD faces are not redistributable, so stand in a bundled FNAME face.
    const faces = await (await request.get(`/${FACE}selected-faces.json`)).json();
    const face = await (await request.get(`/${FACE}${faces[0].filename}`)).body();
    await context.route("**/__faces/**", (route) =>
      route.fulfill({ contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" }, body: face }),
    );

    await runSurvey(page, await generate(page, task, value, params));
    await playUntilSubmitted(page);

    const saved = await fields(page);
    const trials = Object.entries(saved)
      .filter(([name, text]) => /_TRIAL_DATA_\d{3}$/.test(name) && text)
      .map(([, text]) => JSON.parse(text));
    if (rows === null) expect(trials.length).toBeGreaterThan(0);
    else expect(trials.length).toBe(rows);
    expect(trials[0]).toMatchObject({ activity_name: NAMES[task], participant_id: "P001", study_id: "demo-study" });
    expect(saved.M2C2_ASSESSMENT_00_TRIAL_DATA_OVERFLOW_00).toBe("");
    expect(JSON.parse(saved.M2C2_ASSESSMENT_00_SCORING_DATA_000).n_trials).toBe(trials.length);
  });
}

test("trials beyond the reserved rows go to the overflow field", async ({ page }) => {
  await runSurvey(page, await generate(page, "PVT_BA", 1, "max_duration_seconds=8,tutorial=false"));
  await playUntilSubmitted(page);
  const saved = await fields(page);
  const total = JSON.parse(saved.M2C2_ASSESSMENT_00_SCORING_DATA_000).n_trials;
  expect(total).toBeGreaterThan(1);
  const chunks = Object.entries(saved).filter(([name, text]) => name.includes("OVERFLOW") && text);
  expect(chunks.flatMap(([, text]) => JSON.parse(text))).toHaveLength(total - 1);
  for (const text of Object.values(saved)) expect(text.length).toBeLessThanOrEqual(20_000);
});

test("a large overflow is split so no field exceeds the Qualtrics limit", async ({ page }) => {
  const qsf = await generate(page, "PVT_BA", 1, "");
  // A stand-in task page that reports 60 long trials straight away.
  const body = `<script>parent.postMessage({ type: "m2c2:complete", summary: {}, data: { trials:
    Array.from({ length: 60 }, (_, i) => ({ trial_index: i, pad: "x".repeat(900) })) } }, "*");</script>`;
  await page.route(`${HOSTED_BASE}pvt-ba/**`, (route) =>
    route.fulfill({ contentType: "text/html", headers: { "access-control-allow-origin": "*" }, body }),
  );
  await runSurvey(page, qsf);
  await page.waitForFunction(() => (window as any).__submitted === true);

  const saved = await fields(page);
  const chunks = Object.entries(saved).filter(([name, text]) => name.includes("OVERFLOW") && text);
  expect(chunks.length).toBeGreaterThan(1);
  for (const [, text] of chunks) expect(text.length).toBeLessThanOrEqual(20_000);
  const indexes = chunks.flatMap(([, text]) => JSON.parse(text)).map((t: any) => t.trial_index);
  expect(indexes).toEqual(Array.from({ length: 59 }, (_, i) => i + 1));
});

for (const [label, task, params] of [
  ["a wrong base URL", "VISUAL_SEARCH", ""],
  ["unreachable stimuli", "FNAME_PAIRS", "stimuli_base_url=https://nowhere.invalid/"],
]) {
  test(`${label} offers a way on and records the error`, async ({ page }) => {
    const qsf = await generate(page, task, 3, params);
    if (task === "VISUAL_SEARCH") {
      await page.route(`${HOSTED_BASE}visual-search/**`, (route) =>
        route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "missing" }),
      );
    }
    await runSurvey(page, qsf);
    await page.locator("#m2c2-continue").click({ timeout: 60_000 });
    await page.waitForFunction(() => (window as any).__submitted === true);
    const saved = await fields(page);
    expect(JSON.parse(saved.M2C2_ASSESSMENT_00_SCORING_DATA_000).error).toBeTruthy();
  });
}

test("the second task of a survey saves under its own position", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  for (const input of await page.locator("#sortableTasks input").all()) await input.fill("0");
  await page.locator("#VISUAL_SEARCH").fill("2");
  await page.locator("#SART2").fill("3");
  await page.locator("#SART2_PARAMS").fill("instructions=false");
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.locator("#autoNext").check();
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  // Moving the unused tasks to the bottom raises an information dialog.
  await page.getByRole("button", { name: "OK" }).click();
  const qsf = JSON.parse(
    await page.evaluate(async () => {
      const link = document.getElementById("downloadLink") as HTMLAnchorElement;
      return (await fetch(link.href)).text();
    }),
  );

  // Custom tasks keep their list order: SART2 first, then Visual Search.
  await runSurvey(page, qsf, 1);
  await playUntilSubmitted(page);
  const saved = await fields(page);
  expect(JSON.parse(saved.M2C2_ASSESSMENT_01_TRIAL_DATA_000).activity_name).toBe("Visual Search");
  expect(JSON.parse(saved.M2C2_ASSESSMENT_01_SCORING_DATA_000).n_trials).toBe(2);
});

test("more Prices items than the task has are refused", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  await page.locator("#PRICES").fill("45");
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.getByText("Prices has stimuli for at most 39")).toBeVisible();
});

// Loaded from the jsDelivr CDN by the upstream runner, so these need a network.
const STOCK = [
  { task: "SYMBOL_SEARCH", value: 2, params: "instruction_type=short" },
  { task: "COLOR_DOTS", value: 2, params: "instruction_type=short" },
  { task: "COLOR_SHAPES", value: 2, params: "instruction_type=short,number_of_different_colors_trials=1" },
  { task: "GRID_MEMORY", value: 1, params: "instruction_type=short,interference_duration_ms=1000,dot_present_duration_ms=500" },
];

for (const { task, value, params } of STOCK) {
  test(`${task} (stock) still runs the upstream way`, async ({ page }) => {
    const qsf = await generate(page, task, value, params);
    expect(JSON.stringify(qsf)).not.toContain("m2c2RunHosted");
    await runSurvey(page, qsf);
    await playUntilSubmitted(page, task === "GRID_MEMORY" ? GRID : SWEEP);
    const saved = await fields(page);
    expect(JSON.parse(saved.M2C2_ASSESSMENT_00_TRIAL_DATA_000)).toMatchObject({ participant_id: "P001" });
  });
}

test("FNAME-Pairs without a stimulus host is refused", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  await page.locator("#FNAME_PAIRS").fill("20");
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.getByText("FNAME-Pairs needs stimuli_base_url")).toBeVisible();
  await expect(page.locator("#downloadLink")).toBeHidden();
});
