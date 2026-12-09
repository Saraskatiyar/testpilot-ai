#!/usr/bin/env node
// Logs in as a TestPilot user and runs the AI test-case evaluation.
//
// Used by CI to produce a quality score after a test run. The Edge Function
// verifies the user JWT and writes the evaluation under that user (RLS-safe).
//
// Required env:
//   SUPABASE_URL
//   SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY)
//   TESTPILOT_EMAIL
//   TESTPILOT_PASSWORD
//   REQUIREMENT_ID

const { loadEnv, rootEnvPath } = require("./env");

const env = { ...loadEnv(rootEnvPath), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL;
const PUBLIC_KEY = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
const EMAIL = env.TESTPILOT_EMAIL;
const PASSWORD = env.TESTPILOT_PASSWORD;
const REQUIREMENT_ID = env.REQUIREMENT_ID;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!SUPABASE_URL) fail("Missing SUPABASE_URL.");
if (!PUBLIC_KEY) fail("Missing SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).");
if (!EMAIL || !PASSWORD) fail("Missing TESTPILOT_EMAIL / TESTPILOT_PASSWORD.");
if (!REQUIREMENT_ID) fail("Missing REQUIREMENT_ID.");

async function main() {
  const loginRes = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    }
  );

  const login = await loginRes.json();
  if (!loginRes.ok || !login.access_token) {
    fail(`Login failed (${loginRes.status}): ${JSON.stringify(login)}`);
  }

  const evalRes = await fetch(
    `${SUPABASE_URL}/functions/v1/evaluate-test-cases`,
    {
      method: "POST",
      headers: {
        apikey: PUBLIC_KEY,
        Authorization: `Bearer ${login.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requirementId: REQUIREMENT_ID }),
    }
  );

  const data = await evalRes.json();
  if (!evalRes.ok || data.error) {
    fail(`Evaluation failed (${evalRes.status}): ${data.error ?? "unknown"}`);
  }

  const evaluation = data.evaluation;
  console.log("Evaluation complete");
  console.log(`  requirement:        ${REQUIREMENT_ID}`);
  console.log(`  generated cases:    ${evaluation.total_generated}`);
  console.log(`  reference scenarios:${evaluation.reference_set?.length ?? "?"}`);
  console.log(`  precision:          ${evaluation.precision}%`);
  console.log(`  recall:             ${evaluation.recall}%`);
  console.log(`  F1:                 ${evaluation.f1_score}%`);
  console.log(`  category coverage:  ${evaluation.scenario_coverage}%`);
  console.log(`  duplicates:         ${evaluation.duplicate_count}`);
  console.log(`  unmatched:          ${evaluation.invalid_count}`);
  console.log(`  missing scenarios:  ${evaluation.missing_scenarios?.length ?? 0}`);
}

main().catch((error) => fail(error.message));
