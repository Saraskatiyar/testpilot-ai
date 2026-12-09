# Demo target app

A tiny, dependency-free web app used as the target for AI-generated Playwright
tests.

It implements a login page with:

- valid credentials: `user@example.com` / `CorrectPass123!`
- invalid-credential feedback
- account lockout after 5 failed attempts (15 minutes)
- password reset request flow

## Run

```bash
npm start
```

Serves `http://localhost:5174` (override with `PORT`).

The automation runner defaults `DEMO_APP_URL` to this address.
