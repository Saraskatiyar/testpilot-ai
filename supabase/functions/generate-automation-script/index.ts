// Edge Function: generate-automation-script
// Converts an APPROVED test case into a Playwright (JavaScript) script.
//
// The generated script is validated (syntax + a safety allowlist) and stored,
// but it is NEVER executed here. Execution requires:
//   1. validation_status = 'valid'
//   2. approved_for_execution = true (set by a human)
//   3. the separate local Playwright runner.

import { createClient } from "npm:@supabase/supabase-js@2";
import { parse } from "npm:acorn@8";
import { callOpenRouter } from "../_shared/openrouter.ts";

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

const SYSTEM_PROMPT = `You are a senior test automation engineer.
Convert the APPROVED test case below into a single Playwright test written in JavaScript (CommonJS).

Hard rules:
- Output ONLY the JavaScript code. No markdown fences, no explanation.
- Start with: const { test, expect } = require("@playwright/test");
- Exactly one test() block with a clear title.
- Navigate with page.goto("/") — the runner provides baseURL. Never hardcode a URL.
- Use resilient locators: page.getByRole, page.getByLabel, page.getByPlaceholder, page.getByText.
- Prefer exact, unambiguous locators. Use { exact: true } on labels/roles where the text is known.
- Scope locators to a form or region when the page has repeated field types (e.g. login vs. reset forms).
- Avoid broad regex locators like /email/i that can match multiple fields; use the exact visible label instead.
- Include expect() assertions that verify the expected result.
- Do not use process, fs, child_process, eval, Function, fetch, XMLHttpRequest, WebSocket, or dynamic import.
- Do not import anything other than @playwright/test.
- Keep the script deterministic and self-contained.`;

function stripCodeFences(value: string): string {
  return value
    .trim()
    .replace(/^```(?:javascript|js|typescript|ts)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function validateScript(script: string): string[] {
  const errors: string[] = [];

  try {
    parse(script, { ecmaVersion: 2022, sourceType: "script" });
  } catch (error) {
    errors.push(
      `JavaScript syntax error: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  if (!/require\(\s*["']@playwright\/test["']\s*\)/.test(script)) {
    errors.push('Script must require("@playwright/test").');
  }

  if (!/\btest\s*\(/.test(script)) {
    errors.push("Script must define at least one test().");
  }

  if (!/\bexpect\s*\(/.test(script)) {
    errors.push("Script must include at least one expect() assertion.");
  }

  const forbidden: Array<[RegExp, string]> = [
    [/child_process/, "child_process is not allowed"],
    [
      /require\(\s*["'](fs|path|http|https|net|dns|os|vm|worker_threads|module)["']\s*\)/,
      "Node built-in modules are not allowed",
    ],
    [/\beval\s*\(/, "eval is not allowed"],
    [/new\s+Function\s*\(/, "the Function constructor is not allowed"],
    [/\bprocess\b/, "process is not allowed"],
    [/\bDeno\b/, "Deno APIs are not allowed"],
    [/\bfetch\s*\(/, "fetch is not allowed"],
    [/XMLHttpRequest/, "XMLHttpRequest is not allowed"],
    [/WebSocket/, "WebSocket is not allowed"],
    [/\bimport\s*\(/, "dynamic import is not allowed"],
  ];

  for (const [pattern, message] of forbidden) {
    if (pattern.test(script)) errors.push(message);
  }

  return errors;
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
    const testCaseId = body?.testCaseId;

    if (!testCaseId || typeof testCaseId !== "string") {
      return json({ error: "testCaseId is required" }, 400);
    }

    const { data: testCase, error: fetchError } = await supabase
      .from("test_cases")
      .select(
        "id, test_case_id, scenario, preconditions, steps, test_data, expected_result, priority, test_type, status"
      )
      .eq("id", testCaseId)
      .single();

    if (fetchError || !testCase) {
      return json({ error: "Test case not found" }, 404);
    }

    if (testCase.status !== "approved") {
      return json(
        { error: "Only approved test cases can be automated." },
        409
      );
    }

    const { content, model } = await callOpenRouter(
      [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            `Test case: ${testCase.test_case_id}`,
            `Scenario: ${testCase.scenario}`,
            `Preconditions: ${testCase.preconditions ?? "None"}`,
            `Steps:\n${(testCase.steps ?? []).map((step: string, i: number) => `${i + 1}. ${step}`).join("\n")}`,
            `Test data: ${JSON.stringify(testCase.test_data)}`,
            `Expected result: ${testCase.expected_result}`,
            `Priority: ${testCase.priority}`,
            `Type: ${testCase.test_type}`,
          ].join("\n\n"),
        },
      ],
      { maxTokens: 4000, temperature: 0.2, jsonMode: false }
    );

    const script = stripCodeFences(content);
    const errors = validateScript(script);

    const { data: saved, error: insertError } = await supabase
      .from("automation_scripts")
      .insert({
        test_case_id: testCaseId,
        language: "javascript",
        framework: "playwright",
        script_content: script,
        validation_status: errors.length > 0 ? "invalid" : "valid",
        validation_errors: errors,
        approved_for_execution: false,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    return json({ script: saved, model }, 200);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected error";
    return json({ error: message }, 500);
  }
});
