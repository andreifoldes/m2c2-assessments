---
id: qualtrics
title: Run tasks in Qualtrics
sidebar_position: 3
---

# Run tasks in Qualtrics

You can put any task on this site into a Qualtrics survey without writing code. A web page builds a `.qsf` survey file, and you import that file into Qualtrics.

This follows the [m2c2-project Qualtrics QSF Generator](https://github.com/m2c2-project/qualtrics-qsf-generator). **Use the extended edition linked below**: the original only offers Symbol Search, Grid Memory, Color Dots and Color Shapes.

## Before you start

- Your Qualtrics licence must allow JavaScript in questions. Free accounts do not.
- **Test every survey in your own Qualtrics account before recruiting.** The repository's tests run the survey code against a stand-in for Qualtrics, not Qualtrics itself.

## 1. Build the survey file

1. Open the **[QSF generator](https://andreifoldes.github.io/m2c2-assessments/qualtrics/qsf-generator.html)**.
2. **Tick the box** next to each task you want in the survey. The four m2c2kit tasks start ticked and the custom tasks start unticked. Unticked tasks are left out of the survey.
3. Set the number next to each ticked task (see the table below). Ticking a box fills in a suggested number, and typing `0` unticks it again.
4. Drag the tasks into the order participants should see them.
5. To change how a task behaves, open **Parameters you can set** under it. The list shows every parameter the task accepts, with its default value and what it does. Click one to add it to the box, then change its value. In the box, parameters are `key=value` pairs separated by commas.
6. Enter a **Study ID**.
7. Tick **Auto Next/Submit** (recommended), so the survey advances when a task ends.
8. Choose a **Language**. It applies to the four m2c2kit tasks only.
9. Leave **Hosted tasks base URL** as it is, unless you host your own copy (see [Freeze the task version](#freeze-the-task-version)).
10. Click **Generate Qualtrics QSF File**, then download the file.

Below the download link, the page shows a **Set up your survey** panel for the tasks you ticked. It lists the link parameters (see [Identify participants](#3-identify-participants)), an example link, the data fields each task creates, and the settings to check before you publish.

### What the number means

| Task | The number is | Suggested |
|---|---|---|
| Symbol Search | number of trials | 20 |
| Grid Memory | number of trials | 4 |
| Color Dots | number of trials | 5 |
| Color Shapes | number of trials (even) | 12 |
| PVT-BA | data fields to reserve. The task is adaptive, so this does not change its length | 150 |
| SART2 | `test_trials` | 72 |
| DSST | data fields to reserve, one per answer. The task is timed, so this does not change its length | 150 |
| Visual Search | `number_of_trials` | 20 |
| Prices | `number_of_items` (39 at most) | 10 |
| FNAME | `number_of_pairs` (40 at most) | 6 |
| FNAME-Pairs (learning) | `learning_size`, the pairs studied (4 to 20) | 10 |
| FNAME-Pairs (delayed recall) | `subset_size`, the pairs tested, out of those learned | 10 |
| mVLT | `number_of_trials` (study–recognition cycles) | 3 |

### Extra parameters

Each task's **Parameters you can set** list is built from the task's own code, so it matches what the task accepts. It leaves out what the page sets for you (the number of trials and, for the four m2c2kit tasks, the language) and what does not work in Qualtrics. The full descriptions are on each task's page. For example:

| Task | Text area |
|---|---|
| PVT-BA | `tutorial=false,max_duration_seconds=120` |
| SART2 | `device=mobile,skippable_instructions=true` |
| Prices | `locale=en-GB,currency=GBP` |
| mVLT | `word_list_index=2` |
| FNAME-Pairs (learning) | `list=2,subset_seed=7,stimuli_base_url=https://your-host/secret-path/` |
| FNAME-Pairs (delayed recall) | leave empty to copy `stimuli_base_url`, `list`, `response_mode`, `subset_seed` and the pool size from the learning row |

- **A value cannot contain a comma or `=`.** So `used_item_prices`, and `excluded_items` with more than one item, do not work here.
- **FNAME-Pairs needs your own image host.** The generator will not build without `stimuli_base_url`. See [FNAME-Pairs](tasks/fname-pairs).
- **FNAME-Pairs learning and delayed recall can share one survey.** Tick both rows and drag the delayed row below the tasks you want between the two sessions. Learning studies a seeded subset of the 20 pairs (`learning_size`), and delayed recall tests pairs from that same subset. The delayed row copies the settings that must match from the learning row. For a delayed session in a later survey, tick only the delayed row and give it the same `stimuli_base_url`, `list`, `subset_seed` and `learning_size`.
- **Parameters are fixed for each survey.** For several word lists, generate one survey for each.

## 2. Import into Qualtrics

1. In Qualtrics, choose **Create a new project**, then **Survey**, then **Get Started**.
2. Name the project.
3. In the dropdown, choose **Import a QSF file** and select your file.
4. Click **Create Project**.

Do not edit, move or delete the questions the file creates. The first question on each page runs the task; the text questions after it store the data. Add your own questions in **separate blocks** before or after.

In **Survey Flow**, keep the embedded data element above the task block.

## 3. Identify participants

The survey reads four optional values: `M2C2_PARTICIPANT_ID`, `M2C2_SESSION_ID`, `M2C2_GROUP_ID` and `M2C2_WAVE_ID`. Supply them in either way:

- **Contact list:** add columns with those names.
- **Anonymous link:** append them to the URL:

```text
https://YOURORG.qualtrics.com/jfe/form/SV_XXXX?M2C2_PARTICIPANT_ID=P001&M2C2_SESSION_ID=1
```

## 4. Test, then publish

1. Preview the survey and complete every task, on the phones or computers participants will use.
2. Download the responses and check that the data fields are filled.
3. In **Survey Flow**, change `__js_M2C2_DEBUG` to `FALSE`. This hides the data fields from participants.
4. Publish.

## Find your data

Results are saved in your Qualtrics responses. In the export, the columns are named `Q2`, `Q3` and so on; the second header row gives each column's field name.

| Field name | Contents |
|---|---|
| `M2C2_ASSESSMENT_00_TRIAL_DATA_000` | First trial of the first task, as JSON |
| `M2C2_ASSESSMENT_00_SCORING_DATA_000` | Summary for the first task, as JSON |
| `M2C2_ASSESSMENT_00_TRIAL_DATA_OVERFLOW_00` to `_04` | Custom tasks only. JSON lists of any trials beyond the reserved fields |

`00` is the task's position among the tasks you ticked, starting at zero. Every trial also records `study_id`, `activity_name`, `participant_id`, `session_id`, `group`, `wave` and `qsf_gen_version`.

The scoring field differs by kind of task. For custom tasks it holds the summary that task produces, plus `n_trials`.

**Check the overflow fields.** They should be empty. If they are not, join them to the other trials and reserve more fields next time. Qualtrics holds 20,000 characters per field, so the five overflow fields have a limit too: if you have fewer trial rows than `n_trials` in the scoring field, some were lost.

**Size.** Qualtrics keeps at most 20,000 characters in one text field. A trial takes about 1,300 to 2,500 characters, depending on the task, so a task's trials cannot share one field; each trial has its own. About 1,050 to 1,150 characters of every trial are study, session and device details that repeat in each trial. The generator shows the estimate for each task: under its trial box, and again in the **Set up your survey** panel after you generate.

A task's data is saved only when the task finishes and the page is submitted. A participant who closes the page mid-task leaves no data for that task.

If a custom task's page is missing, or FNAME or FNAME-Pairs cannot load its images, the participant gets a button to continue and the scoring field records an `error`. Other failures, such as a lost connection mid-task, have no such button, so check this on your participants' devices.

## Freeze the task version

The four m2c2kit tasks are pinned to fixed package versions. **Custom tasks are not**: Qualtrics loads whatever is deployed on this site, so an update during your study changes what participants see.

To prevent this, fork the [repository](https://github.com/andreifoldes/m2c2-assessments), turn on GitHub Pages for your fork (deploy from branch `main`, folder `/ (root)`), and enter its address in **Hosted tasks base URL**, ending in `/assessments/`. In an imported survey, the same setting is `__js_M2C2_HOSTED_BASE_URL` in Survey Flow.

## Not supported

- **`webcam`, `webgazer` and `light`:** these save files on the participant's device, not in Qualtrics, and browsers may block the camera inside a survey.
- **`token` and `callback_url`:** not used. Qualtrics collects the results.
- **Translation of custom tasks:** they are in English whatever language you choose.

## For maintainers

`qualtrics/qsf-generator.html` is built from three things: the unchanged upstream file in `qualtrics/upstream/`, the task list in `qualtrics/hosted-tasks.js`, and the parameters read out of each task's source code (the same code that builds these docs). Do not edit it by hand.

**It rebuilds itself.** The `qualtrics-generator` workflow runs whenever a task, its parameters, or anything in `qualtrics/` changes. On a pull request it checks the setup and says if the generator is out of date. On `main` it rebuilds the generator and commits it.

```bash
npm run qualtrics:build                      # rebuild the generator
npm run qualtrics:check                      # the same coverage check CI runs
npx playwright test tests/qualtrics.spec.ts  # run every task through a stand-in survey
```

**When you extend a task's URL parameters,** nothing else is needed: add the parameter to the task's `defaultParameters` and to the list its `index.js` reads, and it appears in that task's **Parameters you can set** list after the next rebuild.

**When you add a task,** the workflow fails until you:

1. add it to `website/tasks.config.mjs` (this documents it);
2. give its page an `embed=1` mode that posts `m2c2:complete` to the parent window (copy the block in `assessments/mvlt/index.js`);
3. add an entry to `qualtrics/hosted-tasks.js`, saying which parameter the number box sets and how many data rows the task produces (it cannot be read from the code);
4. add a case to `tests/qualtrics.spec.ts`, then measure its trial size (the test file says how). The generator shows that size to experimenters.

The check also fails if a task stops posting `m2c2:complete`, or if a parameter the generator relies on is renamed.
