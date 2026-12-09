// Edge Function: generate-test-cases
// Generates structured, validated test cases from a requirement (and its
// latest AI analysis), then persists them as PENDING (never approved).

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  callOpenRouter,
  parseJsonContent,
} from "../_shared/openrouter.ts";
import {
  extractTestCases,
  validateTestCase,
  type ValidatedTestCase,
} from "../_shared/testCaseSchema.ts";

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

const SYSTEM_PROMPT = `You are a senior QA engineer designing a test suite.
Given a software requirement and its analysis, produce a thorough set of test cases.

Return ONLY a JSON object with a single key "test_cases" containing an array.
Each test case must be an object with exactly these keys:
- scenario: string (clear, specific test scenario)
- preconditions: string (state needed before the test)
- steps: array of strings (ordered, concrete steps)
- test_data: object or string (concrete example data)
- expected_result: string (observable, verifiable outcome)
- priority: one of "low", "medium", "high", "critical"
- test_type: one of "positive", "negative", "boundary", "edge", "functional", "validation"

Coverage rules:
- Include positive scenarios (happy path).
- Include negative scenarios (invalid input, unauthorised access).
- Include boundary-value scenarios (min/max/off-by-one).
- Include edge cases.
- Include functional and validation scenarios.
- Produce exactly 8 test cases.
- Keep every field concise so the JSON stays complete.
- Do not duplicate the same scenario.
- Do not invent requirements that are not stated; if unsure, choose a reasonable validation case.
- Return a single, complete, valid JSON object. Never truncate the JSON.`;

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

    const { data: analysis } = await supabase
      .from("requirement_analyses")
      .select(
        "functional_requirements, business_rules, conditions, expected_behaviours, ambiguities, clarification_questions"
      )
      .eq("requirement_id", requirementId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const analysisBlock = analysis
      ? `\n\nAI requirement analysis (for context):\n${JSON.stringify(
          analysis,
          null,
          2
        )}`
      : "";

    const messages = [
      { role: "system" as const, content: SYSTEM_PROMPT },
      {
        role: "user" as const,
        content: `Requirement title: ${requirement.title}\n\nRequirement description:\n${requirement.description}${analysisBlock}`,
      },
    ];

    let parsed: unknown;
    let model = "";
    let lastError: unknown;

    // Free models occasionally truncate JSON; retry once with the same prompt.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await callOpenRouter(messages, {
        maxTokens: 8000,
        temperature: 0.3,
      });

      model = result.model;

      try {
        parsed = parseJsonContent<unknown>(result.content);
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (parsed === undefined) {
      throw lastError instanceof Error
        ? lastError
        : new Error("AI response was not valid JSON");
    }

    const rawCases = extractTestCases(parsed);

    if (rawCases.length === 0) {
      return json({ error: "AI returned no test cases" }, 502);
    }

    const validated: ValidatedTestCase[] = rawCases.map((rawCase, index) =>
      validateTestCase(rawCase, index)
    );

    // Continue the TC-### numbering from any existing cases.
    const { data: existing } = await supabase
      .from("test_cases")
      .select("test_case_id")
      .eq("requirement_id", requirementId);

    const highest = (existing ?? []).reduce((max, row) => {
      const match = /TC-(\d+)/.exec(row.test_case_id ?? "");
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);

    const rows = validated.map((testCase, index) => ({
      requirement_id: requirementId,
      test_case_id: `TC-${String(highest + index + 1).padStart(3, "0")}`,
      scenario: testCase.scenario,
      preconditions: testCase.preconditions,
      steps: testCase.steps,
      test_data: testCase.test_data,
      expected_result: testCase.expected_result,
      priority: testCase.priority,
      test_type: testCase.test_type,
      status: "pending",
      is_ai_generated: true,
    }));

    const { data: saved, error: insertError } = await supabase
      .from("test_cases")
      .insert(rows)
      .select(
        "id, test_case_id, scenario, preconditions, steps, test_data, expected_result, priority, test_type, status, created_at"
      );

    if (insertError) throw insertError;

    return json({ testCases: saved, model }, 200);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected error";
    return json({ error: message }, 500);
  }
});
