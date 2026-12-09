import { supabase } from "../lib/supabaseClient";

const COLUMNS =
  "id, test_case_id, language, framework, script_content, validation_status, validation_errors, approved_for_execution, created_at";

export async function listScriptsForRequirement(requirementId) {
  const { data, error } = await supabase
    .from("automation_scripts")
    .select(`${COLUMNS}, test_cases!inner(requirement_id)`)
    .eq("test_cases.requirement_id", requirementId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function generateAutomationScript(testCaseId) {
  const { data, error } = await supabase.functions.invoke(
    "generate-automation-script",
    { body: { testCaseId } }
  );

  if (error) {
    throw new Error(error.message ?? "Failed to generate automation script.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data.script;
}

export async function setScriptApproved(scriptId, approved) {
  const { data, error } = await supabase
    .from("automation_scripts")
    .update({ approved_for_execution: approved })
    .eq("id", scriptId)
    .select(COLUMNS)
    .single();

  if (error) throw error;
  return data;
}
