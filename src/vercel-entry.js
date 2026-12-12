import { neon } from "@neondatabase/serverless";
import { postgresDatabase } from "./postgres.js";
import { neonAuth } from "./vercel-auth.js";
import { createVercelApp } from "./vercel-app.js";
const ready = !!(
  process.env.DATABASE_URL &&
  process.env.NEON_AUTH_BASE_URL &&
  process.env.NEON_AUTH_COOKIE_SECRET
);
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const app = createVercelApp({
  ready,
  database: sql
    ? postgresDatabase((query, params) =>
        sql.query(query, params, { fullResults: true }),
      )
    : null,
  auth: ready ? neonAuth(process.env) : null,
});
export default async function handler(req, res) {
  try {
    const local =
      process.env.VERCEL_ENV === "development" &&
      /^127\.0\.0\.1:|^localhost:/.test(req.headers.host || "");
    const url = new URL(
      req.url,
      `${local ? "http" : "https"}://${req.headers.host}`,
    );
    const route = url.searchParams.get("__route");
    if (route) {
      url.pathname = route;
      url.searchParams.delete("__route");
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100000) {
        res.statusCode = 413;
        res.end("Request too large");
        return;
      }
      chunks.push(chunk);
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers))
      if (value)
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    const request = new Request(url, {
      method: req.method,
      headers,
      ...(!["GET", "HEAD"].includes(req.method)
        ? { body: Buffer.concat(chunks) }
        : {}),
    });
    const response = await app(request);
    res.statusCode = response.status;
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") res.setHeader(name, value);
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    res.end(
      req.method === "HEAD"
        ? undefined
        : Buffer.from(await response.arrayBuffer()),
    );
  } catch (error) {
    console.error("Vercel handler failed:", error.name);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "The table could not be loaded. Please try again.",
      }),
    );
  }
}
