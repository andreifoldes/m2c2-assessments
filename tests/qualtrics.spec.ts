import fs from "node:fs";
import path from "node:path";
import { test, expect, Page } from "@playwright/test";

// Stand-in public origins: the survey page and the hosted tasks are cross-origin,
// as on Qualtrics. (Chrome blocks a faked page from reaching localhost itself.)
const SURVEY_URL = "https://survey.test/jfe/form/SV_test";
const HOSTED_ORIGIN = "https://tasks.test";
const HOSTED_BASE = `${HOSTED_ORIGIN}/assessments/`;
const FACE = "assessments/fname/assets/fname/images/";

/** Fill in the generator with one task switched on and return the QSF object. */
async function generate(
  page: Page,
  task: string,
  value: number,
  params: string,
  prepare?: (page: Page) => Promise<void>,
) {
  await page.goto("/qualtrics/qsf-generator.html");
  // Typing 0 unticks a task; typing a number ticks it.
  for (const input of await page.locator('#sortableTasks input[type="number"]').all()) {
    await input.fill("0");
  }
  await page.locator(`#${task}`).fill(String(value));
  await page.locator(`#${task}_PARAMS`).fill(params);
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.locator("#autoNext").check();
  if (prepare) await prepare(page);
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

// The generator tells experimenters roughly how many characters a trial takes,
// because Qualtrics holds at most 20,000 in one text field. Those numbers live in
// qualtrics/trial-sizes.json. Refresh them with:
//   M2C2_MEASURE=1 npx playwright test tests/qualtrics.spec.ts --workers=1 -g "saves its results|upstream way"
const SIZES_FILE = path.resolve(__dirname, "../qualtrics/trial-sizes.json");

// Study, session, activity and device details: identical in every trial of a session.
const SESSION_FIELDS = [
  "data_type", "study_id", "study_uuid", "session_uuid", "activity_uuid", "activity_id",
  "activity_publish_uuid", "activity_version", "device_timezone", "device_timezone_offset_minutes",
  "locale", "activity_name", "participant_id", "session_id", "group", "wave", "qsf_gen_version",
  "device_metadata", "activity_begin_iso8601_timestamp",
];

/** Average characters in a saved trial row, and how many of them are session details; to the nearest 50. */
function trialSizes(saved: Record<string, string>): { perTrial: number; shared: number } {
  const rows = Object.entries(saved)
    .filter(([name, text]) => /_TRIAL_DATA_\d{3}$/.test(name) && text)
    .map(([, text]) => JSON.parse(text));
  const mean = (sizes: number[]) => Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length / 50) * 50;
  return {
    perTrial: mean(rows.map((row) => JSON.stringify(row).length)),
    shared: mean(rows.map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => SESSION_FIELDS.includes(k)))).length)),
  };
}

function checkTrialSize(task: string, saved: Record<string, string>) {
  const measured = trialSizes(saved);
  const stored: Record<string, typeof measured> = fs.existsSync(SIZES_FILE) ? JSON.parse(fs.readFileSync(SIZES_FILE, "utf8")) : {};
  if (process.env.M2C2_MEASURE) {
    stored[task] = measured;
    const sorted = Object.fromEntries(Object.entries(stored).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(SIZES_FILE, `${JSON.stringify(sorted, null, 2)}\n`);
    return;
  }
  expect(stored[task], `no stored trial size for ${task}: re-measure (see the comment above SIZES_FILE)`).toBeDefined();
  // Device details vary a little between browsers, so allow some slack.
  for (const key of ["perTrial", "shared"] as const) {
    expect(
      Math.abs(measured[key] - stored[task][key]) / stored[task][key],
      `${task}: ${key} is now about ${measured[key]} characters, not ${stored[task][key]}`,
    ).toBeLessThan(0.25);
  }
}

const NAMES: Record<string, string> = {
  PVT_BA: "PVT-BA", SART2: "SART2", DSST: "DSST", VISUAL_SEARCH: "Visual Search", PRICES: "Prices",
  FNAME: "FNAME", FNAME_PAIRS: "FNAME-Pairs", FNAME_PAIRS_DELAYED: "FNAME-Pairs", MVLT: "mVLT",
};

const CASES = [
  { task: "PVT_BA", value: 60, params: "max_duration_seconds=8,tutorial=false", rows: null },
  { task: "SART2", value: 3, params: "instructions=false", rows: 3 },
  { task: "DSST", value: 150, params: "duration_seconds=12,tutorial=false", rows: null },
  { task: "VISUAL_SEARCH", value: 2, params: "tutorial=false,feedback_duration_ms=100,iti_ms=50", rows: 2 },
  { task: "PRICES", value: 2, params: "tutorial=false,learning_duration_ms=300", rows: 2 },
  { task: "FNAME", value: 3, params: "show_tutorial=false,learning_duration_ms=300,delay_seconds=0", rows: 15 },
  {
    task: "FNAME_PAIRS", value: 4, rows: 8,
    label: "FNAME_PAIRS (learning 4 pairs)",
    params: "tutorial=false,learning_duration_ms=300,stimuli_base_url=https://faces.test/__faces/",
  },
  {
    task: "FNAME_PAIRS_DELAYED", value: 3, rows: 3,
    label: "FNAME_PAIRS_DELAYED (3 of 6 learned pairs)",
    params: "tutorial=false,learning_size=6,stimuli_base_url=https://faces.test/__faces/",
  },
  {
    task: "FNAME_PAIRS", value: 6, rows: 3,
    label: "FNAME_PAIRS (learning row run as delayed)",
    params: "phase=delayed,subset_size=3,tutorial=false,stimuli_base_url=https://faces.test/__faces/",
  },
  {
    task: "FNAME_PAIRS", value: 6, rows: 3,
    label: "FNAME_PAIRS (percent-encoded stimuli_base_url)",
    params: "phase=delayed,subset_size=3,tutorial=false,stimuli_base_url=https%3A%2F%2Ffaces.test%2F__faces%2F",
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
    checkTrialSize(task, saved);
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
    const qsf = await generate(page, task, task === "FNAME_PAIRS" ? 4 : 3, params);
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
  for (const input of await page.locator('#sortableTasks input[type="number"]').all()) await input.fill("0");
  await page.locator("#VISUAL_SEARCH").fill("2");
  await page.locator("#SART2").fill("3");
  await page.locator("#SART2_PARAMS").fill("instructions=false");
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.locator("#autoNext").check();
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.locator("#downloadLink")).toBeVisible();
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

test("one survey can hold FNAME-Pairs learning, other tasks, then delayed recall", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  for (const input of await page.locator('#sortableTasks input[type="number"]').all()) await input.fill("0");
  await page.locator("#FNAME_PAIRS").fill("10");
  await page.locator("#FNAME_PAIRS_PARAMS").fill("stimuli_base_url=https://faces.test/__faces/,list=2,subset_seed=7");
  await page.locator("#SART2").fill("3");
  await page.locator("#FNAME_PAIRS_DELAYED").fill("5");
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.locator("#autoNext").check();
  // Learning first, SART2 between, delayed recall last: the order is set by dragging.
  await page.evaluate(() => {
    const list = document.getElementById("sortableTasks")!;
    const row = (task: string) => list.querySelector(`li[data-task="${task}"]`)!;
    list.insertBefore(row("FNAME_PAIRS"), list.firstChild);
    list.insertBefore(row("FNAME_PAIRS_DELAYED"), row("SART2").nextSibling);
  });
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.locator("#downloadLink")).toBeVisible();
  const qsf = JSON.parse(
    await page.evaluate(async () => {
      const link = document.getElementById("downloadLink") as HTMLAnchorElement;
      return (await fetch(link.href)).text();
    }),
  );

  const order = (flowValue(qsf, "__js_M2C2_ASSESSMENT_ORDER") ?? "").split(",");
  expect(order.slice(0, 3)).toEqual(["FNAME_PAIRS", "SART2", "FNAME_PAIRS_DELAYED"]);

  // The delayed row copies what must match, and is forced to the delayed phase.
  const learning = flowValue(qsf, "__js_M2C2_ASSESSMENT_00_ADD_PARAMS")!;
  const delayed = new URLSearchParams(flowValue(qsf, "__js_M2C2_ASSESSMENT_02_ADD_PARAMS")!.replace(/,/g, "&"));
  expect(learning).not.toContain("phase=");
  expect(delayed.get("stimuli_base_url")).toBe("https://faces.test/__faces/");
  expect(delayed.get("list")).toBe("2");
  expect(delayed.get("subset_seed")).toBe("7");
  expect(delayed.get("learning_size")).toBe("10");
  expect(delayed.get("phase")).toBe("delayed");
  expect(String(flowValue(qsf, "__js_M2C2_ASSESSMENT_00_NUM_TRIALS"))).toBe("10");
  expect(String(flowValue(qsf, "__js_M2C2_ASSESSMENT_02_NUM_TRIALS"))).toBe("5");

  // Each session has its own data fields: 2 rows per learned pair, 1 per tested pair.
  const names = qsf.SurveyElements.filter((e: any) => e.Element === "SQ").map((e: any) => e.SecondaryAttribute as string);
  const count = (index: string) => names.filter((n) => new RegExp(`^M2C2_ASSESSMENT_${index}_TRIAL_DATA_\\d{3}$`).test(n)).length;
  expect(count("00")).toBe(20);
  expect(count("02")).toBe(5);
  await expect(page.locator("#m2c2Setup")).toContainText("Delayed recall runs later in this survey");
});

test("FNAME-Pairs learning needs at least 4 pairs", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  await page.locator("#FNAME_PAIRS").fill("3");
  await page.locator("#FNAME_PAIRS_PARAMS").fill("stimuli_base_url=https://faces.test/__faces/");
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.getByText("needs at least 4")).toBeVisible();
  await expect(page.locator("#downloadLink")).toBeHidden();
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
  // The generator's own default of 6 different-colour trials is more than 2 trials; it must be fitted.
  { task: "COLOR_SHAPES", value: 2, params: "instruction_type=short,number_of_different_colors_trials=6" },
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
    checkTrialSize(task, saved);
  });
}

test("Color Shapes with few trials caps its different-colour trials instead of hanging", async ({ page }) => {
  const fitted = await generate(page, "COLOR_SHAPES", 2, "number_of_different_colors_trials=6,shapes_presented_duration_ms=500");
  expect(JSON.stringify(fitted)).toContain("number_of_different_colors_trials=1");
  expect(JSON.stringify(fitted)).not.toContain("number_of_different_colors_trials=6");
  expect(JSON.stringify(fitted)).toContain("shapes_presented_duration_ms=500");
  // Enough trials: left as the experimenter set it.
  const kept = await generate(page, "COLOR_SHAPES", 12, "number_of_different_colors_trials=6");
  expect(JSON.stringify(kept)).toContain("number_of_different_colors_trials=6");
});

test("FNAME-Pairs without a stimulus host is refused", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  await page.locator("#FNAME_PAIRS").fill("20");
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.getByText("FNAME-Pairs needs stimuli_base_url")).toBeVisible();
  await expect(page.locator("#downloadLink")).toBeHidden();
});

/** Find a value in the survey flow's embedded data by field name. */
function flowValue(node: any, field: string): string | undefined {
  if (node && typeof node === "object") {
    if (node.Field === field) return node.Value;
    for (const child of Object.values(node)) {
      const found = flowValue(child, field);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

const tick = (page: Page, task: string) => page.locator(`li[data-task="${task}"] input.task-include`);
const rowOrder = (page: Page) =>
  page.locator("#sortableTasks li").evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.task));

test("every task has a tick box: the four stock tasks start ticked, the custom tasks unticked", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  const state = await page.locator("#sortableTasks li").evaluateAll((rows) =>
    rows.map((row) => [
      (row as HTMLElement).dataset.task,
      (row.querySelector("input.task-include") as HTMLInputElement).checked,
    ]),
  );
  expect(state.length).toBe(13);
  const ticked = state.filter(([, on]) => on).map(([task]) => task);
  expect(ticked).toEqual(["SYMBOL_SEARCH", "GRID_MEMORY", "COLOR_DOTS", "COLOR_SHAPES"]);
});

test("ticking restores a sensible number, unticking sets 0, typing a number ticks", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");

  await tick(page, "SYMBOL_SEARCH").uncheck();
  await expect(page.locator("#SYMBOL_SEARCH")).toHaveValue("0");
  await tick(page, "SYMBOL_SEARCH").check();
  await expect(page.locator("#SYMBOL_SEARCH")).toHaveValue("20");

  await page.locator("#SYMBOL_SEARCH").fill("7");
  await tick(page, "SYMBOL_SEARCH").uncheck();
  await tick(page, "SYMBOL_SEARCH").check();
  await expect(page.locator("#SYMBOL_SEARCH")).toHaveValue("7");

  await tick(page, "SART2").check();
  await expect(page.locator("#SART2")).toHaveValue("72");
  await page.locator("#PRICES").fill("5");
  await expect(tick(page, "PRICES")).toBeChecked();
  await page.locator("#PRICES").fill("0");
  await expect(tick(page, "PRICES")).not.toBeChecked();
});

test("unticked tasks are left out of the survey and the rows stay where they are", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  const before = await rowOrder(page);
  await tick(page, "GRID_MEMORY").uncheck();
  await tick(page, "VISUAL_SEARCH").check();
  await page.locator("#autoNext").check();
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.locator("#downloadLink")).toBeVisible();

  // No "Tasks Reordered" dialog, and the list was not rearranged.
  await expect(page.locator(".swal2-popup")).toHaveCount(0);
  expect(await rowOrder(page)).toEqual(before);

  const qsf = JSON.parse(
    await page.evaluate(async () => {
      const link = document.getElementById("downloadLink") as HTMLAnchorElement;
      return (await fetch(link.href)).text();
    }),
  );
  expect(flowValue(qsf.SurveyElements, "__js_M2C2_ASSESSMENT_ORDER")).toBe(
    "SYMBOL_SEARCH,COLOR_DOTS,COLOR_SHAPES,VISUAL_SEARCH",
  );
});

test("a survey with nothing ticked is refused", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  for (const task of ["SYMBOL_SEARCH", "GRID_MEMORY", "COLOR_DOTS", "COLOR_SHAPES"]) {
    await tick(page, task).uncheck();
  }
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();
  await expect(page.getByText("Tick at least one task")).toBeVisible();
});

test("after generating, a setup panel lists the link parameters and the data fields of the ticked tasks", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  await expect(page.locator("#m2c2Setup")).toBeHidden();

  await page.locator("#GRID_MEMORY").fill("0");
  await page.locator("#COLOR_DOTS").fill("0");
  await page.locator("#COLOR_SHAPES").fill("0");
  await page.locator("#SYMBOL_SEARCH").fill("3");
  await page.locator("#SART2").fill("4");
  await page.locator("#SART2_PARAMS").fill("tutorial=false");
  await page.locator("#studyId").fill("my-study");
  await page.locator("#hostedBaseUrl").fill(HOSTED_BASE);
  await page.getByRole("button", { name: "Generate Qualtrics QSF File" }).click();

  const panel = page.locator("#m2c2Setup");
  await expect(panel).toBeVisible();
  for (const name of ["M2C2_PARTICIPANT_ID", "M2C2_SESSION_ID", "M2C2_GROUP_ID", "M2C2_WAVE_ID"]) {
    await expect(panel.locator("td code", { hasText: name })).toBeVisible();
  }
  await expect(panel.locator("pre")).toContainText(
    "?M2C2_PARTICIPANT_ID=P001&M2C2_SESSION_ID=1&M2C2_GROUP_ID=A&M2C2_WAVE_ID=1",
  );

  // Only the ticked tasks, in order, with their own field names.
  const rows = panel.locator("table").nth(1).locator("tr").filter({ has: page.locator("td") });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Symbol Search");
  await expect(rows.nth(0)).toContainText("M2C2_ASSESSMENT_00_TRIAL_DATA_000");
  await expect(rows.nth(0)).toContainText("M2C2_ASSESSMENT_00_SCORING_DATA_000");
  await expect(rows.nth(0)).not.toContainText("OVERFLOW");
  await expect(rows.nth(1)).toContainText("SART2");
  await expect(rows.nth(1)).toContainText("M2C2_ASSESSMENT_01_TRIAL_DATA_OVERFLOW_00");
  await expect(rows.nth(1)).toContainText("tutorial=false");
  // Estimated size of a trial, so the experimenter can see how much Qualtrics will hold.
  await expect(rows.nth(0)).toContainText("characters per trial");
  await expect(rows.nth(1)).toContainText("overflow fields, which hold about");
  await expect(panel).toContainText("at most 20,000 characters in one text field");
  await expect(panel).toContainText("repeat in every trial");
  await expect(panel).toContainText("my-study");
  await expect(panel).toContainText(HOSTED_BASE);
  await expect(panel).not.toContainText("separate surveys");

  // Changing the form hides it, like the download link.
  await page.locator("#SYMBOL_SEARCH").fill("5");
  await expect(panel).toBeHidden();
});

test("the setup panel warns that FNAME-Pairs sessions are separate surveys", async ({ page }) => {
  const qsf = await generate(page, "FNAME_PAIRS", 6, "phase=delayed,stimuli_base_url=https://example.org/x/");
  expect(qsf).toBeTruthy();
  await expect(page.locator("#m2c2Setup")).toContainText("separate surveys");
});

const hintRow = (page: Page, task: string) => page.locator(`li[data-task="${task}"]`);

/** Open a task's parameter list and click every parameter in it. */
async function addAllParameters(page: Page, task: string) {
  const row = hintRow(page, task);
  await row.locator("summary").click();
  const buttons = row.locator(".param-hint button");
  for (let i = 0; i < (await buttons.count()); i++) await buttons.nth(i).click();
}

test("every task lists the parameters it accepts, and clicking one adds it to the box", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  for (const task of await page.locator("#sortableTasks li").evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.task!))) {
    await expect(hintRow(page, task).locator("summary")).toContainText("Parameters you can set");
  }

  const box = page.locator("#SYMBOL_SEARCH_PARAMS");
  await hintRow(page, "SYMBOL_SEARCH").locator("summary").click();
  await hintRow(page, "SYMBOL_SEARCH").locator("button", { hasText: "instruction_type=long" }).click();
  await hintRow(page, "SYMBOL_SEARCH").locator("button", { hasText: "lure_percent=0.5" }).click();
  await expect(box).toHaveValue("instruction_type=long,lure_percent=0.5");

  // Clicking again resets that value instead of adding a duplicate; other text is kept.
  await box.fill("lure_percent=0.9,show_fps=true");
  await hintRow(page, "SYMBOL_SEARCH").locator("button", { hasText: "lure_percent=0.5" }).click();
  await expect(box).toHaveValue("lure_percent=0.5,show_fps=true");
});

test("the lists leave out what the generator sets itself, and show what each task needs", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  const names = (task: string) =>
    hintRow(page, task).locator(".param-hint button").evaluateAll((b) => b.map((x) => (x.textContent ?? "").split("=")[0]));

  // Stock tasks: trials and language are set elsewhere on the page.
  const stock = await names("COLOR_DOTS");
  expect(stock).toContain("instruction_type");
  for (const hidden of ["number_of_trials", "locale", "scoring"]) expect(stock).not.toContain(hidden);

  // Custom tasks: the number box owns the length; the task keeps its own locale.
  expect(await names("VISUAL_SEARCH")).not.toContain("number_of_trials");
  expect(await names("PRICES")).toEqual(expect.arrayContaining(["locale", "currency"]));
  expect(await names("SART2")).toEqual(expect.arrayContaining(["skippable_instructions", "numeric_feedback"]));
  for (const unsupported of ["token", "callback_url", "pid", "webcam", "webgazer", "light"]) {
    expect(await names("SART2")).not.toContain(unsupported);
  }

  // FNAME-Pairs needs an image address, listed first and added with a placeholder.
  expect((await names("FNAME_PAIRS"))[0]).toBe("stimuli_base_url");
  await hintRow(page, "FNAME_PAIRS").locator("summary").click();
  await hintRow(page, "FNAME_PAIRS").locator("button", { hasText: "stimuli_base_url" }).click();
  await expect(page.locator("#FNAME_PAIRS_PARAMS")).toHaveValue("stimuli_base_url=https://your-host/path/");
});

test("with every offered default added, a stock task still runs and saves its data", async ({ page }) => {
  const qsf = await generate(page, "SYMBOL_SEARCH", 2, "", async (p) => {
    await addAllParameters(p, "SYMBOL_SEARCH");
    // Short instructions so the test's tapper can get through them.
    const box = p.locator("#SYMBOL_SEARCH_PARAMS");
    await box.fill((await box.inputValue()).replace("instruction_type=long", "instruction_type=short"));
  });
  await runSurvey(page, qsf);
  await playUntilSubmitted(page);
  const saved = await fields(page);
  expect(JSON.parse(saved.M2C2_ASSESSMENT_00_TRIAL_DATA_000)).toBeTruthy();
  expect(JSON.parse(saved.M2C2_ASSESSMENT_00_SCORING_DATA_000)).toBeTruthy();
});

test("with every offered default added, a custom task still runs and saves its data", async ({ page }) => {
  const qsf = await generate(page, "SART2", 3, "", (p) => addAllParameters(p, "SART2"));
  await runSurvey(page, qsf);
  await playUntilSubmitted(page);
  const saved = await fields(page);
  expect(JSON.parse(saved.M2C2_ASSESSMENT_00_SCORING_DATA_000).n_trials).toBe(3);
});

test("every task row shows an estimate of the characters in one trial", async ({ page }) => {
  await page.goto("/qualtrics/qsf-generator.html");
  const notes = await page.locator("#sortableTasks li .trial-size").allTextContents();
  expect(notes).toHaveLength(13);
  for (const note of notes) expect(note).toMatch(/^\u2248 [\d,]+ characters per trial$/);
});
