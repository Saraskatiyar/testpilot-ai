import { useEffect, useState } from "react";
import { listPerformanceRuns } from "../services/performanceRuns";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatMs(value) {
  if (value == null) return "—";
  return `${Number(value)} ms`;
}

function firstMetrics(run) {
  for (const result of run.test_results ?? []) {
    const metrics = result.logs?.[0]?.metrics;
    if (metrics) return metrics;
  }
  return null;
}

function RunCard({ run, open }) {
  const results = run.test_results ?? [];
  const passed = results.filter((r) => r.status === "passed").length;
  const failed = results.filter((r) => r.status === "failed").length;
  const metrics = firstMetrics(run);

  return (
    <details className="api-run" open={open}>
      <summary className="api-run-head">
        <div className="dashboard-run-main">
          <strong>Load run · {formatDate(run.created_at)}</strong>
          <span className="muted">
            {run.environment} · {run.triggered_by}
            {metrics
              ? ` · ${metrics.connections} conns / ${metrics.duration_s}s`
              : ""}
          </span>
        </div>
        <div className="chip-row">
          <span className={`badge badge-${run.status}`}>{run.status}</span>
          <span className="chip chip-passed">{passed} passed</span>
          {failed > 0 && (
            <span className="chip chip-failed">{failed} failed</span>
          )}
        </div>
      </summary>

      {metrics && (
        <div className="perf-metrics">
          <div className="perf-metric">
            <span className="muted">Requests/s</span>
            <strong>{metrics.requests_per_sec}</strong>
          </div>
          <div className="perf-metric">
            <span className="muted">p50</span>
            <strong>{formatMs(metrics.latency_p50_ms)}</strong>
          </div>
          <div className="perf-metric">
            <span className="muted">p97.5</span>
            <strong>{formatMs(metrics.latency_p97_5_ms)}</strong>
          </div>
          <div className="perf-metric">
            <span className="muted">p99</span>
            <strong>{formatMs(metrics.latency_p99_ms)}</strong>
          </div>
          <div className="perf-metric">
            <span className="muted">Error rate</span>
            <strong>{metrics.error_rate_pct}%</strong>
          </div>
          <div className="perf-metric">
            <span className="muted">Requests</span>
            <strong>{metrics.requests_total}</strong>
          </div>
        </div>
      )}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Threshold</th>
              <th>Status</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.id}>
                <td>{result.test_name}</td>
                <td>
                  <span className={`badge badge-${result.status}`}>
                    {result.status}
                  </span>
                </td>
                <td className={result.status === "failed" ? "api-error" : "muted"}>
                  {result.error_message ??
                    (result.status === "passed" ? "within budget" : "—")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {metrics && (
        <p className="perf-target muted">
          Target: <code>{metrics.target}</code> · {metrics.throughput_kb_s} kB/s
        </p>
      )}
    </details>
  );
}

export default function PerformancePage() {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await listPerformanceRuns();
        if (active) setRuns(data);
      } catch (err) {
        if (active) setError(err.message ?? "Failed to load performance runs.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const latest = runs[0] ? firstMetrics(runs[0]) : null;
  const checks = runs.flatMap((run) => run.test_results ?? []);
  const passed = checks.filter((r) => r.status === "passed").length;
  const failed = checks.filter((r) => r.status === "failed").length;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Performance</h1>
          <p className="muted">
            Read-only load tests against the Supabase REST API, scored against
            latency, error-rate and timeout budgets.
          </p>
        </div>
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="panel">
        <div className="section-head">
          <h2>How to run</h2>
          <span className="muted">read-only · safe for the free tier</span>
        </div>
        <p className="muted">
          Logs in as the demo user so RLS is exercised, then drives concurrent
          reads for a fixed duration. Thresholds are configurable and results
          are stored as <code>test_runs.kind = &quot;performance&quot;</code>.
        </p>
        <pre className="code-block">
          <code>cd performance{"\n"}npm run run:perf</code>
        </pre>
      </section>

      {loading ? (
        <div className="empty-state">Loading performance runs…</div>
      ) : runs.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            No performance runs yet. Run <code>npm run run:perf</code> in the{" "}
            <code>performance</code> folder.
          </div>
        </section>
      ) : (
        <>
          <section className="stat-grid">
            <article className="stat-card">
              <span className="stat-label">Requests/s</span>
              <span className="stat-value">
                {latest?.requests_per_sec ?? "—"}
              </span>
              <span className="muted">latest run</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">p97.5 latency</span>
              <span className="stat-value">
                {latest ? formatMs(latest.latency_p97_5_ms) : "—"}
              </span>
              <span className="muted">p99 {latest ? formatMs(latest.latency_p99_ms) : "—"}</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Error rate</span>
              <span className="stat-value">
                {latest ? `${latest.error_rate_pct}%` : "—"}
              </span>
              <span className="muted">
                {latest ? `${latest.requests_total} requests` : "no runs"}
              </span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Thresholds</span>
              <span className="stat-value">
                {passed}/{passed + failed}
              </span>
              <span className="muted">passed across {runs.length} run(s)</span>
            </article>
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>Run history</h2>
              <span className="muted">newest first</span>
            </div>
            <div className="api-run-list">
              {runs.map((run, index) => (
                <RunCard key={run.id} run={run} open={index === 0} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
