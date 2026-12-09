import { supabase } from "../lib/supabaseClient";

const RUN_COLUMNS =
  "id, status, environment, triggered_by, started_at, completed_at, created_at, test_results(id, status, duration_ms, error_message, screenshot_url, test_cases(test_case_id, scenario), failure_analyses(id, probable_cause, evidence, debugging_steps, corrective_action, confidence, model, created_at))";

export async function listRuns(requirementId, limit = 10) {
  const { data, error } = await supabase
    .from("test_runs")
    .select(RUN_COLUMNS)
    .eq("requirement_id", requirementId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}
