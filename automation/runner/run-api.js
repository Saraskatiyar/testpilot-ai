#!/usr/bin/env node
// API test runner for TestPilot AI.
//
// Runs the black-box Supabase API suite (tests/api) and stores one test_runs
// row (kind = 'api') plus one test_results row per test. Results are visible
// in the dashboard's API panel and on /api-tests.
//
// Usage:
//   npm run run:api
//
// Reads SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY and the
// TESTPILOT_* credentials from the root .env (or the process environment).

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const { loadEnv, rootEnvPath } = require("./env");

const env = { ...loadEnv(rootEnvPath), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL;
const SECRET_KEY = env.SUPABASE_SECRET_KEY;

const AUTOMATION_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(AUTOMATION_DIR, "playwright.api.config.js");
const RESULTS_FILE = path.join(AUTOMATION_DIR, "test-results", "api-results.json");

if (!SUPABASE_URL || !SECRET_KEY) {
  console.error(
    "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in the root .env file."
  );
  process.exit(1);
}

const restHeaders = {
  apikey: SECRET_KEY,
  Authorization: `Bearer ${SECRET_KEY}`,
  "Content-Type": "application/json",
};

async function rest(method, queryPath, body, prefer) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${queryPath}`, {
    method,
    headers: prefer ? { ...restHeaders, Prefer: prefer } : restHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(
      `${method} ${queryPath} failed (${response.status}): ${text}`
    );
  }

  return data;
}

async function loginForOwner() {
  const email = env.TESTPILOT_EMAIL;
  const password = env.TESTPILOT_PASSWORD;
  const publicKey =
    env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;

  if (!email || !password) {
    throw new Error("Missing TESTPILOT_EMAIL / TESTPILOT_PASSWORD.");
  }
  if (!publicKey) {
    throw new Error("Missing SUPABASE_PUBLISHABLE_KEY.");
  }

  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: publicKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Login failed (${response.status}): ${text}`);
  }

  const data = JSON.parse(text);
  return data.user?.id;
}

function collectSpecs(suites, prefix = [], acc = []) {
  for (const suite of suites || []) {
    // Skip the root suite, whose title is the spec file path.
    const title = suite.title && !suite.title.endsWith(".spec.js") ? suite.title : null;
    const nextPrefix = title ? [...prefix, title] : prefix;
    for (const spec of suite.specs || []) acc.push({ spec, prefix: nextPrefix });
    collectSpecs(suite.suites, nextPrefix, acc);
  }
  return acc;
}

function lastResult(test) {
  const results = test?.results || [];
  return results.length ? results[results.length - 1] : null;
}

function normalizeStatus(spec) {
  const test = spec.tests?.[0];
  const result = lastResult(test);

  if (test?.status === "skipped" || result?.status === "skipped") {
    return "skipped";
  }
  if (!result || result.status !== "passed" || spec.ok === false) {
    return "failed";
  }
  return "passed";
}

async function main() {
  console.log("TestPilot AI — API test runner");
  console.log(`Supabase: ${SUPABASE_URL}\n`);

  const ownerId = await loginForOwner();
  if (!ownerId) throw new Error("Could not resolve the owner user id.");

  const [run] = await rest(
    "POST",
    "test_runs",
    {
      requirement_id: null,
      kind: "api",
      status: "running",
      environment: env.CI ? "ci" : "local",
      triggered_by: env.GITHUB_ACTIONS ? "ci" : "manual",
      started_at: new Date().toISOString(),
      created_by: ownerId,
    },
    "return=representation"
  );

  fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true });
  if (fs.existsSync(RESULTS_FILE)) fs.rmSync(RESULTS_FILE, { force: true });

  const cli = require.resolve("@playwright/test/cli");
  const result = spawnSync(
    process.execPath,
    [cli, "test", "--config", CONFIG_PATH],
    {
      cwd: AUTOMATION_DIR,
      stdio: "inherit",
      env: {
        ...process.env,
        PLAYWRIGHT_JSON_OUTPUT: RESULTS_FILE,
      },
    }
  );

  let report = null;
  if (fs.existsSync(RESULTS_FILE)) {
    report = JSON.parse(fs.readFileSync(RESULTS_FILE, "utf8"));
  }

  const entries = report ? collectSpecs(report.suites) : [];
  const rows = entries.map(({ spec, prefix }) => {
    const test = spec.tests?.[0];
    const lastRun = lastResult(test);
    const status = normalizeStatus(spec);
    const name = [...prefix, spec.title].filter(Boolean).join(" › ");

    return {
      run_id: run.id,
      test_case_id: null,
      script_id: null,
      test_name: name,
      status,
      duration_ms: lastRun?.duration != null ? Math.round(lastRun.duration) : null,
      error_message: lastRun?.error?.message ?? null,
      stack_trace: lastRun?.error?.stack?.slice(0, 4000) ?? null,
      logs: [],
      console_errors: [],
      network_failures: [],
      created_by: ownerId,
    };
  });

  if (rows.length === 0) {
    rows.push({
      run_id: run.id,
      test_name: "API suite failed to start",
      status: "failed",
      duration_ms: null,
      error_message:
        "Playwright produced no report. The suite probably crashed on load.",
      stack_trace: null,
      logs: [],
      console_errors: [],
      network_failures: [],
      created_by: ownerId,
    });
  }

  await rest("POST", "test_results", rows, "return=minimal");

  const passed = rows.filter((row) => row.status === "passed").length;
  const failed = rows.filter((row) => row.status === "failed").length;
  const skipped = rows.filter((row) => row.status === "skipped").length;
  const runStatus =
    result.status === 0 && failed === 0 && rows.length > 0 ? "completed" : "failed";

  await rest(
    "PATCH",
    `test_runs?id=eq.${run.id}`,
    { status: runStatus, completed_at: new Date().toISOString() },
    "return=minimal"
  );

  console.log(
    `\nrun ${run.id} → ${runStatus} (${passed} passed, ${failed} failed, ${skipped} skipped)`
  );
}

main().catch((error) => {
  console.error("\nAPI runner failed:", error.message);
  process.exit(1);
});
