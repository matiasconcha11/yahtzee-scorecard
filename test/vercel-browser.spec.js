import { test, expect } from "@playwright/test";
test.skip(
  !process.env.YAHTZEE_VERCEL_TEST,
  "Run against the Vercel server with Neon configured",
);
test("Neon accounts can play a complete room game and recover history after sign-in", async ({
  browser,
}) => {
  test.setTimeout(120000);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  const players = await Promise.all(contexts.map((c) => c.newPage()));
  const credentials = [0, 1].map((i) => ({
    name: `Player ${i + 1}`,
    email: `yahtzee-${crypto.randomUUID()}@example.invalid`,
    password: crypto.randomUUID() + "Ab1!",
  }));
  try {
    for (let i = 0; i < 2; i++) {
      const p = players[i],
        c = credentials[i];
      await p.goto("/");
      await p
        .getByRole("button", { name: "Create a room", exact: true })
        .click();
      await expect(p.locator("#account-form")).toBeVisible();
      await p.locator('[name="name"]').fill(c.name);
      await p.locator('[name="email"]').fill(c.email);
      await p.locator('[name="password"]').fill(c.password);
      await p
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      await expect(p.locator("#setup-form")).toBeVisible({ timeout: 20000 });
    }
    const [a, b] = players;
    await a.locator('[name="mode"]').selectOption("physical");
    await a.getByRole("button", { name: "Create room", exact: true }).click();
    await expect(a.locator(".lobby-code")).toBeVisible();
    const code = await a.locator(".lobby-code").innerText();
    await b.getByRole("button", { name: "Close dialog" }).click();
    await b.locator("#room-code").fill(code);
    await b.getByRole("button", { name: "Join room", exact: true }).click();
    await expect(b.locator(".lobby-code")).toHaveText(code);
    await a.bringToFront();
    await expect(a.getByRole("button", { name: "Start the game" })).toBeEnabled(
      { timeout: 10000 },
    );
    await a.getByRole("button", { name: "Start the game" }).click();
    await expect(
      a.getByRole("heading", { name: "Player 1’s turn" }),
    ).toBeVisible({ timeout: 15000 });
    const origin = new URL(a.url()).origin;
    let room = await (
      await a.request.get(origin + "/api/rooms/" + code)
    ).json();
    for (const key of [
      "ones",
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
    ])
      for (const p of players) {
        const r = await p.request.post(
          origin + "/api/rooms/" + code + "/action",
          {
            headers: { Origin: origin },
            data: {
              version: room.version,
              action: { type: "score", key, value: 0 },
            },
          },
        );
        room = await r.json();
        expect(r.status(), JSON.stringify(room)).toBe(200);
      }
    expect(room.game.status).toBe("finished");
    await a.reload();
    await expect(a.locator(".winner")).toBeVisible({ timeout: 15000 });
    await a.getByRole("button", { name: "History", exact: true }).click();
    await expect(a.locator(".match")).toHaveCount(1);
    await a.locator(".profile-btn").click();
    await a.getByRole("button", { name: "Sign out", exact: true }).click();
    await a.locator(".profile-btn").click();
    await a.getByRole("button", { name: "Sign in", exact: true }).click();
    await a.locator('[name="email"]').fill(credentials[0].email);
    await a.locator('[name="password"]').fill(credentials[0].password);
    await a.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(a.locator("#account-form")).toHaveCount(0, { timeout: 15000 });
    await a.getByRole("button", { name: "History", exact: true }).click();
    await expect(a.locator(".match")).toHaveCount(1);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
