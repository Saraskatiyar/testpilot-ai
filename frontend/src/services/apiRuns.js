import { supabase } from "../lib/supabaseClient";

// API runs are stored in test_runs with kind = 'api'. They have no
// requirement_id and their results carry a human-readable test_name.
export async function listApiRuns(limit = 20) {
  const { data, error } = await supabase
    .from("test_runs")
    .select(
      "id, kind, status, environment, triggered_by, started_at, completed_at, created_at, test_results(id, test_name, status, duration_ms, error_message)"
    )
    .eq("kind", "api")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}
