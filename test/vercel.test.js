import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { postgresDatabase } from "../src/postgres.js";
import { createVercelApp } from "../src/vercel-app.js";
test("Vercel authenticates sessions, strips spoofed identity and preserves PostgreSQL room permissions", async () => {
  const pg = new PGlite();
  await pg.exec(await readFile("migrations/postgres.sql", "utf8"));
  const database = postgresDatabase((sql, params) => pg.query(sql, params));
  const app = createVercelApp({
    database,
    auth: {
      session: async (req) => ({
        user: req.headers.get("cookie")
          ? { id: req.headers.get("cookie") }
          : null,
      }),
      proxy: async () => Response.json({ ok: true }),
    },
  });
  async function api(id, path, method = "GET", body) {
    const r = await app(
      new Request("https://dice.test/api" + path, {
        method,
        headers: {
          ...(id ? { cookie: id } : {}),
          Origin: "https://dice.test",
          "Content-Type": "application/json",
          "oai-authenticated-user-id": "spoof",
          "x-local-user": "spoof",
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
    return { status: r.status, ...(await r.json()) };
  }
  try {
    assert.equal((await api(null, "/me")).authenticated, false);
    for (const id of ["a", "b", "c"])
      assert.equal(
        (await api(id, "/profile", "PUT", { name: "Player " + id })).status,
        200,
      );
    let r = await api("a", "/rooms", "POST", { mode: "physical" });
    const path = "/rooms/" + r.code;
    assert.equal((await api("c", path)).status, 403);
    r = await api("b", path + "/join", "POST", {});
    r = await api("a", path + "/start", "POST", { version: r.version });
    const version = r.version;
    const race = await Promise.all(
      [1, 2].map(() =>
        api("a", path + "/action", "POST", {
          version,
          action: { type: "score", key: "ones", value: 0 },
        }),
      ),
    );
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    r = await api("a", path);
    r = await api("b", path + "/action", "POST", {
      version: r.version,
      action: { type: "score", key: "ones", value: 0 },
    });
    const keys = [
      "twos",
      "threes",
      "fours",
      "fives",
      "sixes",
      "three",
      "four",
      "full",
      "small",
      "large",
      "yahtzee",
      "chance",
    ];
    for (const key of keys)
      for (const id of ["a", "b"]) {
        r = await api(id, path + "/action", "POST", {
          version: r.version,
          action: { type: "score", key, value: 0 },
        });
        assert.equal(r.status, 200, r.error);
      }
    assert.equal(r.game.status, "finished");
    assert.equal((await api("a", "/history")).games.length, 1);
    assert.equal((await api("b", "/history")).games.length, 1);
    assert.equal((await api("c", "/history")).games.length, 0);
    assert.equal((await api("a", "/me")).authProvider, "neon");
    const badOrigin = await app(
      new Request("https://dice.test/api/auth/sign-in/email", {
        method: "POST",
        headers: { Origin: "https://evil.test" },
      }),
    );
    assert.equal(badOrigin.status, 403);
  } finally {
    await pg.close();
  }
});
