/**
 * The parameters an experimenter can put in a task's "Additional Parameters"
 * box, with their defaults and descriptions, for the QSF generator to show.
 *
 * Read from the task sources by the same code the docs use, so the list
 * cannot drift from what the tasks accept. Keyed by the generator's task keys
 * (SYMBOL_SEARCH, PVT_BA, ...).
 */

import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TASKS, WRAPPER_PARAM_DOCS } from "../website/tasks.config.mjs";
import { resolveTask } from "../website/scripts/task-model.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const { tasks: hosted } = vm.runInNewContext(
  `${fs.readFileSync(path.join(dir, "hosted-tasks.js"), "utf8")}\n;({ tasks: M2C2_HOSTED_TASKS })`,
);

// Not offered: set by the generator itself, meaningless in a survey, or
// unsupported there. The language list sets the locale of the stock tasks only.
const NOT_OFFERED = new Set([
  "embed", "token", "callback_url", "pid", "show_end_screen", "webcam", "webgazer", "light",
]);
const SET_BY_GENERATOR = new Set(["locale", "scoring", "number_of_trials"]);

const keyOf = (id) => id.toUpperCase().replace(/-/g, "_");

/** Something that can be written as key=value in a comma-separated box. */
function simple(value) {
  if (["number", "boolean"].includes(typeof value)) return true;
  return typeof value === "string" && value !== "" && !/[,=]/.test(value) && !/^[{[]/.test(value);
}

function firstSentence(text) {
  // "e.g." and "i.e." do not end a sentence.
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  const masked = clean.replace(/\b(e\.g|i\.e)\./gi, (m) => "#".repeat(m.length));
  const end = masked.search(/[.!?](\s|$)/);
  const sentence = end === -1 ? clean : clean.slice(0, end + 1);
  return sentence.length > 150 ? `${sentence.slice(0, 147)}...` : sentence;
}

export function buildParamHints() {
  const hints = {};
  for (const config of TASKS) {
    const task = resolveTask(config);
    const key = keyOf(task.id);
    const registry = hosted[key];
    const own = registry?.param; // the number box sets this one
    const hidden = new Set([
      ...NOT_OFFERED,
      ...(registry?.hide ?? []),
      ...(task.kind === "m2c2kit" ? SET_BY_GENERATOR : []),
      ...(own ? [own] : []),
    ]);
    const list = [];

    for (const [name, spec] of Object.entries(task.schema)) {
      if (hidden.has(name) || !simple(spec.default)) continue;
      let urlName = name;
      if (task.kind === "custom" && !task.wrapper.forwardsAllParams) {
        if (task.wrapper.urlKeys.has(name)) urlName = name;
        else if (task.wrapper.urlAliases[name]) urlName = task.wrapper.urlAliases[name];
        else if (name === "show_tutorial" && task.wrapper.urlKeys.has("tutorial")) urlName = "tutorial";
        else continue; // the wrapper never reads it from the URL
      }
      list.push({
        name: urlName,
        default: spec.default,
        options: spec.enum && spec.enum.every(simple) ? spec.enum : undefined,
        description: firstSentence(spec.description),
      });
    }

    // Wrapper-level parameters the task needs and the schema does not hold.
    const docs = { ...WRAPPER_PARAM_DOCS, ...(config.wrapperParamDocs ?? {}) };
    if (registry?.requires && !list.some((p) => p.name === registry.requires)) {
      list.unshift({
        name: registry.requires,
        required: true,
        description: firstSentence(docs[registry.requires]?.description),
      });
    }
    if (list.length) hints[key] = list;
  }

  // A second row of a task (FNAME-Pairs delayed recall) offers its first
  // row's parameters, less the ones it hides or sets from its number box.
  for (const [key, entry] of Object.entries(hosted)) {
    if (!entry.variantOf || !hints[entry.variantOf]) continue;
    const hidden = new Set([...(entry.hide ?? []), ...(entry.param ? [entry.param] : []), ...Object.keys(entry.force ?? {})]);
    // A required address is copied from the first row; offering a placeholder would overwrite it.
    const own = hints[entry.variantOf].filter((hint) => !hidden.has(hint.name) && !hint.required);
    // The first row hides the parameter its own number box sets; this row's box sets another.
    const base = hosted[entry.variantOf];
    const task = TASKS.find((config) => keyOf(config.id) === entry.variantOf);
    const spec = task ? resolveTask(task).schema[base.param] : null;
    if (spec && !hidden.has(base.param) && simple(spec.default)) {
      own.push({ name: base.param, default: spec.default, description: firstSentence(spec.description) });
    }
    hints[key] = own;
  }
  return hints;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hints = buildParamHints();
  for (const [key, list] of Object.entries(hints)) {
    console.log(`\n== ${key} (${list.length})`);
    for (const p of list) console.log(`  ${p.name}=${p.default ?? "<required>"}${p.options ? `  [${p.options.join("|")}]` : ""}  ${p.description.slice(0, 70)}`);
  }
}
