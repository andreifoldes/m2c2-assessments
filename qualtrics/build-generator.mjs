/**
 * Builds qsf-generator.html from the vendored upstream generator plus
 * hosted-tasks.js. Run `npm run qualtrics:build` after editing either.
 *
 * Every edit is anchored on upstream text and fails loudly if it moved, so
 * updating upstream/ is: copy the new file in, rebuild, run the tests.
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { buildParamHints } from "./param-hints.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");

const extension = read("hosted-tasks.js");
const setupPanel = read("setup-panel.js");
const paramHints = buildParamHints();
const trialSizes = JSON.parse(read("trial-sizes.json"));
const { tasks, baseUrl } = vm.runInNewContext(
  `${extension}\n;({ tasks: M2C2_HOSTED_TASKS, baseUrl: M2C2_HOSTED_DEFAULT_BASE_URL })`,
);

let html = read("upstream/qualtrics-qsf-generator.html").replace(/\r\n/g, "\n");

function edit(anchor, replacement) {
  const parts = html.split(anchor);
  if (parts.length !== 2) {
    throw new Error(`Expected exactly one match, found ${parts.length - 1}: ${anchor}`);
  }
  html = parts.join(replacement);
}

const listItems = Object.entries(tasks)
  .map(
    ([key, task]) => `            <li data-task="${key}">
                <div class="task-name-container">
                    <span>${task.label ?? task.name}</span>
                    <div style="font-size: 0.75em; color: #666;">hosted page</div>
                </div>
                <div>
                    <input type="number" id="${key}" name="${key}" required min="0" value="0">
                    <label for="${key}" style="font-size: 0.75em; color: #666; margin-top: 2px;">try ${task.suggested}<br>${task.box}</label>
                </div>
                <textarea id="${key}_PARAMS" name="${key}_PARAMS" rows="4" cols="50"
                    placeholder="${task.placeholder ?? (task.requires ? `${task.requires}=https://your-host/path/ (required)` : "Additional Parameters")}"></textarea>
            </li>
`,
  )
  .join("");

edit("<h1>M2C2 Qualtrics QSF Generator</h1>", `<h1>M2C2 Qualtrics QSF Generator</h1>
    <p class="instructions"><strong>Extended edition</strong> for
    <a href="https://github.com/andreifoldes/m2c2-assessments">m2c2-assessments</a>, based on the
    <a href="https://github.com/m2c2-project/qualtrics-qsf-generator">m2c2-project generator</a> (MIT).
    Tick the tasks you want in your survey. The tasks marked <em>hosted page</em> start unticked.
    See the <a href="https://andreifoldes.github.io/m2c2-assessments/docs/qualtrics">Qualtrics guide</a>.</p>`);

edit(
  `placeholder="Additional Parameters">number_of_different_colors_trials=6,shapes_presented_duration_ms=500</textarea>
            </li>
`,
  `placeholder="Additional Parameters">number_of_different_colors_trials=6,shapes_presented_duration_ms=500</textarea>
            </li>
${listItems}`,
);

edit(
  `<div class="auto-next-container">`,
  `<div class="inline-input-container">
            <label for="hostedBaseUrl">Hosted tasks base URL</label>
            <input type="url" id="hostedBaseUrl" name="hostedBaseUrl" size="70" value="${baseUrl}">
        </div>
        <div class="auto-next-container">`,
);

edit(`value="2026_03_25">`, `value="2026_03_25_hosted5">`);

// Upstream moves tasks with 0 trials to the bottom and says so in a dialog.
// Tasks that are not ticked are now left out of the survey instead
// (m2c2PrepareActivities), so the rows stay where the experimenter put them.
edit(`return aTrials === 0 ? 1 : bTrials === 0 ? -1 : 0;`, `return 0;`);

// The tick box is an <input> too: look only at the number box.
{
  const before = "querySelector('input')";
  const count = html.split(before).length - 1;
  if (count !== 5) throw new Error(`Expected 5 reads of a row's first input, found ${count}`);
  html = html.split(before).join(`querySelector('input[type="number"]')`);
}

edit(
  "You must have at least one task with trials greater than 0.",
  "Tick at least one task and give it a number of trials above 0.",
);

edit(
  "        .task-name-container {",
  `        .task-list li { width: 700px; flex-wrap: wrap; }
        .trial-size { width: 100px; margin: 4px 0 0 20px; font-size: 0.75em; color: #666; }
        .param-hints { flex: 0 0 100%; margin-top: 8px; font-size: 0.85em; cursor: default; }
        .param-hints summary { cursor: pointer; color: #1a4d8f; }
        .param-hints p { margin: 6px 0; color: #555; }
        .param-hint { display: flex; gap: 10px; align-items: baseline; padding: 2px 0; }
        .param-hint button { flex: 0 0 250px; text-align: left; font-family: monospace; font-size: 0.95em; cursor: pointer; overflow-wrap: anywhere; }
        .task-list li .param-hint span { width: auto; flex: 1; color: #444; }
        .task-list li input.task-include {
            width: auto;
            margin: 0 14px 0 0;
            transform: scale(1.4);
            cursor: pointer;
        }
        .task-list li.task-off { opacity: 0.55; }
        .task-name-container {`,
);

edit(
  "function generateQSF(language, autoComplete, studyId, sessionActivities, qsfGenVersion) {",
  `function generateQSF(language, autoComplete, studyId, sessionActivities, qsfGenVersion) {
            sessionActivities = m2c2PrepareActivities(sessionActivities);`,
);

edit(
  "return new Blob([JSON.stringify(qsf)], { type: 'application/json' });",
  `const hostedBaseUrl = document.getElementById('hostedBaseUrl').value.trim();
            m2c2ExtendQSF(qsf, sessionActivities, hostedBaseUrl);
            m2c2ShowSetup(qsf, sessionActivities, studyId, hostedBaseUrl);
            return new Blob([JSON.stringify(qsf)], { type: 'application/json' });`,
);

// Where the "Set up your survey" panel appears.
edit(
  `<a id="downloadLink" style="display:none">Download the Qualtrics QSF File</a>`,
  `<a id="downloadLink" style="display:none">Download the Qualtrics QSF File</a>
    <div id="m2c2Setup" style="display:none"></div>`,
);
edit(
  "        .task-name-container {",
  `        #m2c2Setup { width: 700px; margin: 20px 0; }
        #m2c2Setup h2 { margin-bottom: 4px; }
        #m2c2Setup h3 { margin: 18px 0 6px; }
        .m2c2-setup-table { border-collapse: collapse; width: 100%; font-size: 0.9em; }
        .m2c2-setup-table th, .m2c2-setup-table td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
        .m2c2-setup-table th { background: #f0f0f0; }
        .m2c2-setup-table td:nth-child(-n+2), .m2c2-setup-table th:nth-child(-n+2) { white-space: nowrap; overflow-wrap: normal; }
        .m2c2-setup-table code { font-size: 0.85em; }
        .m2c2-setup-table td:nth-child(4) { overflow-wrap: normal; min-width: 120px; }
        .m2c2-setup-link { background: #f6f6f6; border: 1px solid #ccc; padding: 8px; white-space: pre-wrap; word-break: break-all; }
        .task-name-container {`,
);

if (extension.includes("</script") || setupPanel.includes("</script")) {
  throw new Error("an inlined script cannot contain a closing script tag");
}

// One tick box per task. Ticking restores a sensible number of trials,
// unticking sets it to 0 (the task is then left out), and typing a number
// ticks or unticks the box to match.
const hintData = JSON.stringify(paramHints).replace(/</g, "\\u003c");
const tickBoxes = `    <script>
        // Parameters each task accepts, read from the task sources by qualtrics/param-hints.mjs.
        const M2C2_PARAM_HINTS = ${hintData};

        // Measured size of a saved trial row, in characters (qualtrics/trial-sizes.json).
        // "shared" is the part that is the same in every trial (study, session and device details).
        const M2C2_TRIAL_SIZES = ${JSON.stringify(trialSizes)};

        function m2c2SizeNote(row) {
            const size = M2C2_TRIAL_SIZES[row.dataset.task];
            if (!size) return;
            const note = document.createElement('div');
            note.className = 'trial-size';
            note.textContent = '\u2248 ' + size.perTrial.toLocaleString('en-US') + ' characters per trial';
            note.title = 'About ' + size.perTrial + ' characters are saved for each trial. Qualtrics holds at most 20,000 in one text field.';
            row.querySelector('input[type="number"]').parentElement.appendChild(note);
        }

        function m2c2AddParameter(area, name, value) {
            const entries = area.value.split(',').filter(function (e) { return e.trim() !== ''; });
            const entry = name + '=' + value;
            const at = entries.findIndex(function (e) { return e.trim().indexOf(name + '=') === 0; });
            if (at === -1) entries.push(entry); else entries[at] = entry;
            area.value = entries.join(',');
            area.dispatchEvent(new Event('input', { bubbles: true }));
        }

        function m2c2HintList(row) {
            const hints = M2C2_PARAM_HINTS[row.dataset.task] || [];
            const area = row.querySelector('textarea');
            if (hints.length === 0) return;

            const example = hints.find(function (h) { return !h.required; });
            if (example && area.value === '' && area.placeholder === 'Additional Parameters') {
                area.placeholder = 'Additional Parameters, e.g. ' + example.name + '=' + example.default;
            }

            const details = document.createElement('details');
            details.className = 'param-hints';
            const summary = document.createElement('summary');
            summary.textContent = 'Parameters you can set (' + hints.length + ')';
            details.appendChild(summary);
            const note = document.createElement('p');
            note.textContent = 'Click one to add it to the box with its default value, then change the value. Separate parameters with commas.';
            details.appendChild(note);

            hints.forEach(function (hint) {
                const value = hint.required ? 'https://your-host/path/' : hint.default;
                const line = document.createElement('div');
                line.className = 'param-hint';
                const add = document.createElement('button');
                add.type = 'button';
                add.textContent = hint.name + '=' + (hint.required ? '...' : hint.default);
                add.title = 'Add ' + hint.name + ' to the box';
                add.addEventListener('click', function () { m2c2AddParameter(area, hint.name, value); });
                const text = document.createElement('span');
                text.textContent = (hint.required ? 'Required. ' : '') +
                    (hint.options ? 'One of: ' + hint.options.join(', ') + '. ' : '') + hint.description;
                line.appendChild(add);
                line.appendChild(text);
                details.appendChild(line);
            });
            row.appendChild(details);
        }

        document.addEventListener('DOMContentLoaded', function () {
            document.querySelectorAll('#sortableTasks li').forEach(function (row) {
                m2c2HintList(row);
                m2c2SizeNote(row);
                const number = row.querySelector('input[type="number"]');
                const hosted = M2C2_HOSTED_TASKS[row.dataset.task];
                number.dataset.suggested = Number(number.value) > 0 ? number.value : String(hosted ? hosted.suggested : 10);

                const box = document.createElement('input');
                box.type = 'checkbox';
                box.className = 'task-include';
                box.title = 'Include this task in the survey';
                box.setAttribute('aria-label', 'Include ' + row.querySelector('span').textContent);
                box.checked = Number(number.value) > 0;
                row.insertBefore(box, row.firstChild);

                function show() { row.classList.toggle('task-off', !box.checked); }
                box.addEventListener('change', function () {
                    if (box.checked) {
                        if (!(Number(number.value) > 0)) number.value = number.dataset.suggested;
                    } else {
                        if (Number(number.value) > 0) number.dataset.suggested = number.value;
                        number.value = 0;
                    }
                    show();
                });
                number.addEventListener('input', function () {
                    box.checked = Number(number.value) > 0;
                    show();
                });
                show();
            });
        });
    </script>
`;
edit(
  `    <script>
        // ============================================================
        // M2C2 LIBRARY VERSION CONFIGURATION`,
  `    <script>
${extension}    </script>
    <script>
${setupPanel}    </script>
${tickBoxes}
    <script>
        // ============================================================
        // M2C2 LIBRARY VERSION CONFIGURATION`,
);

const banner = "<!-- Generated by qualtrics/build-generator.mjs. Do not edit. -->";
// The runner template contains a second doctype, so only touch the first line.
html = html.replace("<!DOCTYPE html>", `<!DOCTYPE html>\n${banner}`);

fs.writeFileSync(path.join(dir, "qsf-generator.html"), html);
console.log("Wrote qualtrics/qsf-generator.html");
