import { test, expect } from "@playwright/test";
test("original scoreboard layout follows the screen and keeps scores and theme", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set the table", exact: true })
    .click();
  await page.locator("#player-count").selectOption("8");
  await page
    .getByRole("button", { name: "Start playing", exact: true })
    .click();
  await expect(page.locator(".board-wide tbody tr")).toHaveCount(8);
  await expect(
    page.locator(".board-wide .board-categories .category-die"),
  ).toHaveCount(6);
  await page.locator('[data-action="score"][data-key="ones"]').first().click();
  await page.getByRole("button", { name: "1 1 pts", exact: true }).click();
  await expect(
    page.locator(".board-wide tbody tr.active .player-name"),
  ).toHaveText("Player 2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".board-tall")).toBeVisible();
  await expect(
    page.locator(".board-tall .score-cell.filled").first(),
  ).toHaveText("1");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(
    page.locator(".board-tall .score-cell.filled").first(),
  ).toHaveText("1");
});
test("phone: real-dice match, undo, finish, stats, persistence and export", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "How are we playing?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Set the table" }).click();
  await page.locator("#player-count").selectOption("1");
  await page.locator('[name="player-0"]').fill("Matías");
  await page
    .getByRole("button", { name: "Start playing", exact: true })
    .click();
  await page.locator('[data-action="score"][data-key="sixes"]').click();
  await page.getByRole("button", { name: "3 18 pts" }).click();
  await expect(page.locator(".score-table .total")).toContainText("18");
  await page.getByRole("button", { name: "Undo score" }).click();
  await expect(page.locator(".score-table .total")).toContainText("0");
  const categories = [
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
  ];
  for (const [i, key] of categories.entries()) {
    await page.locator(`[data-action="score"][data-key="${key}"]`).click();
    if (i < 6)
      await page.getByRole("button", { name: `3 ${3 * (i + 1)} pts` }).click();
    else if (["three", "four", "chance"].includes(key)) {
      await page.locator('[name="value"]').fill("20");
      await page.getByRole("button", { name: "Save score" }).click();
    } else
      await page
        .getByRole("button", {
          name:
            key === "full"
              ? "+25"
              : key === "small"
                ? "+30"
                : key === "large"
                  ? "+40"
                  : "+50",
          exact: true,
        })
        .click();
  }
  await expect(page.locator(".winner")).toContainText("303 points");
  await page
    .getByRole("button", { name: "Export result", exact: true })
    .click();
  const imageDownload = page.waitForEvent("download");
  await page
    .locator('[data-action="export-choice"][data-format="png"]')
    .click();
  const image = await imageDownload;
  expect(image.suggestedFilename()).toMatch(/\.png$/);
  await image.saveAs("/tmp/yahtzee-result-test.png");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.reload();
  await expect(page.locator(".winner")).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.locator(".match")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole("button", { name: "Your stats", exact: true }).click();
  await expect(page.locator(".stat").nth(1)).toContainText("303");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("stats show category insights, milestones, rivals and dice-mode filters", async ({
  page,
}) => {
  await page.goto("/?fixture=typical#stats");
  await expect(page.locator(".category-row")).toHaveCount(13);
  await expect(page.locator(".milestone.earned")).toHaveCount(2);
  await page.locator(".rival-button").first().click();
  await expect(
    page.getByRole("heading", { name: "Player 1 & Player 2", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.locator("#stats-mode").selectOption("virtual");
  await expect(
    page.locator(".stats-grid").first().locator(".stat").first(),
  ).toContainText("4");
});
test("virtual dice: roll, keep, reroll, score and resume", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Let’s roll", exact: true }).click();
  await page.locator("#player-count").selectOption("2");
  await page
    .getByRole("button", { name: "Start playing", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Roll the dice", exact: true })
    .click();
  await expect(page.locator(".is-tumbling")).toHaveCount(5);
  await expect(page.locator(".cube-face")).toHaveCount(30);
  await expect(page.locator('[data-action="roll"]')).toBeDisabled();
  await expect(page.locator('[data-action="hold"]').first()).toBeDisabled();
  await page.locator('[data-action="hold"]').first().click();
  await expect(page.locator('[data-action="hold"]').first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const before = await page
    .locator('[data-action="hold"]')
    .first()
    .getAttribute("aria-label");
  await page.getByRole("button", { name: "Roll again · 2 left" }).click();
  await expect(page.locator(".is-tumbling")).toHaveCount(4);
  await expect(page.locator('[data-action="hold"]').first()).not.toHaveClass(
    /is-tumbling/,
  );
  expect(
    await page
      .locator('[data-action="hold"]')
      .first()
      .getAttribute("aria-label"),
  ).toBe(before);
  await expect(page.locator(".is-tumbling")).toHaveCount(0);
  const dice = await page.evaluate(
    () => JSON.parse(localStorage.getItem("yahtzee-club-v1")).game.dice,
  );
  for (const [i, face] of dice.entries())
    await expect(page.locator('[data-action="hold"]').nth(i)).toHaveAttribute(
      "aria-label",
      new RegExp(`Die ${i + 1}: ${face}`),
    );
  await page
    .locator('[data-action="score"][data-key="chance"]')
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Player 2’s turn" }),
  ).toBeVisible();
  const ids = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("yahtzee-club-v1")).game.players.map(
      (p) => p.id,
    ),
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Let’s roll", exact: true }).click();
  await page.locator('[name="player-0"]').fill("Player 2");
  await page.locator('[name="player-1"]').fill("You");
  await page
    .getByRole("button", { name: "Start playing", exact: true })
    .click();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("yahtzee-club-v1")).game.players.map(
        (p) => p.id,
      ),
    ),
  ).toEqual([ids[1], ids[0]]);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Player 2’s turn" }),
  ).toBeVisible();
});
test("two signed-in browsers join a room and see the same game", async ({
  browser,
}) => {
  const a = await browser.newContext({
      extraHTTPHeaders: { "x-local-user": "browser-a-" + crypto.randomUUID() },
    }),
    b = await browser.newContext({
      extraHTTPHeaders: { "x-local-user": "browser-b-" + crypto.randomUUID() },
    });
  try {
    const p = await a.newPage(),
      q = await b.newPage();
    for (const [page, name] of [
      [p, "Matías"],
      [q, "Player 2"],
    ]) {
      await page.goto("/");
      await expect(page.locator("#profile-form")).toBeVisible();
      await page.locator('[name="name"]').fill(name);
      await page
        .getByRole("button", { name: "Save profile", exact: true })
        .click();
    }
    await p.getByRole("button", { name: "Create a room", exact: true }).click();
    await p.getByRole("button", { name: "Create room", exact: true }).click();
    await expect(p.locator(".lobby-code")).toBeVisible();
    const code = await p.locator(".lobby-code").innerText();
    await q.locator("#room-code").fill(code);
    await q.getByRole("button", { name: "Join room", exact: true }).click();
    await expect(q.locator(".lobby-code")).toHaveText(code);
    await p.bringToFront();
    await expect(p.getByRole("button", { name: "Start the game" })).toBeEnabled(
      { timeout: 10000 },
    );
    await p.getByRole("button", { name: "Remove Player 2 from room" }).click();
    await p.getByRole("button", { name: "Remove player", exact: true }).click();
    await q.bringToFront();
    await expect(
      q.getByRole("heading", { name: "How are we playing?" }),
    ).toBeVisible({ timeout: 10000 });
    await q.locator("#room-code").fill(code);
    await q.getByRole("button", { name: "Join room", exact: true }).click();
    await expect(q.locator(".lobby-code")).toHaveText(code);
    await p.bringToFront();
    await expect(p.getByRole("button", { name: "Start the game" })).toBeEnabled(
      { timeout: 10000 },
    );
    await p.getByRole("button", { name: "Start the game" }).click();
    await q.bringToFront();
    await expect(q.getByRole("heading", { name: "Matías’s turn" })).toBeVisible(
      { timeout: 10000 },
    );
    await expect(
      q.getByRole("button", { name: "Roll the dice", exact: true }),
    ).toBeDisabled();
    await p.bringToFront();
    await p.getByRole("button", { name: "Roll the dice", exact: true }).click();
    await p.locator('[data-action="score"][data-key="chance"]').first().click();
    await q.bringToFront();
    await expect(
      q.getByRole("heading", { name: "Player 2’s turn" }),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      q.getByRole("button", { name: "Roll the dice", exact: true }),
    ).toBeEnabled();
    await q.reload();
    await expect(
      q.getByRole("heading", { name: "Player 2’s turn" }),
    ).toBeVisible();
  } finally {
    await a.close();
    await b.close();
  }
});
test("fixtures stay inside phone width; peak table scrolls within its container", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const fixture of ["empty", "typical", "peak", "edge-cases"])
    for (const route of ["home", "stats", "history", "play"]) {
      await page.goto(`/?fixture=${fixture}#${route}`);
      await expect(page.locator(".fixture-banner")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${fixture}/${route}`,
      ).toBe(true);
      if (fixture === "peak" && route === "play") {
        const active = await page
          .locator(".score-table thead .active")
          .boundingBox();
        expect(active.x + active.width).toBeLessThanOrEqual(390);
      }
    }
});

test("reduced motion reveals dice without tumbling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Let’s roll", exact: true }).click();
  await page
    .getByRole("button", { name: "Start playing", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Roll the dice", exact: true })
    .click();
  await expect(page.locator(".rolling-cube")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Roll again · 2 left" }),
  ).toBeEnabled();
});

test("room observers see rolls and failed rolls restore controls", async ({
  page,
}) => {
  const { createGame, applyAction } = await import("../src/engine.js");
  const players = [
    { id: "host", name: "Host", color: "#d63c2f" },
    { id: "guest", name: "Guest", color: "#2f6fdb" },
  ];
  let room = {
    code: "ABCDEFGH",
    host: "host",
    version: 1,
    game: createGame(players, "virtual"),
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/action"))
      return route.fulfill({
        status: 503,
        json: { error: "Connection interrupted. Try again." },
      });
    const json =
      path === "/api/me"
        ? { authenticated: true, profile: players[1] }
        : path === "/api/history"
          ? { games: [] }
          : room;
    await route.fulfill({ json });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?room=ABCDEFGH");
  await expect(
    page.getByRole("heading", { name: "Host’s turn" }),
  ).toBeVisible();
  room = {
    ...room,
    version: 2,
    game: applyAction(room.game, { type: "roll" }, { random: () => 4 }),
  };
  await expect(page.locator(".is-tumbling")).toHaveCount(5, { timeout: 8000 });
  await page.screenshot({ path: "/tmp/yahtzee-dice-rolling-phone.png" });
  await expect(page.locator(".is-tumbling")).toHaveCount(0);
  await expect(page.locator('[data-action="hold"]').first()).toHaveAttribute(
    "aria-label",
    "Die 1: 4",
  );
  await expect(page.locator('[data-action="roll"]')).toBeDisabled();
  room = {
    ...room,
    version: 3,
    game: applyAction(room.game, { type: "score", key: "chance" }),
  };
  await expect(page.getByRole("heading", { name: "Guest’s turn" })).toBeVisible(
    { timeout: 8000 },
  );
  await page
    .getByRole("button", { name: "Roll the dice", exact: true })
    .click();
  await expect(
    page.getByText("Connection interrupted. Try again.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".is-tumbling")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Roll the dice", exact: true }),
  ).toBeEnabled();
  await expect(page.locator('[data-action="hold"]').first()).toHaveAttribute(
    "aria-label",
    "Die 1: not rolled",
  );
});

test("two players sync quick keeps, releases and rerolls despite latency and conflicts", async ({
  browser,
}) => {
  const { createGame, applyAction } = await import("../src/engine.js");
  const profiles = [
    { id: "a", name: "Ada", color: "#d63c2f" },
    { id: "b", name: "Ben", color: "#2f6fdb" },
  ];
  let room = {
    code: "ABCDEFGH",
    host: "a",
    version: 1,
    game: createGame(profiles, "virtual"),
  };
  let keepRequests = 0;
  let conflict = true,
    failHold = false;
  const contexts = await Promise.all(
    profiles.map(() =>
      browser.newContext({ viewport: { width: 390, height: 844 } }),
    ),
  );
  try {
    const pages = await Promise.all(contexts.map((c) => c.newPage()));
    for (const [i, p] of pages.entries()) {
      await p.route("**/api/**", async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        if (path === "/api/me")
          return route.fulfill({
            json: { authenticated: true, profile: profiles[i] },
          });
        if (path === "/api/history")
          return route.fulfill({ json: { games: [] } });
        if (path.endsWith("/action")) {
          const body = request.postDataJSON();
          await new Promise((resolve) => setTimeout(resolve, 180));
          if (body.action.type === "keep") keepRequests++;
          if (body.action.type === "keep" && failHold)
            return route.fulfill({
              status: 503,
              json: { error: "Selection could not be saved." },
            });
          if (body.action.type === "keep" && conflict) {
            conflict = false;
            room = { ...room, version: room.version + 1 };
            return route.fulfill({
              status: 409,
              json: { error: "The table changed." },
            });
          }
          if (body.version !== room.version)
            return route.fulfill({
              status: 409,
              json: { error: "The table changed." },
            });
          expect(room.game.players[room.game.turn].id).toBe(profiles[i].id);
          room = {
            ...room,
            version: room.version + 1,
            game: applyAction(room.game, body.action, { random: () => 4 }),
          };
        }
        await route.fulfill({ json: structuredClone(room) });
      });
      await p.goto("/?room=ABCDEFGH");
      await expect(
        p.getByRole("heading", { name: "Ada’s turn" }),
      ).toBeVisible();
    }
    const [a, b] = pages;
    await a.getByRole("button", { name: "Roll the dice", exact: true }).click();
    await expect(b.locator(".is-tumbling")).toHaveCount(5);
    await expect(a.locator(".is-tumbling")).toHaveCount(0);
    await a.evaluate(() => {
      for (const index of [0, 1, 2, 0])
        document
          .querySelector(`[data-action="hold"][data-index="${index}"]`)
          .click();
    });
    await expect(
      a.locator('[data-action="hold"][aria-pressed="true"]'),
    ).toHaveCount(2);
    await a.getByRole("button", { name: "Roll again · 2 left" }).click();
    await expect(a.locator(".is-tumbling")).toHaveCount(3);
    expect(room.game.held).toEqual([false, true, true, false, false]);
    expect(keepRequests).toBe(3); // Two batches plus the simulated conflict retry.
    await expect(
      b.locator('[data-action="hold"][aria-pressed="true"]'),
    ).toHaveCount(2);
    await expect(b.locator(".is-tumbling")).toHaveCount(0);
    for (const p of pages) {
      await expect(p.locator('[data-action="hold"]').nth(1)).toHaveAttribute(
        "aria-label",
        "Die 2: 4, kept",
      );
      await expect(p.getByText("Round 1 of 13", { exact: true })).toBeVisible();
      await expect(
        p.getByText("Everyone’s at the same table.", { exact: true }),
      ).toHaveCount(0);
      await expect(p.locator(".turn-note")).toHaveCount(0);
      await expect(p.getByText(/players at the table/)).toHaveCount(0);
    }
    await expect(a.locator(".is-tumbling")).toHaveCount(0);
    await a.locator('[data-action="hold"]').nth(1).click();
    await expect(b.locator('[data-action="hold"]').nth(1)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(b.locator('[data-action="hold"]').nth(2)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(b.locator('[data-action="hold"]').nth(2)).toHaveCSS(
      "opacity",
      "1",
    );
    await b.screenshot({ path: "/tmp/yahtzee-rival-keeps-phone.png" });
    failHold = true;
    await a.locator('[data-action="hold"]').nth(3).click();
    await expect(a.locator('[data-action="hold"]').nth(3)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      a.getByText("Selection could not be saved.", { exact: true }),
    ).toBeVisible();
    await expect(a.locator('[data-action="hold"]').nth(3)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await a.reload();
    await expect(
      a.locator('[data-action="hold"][aria-pressed="true"]'),
    ).toHaveCount(1);
    failHold = false;
    await a.evaluate(() => {
      document.querySelector('[data-action="hold"][data-index="4"]').click();
      document.querySelector('[data-action="nav"][data-page="home"]').click();
      document
        .querySelector('[data-action="setup"][data-mode="virtual"]')
        .click();
      document.querySelector("#setup-form").requestSubmit();
    });
    await expect(a.locator("#dice-tray")).toHaveAttribute("aria-busy", "false");
    await expect(
      a.getByRole("button", { name: "Roll the dice", exact: true }),
    ).toBeEnabled();
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});

test("Vercel serves fingerprinted assets from the CDN and keeps the classic page working", async ({
  page,
  request,
}) => {
  test.skip(!process.env.YAHTZEE_CDN_TEST, "Run against a Vercel deployment");
  const document = await page.goto("/");
  expect(document.headers()["content-security-policy"]).toContain(
    "script-src 'self'",
  );
  const appPath = await page
    .locator('script[type="module"]')
    .getAttribute("src");
  expect(appPath).toMatch(/^\/assets\/app\.[a-f0-9]{16}\.js$/);
  const styles = page.locator('link[rel="stylesheet"][href^="/assets/"]');
  await expect(styles).toHaveCount(1);
  for (const path of [appPath, await styles.getAttribute("href")]) {
    const asset = await request.get(path);
    expect(asset.status()).toBe(200);
    expect(asset.headers()["cache-control"]).toContain("immutable");
    expect(asset.headers()["cache-control"]).toContain("31536000");
  }
  const classic = await page.goto("/classic");
  expect(classic.status()).toBe(200);
  expect(classic.headers()["content-type"]).toContain("text/html");
  await expect(page.locator("body")).toContainText("Yahtzee");
  const roomPage = await request.get("/room/ABCDEFGH");
  expect(roomPage.status()).toBe(200);
  expect(await roomPage.text()).toContain(appPath);
  expect((await request.get("/missing-file.js")).status()).toBe(404);
});
