import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardData } from "../services/dashboard";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatPercent(value) {
  if (value == null) return "—";
  return `${Number(value).toFixed(1)}%`;
}

function MetricBar({ label, value }) {
  const safeValue = value == null ? 0 : Math.max(0, Math.min(100, Number(value)));
  return (
    <div className="metric-bar">
      <div className="metric-bar-head">
        <span>{label}</span>
        <strong>{formatPercent(value)}</strong>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${safeValue}%` }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const dashboard = await getDashboardData();
        if (active) setData(dashboard);
      } catch (err) {
        if (active) setError(err.message ?? "Failed to load dashboard metrics.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const totals = data?.totals;
  const quality = data?.quality;
  const performance = data?.performance;
  const recentRuns = data?.recentRuns ?? [];
  const requirementRows = data?.requirementRows ?? [];

  const executionTotal =
    (totals?.uiPassed ?? 0) + (totals?.uiFailed ?? 0) + (totals?.uiSkipped ?? 0);
  const apiTotal =
    (totals?.apiPassed ?? 0) + (totals?.apiFailed ?? 0) + (totals?.apiSkipped ?? 0);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            Welcome back{user?.email ? `, ${user.email}` : ""}. Quality at a
            glance.
          </p>
        </div>
        <Link className="btn btn-primary" to="/requirements">
          Manage requirements
        </Link>
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty-state">Loading dashboard…</div>
      ) : !totals || totals.requirements === 0 ? (
        <section className="panel">
          <h2>Getting started</h2>
          <p className="muted">
            Add a software requirement to begin. AI will analyse it, generate
            structured test cases, support human review, produce automation, run
            tests and score quality.
          </p>
          <div>
            <Link className="btn btn-primary" to="/requirements">
              Create your first requirement
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="stat-grid">
            <article className="stat-card">
              <span className="stat-label">Requirements</span>
              <span className="stat-value">{totals.requirements}</span>
              <span className="muted">{totals.testCases} test cases</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Approved tests</span>
              <span className="stat-value">{totals.approvedCases}</span>
              <span className="muted">
                {totals.pendingCases} pending · {totals.rejectedCases} rejected
              </span>
            </article>
            <article className="stat-card">
              <span className="stat-label">UI pass rate</span>
              <span className="stat-value">{formatPercent(totals.uiPassRate)}</span>
              <span className="muted">
                {totals.uiPassed} passed · {totals.uiFailed} failed
              </span>
            </article>
            <article className="stat-card">
              <span className="stat-label">API checks</span>
              <span className="stat-value">{formatPercent(totals.apiPassRate)}</span>
              <span className="muted">
                {totals.apiResults} checks · {totals.apiRuns} runs
              </span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Automation ready</span>
              <span className="stat-value">{totals.approvedScripts}</span>
              <span className="muted">
                of {totals.scripts} generated scripts
              </span>
            </article>
            <article className="stat-card">
              <span className="stat-label">AI F1 score</span>
              <span className="stat-value">{formatPercent(quality?.f1)}</span>
              <span className="muted">
                {quality?.evaluatedRequirements ?? 0} evaluated requirement(s) ·{" "}
                {totals.failureAnalyses} failure analyses
              </span>
            </article>
          </section>

          <div className="dashboard-grid">
            <section className="panel">
              <div className="section-head">
                <h2>UI test execution</h2>
                <span className="muted">{executionTotal} results</span>
              </div>

              {executionTotal === 0 ? (
                <div className="empty-state">
                  No execution results yet. Approve a script and run{" "}
                  <code>npm run run:approved</code>.
                </div>
              ) : (
                <>
                  <div className="stacked-bar">
                    {totals.uiPassed > 0 && (
                      <span
                        className="stacked-segment stacked-passed"
                        style={{
                          width: `${(totals.uiPassed / executionTotal) * 100}%`,
                        }}
                      />
                    )}
                    {totals.uiFailed > 0 && (
                      <span
                        className="stacked-segment stacked-failed"
                        style={{
                          width: `${(totals.uiFailed / executionTotal) * 100}%`,
                        }}
                      />
                    )}
                    {totals.uiSkipped > 0 && (
                      <span
                        className="stacked-segment stacked-skipped"
                        style={{
                          width: `${(totals.uiSkipped / executionTotal) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                  <div className="legend-row">
                    <span className="legend-item">
                      <i className="legend-dot dot-passed" /> {totals.uiPassed}{" "}
                      passed
                    </span>
                    <span className="legend-item">
                      <i className="legend-dot dot-failed" /> {totals.uiFailed}{" "}
                      failed
                    </span>
                    <span className="legend-item">
                      <i className="legend-dot dot-skipped" /> {totals.uiSkipped}{" "}
                      skipped
                    </span>
                  </div>
                  <div className="execution-summary">
                    <span className="stat-value">
                      {formatPercent(totals.uiPassRate)}
                    </span>
                    <span className="muted">pass rate across UI runs</span>
                  </div>
                </>
              )}
            </section>

            <section className="panel">
              <div className="section-head">
                <h2>API tests</h2>
                <Link className="muted" to="/api-tests">
                  {apiTotal} checks · view runs
                </Link>
              </div>

              {apiTotal === 0 ? (
                <div className="empty-state">
                  No API results yet. Run <code>npm run run:api</code> in{" "}
                  <code>automation</code>.
                </div>
              ) : (
                <>
                  <div className="stacked-bar">
                    {totals.apiPassed > 0 && (
                      <span
                        className="stacked-segment stacked-passed"
                        style={{
                          width: `${(totals.apiPassed / apiTotal) * 100}%`,
                        }}
                      />
                    )}
                    {totals.apiFailed > 0 && (
                      <span
                        className="stacked-segment stacked-failed"
                        style={{
                          width: `${(totals.apiFailed / apiTotal) * 100}%`,
                        }}
                      />
                    )}
                    {totals.apiSkipped > 0 && (
                      <span
                        className="stacked-segment stacked-skipped"
                        style={{
                          width: `${(totals.apiSkipped / apiTotal) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                  <div className="legend-row">
                    <span className="legend-item">
                      <i className="legend-dot dot-passed" /> {totals.apiPassed}{" "}
                      passed
                    </span>
                    <span className="legend-item">
                      <i className="legend-dot dot-failed" /> {totals.apiFailed}{" "}
                      failed
                    </span>
                    <span className="legend-item">
                      <i className="legend-dot dot-skipped" /> {totals.apiSkipped}{" "}
                      skipped
                    </span>
                  </div>
                  <div className="execution-summary">
                    <span className="stat-value">
                      {formatPercent(totals.apiPassRate)}
                    </span>
                    <span className="muted">
                      pass rate across {totals.apiRuns} API run(s)
                    </span>
                  </div>
                </>
              )}
            </section>

            <section className="panel">
              <div className="section-head">
                <h2>Performance</h2>
                <Link className="muted" to="/performance">
                  {totals.perfResults} checks · view runs
                </Link>
              </div>

              {!performance?.metrics ? (
                <div className="empty-state">
                  No load tests yet. Run <code>npm run run:perf</code> in{" "}
                  <code>performance</code>.
                </div>
              ) : (
                <>
                  <div className="perf-metrics">
                    <div className="perf-metric">
                      <span className="muted">Requests/s</span>
                      <strong>{performance.metrics.requests_per_sec}</strong>
                    </div>
                    <div className="perf-metric">
                      <span className="muted">p97.5</span>
                      <strong>{performance.metrics.latency_p97_5_ms} ms</strong>
                    </div>
                    <div className="perf-metric">
                      <span className="muted">Error rate</span>
                      <strong>{performance.metrics.error_rate_pct}%</strong>
                    </div>
                    <div className="perf-metric">
                      <span className="muted">Checks</span>
                      <strong>
                        {totals.perfPassed}/{totals.perfResults}
                      </strong>
                    </div>
                  </div>
                  <div className="execution-summary">
                    <span className="stat-value">
                      {formatPercent(totals.perfPassRate)}
                    </span>
                    <span className="muted">
                      thresholds passed across {totals.perfRuns} run(s)
                    </span>
                  </div>
                </>
              )}
            </section>

            <section className="panel">
              <div className="section-head">
                <h2>AI test quality</h2>
                <span className="muted">latest evaluation per requirement</span>
              </div>

              {quality?.evaluatedRequirements === 0 ? (
                <div className="empty-state">
                  No evaluations yet. Open a requirement and click{" "}
                  <strong>Evaluate test cases</strong>.
                </div>
              ) : (
                <div className="metric-bars">
                  <MetricBar label="Precision" value={quality.precision} />
                  <MetricBar label="Recall" value={quality.recall} />
                  <MetricBar label="F1 score" value={quality.f1} />
                  <MetricBar
                    label="Category coverage"
                    value={quality.coverage}
                  />
                </div>
              )}
            </section>
          </div>

          <section className="panel">
            <div className="section-head">
              <h2>Recent runs</h2>
              <Link className="muted" to="/requirements">
                View requirements
              </Link>
            </div>

            {recentRuns.length === 0 ? (
              <div className="empty-state">No runs recorded yet.</div>
            ) : (
              <div className="run-list">
                {recentRuns.map((run) => {
                  const to =
                    run.kind === "api"
                      ? "/api-tests"
                      : run.kind === "performance"
                        ? "/performance"
                        : !run.requirement_id
                          ? "/api-tests"
                          : `/requirements/${run.requirement_id}`;

                  return (
                    <Link className="dashboard-run" key={run.id} to={to}>
                      <div className="dashboard-run-main">
                        <strong>
                          {run.requirementTitle}
                          {run.kind === "api" && (
                            <span className="kind-badge">API</span>
                          )}
                          {run.kind === "performance" && (
                            <span className="kind-badge">PERF</span>
                          )}
                        </strong>
                        <span className="muted">
                          {formatDate(run.started_at ?? run.created_at)} ·{" "}
                          {run.environment}
                        </span>
                      </div>
                      <div className="chip-row">
                        <span className={`badge badge-${run.status}`}>
                          {run.status}
                        </span>
                        <span className="chip chip-passed">
                          {run.passed} passed
                        </span>
                        <span className="chip chip-failed">
                          {run.failed} failed
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>Requirements</h2>
              <span className="muted">
                Cases, review progress and latest quality score
              </span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Requirement</th>
                    <th>Cases</th>
                    <th>Approved</th>
                    <th>Pass rate</th>
                    <th>F1</th>
                  </tr>
                </thead>
                <tbody>
                  {requirementRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link to={`/requirements/${row.id}`}>{row.title}</Link>
                      </td>
                      <td>{row.total}</td>
                      <td>
                        {row.approved}
                        <span className="muted"> / {row.total}</span>
                      </td>
                      <td>{formatPercent(row.passRate)}</td>
                      <td>{formatPercent(row.f1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
