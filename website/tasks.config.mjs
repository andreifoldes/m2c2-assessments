/**
 * Manifest for the documentation generator (scripts/generate-docs.mjs).
 *
 * Parameter tables are NOT maintained here — they are extracted from each
 * task's source code (`defaultParameters` schema + the URL keys the launch
 * wrapper reads). This file only holds prose that cannot be derived from
 * code: task blurbs, citations, extraSections, extraExamples, and descriptions
 * for wrapper-level URL parameters that have no schema entry in the source.
 * Per-task `wrapperParamDocs` overrides WRAPPER_PARAM_DOCS on that task's page.
 */

export const SITE_BASE = "https://andreifoldes.github.io/m2c2-assessments";

/**
 * Descriptions for URL parameters handled by the launch wrappers
 * (index.js) rather than by the assessment's parameter schema.
 */
export const WRAPPER_PARAM_DOCS = {
  token: {
    type: "string",
    default: "—",
    description:
      "Authentication token for results submission. When absent (along with `callback_url`), the assessment runs in debug mode and displays results on-screen instead of submitting them.",
  },
  callback_url: {
    type: "string",
    default: "—",
    description: "URL to POST results to when the assessment ends.",
  },
  pid: {
    type: "string",
    default: "—",
    description:
      "Optional participant identifier. Echoed verbatim into the results: top-level `pid` next to `token` in the callback POST, inside `data`, and in the embed-mode `postMessage`. Useful when the callback endpoint does not mint per-participant tokens, or to link multi-session designs (e.g. FNAME-Pairs learning vs. delayed) from the URL alone.",
  },
  show_end_screen: {
    type: "string",
    default: "true",
    description:
      "Set to `false` or `0` to suppress the green \"Assessment Complete\" screen after results are submitted. A Telegram WebView closes immediately instead of showing the confirmation.",
  },
  tutorial: {
    type: "string",
    default: "true",
    description:
      "Set to `false` or `0` to skip the tutorial screens (alias for the `show_tutorial` assessment parameter).",
  },
  instructions: {
    type: "string",
    default: "true",
    description:
      "Set to `false` or `0` to skip the title and instruction pages (alias for the `show_instructions` assessment parameter).",
  },
  show_tutorial: {
    type: "string",
    default: "true",
    description: "Set to `false` or `0` to skip the tutorial/instruction screens.",
  },
  webcam: {
    type: "string",
    default: "—",
    description:
      "Set to `1` or `true` to enable optional camera recording. Participants see a consent prompt; if they accept, the front camera records and the video is saved locally to their device at session end.",
  },
  webgazer: {
    type: "string",
    default: "—",
    description:
      "Set to `1` or `true` to enable browser-based eye tracking via [WebGazer.js](https://github.com/brownhci/WebGazer). Participants see a consent prompt, then a 5-point gaze calibration. Gaze coordinates are recorded throughout the task and exported as a CSV file at session end. Can be combined with `webcam=1`.",
  },
  light: {
    type: "string",
    default: "—",
    description:
      "Set to `1` or `true` to enable ambient light sensing (where the browser supports the AmbientLightSensor API). Participants see a consent prompt; lux readings are recorded during the task and exported at session end.",
  },
  embed: {
    type: "string",
    default: "—",
    description:
      "Set to `1` for embedded mode (Qualtrics, or an ESMira PWA iframe): on completion, results are posted to the parent window via `postMessage` instead of an HTTP callback. The Qualtrics generator adds this for you.",
  },
  number_of_trials: {
    type: "integer",
    default: "—",
    description: "Override the number of trials to run.",
  },
  list: {
    type: "number",
    default: "1",
    description:
      "Which of the 4 pre-constructed balanced lists to use (1–4). Maps to the `list_id` assessment parameter; must match across a participant's sessions.",
  },
  images: {
    type: "string",
    default: "—",
    description:
      "Set to `1` or `true` to show an item photograph above each item during the tutorial example and the learning phase (Prices). The recognition phase stays word-only. If photographs cannot be loaded, the task falls back to word-only mode.",
  },
  recognition_feedback: {
    type: "string",
    default: "—",
    description:
      "Set to `1` or `true` to color the chosen recognition button green/red by accuracy (Prices). By default the selection is highlighted in a neutral color, giving no accuracy feedback.",
  },
  stimuli_base_url: {
    type: "string",
    default: "task-specific",
    description:
      "Base URL for stimulus photographs. Images are not redistributed in this repository; point this at your private stimulus host. Defaults and hosting notes are on each task page (Prices, FNAME-Pairs).",
  },
  face_source: {
    type: "string",
    default: "bundled",
    description:
      "Set to `api` to fetch random faces from the 100k-faces API instead of using the bundled curated face set.",
  },
  number_of_faces_to_prefetch: {
    type: "number",
    default: "—",
    description:
      "How many face images to prefetch before the task starts (only relevant with `face_source=api`).",
  },
};

/**
 * One entry per documented task, in sidebar order.
 *
 * kind: "custom"   — source in assessments/<id>/, schema in `sourceFile`,
 *                    URL-settable game params = whitelist read by `wrapperFile`.
 *       "m2c2kit"  — npm assessment deployed via the m2c2kit static site;
 *                    the wrapper forwards ALL query parameters to the game,
 *                    so every schema parameter is URL-settable.
 */
export const TASKS = [
  {
    id: "pvt-ba",
    title: "PVT-BA",
    kind: "custom",
    duration: "≤ 180 s (adaptive)",
    launchPath: "assessments/pvt-ba/",
    sourceFile: "assessments/pvt-ba/pvt-ba.js",
    wrapperFile: "assessments/pvt-ba/index.js",
    blurb:
      "An adaptive Psychomotor Vigilance Test that measures sustained attention and reaction time. A millisecond counter appears after a random delay; the participant taps the screen as quickly as possible. A Bayesian sequential algorithm classifies vigilance into HIGH, MEDIUM, or LOW, often terminating early once the posterior probability exceeds a decision threshold.",
    reference:
      "[Basner, 2022](https://doi.org/10.1093/sleepadvances/zpac038) — custom implementation",
  },
  {
    id: "sart2",
    title: "SART2",
    kind: "custom",
    duration: "~150 s",
    launchPath: "assessments/sart2/",
    sourceFile: "assessments/sart2/sart2.js",
    wrapperFile: "assessments/sart2/index.js",
    blurb:
      "Sustained Attention to Response Task with feedback. Digits 1-9 appear one at a time at random sizes; the participant presses the space bar (or taps) for every digit except 3. Each digit is followed by a circle-with-cross mask that turns green after a correct press, and errors trigger a 3 s 'MISTAKE' message. An 18-trial training block precedes the 72-trial test block.",
    reference:
      "[Stoet, 2010](https://doi.org/10.3758/BRM.42.4.1096) · [Robertson et al., 1997](https://doi.org/10.1016/S0028-3932(97)00015-8) — re-implementation of the PsyToolkit SART2",
    wrapperParamDocs: {
      instructions: {
        type: "string",
        default: "true",
        description:
          "Set to `false` or `0` to skip the title and instruction pages (alias for `show_instructions`). The task goes straight to the countdown.",
      },
      numeric_feedback: {
        type: "string",
        default: "true",
        description:
          "Set to `false` or `0` to hide the Go/No-Go counts and percentages on the training summary screen.",
      },
      device: {
        type: "string",
        default: "auto",
        description:
          "Instruction wording: `mobile` (tap the screen), `desktop` (press the space bar) or `auto` (detect a touch screen). Tapping always works as a response on any device.",
      },
    },
  },
  {
    id: "dsst",
    title: "DSST",
    kind: "custom",
    duration: "~150 s (120 s test)",
    launchPath: "assessments/dsst/",
    sourceFile: "assessments/dsst/dsst.js",
    wrapperFile: "assessments/dsst/index.js",
    blurb:
      "Digit Symbol Substitution Test. A key at the top of the screen pairs 9 symbols with the digits 1-9. Below it, a row of 9 shuffled symbols is answered from left to right by tapping the matching digit, and a new row appears when it is full. An untimed practice row with different symbols comes first. The score is the number of correct responses in 120 seconds.",
    reference:
      "[Jaeger, 2018](https://doi.org/10.1097/JCP.0000000000000941) · [OCTAL DSST](https://octalportal.com/demo-dsst/) — re-implementation with newly drawn symbols",
    wrapperParamDocs: {
      tutorial: {
        type: "string",
        default: "true",
        description:
          "Set to `false` or `0` to skip the instructions and the practice row (alias for `show_tutorial`). The task starts at the \"I am ready\" screen.",
      },
    },
    extraSections: [
      {
        title: "Score",
        body: [
          "The score is reported as `n_correct`, with `n_responses` and `n_errors`. Practice responses are in the trial data (`block` is `practice`) but not in the score. The fields appear in `data` of the callback POST, in `summary` of the `embed=1` message, and so in the Qualtrics scoring field.",
          "",
          "Two more fields record the setup. `settings` holds the values the task ran with, defaults included (`duration_seconds`, `randomize_key`, `keypad`, `show_tutorial`); these are also in every trial. `url_parameters` holds the link's parameters as written, except `token` and `callback_url`, so a mistyped value can be spotted.",
          "",
          "As in the original, answers get no accuracy feedback and cannot be changed.",
        ].join("\n"),
      },
      {
        title: "Differences from the original",
        body: [
          "- The symbols are new drawings, so scores are not directly comparable with the original's.",
          "- The layout is portrait, for phones. Responses count when the finger or mouse button goes down, not when it is released.",
          "- The original's \"continue\" and \"I am ready\" screens before the test are merged into one.",
          "- `randomize_key=true` is an addition. The default fixed key lets people learn it over repeated sessions.",
          "- `keypad=grid` is an addition. It replaces the row of 9 digit buttons with a 3x3 keypad, whose buttons are about three times as wide. Do not mix scores from the two layouts.",
        ].join("\n"),
      },
    ],
  },
  {
    id: "prices",
    title: "Prices",
    kind: "custom",
    duration: "~120 s",
    launchPath: "assessments/prices/",
    sourceFile: "assessments/prices/prices.js",
    wrapperFile: "assessments/prices/index.js",
    blurb:
      "An associative memory task with a learning and a recognition phase. Participants are shown item–price pairs and asked to remember them, then tested on which price was paired with each item. Prices are localized to the participant's currency.",
    reference:
      "[ARC](https://github.com/jasonhass/Ambulatory-Research-in-Cognition) · [Nicosia et al., 2022](https://doi.org/10.1017/S135561772200042X) — custom implementation",
    wrapperParamDocs: {
      stimuli_base_url: {
        type: "string",
        default: "assets/prices/images/",
        description:
          "Base URL for the item photographs. Only used when `images=1`. The THINGS images are fair-use research stimuli hosted outside this repository (see *Running with or without images*).",
      },
    },
    extraSections: [
      {
        title: "Running with or without images",
        body: [
          "Study launches (token, callback, or `embed=1`) are **word-only** by default: each item is shown as its name plus a price. Add `images=1` (or `images=true`) to show a photograph of the item above the name during the tutorial example and the learning phase. The public GitHub Pages demo (no token / callback / embed) loads photographs automatically; pass `images=0` to force word-only. The **recognition phase stays word-only** in both modes, so the test remains of the item–price association rather than picture recognition.",
          "",
          "Photographs are prefetched as data URLs before the session starts, so trial-onset timing is not affected by network latency. If `images=1` is set but no photographs can be loaded (missing host, CORS failure, empty directory), the task logs a warning and runs in word-only mode. Trial data include `images_enabled` so analyses can distinguish the two modes.",
          "",
          "The photographs are **not redistributed in this repository**. Host them privately (same pattern as [FNAME-Pairs](fname-pairs): an unguessable path on a host you control, with cross-origin GET allowed) and pass the host via `stimuli_base_url`. Locally, if the gitignored files are present under `assessments/prices/assets/prices/images/`, `?images=1` works without that parameter. A deploy script at `assessments/prices/tools/deploy_stimuli.sh` publishes the files to a private-by-obscurity Netlify site.",
        ].join("\n"),
      },
      {
        title: "How the photographs were selected",
        body: [
          "Item photographs come from the **[THINGS database](https://things-initiative.org/)**:",
          "",
          "> Hebart, M. N., Dickter, A. H., Kidder, A., Kwok, W. Y., Corriveau, A., Van Wicklin, C., & Baker, C. I. (2019). THINGS: A database of 1,854 object concepts and 26,170 naturalistic object images. *PLOS ONE, 14*(10), e0223792. [doi:10.1371/journal.pone.0223792](https://doi.org/10.1371/journal.pone.0223792)",
          "",
          "> Stoinski, L. M., Perkuhn, J., & Hebart, M. N. (2024). THINGSplus: New norms and metadata for the THINGS database of 1854 object concepts and 26,107 natural object images. *Behavior Research Methods, 56*(3), 1583–1603. [doi:10.3758/s13428-023-02110-8](https://doi.org/10.3758/s13428-023-02110-8)",
          "",
          "Each of the 40 pool items (plus the tutorial example, Bananas) is mapped to a THINGS concept. Candidate photographs for that concept were ranked on THINGSplus **nameability** together with image-level recognizability and memorability; the **rank-1 (best-pick)** image is the one the task loads. A few items map to a nearby concept rather than an identical label: Aspirin → `pill`, Lotion → `cream`, Vegetable Oil → `oil`, Light Bulb → `lightbulb`.",
          "",
          "That choice followed a source audit of the item pool against four open-licensed emoji families (OpenMoji, Twemoji, Noto Emoji, Fluent Emoji), the THINGSplus CC0 one-per-concept photographs, the THINGS best-picks, and [MultiPic](https://www.bcbl.eu/databases/multipic/) line drawings. Emoji coverage was incomplete and some mappings collided (for example Celery and Spinach both mapped to \"leafy green\"). MultiPic supermarket coverage was thin. THINGS best-picks uniquely covered every pool item with a distinct, nameable photograph, so they were selected.",
        ].join("\n"),
      },
    ],
    extraExamples: [
      {
        comment:
          "With item photographs (THINGS best-picks; recognition phase stays word-only)",
        query: "images=1&stimuli_base_url=<STIMULI_BASE_URL>",
      },
    ],
  },
  {
    id: "fname",
    title: "FNAME",
    kind: "custom",
    duration: "~180 s",
    launchPath: "assessments/fname/",
    sourceFile: "assessments/fname/fname.js",
    wrapperFile: "assessments/fname/index.js",
    blurb:
      "A Face–Name–Occupation associative memory task. Participants learn face–name and face–occupation pairs, then must infer name↔occupation associations without seeing faces, and finally recognize correct pairings after a configurable delay.",
    reference:
      "[Papp et al., 2021](https://doi.org/10.1002/dad2.12243) · [Rentz et al., 2010](https://doi.org/10.1002/ana.21904) — custom implementation",
  },
  {
    id: "fname-pairs",
    title: "FNAME-Pairs",
    kind: "custom",
    duration: "~300 s learning / ~120 s delayed",
    launchPath: "assessments/fname-pairs/",
    sourceFile: "assessments/fname-pairs/fname-pairs.js",
    wrapperFile: "assessments/fname-pairs/index.js",
    blurb:
      "A face–name paired-associate memory task designed for sleep-dependent memory consolidation studies. Participants study 20 face–name pairs from the Chicago Face Database, take an immediate cued-recall test, and — in a separate session launched hours later — a delayed cued-recall test on a deterministic seeded subset of the pairs. Pair identity, subsets, lure sets, and presentation orders are all reproducible from URL parameters.",
    reference:
      "[Ma, Correll & Wittenbrink, 2015](https://doi.org/10.3758/s13428-014-0532-5) (stimuli) — custom implementation",
    wrapperParamDocs: {
      stimuli_base_url: {
        type: "string",
        default: "assets/fname-pairs/images/",
        description:
          "Base URL for the face images. The CFD-derived images are not redistributable and are deployed out-of-band (see the repo README, *FNAME-Pairs* section); point this at your private stimulus host.",
      },
    },
    extraSections: [
      {
        title: "Stimuli: Chicago Face Database",
        body: [
          "Face photographs come from the **[Chicago Face Database (CFD)](https://www.chicagofaces.org/)**:",
          "",
          "> Ma, D. S., Correll, J., & Wittenbrink, B. (2015). The Chicago Face Database: A free stimulus set of faces and norming data. *Behavior Research Methods, 47*(4), 1122–1135. [doi:10.3758/s13428-014-0532-5](https://doi.org/10.3758/s13428-014-0532-5)",
          "",
          "80 neutral-expression targets with a rated age of 18–40 were selected using the CFD's published norming data and organized into 4 fixed lists of 20 face–name pairs. Lists are exactly matched on race (5 each of Asian, Black, Latino/a, and White targets per list) and gender (10 male / 10 female per list), and equated on rated age and attractiveness — see *List balance* below. Each face is paired with a gender-matched England and Wales first name selected by 20-year historical popularity (ONS baby-name ranks); within a list, all names differ by a Levenshtein distance of at least 3 to keep typed responses discriminable. See *Names* below.",
          "",
          "Per the CFD's usage terms, the images are **not redistributed in this repository**. To run the task, [request access to the CFD](https://www.chicagofaces.org/download/), regenerate the image set with the bundled build script (`assessments/fname-pairs/tools/build_stimuli.py`), host the images privately, and pass your host via the `stimuli_base_url` URL parameter (see the repo README, *FNAME-Pairs → Private image hosting*).",
        ].join("\n"),
      },
      {
        title: "List balance",
        body: [
          "The 4 lists are a fixed partition of the 80 selected targets, so a non-significant ANOVA would be weak evidence of comparability (absence of evidence, not evidence of equivalence). Instead, after an initial snake-draft deal, the build script optimizes the partition with within-cell swaps (which preserve the exact race × gender composition) against descriptive equivalence criteria, and reports inferential equivalence tests alongside. The section below is extracted verbatim from the committed [`tools/stimulus_report.md`](https://github.com/andreifoldes/m2c2-assessments/blob/main/assessments/fname-pairs/tools/stimulus_report.md), so the numbers always reflect the deployed `lists.json`.",
        ].join("\n"),
        includeFile: {
          file: "assessments/fname-pairs/tools/stimulus_report.md",
          heading: "Balance verification",
        },
      },
      {
        title: "Names",
        body: [
          "Each list has 10 male and 10 female names, gender-matched to the faces. Names come from the ONS England and Wales baby-name ranks, selected by 20-year historical popularity (mean annual rank over the most recent 20 published years). A snake-deal would leave lists comparable only in pooled mean rank — one gender could offset the other — so after the Levenshtein repair the build script hill-climbs with **within-gender swaps** until male-name popularity is equated across lists and female-name popularity is equated across lists. The section below is extracted verbatim from the committed [`tools/stimulus_report.md`](https://github.com/andreifoldes/m2c2-assessments/blob/main/assessments/fname-pairs/tools/stimulus_report.md), so the names and numbers always reflect the deployed `lists.json`.",
        ].join("\n"),
        includeFile: {
          file: "assessments/fname-pairs/tools/stimulus_report.md",
          heading: "Names",
        },
      },
    ],
    extraExamples: [
      {
        comment:
          "Use case A — one participant: learn a 20-pair list, then delayed recall of ALL pairs",
      },
      {
        comment:
          "A1 · evening: learning + immediate recall on list 2 (assign each participant one list, 1-4)",
        query:
          "phase=learning&list=2&response_mode=choice&pid=P001&stimuli_base_url=<STIMULI_BASE_URL>",
      },
      {
        comment:
          "A2 · morning, same participant: delayed recall of all 20 pairs (same list=2; omitting subset params tests the full list)",
        query:
          "phase=delayed&list=2&response_mode=choice&pid=P001&stimuli_base_url=<STIMULI_BASE_URL>",
      },
      {
        comment:
          "Use case B — one participant: learn a 20-pair list, then recall one half now and the other half later",
      },
      {
        comment: "B1 · evening: learning + immediate recall on list 1",
        query:
          "phase=learning&list=1&response_mode=choice&pid=P002&stimuli_base_url=<STIMULI_BASE_URL>",
      },
      {
        comment:
          "B2 · morning, same participant: delayed recall of a seeded half (10 of 20 pairs; list/subset_size/subset_seed must stay fixed for this participant)",
        query:
          "phase=delayed&list=1&response_mode=choice&subset_size=10&subset_seed=42&pid=P002&stimuli_base_url=<STIMULI_BASE_URL>",
      },
      {
        comment:
          "B3 · next evening, same participant: delayed recall of the OTHER half (same seed + subset_complement=1 selects exactly the 10 pairs B2 did not test)",
        query:
          "phase=delayed&list=1&response_mode=choice&subset_size=10&subset_seed=42&subset_complement=1&pid=P002&stimuli_base_url=<STIMULI_BASE_URL>",
      },
      {
        comment: "Optional add-on for any learning session",
      },
      {
        comment:
          "Learning-to-criterion: repeat study-test rounds until 60% immediate recall (max 3 rounds)",
        query:
          "phase=learning&list=1&criterion_prop=0.6&max_learning_rounds=3&stimuli_base_url=<STIMULI_BASE_URL>",
      },
    ],
  },
  {
    id: "mvlt",
    title: "mVLT",
    kind: "custom",
    duration: "~300 s",
    launchPath: "assessments/mvlt/",
    sourceFile: "assessments/mvlt/mvlt.js",
    wrapperFile: "assessments/mvlt/index.js",
    blurb:
      "A Mobile Verbal Learning Test. Participants study a list of 12 words, then perform a YES/NO recognition test on targets plus distractors. The study–recognition cycle repeats to measure a within-person learning curve; d-prime is computed automatically.",
    reference:
      "[Moore et al., 2020](https://doi.org/10.1002/mpr.1859) — custom implementation",
  },
  {
    id: "visual-search",
    title: "Visual Search",
    kind: "custom",
    duration: "~120 s",
    launchPath: "assessments/visual-search/",
    sourceFile: "assessments/visual-search/visual-search.js",
    wrapperFile: "assessments/visual-search/index.js",
    blurb:
      "A classic visual search task. Participants find and tap the letter L among rotated Ts as quickly as they can. Target color (red or black), whether one distractor is red, and set size (10 or 20 distractors) vary across trials, and each response is followed by accuracy and speed feedback.",
    reference: "Re-implementation of a PsychoPy/PsychoJS visual search experiment",
  },
  {
    id: "symbol-search",
    title: "Symbol Search",
    kind: "m2c2kit",
    pkg: "assessment-symbol-search",
    duration: "~60 s",
    blurb:
      "A processing speed task from the m2c2kit library. Participants see a set of symbol pairs at the top of the screen and must quickly identify which of two bottom pairs matches one of the top pairs.",
    reference: "[m2c2kit](https://m2c2-project.github.io/m2c2kit/)",
  },
  {
    id: "color-dots",
    title: "Color Dots",
    kind: "m2c2kit",
    pkg: "assessment-color-dots",
    duration: "~60 s",
    blurb:
      "A processing speed task from the m2c2kit library. Participants briefly see an array of colored dots, then after a short blank interval must recall the color of a specific dot. Measures speed and accuracy of color–location binding.",
    reference: "[m2c2kit](https://m2c2-project.github.io/m2c2kit/)",
  },
  {
    id: "grid-memory",
    title: "Grid Memory",
    kind: "m2c2kit",
    pkg: "assessment-grid-memory",
    duration: "~240 s",
    blurb:
      "A spatial working memory task from the m2c2kit library. Participants see dots placed on a grid, perform an interference task, and then recall the dot locations from memory.",
    reference: "[m2c2kit](https://m2c2-project.github.io/m2c2kit/)",
  },
  {
    id: "color-shapes",
    title: "Color Shapes",
    kind: "m2c2kit",
    pkg: "assessment-color-shapes",
    duration: "~90 s",
    blurb:
      "An executive function task from the m2c2kit library. Participants see colored shapes on a grid, then after a brief delay must judge whether the shapes have the same or different colors as before.",
    reference: "[m2c2kit](https://m2c2-project.github.io/m2c2kit/)",
  },
];
