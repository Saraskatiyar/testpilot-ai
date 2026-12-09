// Black-box API tests for the TestPilot AI Supabase backend.
//
// These exercise the real REST API (PostgREST + GoTrue + Edge Functions) as an
// end user would: real JWTs, real RLS policies, real constraint errors.
// Every row created here is deleted in afterAll.
//
// Run with:  npm run test:api            (report only)
//            npm run run:api             (run + persist to Supabase)

const { test, expect } = require("@playwright/test");
const helpers = require("./helpers");

const {
  requireConfig,
  hasSecondaryAccount,
  login,
  rest,
  functionCall,
  uniqueTitle,
} = helpers;

test.describe("Requirements API — authentication", () => {
  test.beforeAll(() => requireConfig());

  test("rejects table access without a token", async () => {
    const response = await rest(null, "GET", "requirements?select=id&limit=1");
    expect([401, 403]).toContain(response.status);
  });

  test("rejects an invalid bearer token", async () => {
    const response = await rest(
      { token: "not.a.valid.jwt" },
      "GET",
      "requirements?select=id&limit=1"
    );
    expect(response.status).toBe(401);
  });
});

test.describe.serial("Requirements API — owner CRUD", () => {
  let owner;
  let requirementId;
  const createdIds = [];

  test.beforeAll(async () => {
    requireConfig();
    owner = await login(helpers.PRIMARY);
  });

  test.afterAll(async () => {
    if (!owner) return;
    for (const id of createdIds) {
      await rest(owner, "DELETE", `requirements?id=eq.${id}`);
    }
  });

  test("creates a requirement owned by the caller", async () => {
    const title = uniqueTitle("create");
    const response = await rest(owner, "POST", "requirements", {
      body: {
        title,
        description: "Created by the automated API suite.",
      },
      prefer: "return=representation",
    });

    expect(response.status).toBe(201);
    const [row] = response.body;
    expect(row.title).toBe(title);
    expect(row.status).toBe("draft");
    expect(row.created_by).toBe(owner.userId);

    requirementId = row.id;
    createdIds.push(row.id);
  });

  test("rejects a title that is only whitespace", async () => {
    const response = await rest(owner, "POST", "requirements", {
      body: { title: "   ", description: "Valid description" },
    });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain("requirements_title_not_blank");
  });

  test("rejects an empty description", async () => {
    const response = await rest(owner, "POST", "requirements", {
      body: { title: uniqueTitle("no-description"), description: "" },
    });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain(
      "requirements_description_not_blank"
    );
  });

  test("filters the caller's requirements by status", async () => {
    const response = await rest(
      owner,
      "GET",
      "requirements?select=id,status&status=eq.draft&limit=100"
    );

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.some((row) => row.id === requirementId)).toBe(true);
    expect(response.body.every((row) => row.status === "draft")).toBe(true);
  });

  test("updates an owned requirement", async () => {
    const updatedTitle = uniqueTitle("updated");
    const response = await rest(
      owner,
      "PATCH",
      `requirements?id=eq.${requirementId}`,
      {
        body: { title: updatedTitle },
        prefer: "return=representation",
      }
    );

    expect(response.status).toBe(200);
    expect(response.body[0].title).toBe(updatedTitle);
    expect(response.body[0].id).toBe(requirementId);
  });

  test("deletes an owned requirement", async () => {
    const response = await rest(
      owner,
      "DELETE",
      `requirements?id=eq.${requirementId}`,
      { prefer: "return=representation" }
    );

    expect(response.status).toBe(200);
    expect(response.body[0].id).toBe(requirementId);

    const after = await rest(
      owner,
      "GET",
      `requirements?id=eq.${requirementId}&select=id`
    );
    expect(after.status).toBe(200);
    expect(after.body).toEqual([]);
  });
});

test.describe.serial("Requirements API — RLS isolation", () => {
  const secondaryAvailable = hasSecondaryAccount();
  let owner;
  let other;
  let requirementId;

  test.skip(
    !secondaryAvailable,
    "Set TESTPILOT_EMAIL_2 / TESTPILOT_PASSWORD_2 to run cross-user checks."
  );

  test.beforeAll(async () => {
    requireConfig();
    owner = await login(helpers.PRIMARY);
    other = await login(helpers.SECONDARY);

    const response = await rest(owner, "POST", "requirements", {
      body: {
        title: uniqueTitle("isolated"),
        description: "Only the owner should ever see this.",
      },
      prefer: "return=representation",
    });
    requirementId = response.body[0].id;
  });

  test.afterAll(async () => {
    if (owner && requirementId) {
      await rest(owner, "DELETE", `requirements?id=eq.${requirementId}`);
    }
  });

  test("another user cannot read the requirement", async () => {
    const response = await rest(
      other,
      "GET",
      `requirements?id=eq.${requirementId}&select=id,title`
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  test("another user cannot delete the requirement", async () => {
    const attempt = await rest(
      other,
      "DELETE",
      `requirements?id=eq.${requirementId}`,
      { prefer: "return=representation" }
    );

    expect(attempt.status).toBe(200);
    expect(attempt.body).toEqual([]);

    const ownerView = await rest(
      owner,
      "GET",
      `requirements?id=eq.${requirementId}&select=id`
    );
    expect(ownerView.body).toHaveLength(1);
  });

  test("another user cannot steal ownership", async () => {
    const attempt = await rest(
      other,
      "PATCH",
      `requirements?id=eq.${requirementId}`,
      {
        body: { created_by: other.userId },
        prefer: "return=representation",
      }
    );

    // RLS hides the row, so the update matches nothing.
    expect(attempt.status).toBe(200);
    expect(attempt.body).toEqual([]);

    const ownerView = await rest(
      owner,
      "GET",
      `requirements?id=eq.${requirementId}&select=created_by`
    );
    expect(ownerView.body[0].created_by).toBe(owner.userId);
  });
});

test.describe("Edge Functions — JWT protection", () => {
  test.beforeAll(() => requireConfig());

  const functions = [
    "analyze-requirement",
    "generate-test-cases",
    "generate-automation-script",
    "analyze-failure",
    "evaluate-test-cases",
  ];

  for (const name of functions) {
    test(`${name} rejects a request without a JWT`, async () => {
      const response = await functionCall(name, { body: {} });
      expect(response.status).toBe(401);
    });
  }
});
