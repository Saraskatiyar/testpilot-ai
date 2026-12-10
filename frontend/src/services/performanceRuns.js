import { supabase } from "../lib/supabaseClient";

// Performance runs are stored in test_runs with kind = 'performance'. Each
// result carries the autocannon summary in logs[0].metrics.
export async function listPerformanceRuns(limit = 10) {
  const { data, error } = await supabase
    .from("test_runs")
    .select(
      "id, kind, status, environment, triggered_by, started_at, completed_at, created_at, test_results(id, test_name, status, duration_ms, error_message, logs)"
    )
    .eq("kind", "performance")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}
