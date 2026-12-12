const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function accountPanel(mode = "sign-in", name = "") {
  const signup = mode === "sign-up",
    forgot = mode === "forgot",
    reset = mode === "reset";
  return `<h2>${signup ? "Save your seat!" : forgot ? "Forgot your password?" : reset ? "A fresh password" : "Welcome back!"}</h2><p>${signup ? "Keep your games, your rivals, and your lucky streak across devices." : forgot ? "We’ll send a reset link if an account uses this address." : reset ? "Choose a new password for your player account." : "Your table is waiting for you."}</p><form id="account-form"><input name="mode" type="hidden" value="${mode}">${signup ? `<label>Player name<input name="name" maxlength="32" required autocomplete="nickname" value="${esc(name === "You" ? "" : name)}"></label>` : ""}${!reset ? '<label>Email<input name="email" type="email" required maxlength="254" autocomplete="email"></label>' : ""}${!forgot ? `<label>Password<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${signup || reset ? "new-password" : "current-password"}"></label>` : ""}<div class="error" role="alert"></div><button class="btn primary full" type="submit">${signup ? "Create account" : forgot ? "Send reset link" : reset ? "Save password" : "Sign in"}</button></form><div class="dialog-actions">${!signup && !forgot && !reset ? '<button class="text-btn" data-action="account" data-mode="forgot">Forgot password?</button>' : ""}<button class="text-btn" data-action="account" data-mode="${signup || forgot || reset ? "sign-in" : "sign-up"}">${signup || forgot || reset ? "Already have an account? Sign in" : "New player? Create an account"}</button></div>`;
}
