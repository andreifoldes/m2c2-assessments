/**
 * Fails when a task cannot be used in Qualtrics, or when the generator's
 * registry has drifted from the task sources. Run by CI
 * (.github/workflows/qualtrics.yml) and with `npm run qualtrics:check`.
 *
 * Adding a task needs a hand-written entry in hosted-tasks.js, because how
 * many data rows a task produces cannot be read from its code. This check
 * makes sure nobody forgets.
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { TASKS } from "../website/tasks.config.mjs";
import { resolveTask } from "../website/scripts/task-model.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "..");
const keyOf = (id) => id.toUpperCase().replace(/-/g, "_");

const { tasks: registry } = vm.runInNewContext(
  `${fs.readFileSync(path.join(dir, "hosted-tasks.js"), "utf8")}\n;({ tasks: M2C2_HOSTED_TASKS })`,
);
const upstream = fs.readFileSync(path.join(dir, "upstream", "qualtrics-qsf-generator.html"), "utf8");
const upstreamTasks = new Set([...upstream.matchAll(/<li data-task="([A-Z0-9_]+)"/g)].map((m) => m[1]));

const problems = [];
const fail = (message) => problems.push(message);

// Every task needs a measured trial size, which the generator shows to experimenters.
const sizes = JSON.parse(fs.readFileSync(path.join(dir, "trial-sizes.json"), "utf8"));
for (const config of TASKS) {
  if (!sizes[keyOf(config.id)]) {
    fail(`${config.id}: no trial size in qualtrics/trial-sizes.json. Measure it: M2C2_MEASURE=1 npx playwright test tests/qualtrics.spec.ts --workers=1 -g "saves its results|upstream way"`);
  }
}

for (const config of TASKS) {
  const key = keyOf(config.id);

  if (config.kind === "m2c2kit") {
    if (!upstreamTasks.has(key)) {
      fail(`${config.id}: it is not in the upstream QSF generator, so it cannot be used in Qualtrics yet. Update qualtrics/upstream/ once upstream supports it.`);
    }
    continue;
  }

  const entry = registry[key];
  if (!entry) {
    fail(`${config.id}: it is documented but has no ${key} entry in qualtrics/hosted-tasks.js, so the generator does not offer it. Add one (see "For maintainers" in website/content/qualtrics.md).`);
    continue;
  }

  const folder = path.basename(path.dirname(config.wrapperFile));
  if (entry.path !== folder) {
    fail(`${config.id}: hosted-tasks.js says the page is at "${entry.path}", but the task lives in assessments/${folder}/.`);
  }

  const wrapper = fs.readFileSync(path.join(root, config.wrapperFile), "utf8");
  if (!wrapper.includes("m2c2:complete")) {
    fail(`${config.id}: ${config.wrapperFile} never posts "m2c2:complete", so results cannot reach Qualtrics. Add an embed=1 mode that does.`);
  }

  const task = resolveTask(config);
  if (entry.param && !(entry.param in task.schema)) {
    fail(`${config.id}: the generator sets "${entry.param}" from its number box, but the task no longer has that parameter. Update hosted-tasks.js.`);
  }
  if (entry.requires && !(entry.requires in task.schema) && !task.wrapper.urlKeys.has(entry.requires)) {
    fail(`${config.id}: the generator requires "${entry.requires}", but the task no longer reads it. Update hosted-tasks.js.`);
  }
}

// A second row of a task (FNAME-Pairs delayed recall) points at its first row.
for (const [key, entry] of Object.entries(registry)) {
  if (!entry.variantOf) continue;
  const base = registry[entry.variantOf];
  if (!base) {
    fail(`${key}: variantOf "${entry.variantOf}" is not in hosted-tasks.js.`);
    continue;
  }
  if (entry.path !== base.path) fail(`${key}: it runs "${entry.path}" but ${entry.variantOf} runs "${base.path}".`);
  if (!sizes[key]) fail(`${key}: no trial size in qualtrics/trial-sizes.json (copy ${entry.variantOf}'s).`);
  const config = TASKS.find((t) => keyOf(t.id) === entry.variantOf);
  const task = config ? resolveTask(config) : null;
  if (task && entry.param && !(entry.param in task.schema)) {
    fail(`${key}: the generator sets "${entry.param}" from its number box, but the task no longer has that parameter.`);
  }
  for (const name of [...(entry.inherit ?? []), ...Object.keys(entry.force ?? {})]) {
    if (task && !(name in task.schema) && !task.wrapper.urlKeys.has(name)) {
      fail(`${key}: it sets "${name}", but the task no longer reads it.`);
    }
  }
}

for (const key of Object.keys(registry)) {
  if (registry[key].variantOf) continue;
  if (!TASKS.some((t) => t.kind === "custom" && keyOf(t.id) === key)) {
    fail(`${key}: it is in hosted-tasks.js but not in website/tasks.config.mjs. Remove it, or document the task.`);
  }
}

// A task folder that nothing documents is a task nobody registered either.
const NOT_TASKS = new Set(["webcam", "webgazer", "ambient-light", "@m2c2kit"]);
const documented = new Set(TASKS.filter((t) => t.kind === "custom").map((t) => path.basename(path.dirname(t.wrapperFile))));
for (const entry of fs.readdirSync(path.join(root, "assessments"), { withFileTypes: true })) {
  if (!entry.isDirectory() || NOT_TASKS.has(entry.name) || documented.has(entry.name)) continue;
  if (fs.existsSync(path.join(root, "assessments", entry.name, "index.html"))) {
    fail(`assessments/${entry.name}/ looks like a task but is not in website/tasks.config.mjs, so it is not documented or offered in the Qualtrics generator.`);
  }
}

if (problems.length) {
  for (const problem of problems) console.error(`::error::${problem}`);
  console.error(`\n${problems.length} problem(s) with the Qualtrics generator.`);
  process.exit(1);
}
console.log(`Qualtrics generator covers all ${TASKS.length} tasks.`);
