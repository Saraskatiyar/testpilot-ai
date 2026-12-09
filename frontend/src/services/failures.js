import { supabase } from "../lib/supabaseClient";

export async function analyzeFailure(testResultId) {
  const { data, error } = await supabase.functions.invoke("analyze-failure", {
    body: { testResultId },
  });

  if (error) {
    throw new Error(error.message ?? "Failed to analyse the failure.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data.analysis;
}
