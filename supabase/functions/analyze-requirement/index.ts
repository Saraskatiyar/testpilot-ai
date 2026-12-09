// Edge Function: analyze-requirement
// Runs an AI requirement analysis and persists the structured result.
// Uses the caller's JWT so Row Level Security still applies.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  callOpenRouter,
  parseJsonContent,
  toStringArray,
} from "../_shared/openrouter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const SYSTEM_PROMPT = `You are a senior QA analyst reviewing a software requirement.
Analyse it rigorously and return ONLY a JSON object with exactly these keys:
- functional_requirements: array of strings
- business_rules: array of strings
- conditions: array of strings (preconditions / triggers)
- expected_behaviours: array of strings
- assumptions: array of strings
- ambiguities: array of strings
- clarification_questions: array of strings

Rules:
- Every value must be an array of concise strings.
- Do not invent facts that are not supported by the requirement.
- Put missing or unclear information under ambiguities and clarification_questions.
- If a section has nothing to report, return an empty array.`;

interface AnalysisPayload {
  functional_requirements: string[];
  business_rules: string[];
  conditions: string[];
  expected_behaviours: string[];
  assumptions: string[];
  ambiguities: string[];
  clarification_questions: string[];
}

function normalizeAnalysis(parsed: Record<string, unknown>): AnalysisPayload {
  return {
    functional_requirements: toStringArray(parsed.functional_requirements),
    business_rules: toStringArray(parsed.business_rules),
    conditions: toStringArray(parsed.conditions),
    expected_behaviours: toStringArray(parsed.expected_behaviours),
    assumptions: toStringArray(parsed.assumptions),
    ambiguities: toStringArray(parsed.ambiguities),
    clarification_questions: toStringArray(parsed.clarification_questions),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing Authorization header" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const body = await req.json().catch(() => ({}));
    const requirementId = body?.requirementId;

    if (!requirementId || typeof requirementId !== "string") {
      return json({ error: "requirementId is required" }, 400);
    }

    const { data: requirement, error: fetchError } = await supabase
      .from("requirements")
      .select("id, title, description")
      .eq("id", requirementId)
      .single();

    if (fetchError || !requirement) {
      return json({ error: "Requirement not found" }, 404);
    }

    const { content, model } = await callOpenRouter([
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Title: ${requirement.title}\n\nDescription:\n${requirement.description}`,
      },
    ]);

    const parsed = parseJsonContent<Record<string, unknown>>(content);
    const analysis = normalizeAnalysis(parsed);

    const { data: saved, error: insertError } = await supabase
      .from("requirement_analyses")
      .insert({
        requirement_id: requirementId,
        functional_requirements: analysis.functional_requirements,
        business_rules: analysis.business_rules,
        conditions: analysis.conditions,
        expected_behaviours: analysis.expected_behaviours,
        assumptions: analysis.assumptions,
        ambiguities: analysis.ambiguities,
        clarification_questions: analysis.clarification_questions,
        model,
        raw_response: parsed,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    await supabase
      .from("requirements")
      .update({ status: "analyzed" })
      .eq("id", requirementId);

    return json({ analysis: saved }, 200);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected error";
    return json({ error: message }, 500);
  }
});
