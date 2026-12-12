import worker from "./worker.js";
import { measureDatabase } from "./server-timing.js";
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export function createVercelApp({ database, auth, ready = true }) {
  return async function handle(incoming) {
    const url = new URL(incoming.url),
      headers = new Headers(incoming.headers);
    for (const name of [...headers.keys()])
      if (
        name.startsWith("oai-") ||
        name === "x-local-user" ||
        name.startsWith("x-neon-auth-")
      )
        headers.delete(name);
    const request = new Request(incoming, { headers });
    if (!url.pathname.startsWith("/api/")) return worker.fetch(request, {});
    if (url.pathname === "/api/me" && !ready)
      return json({
        authenticated: false,
        profile: null,
        authProvider: "neon",
        backendReady: false,
      });
    if (!ready)
      return json(
        {
          error: "Online play is getting ready. You can play locally for now.",
        },
        503,
      );
    if (
      !["GET", "HEAD"].includes(request.method) &&
      request.headers.get("origin") !== url.origin
    )
      return json({ error: "Refresh the page before trying again." }, 403);
    try {
      if (url.pathname.startsWith("/api/auth/")) {
        const path = url.pathname.slice("/api/auth/".length);
        if (
          ![
            "get-session",
            "sign-in/email",
            "sign-up/email",
            "sign-out",
            "request-password-reset",
            "reset-password",
            "send-verification-email",
            "verify-email",
          ].includes(path)
        )
          return json({ error: "Not found" }, 404);
        return auth.proxy(request, path);
      }
      const started = performance.now();
      const { user, cookies = [] } = await auth.session(request);
      const authMs = performance.now() - started;
      const metrics = { queries: 0, databaseMs: 0 };
      if (user?.id) headers.set("oai-authenticated-user-id", user.id);
      const response = await worker.fetch(new Request(request, { headers }), {
        DB: measureDatabase(database, metrics),
      });
      response.headers.set(
        "Server-Timing",
        `auth;dur=${authMs.toFixed(1)}, db;dur=${metrics.databaseMs.toFixed(1)}, db_queries;desc="${metrics.queries}", app;dur=${(performance.now() - started).toFixed(1)}`,
      );
      for (const cookie of cookies)
        response.headers.append("Set-Cookie", cookie);
      if (url.pathname === "/api/me") {
        const body = await response.json();
        return new Response(
          JSON.stringify({
            ...body,
            authProvider: "neon",
            backendReady: true,
            displayName: user?.name || null,
          }),
          { status: response.status, headers: response.headers },
        );
      }
      return response;
    } catch (error) {
      console.error("Vercel request failed:", error.name);
      return json(
        { error: "The online table could not be reached. Please try again." },
        503,
      );
    }
  };
}
