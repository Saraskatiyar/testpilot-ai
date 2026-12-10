#!/usr/bin/env node
// Read-only load test for TestPilot AI.
//
// Targets the Supabase REST API with the demo user's JWT (so RLS is exercised)
// and records the outcome as one test_runs row (kind = 'performance') plus one
// test_results row per threshold check.
//
// Usage:
//   npm run run:perf
//
// Optional overrides:
//   PERF_DURATION=10        seconds per run
//   PERF_CONNECTIONS=5      concurrent connections
//   PERF_P95_MS=1000        p95 latency budget
//   PERF_MAX_ERROR_RATE=1   percent of requests allowed to fail
//   PERF_PATH=/rest/v1/requirements?select=id,title&limit=5

const path = require("path");
const autocannon = require("autocannon");

const { loadEnv, rootEnvPath } = require("../automation/runner/env");

const env = { ...loadEnv(rootEnvPath), ...process.env };
const SUPABASE_URL = (env.SUPABASE_URL || "").replace(/\/+$/, "");
const SECRET_KEY = env.SUPABASE_SECRET_KEY;
const PUBLIC_KEY = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;

const DURATION = Number(env.PERF_DURATION || 10);
const CONNECTIONS = Number(env.PERF_CONNECTIONS || 5);
const LATENCY_BUDGET_MS = Number(env.PERF_LATENCY_MS || 1000);
const MAX_ERROR_RATE = Number(env.PERF_MAX_ERROR_RATE || 1);
const TARGET_PATH = env.PERF_PATH || "/rest/v1/requirements?select=id,title&limit=5";

if (!SUPABASE_URL || !SECRET_KEY || !PUBLIC_KEY) {
  console.error(
    "Missing SUPABASE_URL, SUPABASE_SECRET_KEY or SUPABASE_PUBLISHABLE_KEY in the root .env."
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
    throw new Error(`${method} ${queryPath} failed (${response.status}): ${text}`);
  }

  return data;
}

async function login() {
  const email = env.TESTPILOT_EMAIL;
  const password = env.TESTPILOT_PASSWORD;
  if (!email || !password) {
    throw new Error("Missing TESTPILOT_EMAIL / TESTPILOT_PASSWORD.");
  }

  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Login failed (${response.status}): ${text}`);
  }

  const data = JSON.parse(text);
  return { token: data.access_token, userId: data.user?.id };
}

function runLoad(url, headers) {
  return new Promise((resolve, reject) => {
    const instance = autocannon(
      {
        url,
        method: "GET",
        connections: CONNECTIONS,
        duration: DURATION,
        headers,
        timeout: 10,
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );

    autocannon.track(instance, { renderProgressBar: true, renderLatencyTable: false });
  });
}

function round(value, digits = 1) {
  if (value == null || Number.isNaN(Number(value))) return null;
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

async function main() {
  console.log("TestPilot AI — performance runner");
  console.log(`Supabase:  ${SUPABASE_URL}`);
  console.log(`Target:    GET ${TARGET_PATH}`);
  console.log(
    `Load:      ${CONNECTIONS} connections for ${DURATION}s, p97.5 latency budget ${LATENCY_BUDGET_MS} ms\n`
  );

  const session = await login();
  if (!session.userId) throw new Error("Could not resolve the owner user id.");

  const [run] = await rest(
    "POST",
    "test_runs",
    {
      requirement_id: null,
      kind: "performance",
      status: "running",
      environment: env.CI ? "ci" : "local",
      triggered_by: env.GITHUB_ACTIONS ? "ci" : "manual",
      started_at: new Date().toISOString(),
      created_by: session.userId,
    },
    "return=representation"
  );

  const started = Date.now();
  const result = await runLoad(`${SUPABASE_URL}${TARGET_PATH}`, {
    apikey: PUBLIC_KEY,
    Authorization: `Bearer ${session.token}`,
  });
  const elapsedMs = Date.now() - started;

  const errorCount = (result.errors || 0) + (result.non2xx || 0);
  const totalRequests = result.requests?.total || 0;
  const errorRate = totalRequests ? (errorCount / totalRequests) * 100 : 100;

  const metrics = {
    target: `GET ${TARGET_PATH}`,
    connections: CONNECTIONS,
    duration_s: DURATION,
    requests_total: totalRequests,
    requests_per_sec: round(result.requests?.average, 1),
    latency_avg_ms: round(result.latency?.average, 1),
    latency_p50_ms: round(result.latency?.p50, 1),
    latency_p90_ms: round(result.latency?.p90, 1),
    // autocannon reports the 97.5th percentile rather than p95.
    latency_p97_5_ms: round(result.latency?.p97_5, 1),
    latency_p99_ms: round(result.latency?.p99, 1),
    latency_max_ms: round(result.latency?.max, 1),
    error_count: errorCount,
    non_2xx: result.non2xx || 0,
    timeouts: result.timeouts || 0,
    error_rate_pct: round(errorRate, 2),
    throughput_kb_s: round((result.throughput?.average || 0) / 1024, 1),
  };

  const checks = [
    {
      name: `Error rate ≤ ${MAX_ERROR_RATE}%`,
      passed: errorRate <= MAX_ERROR_RATE,
      error: `Observed ${metrics.error_rate_pct}% (${errorCount}/${totalRequests}).`,
    },
    {
      name: `p97.5 latency ≤ ${LATENCY_BUDGET_MS} ms`,
      passed: (metrics.latency_p97_5_ms ?? Infinity) <= LATENCY_BUDGET_MS,
      error: `Observed p97.5 ${metrics.latency_p97_5_ms} ms.`,
    },
    {
      name: "No request timeouts",
      passed: metrics.timeouts === 0,
      error: `${metrics.timeouts} timeout(s).`,
    },
  ];

  const rows = checks.map((check) => ({
    run_id: run.id,
    test_case_id: null,
    script_id: null,
    test_name: `Load: ${check.name}`,
    status: check.passed ? "passed" : "failed",
    duration_ms: elapsedMs,
    error_message: check.passed ? null : check.error,
    stack_trace: null,
    logs: [{ type: "autocannon", metrics }],
    console_errors: [],
    network_failures: [],
    created_by: session.userId,
  }));

  await rest("POST", "test_results", rows, "return=minimal");

  const failed = rows.filter((row) => row.status === "failed").length;

  await rest(
    "PATCH",
    `test_runs?id=eq.${run.id}`,
    {
      status: failed === 0 ? "completed" : "failed",
      completed_at: new Date().toISOString(),
    },
    "return=minimal"
  );

  console.log("\nResults");
  console.log(`  requests:     ${totalRequests} total, ${metrics.requests_per_sec}/s`);
  console.log(
    `  latency p50 / p97.5 / p99: ${metrics.latency_p50_ms} / ${metrics.latency_p97_5_ms} / ${metrics.latency_p99_ms} ms`
  );
  console.log(`  error rate:   ${metrics.error_rate_pct}%`);
  console.log(`  throughput:   ${metrics.throughput_kb_s} kB/s`);
  console.log(
    `\nrun ${run.id} → ${failed === 0 ? "completed" : "failed"} (${3 - failed}/${checks.length} checks passed)`
  );
}

main().catch((error) => {
  console.error("\nPerformance runner failed:", error.message);
  process.exit(1);
});
