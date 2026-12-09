// Shared helpers for the Supabase REST API test suite.
//
// Everything is read from the environment (root .env locally, Actions secrets
// in CI). No keys or passwords are hardcoded, and nothing here runs at import
// time, so `playwright test --list` works without credentials.

const { loadEnv, rootEnvPath } = require("../../runner/env");

const env = { ...loadEnv(rootEnvPath), ...process.env };

const SUPABASE_URL = (env.SUPABASE_URL || "").replace(/\/+$/, "");
const PUBLIC_KEY = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";

const PRIMARY = {
  email: env.TESTPILOT_EMAIL,
  password: env.TESTPILOT_PASSWORD,
};

const SECONDARY = {
  email: env.TESTPILOT_EMAIL_2,
  password: env.TESTPILOT_PASSWORD_2,
};

function requireConfig() {
  const missing = [];
  if (!SUPABASE_URL) missing.push("SUPABASE_URL");
  if (!PUBLIC_KEY) missing.push("SUPABASE_PUBLISHABLE_KEY");
  if (!PRIMARY.email) missing.push("TESTPILOT_EMAIL");
  if (!PRIMARY.password) missing.push("TESTPILOT_PASSWORD");
  if (missing.length) {
    throw new Error(
      `Missing API test configuration: ${missing.join(", ")}. ` +
        "Set them in the root .env or the CI environment."
    );
  }
}

function hasSecondaryAccount() {
  return Boolean(SECONDARY.email && SECONDARY.password);
}

async function login(account) {
  if (!account?.email || !account?.password) {
    throw new Error("login() needs an email and password.");
  }

  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: account.email,
        password: account.password,
      }),
    }
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Login failed for ${account.email} (${response.status}): ${text}`
    );
  }

  const data = JSON.parse(text);
  return {
    email: account.email,
    token: data.access_token,
    userId: data.user?.id,
  };
}

// Low-level PostgREST call. Returns the parsed body and status so tests can
// assert on error codes as well as payloads.
async function rest(session, method, pathAndQuery, options = {}) {
  const headers = {
    apikey: PUBLIC_KEY,
    "Content-Type": "application/json",
  };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (options.prefer) headers.Prefer = options.prefer;
  if (options.headers) Object.assign(headers, options.headers);

  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  return { status: response.status, body, text };
}

async function functionCall(path, options = {}) {
  const headers = { apikey: PUBLIC_KEY };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${SUPABASE_URL}/functions/v1/${path}`, {
    method: options.method || "POST",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text();
  return { status: response.status, text };
}

function uniqueTitle(label) {
  return `[api-test] ${label} ${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

module.exports = {
  env,
  SUPABASE_URL,
  PUBLIC_KEY,
  PRIMARY,
  SECONDARY,
  requireConfig,
  hasSecondaryAccount,
  login,
  rest,
  functionCall,
  uniqueTitle,
};
