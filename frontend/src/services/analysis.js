import { supabase } from "../lib/supabaseClient";

export async function analyzeRequirement(requirementId) {
  const { data, error } = await supabase.functions.invoke(
    "analyze-requirement",
    { body: { requirementId } }
  );

  if (error) {
    throw new Error(error.message ?? "Failed to analyze requirement.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data.analysis;
}

export async function getLatestAnalysis(requirementId) {
  const { data, error } = await supabase
    .from("requirement_analyses")
    .select("*")
    .eq("requirement_id", requirementId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}
