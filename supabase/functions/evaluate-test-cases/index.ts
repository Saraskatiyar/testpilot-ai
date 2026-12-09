// Edge Function: evaluate-test-cases
// Scores AI-generated test cases against an independent reference scenario set.
//
// Methodology (bias-resistant):
//   1. Call A builds the reference set from the REQUIREMENT ONLY.
//      It never sees the generated test cases.
//   2. Call B maps each generated test case to at most one reference scenario.
//   3. Precision / recall / F1 / coverage are computed HERE, deterministically.
//      The model never supplies the metrics — only semantic matches.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  callOpenRouter,
  parseJsonContent,
  toStringArray,
} from "../_shared/openrouter.ts";
import type { ChatMessage } from "../_shared/openrouter.ts";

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

const CATEGORIES = [
  "positive",
  "negative",
  "boundary",
  "edge",
  "functional",
  "validation",
] as const;

const REFERENCE_PROMPT = `You are a senior QA lead building a benchmark.
Build an independent REFERENCE SET of the scenarios a strong test suite must
cover for the requirement below.

Rules:
- Derive the set from the REQUIREMENT ONLY. Do not assume any existing test suite.
- Use 8 to 12 scenarios.
- Each scenario is unique, concrete and independently testable.
- category must be one of: positive, negative, boundary, edge, functional, validation.
- Do not write test cases; describe coverage scenarios.

Return ONLY this JSON object:
{
  "reference_scenarios": [
    { "id": "R1", "scenario": "concrete testable scenario", "category": "functional" }
  ]
}`;

const MATCH_PROMPT = `You are a senior QA lead reviewing a generated test suite.
Given a requirement, a fixed reference scenario set, and generated test cases,
map EACH generated test case to at most one reference scenario.

Rules:
- Use the test_case_id exactly as given.
- reference_id must be an existing reference id or null.
- Use null when a test case does not meaningfully test any reference scenario.
- Every generated test_case_id must appear exactly once in matches.
- Do not invent test cases or reference scenarios.

Return ONLY this JSON object:
{
  "matches": [
    { "test_case_id": "TC-001", "reference_id": "R1" }
  ]
}`;

interface ReferenceScenario {
  id: string;
  scenario: string;
  category: (typeof CATEGORIES)[number];
}

interface Match {
  test_case_id: string;
  reference_id: string | null;
}

async function callValidated<T>(
  messages: ChatMessage[],
  maxTokens: number,
  validate: (value: unknown) => T
): Promise<{ value: T; model: string }> {
  let lastError: unknown;

  // Free models can truncate JSON or return an empty response; retry twice.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { content, model } = await callOpenRouter(messages, {
        maxTokens,
        temperature: 0.1,
      });
      return { value: validate(parseJsonContent<unknown>(content)), model };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("AI response was invalid");
}

function validateReferenceSet(value: unknown): ReferenceScenario[] {
  if (value == null || typeof value !== "object") {
    throw new Error("AI reference response was not an object");
  }

  const raw = (value as Record<string, unknown>).reference_scenarios;
  if (!Array.isArray(raw)) {
    throw new Error("AI reference response is missing reference_scenarios");
  }

  const seen = new Set<string>();
  const referenceScenarios: ReferenceScenario[] = [];

  for (const item of raw) {
    if (item == null || typeof item !== "object") continue;
    const ref = item as Record<string, unknown>;
    const id = typeof ref.id === "string" ? ref.id.trim() : "";
    const scenario =
      typeof ref.scenario === "string" ? ref.scenario.trim() : "";
    const category = CATEGORIES.includes(
      ref.category as (typeof CATEGORIES)[number]
    )
      ? (ref.category as (typeof CATEGORIES)[number])
      : "functional";

    if (!id || !scenario || seen.has(id)) continue;
    seen.add(id);
    referenceScenarios.push({ id, scenario, category });
  }

  if (referenceScenarios.length === 0) {
    throw new Error("AI response contained no reference scenarios");
  }

  return referenceScenarios;
}

function validateMatches(
  value: unknown,
  testCaseIds: Set<string>,
  referenceIds: Set<string>
): Match[] {
  if (value == null || typeof value !== "object") {
    throw new Error("AI match response was not an object");
  }

  const raw = (value as Record<string, unknown>).matches;
  if (!Array.isArray(raw)) {
    throw new Error("AI match response is missing matches");
  }

  const seen = new Set<string>();
  const matches: Match[] = [];

  for (const item of raw) {
    if (item == null || typeof item !== "object") continue;
    const match = item as Record<string, unknown>;
    const testCaseId =
      typeof match.test_case_id === "string" ? match.test_case_id.trim() : "";
    if (!testCaseId || !testCaseIds.has(testCaseId) || seen.has(testCaseId)) {
      continue;
    }
    seen.add(testCaseId);
    const referenceId =
      typeof match.reference_id === "string" &&
      referenceIds.has(match.reference_id)
        ? match.reference_id
        : null;
    matches.push({ test_case_id: testCaseId, reference_id: referenceId });
  }

  // Any generated test case the model omitted is treated as unmatched.
  for (const testCaseId of testCaseIds) {
    if (!seen.has(testCaseId)) {
      matches.push({ test_case_id: testCaseId, reference_id: null });
    }
  }

  return matches;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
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

    const { data: requirement, error: reqError } = await supabase
      .from("requirements")
      .select("id, title, description")
      .eq("id", requirementId)
      .single();

    if (reqError || !requirement) {
      return json({ error: "Requirement not found" }, 404);
    }

    const { data: testCases, error: tcError } = await supabase
      .from("test_cases")
      .select("test_case_id, scenario, expected_result, test_type, status")
      .eq("requirement_id", requirementId)
      .order("test_case_id", { ascending: true });

    if (tcError) throw tcError;

    if (!testCases || testCases.length === 0) {
      return json(
        { error: "No test cases to evaluate. Generate test cases first." },
        409
      );
    }

    const requirementBlock = `Requirement title: ${requirement.title}\n\nRequirement description:\n${requirement.description}`;

    // Step 1 — independent reference set (requirement only).
    const reference = await callValidated(
      [
        { role: "system", content: REFERENCE_PROMPT },
        { role: "user", content: requirementBlock },
      ],
      4000,
      validateReferenceSet
    );

    const referenceIds = new Set(
      reference.value.map((ref) => ref.id)
    );

    // Step 2 — semantic matching (reference set + generated cases).
    const testCaseIds = new Set(
      testCases.map((testCase) => testCase.test_case_id)
    );
    const generatedBlock = testCases
      .map(
        (testCase) =>
          `${testCase.test_case_id} | ${testCase.test_type} | ${testCase.scenario} | expected: ${testCase.expected_result}`
      )
      .join("\n");
    const referenceBlock = reference.value
      .map((ref) => `${ref.id} [${ref.category}] ${ref.scenario}`)
      .join("\n");

    const matching = await callValidated(
      [
        { role: "system", content: MATCH_PROMPT },
        {
          role: "user",
          content: `${requirementBlock}\n\nReference scenarios:\n${referenceBlock}\n\nGenerated test cases:\n${generatedBlock}`,
        },
      ],
      5000,
      (value) => validateMatches(value, testCaseIds, referenceIds)
    );

    // ---- Deterministic metric computation (not model-supplied) ----
    const referenceScenarios = reference.value;
    const matches = matching.value;
    const referenceById = new Map(
      referenceScenarios.map((ref) => [ref.id, ref])
    );
    const matchByCase = new Map(
      matches.map((match) => [match.test_case_id, match.reference_id])
    );

    const covered = new Set<string>();
    const usage = new Map<string, number>();
    let matchedCount = 0;

    for (const testCase of testCases) {
      const referenceId = matchByCase.get(testCase.test_case_id) ?? null;
      if (referenceId && referenceById.has(referenceId)) {
        matchedCount += 1;
        covered.add(referenceId);
        usage.set(referenceId, (usage.get(referenceId) ?? 0) + 1);
      }
    }

    const totalGenerated = testCases.length;
    const totalReference = referenceScenarios.length;

    const duplicateCount = [...usage.values()].reduce(
      (sum, count) => sum + Math.max(0, count - 1),
      0
    );
    const invalidCount = totalGenerated - matchedCount;

    const precision =
      totalGenerated > 0 ? (matchedCount / totalGenerated) * 100 : 0;
    const recall =
      totalReference > 0 ? (covered.size / totalReference) * 100 : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;

    const referenceCategories = new Set(
      referenceScenarios.map((ref) => ref.category)
    );
    const coveredCategories = new Set(
      referenceScenarios
        .filter((ref) => covered.has(ref.id))
        .map((ref) => ref.category)
    );
    const scenarioCoverage =
      referenceCategories.size > 0
        ? (coveredCategories.size / referenceCategories.size) * 100
        : 0;

    const missingScenarios = referenceScenarios
      .filter((ref) => !covered.has(ref.id))
      .map((ref) => ref.scenario);

    const { data: saved, error: insertError } = await supabase
      .from("evaluations")
      .insert({
        requirement_id: requirementId,
        total_generated: totalGenerated,
        scenario_coverage: round(scenarioCoverage),
        relevance_score: round(precision),
        duplicate_count: duplicateCount,
        invalid_count: invalidCount,
        missing_scenarios: toStringArray(missingScenarios),
        precision: round(precision),
        recall: round(recall),
        f1_score: round(f1),
        reference_set: referenceScenarios,
        model: `${reference.model} | ${matching.model}`,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    return json({ evaluation: saved }, 200);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected error";
    return json({ error: message }, 500);
  }
});
