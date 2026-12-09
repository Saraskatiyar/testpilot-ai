// Validation for AI-generated test cases.
// Structured AI output is never trusted blindly: every case is checked
// before it is persisted or shown as a real test.

export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const TEST_TYPES = [
  "positive",
  "negative",
  "boundary",
  "edge",
  "functional",
  "validation",
] as const;

export type Priority = (typeof PRIORITIES)[number];
export type TestType = (typeof TEST_TYPES)[number];

export interface ValidatedTestCase {
  scenario: string;
  preconditions: string;
  steps: string[];
  test_data: unknown;
  expected_result: string;
  priority: Priority;
  test_type: TestType;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("test case must be an object");
  }
  return value as Record<string, unknown>;
}

export function validateTestCase(
  raw: unknown,
  index: number
): ValidatedTestCase {
  const tc = asRecord(raw);
  const errors: string[] = [];

  const scenario = typeof tc.scenario === "string" ? tc.scenario.trim() : "";
  const preconditions =
    typeof tc.preconditions === "string" ? tc.preconditions.trim() : "";
  const expectedResult =
    typeof tc.expected_result === "string" ? tc.expected_result.trim() : "";

  const steps = Array.isArray(tc.steps)
    ? tc.steps.map((step) => String(step).trim()).filter(Boolean)
    : [];

  const priority = String(tc.priority ?? "").toLowerCase();
  const testType = String(tc.test_type ?? "").toLowerCase();

  if (!scenario) errors.push("scenario is required");
  if (!expectedResult) errors.push("expected_result is required");
  if (steps.length === 0) errors.push("steps must contain at least one step");

  if (!PRIORITIES.includes(priority as Priority)) {
    errors.push(`priority must be one of: ${PRIORITIES.join(", ")}`);
  }

  if (!TEST_TYPES.includes(testType as TestType)) {
    errors.push(`test_type must be one of: ${TEST_TYPES.join(", ")}`);
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid test case #${index + 1}: ${errors.join("; ")}`
    );
  }

  return {
    scenario,
    preconditions,
    steps,
    test_data: tc.test_data ?? null,
    expected_result: expectedResult,
    priority: priority as Priority,
    test_type: testType as TestType,
  };
}

export function extractTestCases(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;

  if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    if (Array.isArray(record.test_cases)) return record.test_cases;
    if (Array.isArray(record.testCases)) return record.testCases;
  }

  throw new Error("AI response did not contain a test case array");
}
