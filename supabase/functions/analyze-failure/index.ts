// Edge Function: analyze-failure
// Produces an AI-assisted root-cause analysis for a FAILED test result.
//
// Safety:
//   - Only failed results can be analysed.
//   - The AI output is validated before it is stored.
//   - Confidence is capped at "probable" unless the AI cites direct evidence;
//     this is advisory, not an authoritative verdict.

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

// PostgREST returns many-to-one embeds as objects, but the untyped client
// infers arrays. Normalize both shapes safely.
function firstRelation<T>(value: unknown): T | undefined {
  if (Array.isArray(value)) return (value[0] as T) ?? undefined;
  return (value as T) ?? undefined;
}

const SYSTEM_PROMPT = `You are a senior QA engineer performing failure triage.
Analyse the failed Playwright test result and return a single JSON object with:
{
  "probable_cause": "concise root cause hypothesis",
  "evidence": ["specific evidence from the error/logs/script"],
  "debugging_steps": ["concrete next step", "..."],
  "corrective_action": "what should be fixed (app bug, test bug, or environment)",
  "confidence": "confirmed" | "probable"
}

Rules:
- Base every claim on the supplied error, stack trace, script and test case.
- Distinguish product bugs from test/locator bugs and environment issues.
- Use "confirmed" only when the supplied evidence directly proves the cause.
- Otherwise use "probable".
- Be concise. Do not invent logs or results that are not present.`;

interface Analysis {
  probable_cause: string;
  evidence: string[];
  debugging_steps: string[];
  corrective_action: string;
  confidence: "confirmed" | "probable";
}

function validateAnalysis(value: unknown): Analysis {
  if (value == null || typeof value !== "object") {
    throw new Error("AI response was not an object");
  }

  const raw = value as Record<string, unknown>;
  const probableCause =
    typeof raw.probable_cause === "string" ? raw.probable_cause.trim() : "";

  if (!probableCause) {
    throw new Error("AI response is missing probable_cause");
  }

  return {
    probable_cause: probableCause,
    evidence: toStringArray(raw.evidence),
    debugging_steps: toStringArray(raw.debugging_steps),
    corrective_action:
      typeof raw.corrective_action === "string"
        ? raw.corrective_action.trim()
        : "",
    confidence: raw.confidence === "confirmed" ? "confirmed" : "probable",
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
    const testResultId = body?.testResultId;

    if (!testResultId || typeof testResultId !== "string") {
      return json({ error: "testResultId is required" }, 400);
    }

    const { data: result, error: fetchError } = await supabase
      .from("test_results")
      .select(
        "id, status, duration_ms, error_message, stack_trace, screenshot_url, logs, console_errors, network_failures, test_cases(test_case_id, scenario, preconditions, steps, test_data, expected_result, priority, test_type), test_runs(environment, status), automation_scripts(script_content, validation_status)"
      )
      .eq("id", testResultId)
      .single();

    if (fetchError || !result) {
      return json({ error: "Test result not found" }, 404);
    }

    if (result.status !== "failed") {
      return json(
        { error: "Only failed test results can be analysed." },
        409
      );
    }

    const testCase = firstRelation<{
      test_case_id?: string;
      scenario?: string;
      expected_result?: string;
    }>(result.test_cases);
    const testRun = firstRelation<{ environment?: string; status?: string }>(
      result.test_runs
    );
    const script = firstRelation<{
      script_content?: string;
      validation_status?: string;
    }>(result.automation_scripts);

    const context = [
      `Test case: ${testCase?.test_case_id ?? "unknown"}`,
      `Scenario: ${testCase?.scenario ?? "unknown"}`,
      `Expected result: ${testCase?.expected_result ?? "unknown"}`,
      `Environment: ${testRun?.environment ?? "unknown"}`,
      `Duration: ${result.duration_ms ?? "unknown"} ms`,
      `Error: ${result.error_message ?? "(none)"}`,
      `Stack trace:\n${result.stack_trace ?? "(none)"}`,
      `Console errors: ${JSON.stringify(result.console_errors ?? [])}`,
      `Network failures: ${JSON.stringify(result.network_failures ?? [])}`,
      `Script:\n${script?.script_content ?? "(not available)"}`,
    ].join("\n\n");

    const { content, model } = await callOpenRouter(
      [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: context },
      ],
      { maxTokens: 2500, temperature: 0.2 }
    );

    const analysis = validateAnalysis(parseJsonContent<unknown>(content));

    const { data: saved, error: insertError } = await supabase
      .from("failure_analyses")
      .insert({
        test_result_id: testResultId,
        probable_cause: analysis.probable_cause,
        evidence: analysis.evidence,
        debugging_steps: analysis.debugging_steps,
        corrective_action: analysis.corrective_action,
        confidence: analysis.confidence,
        model,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    return json({ analysis: saved, model }, 200);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected error";
    return json({ error: message }, 500);
  }
});
