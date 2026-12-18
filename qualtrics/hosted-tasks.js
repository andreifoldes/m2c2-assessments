/**
 * Qualtrics support for the custom tasks in this repository.
 *
 * The upstream M2C2 QSF generator only knows the four npm m2c2kit tasks, which
 * it imports from a CDN. The custom tasks run from their hosted pages instead:
 * the Qualtrics question opens `<base>/<task>/index.html?embed=1` in an iframe,
 * and the page posts `m2c2:complete` back when it ends. Results land in the
 * same `M2C2_ASSESSMENT_XX_*` fields the upstream generator uses.
 *
 * This file is inlined into qsf-generator.html by build-generator.mjs, and read
 * by website/scripts/generate-docs.mjs.
 */

// Overflow trials are split over several fields: Qualtrics holds at most 20,000
// characters in one text field.
const M2C2_OVERFLOW_FIELDS = 5;

const M2C2_HOSTED_DEFAULT_BASE_URL =
  "https://andreifoldes.github.io/m2c2-assessments/assessments/";

const m2c2Number = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};
const m2c2IsOn = (value) =>
  value !== undefined && value !== "false" && value !== "0";

const m2c2IsDelayed = (p) => p.phase === "delayed";
const m2c2FnamePairsPool = (n) => Math.min(20, Math.max(4, m2c2Number(n, 20)));

/**
 * Data rows of an FNAME-Pairs session.
 *   learning row   `value` is the pairs studied (the pool); 2 rows per pair
 *                  and round. With phase=delayed in its box it tests the
 *                  seeded subset of that pool instead.
 *   delayed row    `value` is the pairs tested, out of the pool set in
 *                  `learning_size` (copied from the learning row).
 */
function m2c2FnamePairsRows(value, p, isDelayedRow) {
  const delayed = isDelayedRow || m2c2IsDelayed(p);
  if (!delayed) {
    const rounds = parseFloat(p.criterion_prop) > 0 ? m2c2Number(p.max_learning_rounds, 3) : 1;
    return 2 * m2c2FnamePairsPool(value) * rounds;
  }
  const pool = m2c2FnamePairsPool(isDelayedRow ? p.learning_size : value);
  const size = Math.min(pool, m2c2Number(p.subset_size, isDelayedRow ? value : pool));
  // Same rule as the task: only "1" or "true" select the complement.
  const complement = p.subset_complement === "1" || p.subset_complement === "true";
  return complement ? pool - size : size;
}

/**
 * path       folder under the base URL
 * param      URL parameter set from the generator's number box (null: none)
 * box        what the number box means
 * suggested  value to enter in the box
 * rows       number of per-trial data fields to create
 * rowsNote   the same rule in words, for the docs
 * max, min   range of `param` the task has stimuli for
 * label      name in the generator's list, when it differs from `name`
 * variantOf  another entry this one is a second row of (same page, other settings)
 * force      URL parameters always set for this row
 * inherit    parameters copied from the `variantOf` row when this row omits them
 * hide       parameters left out of the row's parameter list
 * placeholder  text for the row's empty parameter box
 */
const M2C2_HOSTED_TASKS = {
  PVT_BA: {
    path: "pvt-ba",
    name: "PVT-BA",
    param: null,
    box: "data rows to reserve (the task is adaptive, so this does not change its length)",
    suggested: 150,
    rowsNote: "the number in the box",
    rows: (value) => value,
  },
  SART2: {
    path: "sart2",
    name: "SART2",
    param: "test_trials",
    box: "test_trials",
    suggested: 72,
    rowsNote: "`test_trials`, plus `training_trials` (18) with `tutorial=true`",
    // The training block only runs with tutorial=true.
    rows: (value, p) =>
      m2c2Number(p.test_trials, value) +
      (m2c2IsOn(p.tutorial) ? m2c2Number(p.training_trials, 18) : 0),
  },
  DSST: {
    path: "dsst",
    name: "DSST",
    param: null,
    box: "data rows to reserve, one per answer (the task is timed, so this does not change its length)",
    suggested: 150,
    rowsNote: "the number in the box; participants give 9 practice answers plus as many as they can in the time limit",
    rows: (value) => value,
  },
  VISUAL_SEARCH: {
    path: "visual-search",
    name: "Visual Search",
    param: "number_of_trials",
    box: "number_of_trials",
    suggested: 20,
    rowsNote: "one per trial",
    rows: (value, p) => m2c2Number(p.number_of_trials, value),
  },
  PRICES: {
    path: "prices",
    name: "Prices",
    param: "number_of_items",
    max: 39,
    box: "number_of_items",
    suggested: 10,
    rowsNote: "one per item",
    rows: (value, p) => m2c2Number(p.number_of_items, value),
  },
  FNAME: {
    path: "fname",
    name: "FNAME",
    param: "number_of_pairs",
    max: 40,
    box: "number_of_pairs",
    suggested: 6,
    rowsNote: "5 per pair",
    // Per pair: 1 inference trial and 4 recognition trials.
    rows: (value, p) => 5 * m2c2Number(p.number_of_pairs, value),
  },
  FNAME_PAIRS: {
    path: "fname-pairs",
    name: "FNAME-Pairs",
    label: "FNAME-Pairs (learning)",
    param: "learning_size",
    min: 4,
    max: 20,
    box: "learning_size (pairs to study, 4 to 20)",
    suggested: 10,
    requires: "stimuli_base_url",
    // Shown in the box instead of the list of parameters when it is empty.
    // `subset_size` and `subset_complement` only matter for delayed recall.
    hide: ["phase", "subset_size", "subset_complement"],
    rowsNote: "learning: 2 per pair per round (up to `max_learning_rounds` when `criterion_prop` is above 0)",
    rows: (value, p) => m2c2FnamePairsRows(value, p, false),
  },
  // The same page as FNAME_PAIRS, run as delayed recall. A second row lets one
  // survey hold both sessions, with other tasks in between.
  FNAME_PAIRS_DELAYED: {
    variantOf: "FNAME_PAIRS",
    path: "fname-pairs",
    name: "FNAME-Pairs",
    label: "FNAME-Pairs (delayed recall)",
    force: { phase: "delayed" },
    // Copied from the FNAME-Pairs row when this row does not set them: they
    // must be identical across the two sessions.
    inherit: ["stimuli_base_url", "list", "response_mode", "subset_seed", "learning_size"],
    param: "subset_size",
    box: "subset_size (pairs tested, from those learned)",
    suggested: 10,
    requires: "stimuli_base_url",
    placeholder: "Optional. stimuli_base_url, list, response_mode, subset_seed and learning_size are copied from the FNAME-Pairs (learning) row.",
    hide: ["phase", "learning_size", "criterion_prop", "max_learning_rounds", "restudy_scope", "immediate_test", "learning_duration_ms", "isi_ms", "allow_tap_advance"],
    rowsNote: "delayed: one per tested pair",
    rows: (value, p) => m2c2FnamePairsRows(value, p, true),
  },
  MVLT: {
    path: "mvlt",
    name: "mVLT",
    param: "number_of_trials",
    box: "number_of_trials (study-recognition cycles)",
    suggested: 3,
    rowsNote: "cycles x (12 + `number_of_distractors`)",
    rows: (value, p) =>
      m2c2Number(p.number_of_trials, value) *
      (12 + m2c2Number(p.number_of_distractors, 12)),
  },
};

/** "a=1,b=false::boolean" -> { a: "1", b: "false" } */
function m2c2ParseParams(text) {
  const params = {};
  String(text || "")
    .split(",")
    .forEach(function (pair) {
      const parts = pair.split("=");
      if (parts.length !== 2) return;
      params[parts[0].trim()] = parts[1].split("::")[0].trim();
    });
  return params;
}

/**
 * Runs inside the Qualtrics question (serialised with toString()), so it must
 * not reference anything outside its arguments and browser globals.
 */
function m2c2RunHosted(ctx) {
  const base = new URL(String(ctx.baseUrl).replace(/\/*$/, "/"));
  const query = new URLSearchParams();
  if (ctx.task.param) query.set(ctx.task.param, String(ctx.value));
  const extra = ctx.parseParams(ctx.addParams);
  Object.keys(extra).forEach(function (key) {
    query.set(key, extra[key]);
  });
  const forced = ctx.task.force || {};
  Object.keys(forced).forEach(function (key) {
    query.set(key, forced[key]);
  });
  query.set("embed", "1");

  let url = new URL(ctx.task.path + "/index.html?" + query.toString(), base);
  const prefix = "M2C2_ASSESSMENT_" + String(ctx.index).padStart(2, "0");
  const container = document.getElementById("m2c2kit-container");
  let done = false;

  // Record why a task could not run, and let the participant move on.
  function fail(reason) {
    if (done || document.getElementById("m2c2-continue")) return;
    ctx.write(prefix + "_SCORING_DATA_000", JSON.stringify(Object.assign({ error: reason }, ctx.meta)));
    const button = document.createElement("button");
    button.type = "button";
    button.id = "m2c2-continue";
    button.textContent = "This activity could not load. Tap to continue.";
    button.style.cssText =
      "position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 1002; padding: 14px 20px; font-size: 16px;";
    button.onclick = function () {
      done = true;
      button.remove();
      ctx.next(ctx.index + 1);
    };
    container.appendChild(button);
  }

  const iframe = document.createElement("iframe");
  iframe.id = "m2c2-iframe";
  iframe.allow = "camera";
  iframe.style.cssText =
    "position: fixed; top: 0; left: 0; width: 100%; height: 100%; border: none; z-index: 1001;";
  // Keyboard tasks (SART2 space bar) need the focus inside the frame.
  iframe.onload = function () {
    iframe.focus();
  };

  if (window.m2c2MessageHandler) {
    window.removeEventListener("message", window.m2c2MessageHandler);
  }
  window.m2c2MessageHandler = function (event) {
    if (event.source !== iframe.contentWindow) return;
    if (event.origin !== url.origin) {
      console.warn("M2C2: ignored a message from unexpected origin " + event.origin);
      return;
    }
    const message = event.data;
    if (done || !message) return;
    if (message.type === "m2c2:error") return fail(String(message.error));
    if (message.type !== "m2c2:complete") return;
    done = true;

    const trials = (message.data && message.data.trials) || [];
    const overflow = [];
    trials.forEach(function (trial, i) {
      const row = Object.assign({}, trial, ctx.meta);
      const field = prefix + "_TRIAL_DATA_" + String(i).padStart(3, "0");
      if (ctx.fields[field]) ctx.write(field, JSON.stringify(row));
      else overflow.push(row);
    });
    if (overflow.length > 0) {
      const name = function (i) {
        return prefix + "_TRIAL_DATA_OVERFLOW_" + String(i).padStart(2, "0");
      };
      const chunks = [[]];
      let size = 2;
      overflow.forEach(function (row) {
        const length = JSON.stringify(row).length + 1;
        const full = chunks[chunks.length - 1].length > 0 && size + length > 19000;
        // The last field takes whatever is left.
        if (full && ctx.fields[name(chunks.length)]) {
          chunks.push([]);
          size = 2;
        }
        chunks[chunks.length - 1].push(row);
        size += length;
      });
      chunks.forEach(function (chunk, i) {
        ctx.write(name(i), JSON.stringify(chunk));
      });
    }
    ctx.write(
      prefix + "_SCORING_DATA_000",
      JSON.stringify(Object.assign({ n_trials: trials.length }, message.summary, ctx.meta)),
    );
    ctx.next(ctx.index + 1);
  };
  window.addEventListener("message", window.m2c2MessageHandler);

  function load() {
    iframe.src = url.href;
    container.appendChild(iframe);
  }
  // Catch a wrong or redirecting base URL before the participant starts.
  fetch(url.href, { method: "HEAD" }).then(function (response) {
    if (!response.ok) return fail("HTTP " + response.status + " for " + url.pathname);
    if (response.redirected) {
      const target = new URL(response.url);
      target.search = url.search;
      url = target;
    }
    load();
  }, load);
}

/** Size the data fields of hosted tasks before the QSF is assembled. */
/**
 * Color Shapes picks `number_of_different_colors_trials` of its trials to use new
 * colours. With fewer trials than that it throws ("number of requested draws is
 * greater than number of integers") and the task hangs on its loading spinner. So
 * keep the setting within the trial count; half the trials is the stock ratio.
 */
function m2c2FitColorShapes(activity) {
  const trials = m2c2Number(activity.trials, 0);
  if (trials <= 0) return activity;
  const key = "number_of_different_colors_trials";
  const wanted = m2c2Number(m2c2ParseParams(activity.params)[key], 6);
  if (wanted <= trials) return activity;
  const kept = String(activity.params || "")
    .split(",")
    .filter(function (pair) {
      return pair.trim() && pair.split("=")[0].trim() !== key;
    });
  kept.push(key + "=" + Math.floor(trials / 2));
  return Object.assign({}, activity, { params: kept.join(",") });
}

/**
 * A second row of a task (FNAME-Pairs delayed recall) takes the settings that
 * must match its first row from it, so they are typed once. Returns the
 * activity with `params` filled in, and `force` shown in the saved parameters.
 */
function m2c2InheritParams(activity, task, activities) {
  if (!task.variantOf && !task.force) return activity;
  const own = m2c2ParseParams(activity.params);
  const parts = String(activity.params || "")
    .split(",")
    .filter(function (pair) {
      return pair.trim() !== "";
    });
  const source = task.variantOf
    ? activities.find(function (other) {
        return other.task === task.variantOf && m2c2Number(other.trials, 0) > 0;
      })
    : null;
  const from = source ? m2c2ParseParams(source.params) : {};
  (task.inherit || []).forEach(function (key) {
    if (own[key] === undefined && from[key] !== undefined) parts.push(key + "=" + from[key]);
  });
  // The number box of the first row is its pool size, which the delayed row needs.
  if (source && own.learning_size === undefined && from.learning_size === undefined && (task.inherit || []).indexOf("learning_size") !== -1) {
    const pool = m2c2Number(source.trials, 0);
    if (pool > 0) parts.push("learning_size=" + pool);
  }
  Object.keys(task.force || {}).forEach(function (key) {
    parts.push(key + "=" + task.force[key]);
  });
  return Object.assign({}, activity, { params: parts.join(",") });
}

function m2c2PrepareActivities(activities) {
  // Tasks that are not ticked have no trials: leave them out of the survey.
  return activities
    .filter(function (activity) {
      return m2c2Number(activity.trials, 0) > 0;
    })
    .map(function (original) {
    const activity = original.task === "COLOR_SHAPES" ? m2c2FitColorShapes(original) : original;
    const task = M2C2_HOSTED_TASKS[activity.task];
    const value = m2c2Number(activity.trials, 0);
    if (!task || value <= 0) return activity;

    const withInherited = m2c2InheritParams(activity, task, activities);
    const params = m2c2ParseParams(withInherited.params);
    const rows = task.rows(value, params);
    const size = m2c2Number(params[task.param], value);
    let problem = null;
    if (task.min && size < task.min) {
      problem = task.name + " needs at least " + task.min + " (" + task.param + "); you asked for " + size + ".";
    } else if (task.max && size > task.max) {
      problem = task.name + " has stimuli for at most " + task.max + " (" + task.param + "); you asked for " + size + ".";
    } else if (task.requires && !params[task.requires]) {
      problem = task.name + " needs " + task.requires + "=... in its additional parameters.";
    } else if (rows < 1 || rows > 995) {
      problem = task.name + " would need " + rows + " data fields; the limit is 1 to 995.";
    }
    if (problem) {
      if (typeof Swal !== "undefined") {
        Swal.fire({ icon: "error", title: "Cannot generate", text: problem });
      }
      throw new Error(problem);
    }
    // Extra fields catch trials beyond the reserved rows.
    const trials = rows + M2C2_OVERFLOW_FIELDS;
    return Object.assign({}, withInherited, { trials: trials, hosted: { value: value, rows: rows } });
  });
}

function m2c2ReplaceOnce(text, anchor, replacement) {
  if (!text.includes(anchor)) {
    throw new Error("Upstream runner changed; anchor not found: " + anchor);
  }
  return text.replace(anchor, function () {
    return replacement;
  });
}

/** Add hosted-task support to the assembled QSF object (mutates and returns it). */
function m2c2ExtendQSF(qsf, activities, baseUrl) {
  const flow = qsf.SurveyElements.find((el) => el.Element === "FL").Payload.Flow[0].EmbeddedData;
  const setFlow = function (field, value) {
    let entry = flow.find((item) => item.Field === field);
    if (!entry) {
      entry = {
        Description: field,
        Type: "Custom",
        Field: field,
        VariableType: "String",
        DataVisibility: [],
        AnalyzeText: false,
      };
      flow.push(entry);
    }
    entry.Value = value;
  };

  // Upstream ships NUM_TRIALS / ADD_PARAMS for four tasks only.
  activities.forEach(function (activity, i) {
    const prefix = "__js_M2C2_ASSESSMENT_" + String(i).padStart(2, "0");
    setFlow(prefix + "_NUM_TRIALS", activity.hosted ? activity.hosted.value : m2c2Number(activity.trials, 0));
    setFlow(prefix + "_ADD_PARAMS", activity.params);
  });

  if (!activities.some((activity) => activity.hosted)) return qsf;
  setFlow("__js_M2C2_HOSTED_BASE_URL", baseUrl || M2C2_HOSTED_DEFAULT_BASE_URL);

  const renames = [];
  activities.forEach(function (activity, i) {
    if (!activity.hosted) return;
    const prefix = "M2C2_ASSESSMENT_" + String(i).padStart(2, "0") + "_TRIAL_DATA_";
    for (let k = 0; k < M2C2_OVERFLOW_FIELDS; k++) {
      renames.push([
        prefix + String(activity.hosted.rows + k).padStart(3, "0"),
        prefix + "OVERFLOW_" + String(k).padStart(2, "0"),
      ]);
    }
  });

  const urlInfo = {};
  Object.keys(M2C2_HOSTED_TASKS).forEach(function (key) {
    const { name, path, param, force } = M2C2_HOSTED_TASKS[key];
    urlInfo[key] = { name, path, param, force };
  });
  const helpers = [
    "const M2C2_HOSTED = " + JSON.stringify(urlInfo) + ";",
    m2c2ParseParams.toString(),
    m2c2RunHosted.toString(),
  ].join("\n");
  const dispatch = `if (M2C2_HOSTED[assessment]) {
            m2c2RunHosted({
                task: M2C2_HOSTED[assessment],
                index: currentIndex,
                value: numTrials,
                addParams: addParams,
                parseParams: m2c2ParseParams,
                baseUrl: getQualtricsVar("M2C2_HOSTED_BASE_URL"),
                meta: {
                    study_id: m2c2StudyId,
                    activity_name: M2C2_HOSTED[assessment].name,
                    participant_id: m2c2ParticipantId,
                    session_id: m2c2SessionId,
                    group: m2c2GroupId,
                    wave: m2c2WaveId,
                    qsf_gen_version: m2c2QSFGenVersion
                },
                fields: dataSinkMap,
                write: setDataSinkValue,
                next: runNextAssessment
            });
            return;
        }

        `;

  qsf.SurveyElements.filter((el) => el.Element === "SQ").forEach(function (element) {
    const payload = element.Payload;
    renames.forEach(function ([from, to]) {
      if (element.SecondaryAttribute === from) {
        element.SecondaryAttribute = to;
        payload.QuestionText = to;
        payload.QuestionDescription = to;
      }
      payload.QuestionJS = payload.QuestionJS.split(from).join(to);
    });
    if (payload.QuestionType !== "DB") return;
    payload.QuestionJS = m2c2ReplaceOnce(
      payload.QuestionJS,
      "// Function to run assessments sequentially",
      helpers + "\n\n    // Function to run assessments sequentially",
    );
    payload.QuestionJS = m2c2ReplaceOnce(
      payload.QuestionJS,
      "if (!importMaps[assessment]) {",
      dispatch + "if (!importMaps[assessment]) {",
    );
  });
  return qsf;
}
