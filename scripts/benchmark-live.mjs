import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { createGame, applyAction, CATEGORIES } from "../src/engine.js";
const baseURL =
  process.env.YAHTZEE_TEST_URL || "https://yahtzee-scorecard-phi.vercel.app";
const browser = await chromium.launch({
  executablePath: process.env.YAHTZEE_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({
  baseURL,
  extraHTTPHeaders: { Origin: new URL(baseURL).origin },
});
try {
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const navigation = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    return {
      ttfbMs: Math.round(n.responseStart - n.requestStart),
      domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
      resources: performance
        .getEntriesByType("resource")
        .filter((r) => new URL(r.name).origin === location.origin)
        .map((r) => ({
          path: new URL(r.name).pathname,
          bytes: r.encodedBodySize,
          durationMs: Math.round(r.duration),
        })),
    };
  });
  const api = async (path, data) => {
    const response = data
      ? await context.request.post("/api" + path, { data })
      : await context.request.get("/api" + path);
    if (!response.ok())
      throw Error(`Benchmark ${path} returned ${response.status()}`);
    return response.json();
  };
  await api("/auth/sign-up/email", {
    name: "Performance QA",
    email: `yahtzee-perf-${crypto.randomUUID()}@example.invalid`,
    password: crypto.randomUUID() + "Ab1!",
    callbackURL: new URL(baseURL).origin,
  });
  await api("/me");
  const profile = await context.request.put("/api/profile", {
    data: { name: "Performance QA" },
  });
  if (!profile.ok()) throw Error("Benchmark profile failed");
  const room = await api("/rooms", { mode: "virtual" });
  const path = "/api/rooms/" + room.code;
  const warm = await context.request.get(path);
  const etag = warm.headers().etag || `"${room.game.id}:${room.version}"`;
  const samples = [];
  for (let i = 0; i < 12; i++) {
    const start = performance.now();
    const response = await context.request.get(path, {
      headers: i >= 6 ? { "If-None-Match": etag } : {},
    });
    samples.push({
      conditional: i >= 6,
      status: response.status(),
      bytes: (await response.body()).length,
      ms: Math.round(performance.now() - start),
      serverTiming: response.headers()["server-timing"] || null,
    });
  }
  let g = createGame(
    Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: `Player ${i}`,
    })),
    "physical",
  );
  for (const [key] of CATEGORIES)
    for (let i = 0; i < 8; i++)
      g = applyAction(
        g,
        { type: "score", key, value: 0 },
        { allowUndo: false },
      );
  const result = {
    at: new Date().toISOString(),
    baseURL,
    navigation,
    roomReads: samples,
    eightPlayerFinishedStateBytes: Buffer.byteLength(JSON.stringify(g)),
  };
  const output = process.env.YAHTZEE_BENCH_OUTPUT;
  if (output) await writeFile(output, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
  // Close the benchmark lobby using the host's existing version.
  await api(`/rooms/${room.code}/leave`, { version: room.version });
} finally {
  await context.close();
  await browser.close();
}
