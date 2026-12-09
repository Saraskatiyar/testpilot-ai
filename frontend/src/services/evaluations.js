import { supabase } from "../lib/supabaseClient";

const COLUMNS =
  "id, total_generated, scenario_coverage, relevance_score, duplicate_count, invalid_count, missing_scenarios, precision, recall, f1_score, reference_set, model, created_at";

export async function listEvaluations(requirementId, limit = 5) {
  const { data, error } = await supabase
    .from("evaluations")
    .select(COLUMNS)
    .eq("requirement_id", requirementId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}

export async function evaluateTestCases(requirementId) {
  const { data, error } = await supabase.functions.invoke(
    "evaluate-test-cases",
    { body: { requirementId } }
  );

  if (error) {
    throw new Error(error.message ?? "Failed to evaluate test cases.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data.evaluation;
}
