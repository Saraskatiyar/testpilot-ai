import { supabase } from "../lib/supabaseClient";

const COLUMNS =
  "id, test_case_id, scenario, preconditions, steps, test_data, expected_result, priority, test_type, status, reviewed_at, created_at";

export async function listTestCases(requirementId) {
  const { data, error } = await supabase
    .from("test_cases")
    .select(COLUMNS)
    .eq("requirement_id", requirementId)
    .order("test_case_id", { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function generateTestCases(requirementId) {
  const { data, error } = await supabase.functions.invoke(
    "generate-test-cases",
    { body: { requirementId } }
  );

  if (error) {
    throw new Error(error.message ?? "Failed to generate test cases.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data.testCases;
}

export async function updateTestCaseStatus(id, status) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;

  const { data, error } = await supabase
    .from("test_cases")
    .update({
      status,
      reviewed_by: userData?.user?.id ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(COLUMNS)
    .single();

  if (error) throw error;
  return data;
}

export async function updateTestCase(id, fields) {
  const { data, error } = await supabase
    .from("test_cases")
    .update({
      scenario: fields.scenario,
      preconditions: fields.preconditions,
      steps: fields.steps,
      test_data: fields.test_data,
      expected_result: fields.expected_result,
      priority: fields.priority,
      test_type: fields.test_type,
      // Editing an AI test invalidates prior review: it must be re-reviewed.
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
    })
    .eq("id", id)
    .select(COLUMNS)
    .single();

  if (error) throw error;
  return data;
}
