#!/usr/bin/env node
// Local execution runner for TestPilot AI.
//
// Safety model:
//   - Only scripts with validation_status = 'valid' AND approved_for_execution = true
//     are ever loaded.
//   - Scripts run in a separate, sandboxed Playwright process against the demo app,
//     never inside the Edge Functions or the frontend.
//   - Results, durations, errors and failure screenshots are stored in Supabase.
//
// Usage:
//   npm run run:approved
//   DEMO_APP_URL=http://localhost:5174 npm run run:approved
//
// Requires the demo app to be running (npm start in ../demo-app).

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const { loadEnv, rootEnvPath } = require("./env");

const env = { ...loadEnv(rootEnvPath), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL;
const SECRET_KEY = env.SUPABASE_SECRET_KEY;
const DEMO_APP_URL = env.DEMO_APP_URL || "http://localhost:5174";

const AUTOMATION_DIR = path.resolve(__dirname, "..");
const GENERATED_DIR = path.join(AUTOMATION_DIR, "tests", "generated");
const CONFIG_PATH = path.join(AUTOMATION_DIR, "playwright.generated.config.js");
const RESULTS_FILE = path.join(AUTOMATION_DIR, "test-results", "results.json");
const ARTIFACTS_DIR = path.join(AUTOMATION_DIR, "test-results", "artifacts");
const BUCKET = "test-artifacts";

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

function sanitizeName(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, "_");
}

function walkSpecs(suites, acc = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) acc.push(spec);
    walkSpecs(suite.suites, acc);
  }
  return acc;
}

function lastResult(test) {
  const results = test.results || [];
  return results.length ? results[results.length - 1] : null;
}

function normalizeStatus(result, spec) {
  if (!result) return "skipped";
  if (result.status === "passed" && spec.ok === false) return "failed";
  if (result.status === "passed") return "passed";
  if (result.status === "skipped") return "skipped";
  return "failed";
}

async function uploadScreenshot(ownerId, runId, testCaseId, filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;

  const objectPath = `${ownerId}/runs/${runId}/${sanitizeName(
    testCaseId
  )}-failure.png`;
  const bytes = fs.readFileSync(filePath);

  const uploadRes = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${objectPath}`,
    {
      method: "POST",
      headers: {
        apikey: SECRET_KEY,
        Authorization: `Bearer ${SECRET_KEY}`,
        "Content-Type": "image/png",
        "x-upsert": "true",
      },
      body: bytes,
    }
  );

  if (!uploadRes.ok) {
    const detail = await uploadRes.text();
    console.warn(`  ! screenshot upload failed: ${detail}`);
    return null;
  }

  const signRes = await fetch(
    `${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${objectPath}`,
    {
      method: "POST",
      headers: {
        apikey: SECRET_KEY,
        Authorization: `Bearer ${SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }),
    }
  );

  if (!signRes.ok) return objectPath;

  const { signedURL } = await signRes.json();
  return `${SUPABASE_URL}/storage/v1${signedURL}`;
}

async function main() {
  console.log("TestPilot AI — approved test runner");
  console.log(`Supabase:  ${SUPABASE_URL}`);
  console.log(`Target app: ${DEMO_APP_URL}\n`);

  const scripts = await rest(
    "GET",
    "automation_scripts?select=id,test_case_id,script_content,validation_status,approved_for_execution,test_cases(test_case_id,scenario,requirement_id,created_by)" +
      "&validation_status=eq.valid&approved_for_execution=eq.true"
  );

  if (!Array.isArray(scripts) || scripts.length === 0) {
    console.log("No approved scripts found. Approve a valid script first.");
    return;
  }

  const groups = new Map();
  for (const script of scripts) {
    const testCase = script.test_cases;
    if (!testCase) continue;
    const key = testCase.requirement_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ script, testCase });
  }

  const requirementIds = [...groups.keys()];
  const requirements = await rest(
    "GET",
    `requirements?id=in.(${requirementIds.join(",")})&select=id,title,created_by`
  );
  const requirementById = new Map(
    (requirements || []).map((row) => [row.id, row])
  );

  console.log(
    `Found ${scripts.length} approved script(s) across ${groups.size} requirement(s).\n`
  );

  fs.rmSync(GENERATED_DIR, { recursive: true, force: true });
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true });

  let totalPassed = 0;
  let totalFailed = 0;

  for (const [requirementId, entries] of groups) {
    const requirement = requirementById.get(requirementId);
    const ownerId = requirement?.created_by ?? entries[0].testCase.created_by;
    const label = requirement?.title ?? requirementId;

    console.log(`▶ ${label}`);

    const [run] = await rest(
      "POST",
      "test_runs",
      {
        requirement_id: requirementId,
        kind: "ui",
        status: "running",
        environment: "local",
        triggered_by: "manual",
        started_at: new Date().toISOString(),
        created_by: ownerId,
      },
      "return=representation"
    );

    // Write this requirement's approved scripts into the generated test dir.
    fs.rmSync(GENERATED_DIR, { recursive: true, force: true });
    fs.mkdirSync(GENERATED_DIR, { recursive: true });

    const scriptByFile = new Map();
    for (const { script, testCase } of entries) {
      const base = sanitizeName(testCase.test_case_id);
      const file = path.join(GENERATED_DIR, `${base}.spec.js`);
      fs.writeFileSync(file, script.script_content, "utf8");
      scriptByFile.set(base, { script, testCase });
    }

    if (fs.existsSync(RESULTS_FILE)) fs.rmSync(RESULTS_FILE, { force: true });
    fs.rmSync(ARTIFACTS_DIR, { recursive: true, force: true });

    const cli = require.resolve("@playwright/test/cli");
    const runResult = spawnSync(
      process.execPath,
      [cli, "test", "--config", CONFIG_PATH],
      {
        cwd: AUTOMATION_DIR,
        stdio: "inherit",
        env: {
          ...process.env,
          DEMO_APP_URL,
          PLAYWRIGHT_JSON_OUTPUT: RESULTS_FILE,
        },
      }
    );

    let report = null;
    if (fs.existsSync(RESULTS_FILE)) {
      report = JSON.parse(fs.readFileSync(RESULTS_FILE, "utf8"));
    }

    const specs = report ? walkSpecs(report.suites) : [];
    const specByBase = new Map(
      specs.map((spec) => [path.basename(spec.file || "", ".spec.js"), spec])
    );

    let runPassed = 0;
    let runFailed = 0;

    for (const [base, { script, testCase }] of scriptByFile) {
      const spec = specByBase.get(base);
      const test = spec?.tests?.[0];
      const result = test ? lastResult(test) : null;
      const status = spec ? normalizeStatus(result, spec) : "failed";
      const error = result?.error;

      let screenshotUrl = null;
      if (status === "failed") {
        const shot = (result?.attachments || []).find(
          (attachment) =>
            attachment.name === "screenshot" && attachment.path
        );
        if (shot) {
          screenshotUrl = await uploadScreenshot(
            ownerId,
            run.id,
            testCase.test_case_id,
            shot.path
          );
        }
      }

      await rest(
        "POST",
        "test_results",
        {
          run_id: run.id,
          test_case_id: script.test_case_id,
          script_id: script.id,
          status,
          duration_ms: result?.duration ?? null,
          error_message: error?.message ?? null,
          stack_trace: error?.stack ?? null,
          screenshot_url: screenshotUrl,
          logs: [],
          console_errors: [],
          network_failures: [],
          created_by: ownerId,
        },
        "return=minimal"
      );

      if (status === "passed") runPassed += 1;
      else runFailed += 1;

      const icon = status === "passed" ? "✓" : status === "skipped" ? "–" : "✗";
      console.log(`  ${icon} ${testCase.test_case_id} ${status}`);
    }

    const runStatus =
      runFailed === 0 && specs.length > 0 && runResult.status === 0
        ? "completed"
        : "failed";

    await rest(
      "PATCH",
      `test_runs?id=eq.${run.id}`,
      { status: runStatus, completed_at: new Date().toISOString() },
      "return=minimal"
    );

    totalPassed += runPassed;
    totalFailed += runFailed;

    console.log(
      `  run ${run.id} → ${runStatus} (${runPassed} passed, ${runFailed} failed)\n`
    );
  }

  console.log(
    `Done. ${totalPassed} passed, ${totalFailed} failed across all runs.`
  );
}

main().catch((error) => {
  console.error("\nRunner failed:", error.message);
  process.exit(1);
});
