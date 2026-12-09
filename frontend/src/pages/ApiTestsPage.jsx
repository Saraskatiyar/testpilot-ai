import { useEffect, useState } from "react";
import { listApiRuns } from "../services/apiRuns";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatDuration(value) {
  if (value == null) return "—";
  const ms = Number(value);
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function percent(passed, total) {
  if (!total) return null;
  return `${((passed / total) * 100).toFixed(1)}%`;
}

function RunCard({ run, open }) {
  const results = [...(run.test_results ?? [])].sort((a, b) =>
    (a.test_name ?? "").localeCompare(b.test_name ?? "")
  );
  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.filter((result) => result.status === "failed").length;
  const skipped = results.filter((result) => result.status === "skipped").length;
  const total = results.length;

  return (
    <details className="api-run" open={open}>
      <summary className="api-run-head">
        <div className="dashboard-run-main">
          <strong>
            {run.kind.toUpperCase()} run · {formatDate(run.created_at)}
          </strong>
          <span className="muted">
            {run.environment} · {run.triggered_by} · {formatDuration(
              run.completed_at && run.started_at
                ? new Date(run.completed_at) - new Date(run.started_at)
                : null
            )}
          </span>
        </div>
        <div className="chip-row">
          <span className={`badge badge-${run.status}`}>{run.status}</span>
          <span className="chip chip-passed">{passed} passed</span>
          {failed > 0 && (
            <span className="chip chip-failed">{failed} failed</span>
          )}
          {skipped > 0 && <span className="chip">{skipped} skipped</span>}
          <span className="chip">{percent(passed, total)}</span>
        </div>
      </summary>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Check</th>
              <th>Status</th>
              <th>Duration</th>
              <th>Error</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.id}>
                <td>
                  {(result.test_name ?? "—").replace(
                    /^[^›]*\.spec\.js › /,
                    ""
                  )}
                </td>
                <td>
                  <span className={`badge badge-${result.status}`}>
                    {result.status}
                  </span>
                </td>
                <td>{formatDuration(result.duration_ms)}</td>
                <td className="api-error" title={result.error_message ?? ""}>
                  {result.error_message
                    ? result.error_message.split("\n")[0].slice(0, 140)
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function ApiTestsPage() {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await listApiRuns();
        if (active) setRuns(data);
      } catch (err) {
        if (active) setError(err.message ?? "Failed to load API runs.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const allResults = runs.flatMap((run) => run.test_results ?? []);
  const passed = allResults.filter((r) => r.status === "passed").length;
  const failed = allResults.filter((r) => r.status === "failed").length;
  const skipped = allResults.filter((r) => r.status === "skipped").length;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>API Tests</h1>
          <p className="muted">
            Black-box REST checks against the live Supabase API — auth, RLS
            isolation, constraints and Edge Function JWT protection.
          </p>
        </div>
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="panel">
        <div className="section-head">
          <h2>How to run</h2>
          <span className="muted">runs locally or in CI, never in the browser</span>
        </div>
        <p className="muted">
          The suite reads credentials from the root <code>.env</code> and writes
          one <code>test_runs</code> row plus one <code>test_results</code> row
          per check. No API keys reach the frontend.
        </p>
        <pre className="code-block">
          <code>cd automation{"\n"}npm run run:api</code>
        </pre>
      </section>

      {loading ? (
        <div className="empty-state">Loading API runs…</div>
      ) : runs.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            No API runs recorded yet. Run <code>npm run run:api</code> in the{" "}
            <code>automation</code> folder.
          </div>
        </section>
      ) : (
        <>
          <section className="stat-grid">
            <article className="stat-card">
              <span className="stat-label">Runs</span>
              <span className="stat-value">{runs.length}</span>
              <span className="muted">latest {runs.length} runs</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Checks</span>
              <span className="stat-value">{allResults.length}</span>
              <span className="muted">across all runs</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Passed</span>
              <span className="stat-value">{passed}</span>
              <span className="muted">{percent(passed, allResults.length)}</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Failed</span>
              <span className="stat-value">{failed}</span>
              <span className="muted">{skipped} skipped</span>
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
