import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getRequirement } from "../services/requirements";
import { analyzeRequirement, getLatestAnalysis } from "../services/analysis";
import {
  generateTestCases,
  listTestCases,
  updateTestCase,
  updateTestCaseStatus,
} from "../services/testCases";
import {
  generateAutomationScript,
  listScriptsForRequirement,
  setScriptApproved,
} from "../services/automation";
import { listRuns } from "../services/runs";
import { analyzeFailure } from "../services/failures";
import {
  evaluateTestCases,
  listEvaluations,
} from "../services/evaluations";

const ANALYSIS_SECTIONS = [
  { key: "functional_requirements", title: "Functional Requirements" },
  { key: "business_rules", title: "Business Rules" },
  { key: "conditions", title: "Conditions" },
  { key: "expected_behaviours", title: "Expected Behaviour" },
  { key: "assumptions", title: "Assumptions" },
  { key: "ambiguities", title: "Ambiguities" },
  { key: "clarification_questions", title: "Clarification Questions" },
];

const PRIORITIES = ["low", "medium", "high", "critical"];
const TEST_TYPES = [
  "positive",
  "negative",
  "boundary",
  "edge",
  "functional",
  "validation",
];
const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatTestData(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

function formatDuration(ms) {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function emptyEditForm() {
  return {
    scenario: "",
    preconditions: "",
    steps: "",
    test_data: "",
    expected_result: "",
    priority: "medium",
    test_type: "functional",
  };
}

export default function RequirementDetailPage() {
  const { id } = useParams();

  const [requirement, setRequirement] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [testCases, setTestCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [filter, setFilter] = useState("all");
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(emptyEditForm);
  const [savingEdit, setSavingEdit] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [scripts, setScripts] = useState([]);
  const [scriptBusyId, setScriptBusyId] = useState(null);
  const [runs, setRuns] = useState([]);
  const [failureBusyId, setFailureBusyId] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [evaluating, setEvaluating] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [req, latestAnalysis, cases, scriptRows, runRows, evaluationRows] =
        await Promise.all([
          getRequirement(id),
          getLatestAnalysis(id),
          listTestCases(id),
          listScriptsForRequirement(id),
          listRuns(id),
          listEvaluations(id),
        ]);

      setRequirement(req);
      setAnalysis(latestAnalysis);
      setTestCases(cases);
      setScripts(scriptRows);
      setRuns(runRows);
      setEvaluations(evaluationRows);
    } catch (err) {
      setError(err.message ?? "Failed to load requirement.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const counts = useMemo(() => {
    const result = { all: testCases.length, pending: 0, approved: 0, rejected: 0 };
    for (const testCase of testCases) {
      if (result[testCase.status] != null) result[testCase.status] += 1;
    }
    return result;
  }, [testCases]);

  const visibleCases = useMemo(() => {
    if (filter === "all") return testCases;
    return testCases.filter((testCase) => testCase.status === filter);
  }, [testCases, filter]);

  async function handleAnalyze() {
    setAnalyzing(true);
    setError("");
    setNotice("");

    try {
      const saved = await analyzeRequirement(id);
      setAnalysis(saved);
      setRequirement((prev) => (prev ? { ...prev, status: "analyzed" } : prev));
      setNotice("Requirement analysed successfully.");
    } catch (err) {
      setError(err.message ?? "Failed to analyse requirement.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError("");
    setNotice("");

    try {
      await generateTestCases(id);
      const cases = await listTestCases(id);
      setTestCases(cases);
      setNotice(
        "Test cases generated. They are pending human review and are not approved automatically."
      );
    } catch (err) {
      setError(err.message ?? "Failed to generate test cases.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleReview(testCase, status) {
    setReviewingId(testCase.id);
    setError("");
    setNotice("");

    try {
      const updated = await updateTestCaseStatus(testCase.id, status);
      setTestCases((prev) =>
        prev.map((item) => (item.id === testCase.id ? updated : item))
      );
      setNotice(
        `Test case ${testCase.test_case_id} marked as ${status}.`
      );
    } catch (err) {
      setError(err.message ?? "Failed to update test case.");
    } finally {
      setReviewingId(null);
    }
  }

  function startEdit(testCase) {
    setEditingId(testCase.id);
    setEditForm({
      scenario: testCase.scenario ?? "",
      preconditions: testCase.preconditions ?? "",
      steps: Array.isArray(testCase.steps) ? testCase.steps.join("\n") : "",
      test_data:
        typeof testCase.test_data === "string"
          ? testCase.test_data
          : JSON.stringify(testCase.test_data ?? "", null, 2),
      expected_result: testCase.expected_result ?? "",
      priority: testCase.priority ?? "medium",
      test_type: testCase.test_type ?? "functional",
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditForm(emptyEditForm());
  }

  async function saveEdit(testCase) {
    setError("");
    setNotice("");

    const steps = editForm.steps
      .split("\n")
      .map((step) => step.trim())
      .filter(Boolean);

    if (!editForm.scenario.trim() || !editForm.expected_result.trim()) {
      setError("Scenario and expected result are required.");
      return;
    }

    if (steps.length === 0) {
      setError("At least one test step is required.");
      return;
    }

    let testData = editForm.test_data;
    try {
      testData = JSON.parse(editForm.test_data);
    } catch {
      // Keep plain text test data as-is.
    }

    setSavingEdit(true);

    try {
      const updated = await updateTestCase(testCase.id, {
        scenario: editForm.scenario.trim(),
        preconditions: editForm.preconditions.trim(),
        steps,
        test_data: testData,
        expected_result: editForm.expected_result.trim(),
        priority: editForm.priority,
        test_type: editForm.test_type,
      });

      setTestCases((prev) =>
        prev.map((item) => (item.id === testCase.id ? updated : item))
      );
      cancelEdit();
      setNotice(
        "Test case updated and reset to pending — it must be reviewed again."
      );
    } catch (err) {
      setError(err.message ?? "Failed to update test case.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleGenerateScript(testCase) {
    setScriptBusyId(testCase.id);
    setError("");
    setNotice("");

    try {
      await generateAutomationScript(testCase.id);
      const rows = await listScriptsForRequirement(id);
      setScripts(rows);
      setNotice(`Automation script generated for ${testCase.test_case_id}.`);
    } catch (err) {
      setError(err.message ?? "Failed to generate automation script.");
    } finally {
      setScriptBusyId(null);
    }
  }

  async function handleToggleScript(script) {
    if (
      script.validation_status !== "valid" &&
      !script.approved_for_execution
    ) {
      setError("Only valid scripts can be approved for execution.");
      return;
    }

    setScriptBusyId(script.test_case_id);
    setError("");
    setNotice("");

    try {
      const updated = await setScriptApproved(
        script.id,
        !script.approved_for_execution
      );
      setScripts((prev) =>
        prev.map((item) =>
          item.id === script.id ? { ...item, ...updated } : item
        )
      );
      setNotice(
        updated.approved_for_execution
          ? "Script approved for execution."
          : "Script approval revoked."
      );
    } catch (err) {
      setError(err.message ?? "Failed to update script approval.");
    } finally {
      setScriptBusyId(null);
    }
  }

  async function handleAnalyzeFailure(result) {
    setFailureBusyId(result.id);
    setError("");
    setNotice("");

    try {
      const analysis = await analyzeFailure(result.id);
      setRuns((prev) =>
        prev.map((run) => ({
          ...run,
          test_results: (run.test_results ?? []).map((item) =>
            item.id === result.id
              ? { ...item, failure_analyses: [analysis] }
              : item
          ),
        }))
      );
      setNotice(
        "Failure analysed. The hypothesis is advisory — verify it before acting."
      );
    } catch (err) {
      setError(err.message ?? "Failed to analyse the failure.");
    } finally {
      setFailureBusyId(null);
    }
  }

  async function handleEvaluate() {
    setEvaluating(true);
    setError("");
    setNotice("");

    try {
      const evaluation = await evaluateTestCases(id);
      setEvaluations((prev) => [evaluation, ...prev]);
      setNotice(
        "Evaluation complete. Metrics are computed from validated AI matching."
      );
    } catch (err) {
      setError(err.message ?? "Failed to evaluate test cases.");
    } finally {
      setEvaluating(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div className="empty-state">Loading requirement…</div>
      </div>
    );
  }

  if (!requirement) {
    return (
      <div className="page">
        <div className="alert alert-error">
          {error || "Requirement not found."}
        </div>
        <div>
          <Link className="btn btn-ghost" to="/requirements">
            Back to requirements
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div>
        <Link className="back-link" to="/requirements">
          ← Back to requirements
        </Link>
      </div>

      <header className="page-header">
        <div>
          <h1>{requirement.title}</h1>
          <p className="muted">Created {formatDate(requirement.created_at)}</p>
        </div>
        <span className={`badge badge-${requirement.status ?? "draft"}`}>
          {requirement.status ?? "draft"}
        </span>
      </header>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <section className="panel">
        <h2>Requirement</h2>
        <p className="requirement-desc detail-description">
          {requirement.description}
        </p>
        <div className="detail-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing || generating}
          >
            {analyzing
              ? "Analysing…"
              : analysis
                ? "Re-analyse requirement"
                : "Analyse requirement"}
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={handleGenerate}
            disabled={analyzing || generating}
          >
            {generating ? "Generating test cases…" : "Generate test cases"}
          </button>
        </div>
        <p className="muted">
          AI output is advisory. Generated test cases stay pending until a human
          reviews them.
        </p>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>AI Requirement Analysis</h2>
          {analysis?.model && (
            <span className="muted">Model: {analysis.model}</span>
          )}
        </div>

        {!analysis ? (
          <div className="empty-state">
            <strong>No analysis yet</strong>
            Run the AI analysis to identify rules, conditions, ambiguities and
            clarification questions.
          </div>
        ) : (
          <div className="analysis-grid">
            {ANALYSIS_SECTIONS.map((section) => {
              const items = Array.isArray(analysis[section.key])
                ? analysis[section.key]
                : [];

              return (
                <article className="analysis-card" key={section.key}>
                  <h3>{section.title}</h3>
                  {items.length === 0 ? (
                    <p className="muted">None identified.</p>
                  ) : (
                    <ul className="analysis-list">
                      {items.map((item, index) => (
                        <li key={`${section.key}-${index}`}>{item}</li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Test Cases</h2>
          <div className="section-tools">
            <div className="filter-tabs">
              {FILTERS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={
                    filter === option.key ? "filter-tab active" : "filter-tab"
                  }
                  onClick={() => setFilter(option.key)}
                >
                  {option.label} ({counts[option.key] ?? 0})
                </button>
              ))}
            </div>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={handleGenerate}
              disabled={analyzing || generating}
            >
              {generating ? "Generating…" : "Regenerate"}
            </button>
          </div>
        </div>

        {visibleCases.length === 0 ? (
          <div className="empty-state">
            <strong>No test cases in this view</strong>
            {testCases.length === 0
              ? "Generate structured test cases from this requirement."
              : "Try a different filter."}
          </div>
        ) : (
          <div className="test-case-list">
            {visibleCases.map((testCase) => {
              const caseScripts = scripts.filter(
                (script) => script.test_case_id === testCase.id
              );

              return (
                <article className="test-case-card" key={testCase.id}>
                <div className="test-case-head">
                  <div>
                    <span className="test-case-id">
                      {testCase.test_case_id}
                    </span>
                    <h3>
                      {editingId === testCase.id
                        ? `Editing ${testCase.test_case_id}`
                        : testCase.scenario}
                    </h3>
                  </div>
                  <div className="chip-row">
                    <span
                      className={`chip chip-priority-${testCase.priority}`}
                    >
                      {testCase.priority}
                    </span>
                    <span className="chip chip-type">{testCase.test_type}</span>
                    <span
                      className={`badge badge-${testCase.status ?? "pending"}`}
                    >
                      {testCase.status ?? "pending"}
                    </span>
                  </div>
                </div>

                {editingId === testCase.id ? (
                  <form
                    className="edit-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      saveEdit(testCase);
                    }}
                  >
                    <label className="field">
                      <span>Scenario</span>
                      <input
                        type="text"
                        value={editForm.scenario}
                        onChange={(event) =>
                          setEditForm((prev) => ({
                            ...prev,
                            scenario: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="field">
                      <span>Preconditions</span>
                      <textarea
                        value={editForm.preconditions}
                        onChange={(event) =>
                          setEditForm((prev) => ({
                            ...prev,
                            preconditions: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="field">
                      <span>Steps (one per line)</span>
                      <textarea
                        value={editForm.steps}
                        onChange={(event) =>
                          setEditForm((prev) => ({
                            ...prev,
                            steps: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="field">
                      <span>Test data (JSON or text)</span>
                      <textarea
                        value={editForm.test_data}
                        onChange={(event) =>
                          setEditForm((prev) => ({
                            ...prev,
                            test_data: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="field">
                      <span>Expected result</span>
                      <textarea
                        value={editForm.expected_result}
                        onChange={(event) =>
                          setEditForm((prev) => ({
                            ...prev,
                            expected_result: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <div className="edit-row">
                      <label className="field">
                        <span>Priority</span>
                        <select
                          value={editForm.priority}
                          onChange={(event) =>
                            setEditForm((prev) => ({
                              ...prev,
                              priority: event.target.value,
                            }))
                          }
                        >
                          {PRIORITIES.map((priority) => (
                            <option key={priority} value={priority}>
                              {priority}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field">
                        <span>Test type</span>
                        <select
                          value={editForm.test_type}
                          onChange={(event) =>
                            setEditForm((prev) => ({
                              ...prev,
                              test_type: event.target.value,
                            }))
                          }
                        >
                          {TEST_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="form-actions">
                      <button
                        className="btn btn-primary btn-sm"
                        type="submit"
                        disabled={savingEdit}
                      >
                        {savingEdit ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={cancelEdit}
                        disabled={savingEdit}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {testCase.preconditions && (
                      <div className="test-case-field">
                        <strong>Preconditions</strong>
                        <p>{testCase.preconditions}</p>
                      </div>
                    )}

                    <div className="test-case-field">
                      <strong>Steps</strong>
                      <ol className="steps-list">
                        {(Array.isArray(testCase.steps)
                          ? testCase.steps
                          : []
                        ).map((step, index) => (
                          <li key={`step-${index}`}>{step}</li>
                        ))}
                      </ol>
                    </div>

                    <div className="test-case-field">
                      <strong>Test data</strong>
                      <pre className="test-data">
                        {formatTestData(testCase.test_data)}
                      </pre>
                    </div>

                    <div className="test-case-field">
                      <strong>Expected result</strong>
                      <p>{testCase.expected_result}</p>
                    </div>

                    {testCase.reviewed_at && (
                      <div className="requirement-meta">
                        <span>Reviewed {formatDate(testCase.reviewed_at)}</span>
                      </div>
                    )}

                    <div className="review-actions">
                      {testCase.status !== "approved" && (
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          onClick={() => handleReview(testCase, "approved")}
                          disabled={reviewingId === testCase.id}
                        >
                          Approve
                        </button>
                      )}
                      {testCase.status !== "rejected" && (
                        <button
                          className="btn btn-danger btn-sm"
                          type="button"
                          onClick={() => handleReview(testCase, "rejected")}
                          disabled={reviewingId === testCase.id}
                        >
                          Reject
                        </button>
                      )}
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={() => startEdit(testCase)}
                      >
                        Edit
                      </button>
                    </div>

                    <div className="automation-block">
                      <div className="section-head">
                        <strong>Automation</strong>
                        {testCase.status === "approved" ? (
                          <button
                            className="btn btn-ghost btn-sm"
                            type="button"
                            onClick={() => handleGenerateScript(testCase)}
                            disabled={scriptBusyId === testCase.id}
                          >
                            {scriptBusyId === testCase.id
                              ? "Generating…"
                              : "Generate script"}
                          </button>
                        ) : (
                          <span className="muted">
                            Approve the test case to enable automation.
                          </span>
                        )}
                      </div>

                      {caseScripts.length === 0 ? (
                        <p className="muted">No automation script yet.</p>
                      ) : (
                        caseScripts.map((script) => (
                          <div className="script-card" key={script.id}>
                            <div className="chip-row">
                              <span
                                className={`badge badge-${
                                  script.validation_status === "valid"
                                    ? "approved"
                                    : "rejected"
                                }`}
                              >
                                {script.validation_status}
                              </span>
                              <span
                                className={`badge ${
                                  script.approved_for_execution
                                    ? "badge-approved"
                                    : "badge-pending"
                                }`}
                              >
                                {script.approved_for_execution
                                  ? "approved for execution"
                                  : "not approved"}
                              </span>
                              <button
                                className="btn btn-ghost btn-sm"
                                type="button"
                                onClick={() => handleToggleScript(script)}
                                disabled={
                                  scriptBusyId === testCase.id ||
                                  (script.validation_status !== "valid" &&
                                    !script.approved_for_execution)
                                }
                                title={
                                  script.validation_status !== "valid"
                                    ? "Only valid scripts can be approved for execution."
                                    : undefined
                                }
                              >
                                {script.approved_for_execution
                                  ? "Revoke approval"
                                  : "Approve for execution"}
                              </button>
                            </div>

                            {Array.isArray(script.validation_errors) &&
                              script.validation_errors.length > 0 && (
                                <div className="alert alert-error">
                                  {script.validation_errors.join("; ")}
                                </div>
                              )}

                            <details className="script-details">
                              <summary>View script</summary>
                              <pre className="script-code">
                                {script.script_content}
                              </pre>
                            </details>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Test Case Evaluation</h2>
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={handleEvaluate}
            disabled={evaluating || testCases.length === 0}
          >
            {evaluating
              ? "Evaluating…"
              : evaluations.length > 0
                ? "Re-evaluate"
                : "Evaluate test cases"}
          </button>
        </div>

        {testCases.length === 0 ? (
          <div className="empty-state">
            Generate test cases before running an evaluation.
          </div>
        ) : evaluations.length === 0 ? (
          <div className="empty-state">
            <strong>No evaluation yet</strong>
            The AI builds a reference scenario set from the requirement, maps the
            generated test cases to it, and the app computes precision, recall
            and F1 deterministically.
          </div>
        ) : (
          (() => {
            const latest = evaluations[0];
            const pct = (value) =>
              value == null ? "—" : `${Number(value).toFixed(1)}%`;

            const metrics = [
              { label: "Precision", value: pct(latest.precision) },
              { label: "Recall", value: pct(latest.recall) },
              { label: "F1 score", value: pct(latest.f1_score) },
              {
                label: "Category coverage",
                value: pct(latest.scenario_coverage),
              },
              { label: "Duplicates", value: latest.duplicate_count ?? 0 },
              { label: "Unmatched cases", value: latest.invalid_count ?? 0 },
            ];

            const missing = Array.isArray(latest.missing_scenarios)
              ? latest.missing_scenarios
              : [];
            const referenceSet = Array.isArray(latest.reference_set)
              ? latest.reference_set
              : [];

            return (
              <div className="eval-block">
                <div className="metric-grid">
                  {metrics.map((metric) => (
                    <div className="metric-card" key={metric.label}>
                      <span className="metric-value">{metric.value}</span>
                      <span className="metric-label">{metric.label}</span>
                    </div>
                  ))}
                </div>

                <p className="muted">
                  {latest.total_generated} generated cases ·{" "}
                  {referenceSet.length} reference scenarios · evaluated{" "}
                  {formatDate(latest.created_at)}
                  {latest.model ? ` · ${latest.model}` : ""}
                </p>

                <div className="eval-section">
                  <h3>Missing scenarios</h3>
                  {missing.length === 0 ? (
                    <p className="muted">
                      All reference scenarios are covered.
                    </p>
                  ) : (
                    <ul className="analysis-list">
                      {missing.map((scenario, index) => (
                        <li key={`missing-${index}`}>{scenario}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <details className="eval-section">
                  <summary>Reference scenario set</summary>
                  <ul className="analysis-list">
                    {referenceSet.map((ref) => (
                      <li key={ref.id}>
                        <strong>{ref.id}</strong> · {ref.scenario}{" "}
                        <span className="chip chip-type">{ref.category}</span>
                      </li>
                    ))}
                  </ul>
                </details>

                <p className="muted">
                  Metrics are computed in code from a validated AI mapping — the
                  model never supplies the numbers.
                </p>
              </div>
            );
          })()
        )}
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Test Runs</h2>
          <span className="muted">
            Run locally: <code>npm run run:approved</code>
          </span>
        </div>

        {runs.length === 0 ? (
          <div className="empty-state">
            <strong>No runs yet</strong>
            Approve a valid automation script, then run{" "}
            <code>npm run run:approved</code> in the automation folder.
          </div>
        ) : (
          <div className="run-list">
            {runs.map((run) => {
              const results = Array.isArray(run.test_results)
                ? run.test_results
                : [];
              const passed = results.filter(
                (result) => result.status === "passed"
              ).length;
              const failed = results.filter(
                (result) => result.status === "failed"
              ).length;

              return (
                <article className="run-card" key={run.id}>
                  <div className="run-head">
                    <div className="chip-row">
                      <span className={`badge badge-${run.status}`}>
                        {run.status}
                      </span>
                      <span className="muted">
                        {formatDate(run.started_at ?? run.created_at)}
                      </span>
                    </div>
                    <div className="chip-row">
                      <span className="chip chip-passed">{passed} passed</span>
                      <span className="chip chip-failed">{failed} failed</span>
                      <span className="muted">
                        {run.environment} · {run.triggered_by}
                      </span>
                    </div>
                  </div>

                  {results.length > 0 && (
                    <div className="result-list">
                      {results.map((result) => (
                        <div className="result-row" key={result.id}>
                          <div className="chip-row">
                            <span
                              className={`badge badge-${result.status}`}
                            >
                              {result.status}
                            </span>
                            <strong>
                              {result.test_cases?.test_case_id ?? "—"}
                            </strong>
                            <span className="muted">
                              {result.test_cases?.scenario ?? ""}
                            </span>
                            <span className="muted">
                              {formatDuration(result.duration_ms)}
                            </span>
                          </div>
                          {result.error_message && (
                            <details className="result-error">
                              <summary>Error</summary>
                              <pre>{result.error_message}</pre>
                            </details>
                          )}
                          {result.screenshot_url && (
                            <a
                              className="result-link"
                              href={result.screenshot_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View failure screenshot
                            </a>
                          )}

                          {result.status === "failed" && (
                            <div className="failure-block">
                              {(() => {
                                const analyses = Array.isArray(
                                  result.failure_analyses
                                )
                                  ? [...result.failure_analyses].sort(
                                      (a, b) =>
                                        new Date(b.created_at) -
                                        new Date(a.created_at)
                                    )
                                  : [];
                                const latest = analyses[0];

                                if (!latest) {
                                  return (
                                    <button
                                      className="btn btn-ghost btn-sm"
                                      type="button"
                                      onClick={() =>
                                        handleAnalyzeFailure(result)
                                      }
                                      disabled={failureBusyId === result.id}
                                    >
                                      {failureBusyId === result.id
                                        ? "Analysing failure…"
                                        : "Analyse failure with AI"}
                                    </button>
                                  );
                                }

                                return (
                                  <div className="failure-card">
                                    <div className="chip-row">
                                      <span
                                        className={`badge ${
                                          latest.confidence === "confirmed"
                                            ? "badge-approved"
                                            : "badge-pending"
                                        }`}
                                      >
                                        {latest.confidence}
                                      </span>
                                      <strong>Probable cause</strong>
                                    </div>
                                    <p>{latest.probable_cause}</p>

                                    {latest.corrective_action && (
                                      <p>
                                        <strong>Suggested fix:</strong>{" "}
                                        {latest.corrective_action}
                                      </p>
                                    )}

                                    {Array.isArray(latest.evidence) &&
                                      latest.evidence.length > 0 && (
                                        <div>
                                          <strong>Evidence</strong>
                                          <ul className="analysis-list">
                                            {latest.evidence.map(
                                              (item, index) => (
                                                <li
                                                  key={`evidence-${index}`}
                                                >
                                                  {item}
                                                </li>
                                              )
                                            )}
                                          </ul>
                                        </div>
                                      )}

                                    {Array.isArray(
                                      latest.debugging_steps
                                    ) &&
                                      latest.debugging_steps.length > 0 && (
                                        <div>
                                          <strong>Debugging steps</strong>
                                          <ol className="steps-list">
                                            {latest.debugging_steps.map(
                                              (item, index) => (
                                                <li key={`step-${index}`}>
                                                  {item}
                                                </li>
                                              )
                                            )}
                                          </ol>
                                        </div>
                                      )}

                                    <p className="muted">
                                      AI hypothesis — verify before changing
                                      code.
                                    </p>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
