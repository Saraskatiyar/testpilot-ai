const VALID_EMAIL = "user@example.com";
const VALID_PASSWORD = "CorrectPass123!";
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const state = {
  failedAttempts: 0,
  lockedUntil: 0,
};

const loginView = document.getElementById("login-view");
const dashboardView = document.getElementById("dashboard-view");
const loginForm = document.getElementById("login-form");
const resetForm = document.getElementById("reset-form");
const message = document.getElementById("message");
const resetMessage = document.getElementById("reset-message");

function showMessage(element, text, type = "error") {
  element.textContent = text;
  element.dataset.type = type;
  element.hidden = false;
}

function hideMessage(element) {
  element.textContent = "";
  element.hidden = true;
}

function showDashboard(email) {
  hideMessage(message);
  loginView.hidden = true;
  dashboardView.hidden = false;
  document.getElementById("user-email").textContent = email;
  history.pushState({}, "", "/dashboard");
}

function showLogin() {
  dashboardView.hidden = true;
  loginView.hidden = false;
  history.pushState({}, "", "/");
}

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const now = Date.now();

  if (state.lockedUntil > now) {
    const minutes = Math.ceil((state.lockedUntil - now) / 60000);
    showMessage(
      message,
      `Account locked. Try again in ${minutes} minute(s).`
    );
    return;
  }

  if (email === VALID_EMAIL && password === VALID_PASSWORD) {
    state.failedAttempts = 0;
    state.lockedUntil = 0;
    showDashboard(email);
    return;
  }

  state.failedAttempts += 1;

  if (state.failedAttempts >= MAX_ATTEMPTS) {
    state.lockedUntil = now + LOCK_DURATION_MS;
    showMessage(
      message,
      "Account locked after 5 failed attempts. Try again in 15 minutes."
    );
    return;
  }

  showMessage(
    message,
    `Invalid credentials. Attempt ${state.failedAttempts} of ${MAX_ATTEMPTS}.`
  );
});

document.getElementById("logout").addEventListener("click", () => {
  showLogin();
});

document.getElementById("show-reset").addEventListener("click", () => {
  resetForm.hidden = false;
  hideMessage(resetMessage);
});

resetForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const email = document.getElementById("reset-email").value.trim();

  if (!email) {
    showMessage(resetMessage, "Email is required.");
    return;
  }

  showMessage(
    resetMessage,
    "If the email exists, a password reset link has been sent.",
    "success"
  );
});
