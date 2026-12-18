/**
 * "Set up your survey" panel, shown under the download link once a QSF has
 * been generated. It reads the generated survey, so the data fields it lists
 * are exactly the ones that were created for the tasks that were ticked.
 *
 * Inlined into qsf-generator.html by build-generator.mjs. Uses the browser
 * DOM and M2C2_HOSTED_TASKS from hosted-tasks.js.
 */

// Qualtrics keeps at most this many characters in one text field.
const M2C2_FIELD_LIMIT = 20000;
// Overflow fields are filled to just under the limit (see m2c2RunHosted).
const M2C2_OVERFLOW_FILL = 19000;

const M2C2_LINK_PARAMETERS = [
  ["M2C2_PARTICIPANT_ID", "participant_id", "P001", "One unique ID per person. Use the same ID every time a person takes part."],
  ["M2C2_SESSION_ID", "session_id", "1", "Which session this is (1, 2, 3, ...), for studies with repeat visits."],
  ["M2C2_GROUP_ID", "group", "A", "Study arm or condition, if you have one."],
  ["M2C2_WAVE_ID", "wave", "1", "Which wave of the study this is, if you have waves."],
];

/** Group the data fields of a generated survey by task position. */
function m2c2FieldsByTask(qsf) {
  const byTask = {};
  qsf.SurveyElements.forEach(function (element) {
    // The M2C2 field name is the question description; the export tag is just Q2, Q3, ...
    const tag = element.Element === "SQ" && element.Payload && element.Payload.QuestionDescription;
    const match = tag && /^M2C2_ASSESSMENT_(\d+)_(TRIAL_DATA_\d+|TRIAL_DATA_OVERFLOW_\d+|SCORING_DATA_\d+)$/.exec(tag);
    if (!match) return;
    const index = Number(match[1]);
    (byTask[index] = byTask[index] || []).push(tag);
  });
  return byTask;
}

/** "A_000 to A_020" style summary of a list of field names. */
function m2c2Range(names) {
  if (names.length === 0) return [];
  const sorted = names.slice().sort();
  return sorted.length === 1 ? [sorted[0]] : [sorted[0], sorted[sorted.length - 1]];
}

function m2c2Element(tag, attributes, children) {
  const element = document.createElement(tag);
  Object.keys(attributes || {}).forEach(function (name) {
    if (name === "text") element.textContent = attributes[name];
    else element.setAttribute(name, attributes[name]);
  });
  (children || []).forEach(function (child) {
    element.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  });
  return element;
}

function m2c2Table(headings, rows) {
  const head = m2c2Element("tr", {}, headings.map(function (text) {
    return m2c2Element("th", { text: text });
  }));
  const body = rows.map(function (cells) {
    return m2c2Element("tr", {}, cells.map(function (cell) {
      return m2c2Element("td", {}, Array.isArray(cell) ? cell : [cell]);
    }));
  });
  return m2c2Element("table", { class: "m2c2-setup-table" }, [head].concat(body));
}

function m2c2Code(text) {
  return m2c2Element("code", { text: text });
}

function m2c2ShowSetup(qsf, activities, studyId, baseUrl) {
  const panel = document.getElementById("m2c2Setup");
  if (!panel) return;
  const fields = m2c2FieldsByTask(qsf);
  const kinds = {};
  activities.forEach(function (activity) {
    kinds[activity.task] = M2C2_HOSTED_TASKS[activity.task] ? "hosted" : "stock";
  });
  const anyHosted = Object.keys(kinds).some(function (task) {
    return kinds[task] === "hosted";
  });

  const link = "https://YOURORG.qualtrics.com/jfe/form/SV_XXXX?" +
    M2C2_LINK_PARAMETERS.map(function (p) { return p[0] + "=" + p[2]; }).join("&");

  const copy = m2c2Element("button", { type: "button", text: "Copy example link" });
  copy.addEventListener("click", function () {
    navigator.clipboard.writeText(link).then(function () {
      copy.textContent = "Copied";
    });
  });

  const taskRows = activities.map(function (activity, index) {
    const hosted = M2C2_HOSTED_TASKS[activity.task];
    const row = document.querySelector('#sortableTasks li[data-task="' + activity.task + '"] span');
    const name = hosted ? hosted.label || hosted.name : row ? row.textContent : activity.task;
    const names = fields[index] || [];
    const trials = names.filter(function (n) { return /TRIAL_DATA_\d+$/.test(n); });
    const overflow = names.filter(function (n) { return /OVERFLOW/.test(n); });
    const scoring = names.filter(function (n) { return /SCORING/.test(n); });

    const dataCell = [];
    [trials, overflow, scoring].forEach(function (group) {
      const range = m2c2Range(group);
      if (range.length === 0) return;
      dataCell.push(m2c2Element("div", {}, [m2c2Code(range.join(" to "))]));
    });

    const size = typeof M2C2_TRIAL_SIZES !== "undefined" ? M2C2_TRIAL_SIZES[activity.task] : null;
    const sizeCell = [];
    const notes = [];
    if (size) {
      sizeCell.push(m2c2Element("div", { text: "\u2248 " + size.perTrial.toLocaleString("en-US") + " characters per trial" }));
      sizeCell.push(m2c2Element("div", { text: "\u2248 " + (size.perTrial * trials.length).toLocaleString("en-US") + " for " + trials.length + " trial fields" }));
      if (hosted) {
        const spare = M2C2_OVERFLOW_FIELDS * Math.floor(M2C2_OVERFLOW_FILL / size.perTrial);
        notes.push("Trials beyond the " + trials.length + " reserved fields go to the overflow fields, which hold about " + spare + " more.");
      }
    }
    if (hosted) notes.push("Runs from your hosted tasks address.");
    if (activity.params && activity.params.trim()) notes.push("Parameters: " + activity.params.trim());
    if (activity.task === "FNAME_PAIRS") {
      const hasDelayed = activities.some(function (other) { return other.task === "FNAME_PAIRS_DELAYED"; });
      notes.push(hasDelayed
        ? "Delayed recall runs later in this survey, after the tasks between the two."
        : "Learning and delayed recall in separate surveys need their own session IDs. Or add the FNAME-Pairs (delayed recall) row, and drag it below the tasks you want between them, to run both in this survey.");
    }
    if (activity.task === "FNAME_PAIRS_DELAYED") {
      notes.push("Uses the same stimuli, list and seed as the learning row.");
    }
    return [String(index).padStart(2, "0"), name, dataCell, sizeCell, notes.join(" ")];
  });

  // What the sizes mean for this survey.
  const sizes = activities
    .map(function (activity) { return M2C2_TRIAL_SIZES[activity.task]; })
    .filter(Boolean);
  const sizeNote = [];
  if (sizes.length) {
    const most = Math.max.apply(null, sizes.map(function (s) { return s.perTrial; }));
    const least = Math.min.apply(null, sizes.map(function (s) { return s.perTrial; }));
    const shared = Math.max.apply(null, sizes.map(function (s) { return s.shared; }));
    sizeNote.push(m2c2Element("p", {
      text: "Qualtrics keeps at most " + M2C2_FIELD_LIMIT.toLocaleString("en-US") + " characters in one text field. " +
        (least === most ? "A trial here is about " + most.toLocaleString("en-US") + " characters"
                        : "A trial here is about " + least.toLocaleString("en-US") + " to " + most.toLocaleString("en-US") + " characters") +
        ", so a field holds only about " + Math.floor(M2C2_FIELD_LIMIT / most) + " trials. That is why every trial has its own field. " +
        "Roughly " + shared.toLocaleString("en-US") + " characters of each trial are study, session and device details that repeat in every trial. " +
        "These are estimates from test runs; real devices differ by a few hundred characters.",
    }));
  }

  const publish = [
    m2c2Element("li", {}, [
      "In Qualtrics, open ", m2c2Element("strong", { text: "Survey Flow" }), " and change ",
      m2c2Code("__js_M2C2_DEBUG"), " to ", m2c2Code("FALSE"),
      " once you have tested. Until then, the data fields are visible to participants.",
    ]),
    m2c2Element("li", {}, [
      "Your study ID is ", m2c2Code(studyId), ". It is saved in every trial as ", m2c2Code("study_id"), ".",
    ]),
  ];
  if (anyHosted) {
    publish.push(m2c2Element("li", {}, [
      "The hosted tasks load from ", m2c2Code(baseUrl), ". To change it later, edit ",
      m2c2Code("__js_M2C2_HOSTED_BASE_URL"), " in Survey Flow.",
    ]));
  }
  publish.push(m2c2Element("li", {}, [
    "Preview with your example link, then read the ",
    m2c2Element("a", { href: "https://andreifoldes.github.io/m2c2-assessments/docs/qualtrics", target: "_blank", rel: "noopener", text: "Qualtrics guide" }),
    " for what each data field holds.",
  ]));

  panel.replaceChildren(
    m2c2Element("h2", { text: "Set up your survey" }),
    m2c2Element("h3", { text: "1. Add these parameters to your survey link" }),
    m2c2Element("p", { text: "Participants are identified by URL parameters on the survey link, or by columns with the same names in a Qualtrics contact list. All four are optional, but the matching data columns stay empty without them." }),
    m2c2Table(
      ["Parameter", "Saved in your data as", "Use it for"],
      M2C2_LINK_PARAMETERS.map(function (p) { return [m2c2Code(p[0]), m2c2Code(p[1]), p[3]]; }),
    ),
    m2c2Element("p", { text: "Example link (replace the address with your survey's link and the values with your own):" }),
    m2c2Element("pre", { class: "m2c2-setup-link", text: link }),
    copy,
    m2c2Element("h3", { text: "2. Your tasks and the data they create" }),
    m2c2Element("p", { text: "Tasks run in this order. Each trial is saved as JSON in one text field." }),
    m2c2Table(["#", "Task", "Data fields", "Size", "Notes"], taskRows),
    ...sizeNote,
    m2c2Element("h3", { text: "3. Before you publish" }),
    m2c2Element("ul", {}, publish),
  );
  panel.style.display = "block";
}

// Hide the panel whenever the download link is hidden (the form changed).
document.addEventListener("DOMContentLoaded", function () {
  const link = document.getElementById("downloadLink");
  const panel = document.getElementById("m2c2Setup");
  if (!link || !panel) return;
  new MutationObserver(function () {
    if (link.style.display === "none") panel.style.display = "none";
  }).observe(link, { attributes: true, attributeFilter: ["style"] });
});
