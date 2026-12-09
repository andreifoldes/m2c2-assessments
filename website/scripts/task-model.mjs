/**
 * Reads each task's parameters out of its source code: the `defaultParameters`
 * schema, the URL keys its launch wrapper reads, and deployment overrides.
 * Shared by the docs generator (generate-docs.mjs) and the Qualtrics
 * generator build (qualtrics/param-hints.mjs).
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { SITE_BASE } from "../tasks.config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

export const warnings = [];
export const warn = (msg) => {
  warnings.push(msg);
  console.warn(`WARN: ${msg}`);
};

// --------------------------------------------------------------------------
// Extraction helpers
// --------------------------------------------------------------------------

/** Return the source text of a brace-balanced `{...}` starting at `start`. */
function braceMatch(text, start) {
  if (text[start] !== "{") throw new Error("braceMatch: not at '{'");
  let depth = 0;
  let inString = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") inString = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error("braceMatch: unbalanced braces");
}

/** Evaluate an object-literal source string in an isolated context. */
function evalObjectLiteral(objText, context = {}) {
  return vm.runInNewContext(`(${objText})`, context, { timeout: 1000 });
}

/**
 * Collect `export const NAME = <literal>` bindings from a file and the
 * relative modules it imports, so schema defaults that reference those
 * constants (e.g. TYPED_LENIENT_DISTANCE_DEFAULT) can be evaluated.
 */
function collectExportedLiterals(file, seen = new Set()) {
  const resolved = file.replace(/\?.*$/, "");
  if (seen.has(resolved) || !fs.existsSync(resolved)) return {};
  seen.add(resolved);
  const text = fs.readFileSync(resolved, "utf8");
  const context = {};
  for (const m of text.matchAll(/export\s+const\s+(\w+)\s*=\s*([^;\n]+)/g)) {
    try {
      context[m[1]] = vm.runInNewContext(`(${m[2].trim()})`, {}, { timeout: 200 });
    } catch {
      // Skip non-literal initializers.
    }
  }
  for (const m of text.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
    let dep = path.resolve(path.dirname(resolved), m[1].replace(/\?.*$/, ""));
    if (!path.extname(dep)) dep += ".js";
    Object.assign(context, collectExportedLiterals(dep, seen));
  }
  return context;
}

/**
 * Extract the `const defaultParameters = {...}` schema from an assessment
 * source file. Returns { name: { default, type, enum?, description } }.
 */
function extractSchema(file) {
  const text = fs.readFileSync(file, "utf8");
  const marker = "defaultParameters = {";
  const idx = text.indexOf(marker);
  if (idx === -1) throw new Error(`No defaultParameters found in ${file}`);
  const objText = braceMatch(text, idx + marker.length - 1);
  return evalObjectLiteral(objText, collectExportedLiterals(file));
}

/** URL keys read by a wrapper via literal `.get("x")` calls. */
function extractLiteralGetKeys(text) {
  const keys = new Set();
  const re = /(?:[Pp]arams|searchParams)\.get\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of text.matchAll(re)) keys.add(m[1]);
  const inlineRe = /URLSearchParams\([^)]*\)\.get\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of text.matchAll(inlineRe)) keys.add(m[1]);
  return keys;
}

/** String elements of `for (const key of [ "...", ... ])` whitelist loops. */
function extractWhitelistKeys(text) {
  const keys = new Set();
  const re = /for\s*\(\s*const\s+\w+\s+of\s+(\[[^\]]*\])\s*\)/g;
  for (const m of text.matchAll(re)) {
    for (const s of m[1].matchAll(/["']([^"']+)["']/g)) keys.add(s[1]);
  }
  return keys;
}

/**
 * URL keys read through `for (const [urlKey, paramKey] of [["a", "b"], ...])`
 * loops. Returns { urlKey: paramKey }.
 */
function extractPairKeys(text) {
  const pairs = {};
  const re = /for\s*\(\s*const\s+\[\s*\w+\s*,\s*\w+\s*\]\s+of\s+(\[[\s\S]*?\])\s*\)/g;
  for (const loop of text.matchAll(re)) {
    for (const pair of loop[1].matchAll(/\[\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*\]/g)) {
      pairs[pair[1]] = pair[2];
    }
  }
  return pairs;
}

/** First `setParameters({...})` object literal in a wrapper (site overrides). */
function extractSiteOverrides(text) {
  const re = /setParameters\(\s*\{/g;
  for (const m of text.matchAll(re)) {
    const braceStart = text.indexOf("{", m.index + "setParameters(".length - 1);
    try {
      return evalObjectLiteral(braceMatch(text, braceStart));
    } catch {
      // Non-literal call (e.g. references runtime variables) — try the next one.
    }
  }
  return {};
}

function analyzeWrapper(file) {
  const text = fs.readFileSync(file, "utf8");
  const pairs = extractPairKeys(text);
  // Parameters the wrapper reads under another URL name: { paramName: urlKey }.
  const urlAliases = {};
  for (const [urlKey, paramKey] of Object.entries(pairs)) {
    if (urlKey !== paramKey) urlAliases[paramKey] = urlKey;
  }
  return {
    urlAliases,
    urlKeys: new Set([
      ...extractLiteralGetKeys(text),
      ...extractWhitelistKeys(text),
      ...Object.keys(pairs),
    ]),
    forwardsAllParams: text.includes("setGameParametersFromUrlParams"),
    siteOverrides: extractSiteOverrides(text),
  };
}

/** Latest `<base>@x.y.z` directory in `dir`, by semver. */
function latestVersionDir(dir, base) {
  const versions = fs
    .readdirSync(dir)
    .filter((d) => d.startsWith(`${base}@`))
    .map((d) => d.slice(base.length + 1))
    .sort((a, b) => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
      return 0;
    });
  if (versions.length === 0) throw new Error(`No versions of ${base} in ${dir}`);
  return versions[versions.length - 1];
}

// --------------------------------------------------------------------------
// Per-task model
// --------------------------------------------------------------------------

export function resolveTask(task) {
  if (task.kind === "custom") {
    const wrapper = analyzeWrapper(path.join(REPO_ROOT, task.wrapperFile));
    return {
      ...task,
      schema: extractSchema(path.join(REPO_ROOT, task.sourceFile)),
      wrapper,
      launchUrl: `${SITE_BASE}/${task.launchPath}`,
      version: null,
    };
  }

  // m2c2kit npm assessment: resolve the latest deployed version.
  const assessDir = path.join(REPO_ROOT, "dist", "assessments", "@m2c2kit");
  const version = latestVersionDir(assessDir, task.pkg);
  const wrapperFile = path.join(assessDir, `${task.pkg}@${version}`, "index.js");
  const moduleFile = path.join(
    REPO_ROOT,
    "dist",
    "modules",
    "@m2c2kit",
    `${task.pkg}@${version}`,
    "dist",
    "index.js",
  );
  return {
    ...task,
    schema: extractSchema(moduleFile),
    wrapper: analyzeWrapper(wrapperFile),
    launchUrl: `${SITE_BASE}/dist/assessments/@m2c2kit/${task.pkg}@${version}/`,
    version,
    sourceFile: path.relative(REPO_ROOT, moduleFile),
    wrapperFile: path.relative(REPO_ROOT, wrapperFile),
  };
}

