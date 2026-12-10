import { supabase } from "../lib/supabaseClient";

function percent(numerator, denominator) {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function average(values) {
  const usable = values.filter((value) => value != null && !Number.isNaN(value));
  if (usable.length === 0) return null;
  const sum = usable.reduce((total, value) => total + Number(value), 0);
  return Math.round((sum / usable.length) * 10) / 10;
}

async function fetchAll(table, columns, order) {
  let query = supabase.from(table).select(columns);
  if (order) query = query.order(order.column, { ascending: order.ascending });
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function getDashboardData() {
  const [requirements, testCases, runs, results, scripts, failures, evaluations] =
    await Promise.all([
      fetchAll("requirements", "id, title, status, created_at", {
        column: "created_at",
        ascending: false,
      }),
      fetchAll(
        "test_cases",
        "id, requirement_id, status, test_type, priority, created_at"
      ),
      fetchAll(
        "test_runs",
        "id, requirement_id, kind, status, environment, triggered_by, started_at, completed_at, created_at",
        { column: "created_at", ascending: false }
      ),
      fetchAll(
        "test_results",
        "id, run_id, status, duration_ms, logs, test_runs(requirement_id, kind)"
      ),
      fetchAll(
        "automation_scripts",
        "id, validation_status, approved_for_execution, created_at"
      ),
      fetchAll("failure_analyses", "id, created_at"),
      fetchAll(
        "evaluations",
        "id, requirement_id, precision, recall, f1_score, scenario_coverage, created_at",
        { column: "created_at", ascending: false }
      ),
    ]);

  const requirementById = new Map(
    requirements.map((requirement) => [requirement.id, requirement])
  );
  const runById = new Map(runs.map((run) => [run.id, run]));

  // Latest evaluation per requirement (re-evaluations should not double count).
  const latestEvaluation = new Map();
  for (const evaluation of evaluations) {
    if (!latestEvaluation.has(evaluation.requirement_id)) {
      latestEvaluation.set(evaluation.requirement_id, evaluation);
    }
  }

  const resultCountsByRun = new Map();
  const passByRequirement = new Map();

  let passed = 0;
  let failed = 0;
  let skipped = 0;

  const byKind = {
    ui: { passed: 0, failed: 0, skipped: 0 },
    api: { passed: 0, failed: 0, skipped: 0 },
    performance: { passed: 0, failed: 0, skipped: 0 },
  };

  for (const result of results) {
    const run = runById.get(result.run_id);
    const kind = run?.kind ?? result.test_runs?.kind ?? "ui";
    const requirementId =
      run?.requirement_id ?? result.test_runs?.requirement_id ?? null;

    if (!resultCountsByRun.has(result.run_id)) {
      resultCountsByRun.set(result.run_id, { passed: 0, failed: 0, skipped: 0 });
    }
    const runCounts = resultCountsByRun.get(result.run_id);
    if (runCounts[result.status] != null) runCounts[result.status] += 1;

    if (result.status === "passed") passed += 1;
    else if (result.status === "failed") failed += 1;
    else if (result.status === "skipped") skipped += 1;

    if (kind === "api" || kind === "ui" || kind === "performance") {
      if (byKind[kind][result.status] != null) {
        byKind[kind][result.status] += 1;
      }
    }

    if (requirementId) {
      if (!passByRequirement.has(requirementId)) {
        passByRequirement.set(requirementId, { passed: 0, failed: 0, skipped: 0 });
      }
      const reqCounts = passByRequirement.get(requirementId);
      if (reqCounts[result.status] != null) reqCounts[result.status] += 1;
    }
  }

  const testTypeCounts = {};
  const priorityCounts = {};
  const caseStatusCounts = { pending: 0, approved: 0, rejected: 0 };
  const casesByRequirement = new Map();

  for (const testCase of testCases) {
    testTypeCounts[testCase.test_type] =
      (testTypeCounts[testCase.test_type] ?? 0) + 1;
    priorityCounts[testCase.priority] =
      (priorityCounts[testCase.priority] ?? 0) + 1;
    if (caseStatusCounts[testCase.status] != null) {
      caseStatusCounts[testCase.status] += 1;
    }

    if (!casesByRequirement.has(testCase.requirement_id)) {
      casesByRequirement.set(testCase.requirement_id, {
        total: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
      });
    }
    const counts = casesByRequirement.get(testCase.requirement_id);
    counts.total += 1;
    if (counts[testCase.status] != null) counts[testCase.status] += 1;
  }

  const runStatusCounts = {};
  for (const run of runs) {
    runStatusCounts[run.status] = (runStatusCounts[run.status] ?? 0) + 1;
  }

  const recentRuns = runs.slice(0, 5).map((run) => {
    const counts = resultCountsByRun.get(run.id) ?? {
      passed: 0,
      failed: 0,
      skipped: 0,
    };
    return {
      ...run,
      requirementTitle:
        requirementById.get(run.requirement_id)?.title ??
        (run.kind === "api"
          ? "API test suite"
          : run.kind === "performance"
            ? "Performance suite"
            : "Unknown requirement"),
      ...counts,
    };
  });

  const requirementRows = requirements.map((requirement) => {
    const caseCounts = casesByRequirement.get(requirement.id) ?? {
      total: 0,
      approved: 0,
      pending: 0,
      rejected: 0,
    };
    const runCounts = passByRequirement.get(requirement.id) ?? {
      passed: 0,
      failed: 0,
      skipped: 0,
    };
    const evaluation = latestEvaluation.get(requirement.id) ?? null;

    return {
      ...requirement,
      ...caseCounts,
      ...runCounts,
      passRate: percent(runCounts.passed, runCounts.passed + runCounts.failed),
      f1: evaluation?.f1_score ?? null,
      recall: evaluation?.recall ?? null,
      precision: evaluation?.precision ?? null,
      coverage: evaluation?.scenario_coverage ?? null,
    };
  });

  const latestEvaluations = [...latestEvaluation.values()];

  const latestPerfRun =
    runs.find((run) => run.kind === "performance") ?? null;
  const latestPerfResult = latestPerfRun
    ? results.find(
        (result) =>
          result.run_id === latestPerfRun.id && result.logs?.[0]?.metrics
      )
    : null;
  const performanceMetrics = latestPerfResult?.logs?.[0]?.metrics ?? null;

  return {
    totals: {
      requirements: requirements.length,
      testCases: testCases.length,
      approvedCases: caseStatusCounts.approved,
      pendingCases: caseStatusCounts.pending,
      rejectedCases: caseStatusCounts.rejected,
      scripts: scripts.length,
      approvedScripts: scripts.filter(
        (script) => script.approved_for_execution
      ).length,
      runs: runs.length,
      results: results.length,
      passed,
      failed,
      skipped,
      passRate: percent(passed, passed + failed),
      uiRuns: runs.filter((run) => run.kind !== "api" && run.kind !== "performance").length,
      apiRuns: runs.filter((run) => run.kind === "api").length,
      uiPassed: byKind.ui.passed,
      uiFailed: byKind.ui.failed,
      uiSkipped: byKind.ui.skipped,
      uiPassRate: percent(byKind.ui.passed, byKind.ui.passed + byKind.ui.failed),
      apiPassed: byKind.api.passed,
      apiFailed: byKind.api.failed,
      apiSkipped: byKind.api.skipped,
      apiResults: byKind.api.passed + byKind.api.failed + byKind.api.skipped,
      apiPassRate: percent(byKind.api.passed, byKind.api.passed + byKind.api.failed),
      perfRuns: runs.filter((run) => run.kind === "performance").length,
      perfPassed: byKind.performance.passed,
      perfFailed: byKind.performance.failed,
      perfResults:
        byKind.performance.passed +
        byKind.performance.failed +
        byKind.performance.skipped,
      perfPassRate: percent(
        byKind.performance.passed,
        byKind.performance.passed + byKind.performance.failed
      ),
      failureAnalyses: failures.length,
      evaluations: evaluations.length,
    },
    caseStatusCounts,
    testTypeCounts,
    priorityCounts,
    runStatusCounts,
    quality: {
      precision: average(latestEvaluations.map((e) => e.precision)),
      recall: average(latestEvaluations.map((e) => e.recall)),
      f1: average(latestEvaluations.map((e) => e.f1_score)),
      coverage: average(latestEvaluations.map((e) => e.scenario_coverage)),
      evaluatedRequirements: latestEvaluations.length,
    },
    recentRuns,
    requirementRows,
    performance: {
      metrics: performanceMetrics,
      run: latestPerfRun,
    },
  };
}
