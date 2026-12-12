import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  applyAction,
  scoreDice,
  options,
  total,
  stats,
  summary,
  insights,
  CATEGORIES,
} from "../src/engine.js";
const players = [
  { id: "a", name: "Player 1" },
  { id: "b", name: "Player 2" },
];
test("all combinations and tricky straights", () => {
  assert.equal(scoreDice([2, 2, 3, 4, 5], "small"), 30);
  assert.equal(scoreDice([1, 2, 3, 5, 6], "small"), 0);
  assert.equal(scoreDice([6, 5, 4, 3, 2], "large"), 40);
  assert.equal(scoreDice([2, 2, 2, 4, 4], "full"), 25);
  assert.equal(scoreDice([2, 2, 2, 2, 2], "full"), 0);
  assert.equal(scoreDice([4, 4, 4, 2, 1], "three"), 15);
  assert.equal(scoreDice([4, 4, 4, 2, 1], "four"), 0);
  assert.equal(scoreDice([6, 6, 6, 6, 6], "yahtzee"), 50);
});
test("online games discard legacy undo snapshots and stay compact through eight players", () => {
  let g = createGame(
    Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: `Player ${i}`,
    })),
  );
  g.history = [{ old: "snapshot" }];
  for (const [key] of CATEGORIES)
    for (let i = 0; i < 8; i++)
      g = applyAction(
        g,
        { type: "score", key, value: 0 },
        { allowUndo: false },
      );
  assert.equal(g.status, "finished");
  assert.deepEqual(g.history, []);
  assert.ok(JSON.stringify(g).length < 3000);
});
test("roll limits, held dice, turn changes and undo preserve the roll", () => {
  let g = createGame(players, "virtual");
  assert.throws(() => applyAction(g, { type: "score", key: "ones" }), /Roll/);
  g = applyAction(g, { type: "roll" }, { random: () => 6 });
  assert.deepEqual(g.lastRoll.indices, [0, 1, 2, 3, 4]);
  const firstRollId = g.lastRoll.id;
  g = applyAction(g, { type: "hold", index: 0 });
  g = applyAction(g, { type: "hold", index: 0, held: true });
  assert.equal(g.held[0], true);
  assert.throws(
    () => applyAction(g, { type: "keep", held: [true] }),
    /five dice/,
  );
  const kept = applyAction(g, {
    type: "keep",
    held: [true, false, true, false, false],
  });
  assert.deepEqual(kept.held, [true, false, true, false, false]);
  assert.throws(
    () => applyAction(g, { type: "hold", index: 1, held: "true" }),
    /whether/,
  );
  g = applyAction(g, { type: "roll" }, { random: () => 1 });
  assert.notEqual(g.lastRoll.id, firstRollId);
  assert.deepEqual(g.lastRoll.indices, [1, 2, 3, 4]);
  assert.deepEqual(g.dice, [6, 1, 1, 1, 1]);
  g = applyAction(g, { type: "roll" }, { random: () => 2 });
  assert.throws(() => applyAction(g, { type: "roll" }), /No rolls/);
  const scored = applyAction(g, { type: "score", key: "chance", value: 999 });
  assert.equal(scored.players[0].scores.chance, 14);
  assert.equal(scored.turn, 1);
  assert.equal(scored.rolls, 0);
  assert.equal(scored.lastRoll, null);
  const undone = applyAction(scored, { type: "undo" });
  assert.deepEqual(undone.dice, g.dice);
  assert.equal(undone.rolls, 3);
  assert.equal(undone.turn, 0);
  assert.equal(undone.players[0].scores.chance, undefined);
  assert.throws(
    () => applyAction(scored, { type: "undo" }, { allowUndo: false }),
    /Nothing/,
  );
});
test("extra Yahtzee requires upper category then allows joker and earns bonus", () => {
  let g = createGame([players[0]], "virtual");
  g.players[0].scores.yahtzee = 50;
  g = applyAction(g, { type: "roll" }, { random: () => 4 });
  assert.equal(options(g).fours.allowed, true);
  assert.equal(options(g).full.allowed, false);
  assert.throws(() => applyAction(g, { type: "score", key: "full" }), /joker/);
  g = applyAction(g, { type: "score", key: "fours" });
  assert.equal(g.players[0].bonus, 100);
  g = applyAction(g, { type: "roll" }, { random: () => 4 });
  assert.equal(options(g).full.value, 25);
  assert.equal(options(g).ones.allowed, false);
  g = applyAction(g, { type: "score", key: "large" });
  assert.equal(g.players[0].scores.large, 40);
  assert.equal(g.players[0].bonus, 200);
});
test("scratched Yahtzee gives joker placement with no bonus; upper fallback when lower full", () => {
  let g = createGame([players[0]], "virtual");
  g.players[0].scores.yahtzee = 0;
  g.players[0].scores.sixes = 30;
  for (const [k] of CATEGORIES.slice(6)) g.players[0].scores[k] = 0;
  g = applyAction(g, { type: "roll" }, { random: () => 6 });
  assert.equal(options(g).ones.allowed, true);
  assert.equal(options(g).ones.value, 0);
  g = applyAction(g, { type: "score", key: "ones" });
  assert.equal(g.players[0].bonus, 0);
});
test("manual scores validate before mutation, upper bonuses and complete games", () => {
  let g = createGame(players);
  assert.throws(
    () => applyAction(g, { type: "score", key: "sixes", value: 29 }),
    /not valid/,
  );
  assert.throws(
    () => applyAction(g, { type: "score", key: "full", value: 24 }),
    /not valid/,
  );
  assert.throws(
    () =>
      applyAction(g, { type: "score", key: "chance", value: 30, bonus: true }),
    /previous/,
  );
  for (const [k, , face] of CATEGORIES)
    for (let i = 0; i < 2; i++)
      g = applyAction(g, { type: "score", key: k, value: face ? face * 3 : 0 });
  assert.equal(g.status, "finished");
  assert.equal(total(g.players[0]), 98);
  assert.equal(g.history.length, 26);
  assert.ok(g.finishedAt);
  assert.throws(
    () => applyAction(g, { type: "score", key: "chance", value: 4 }),
    /not in progress/,
  );
});
test("stats distinguish wins, ties and rival identity, with solo practice excluded from wins", () => {
  const game = (id, values) => ({
    id,
    mode: "physical",
    finishedAt: id,
    players: values.map((v, i) => ({ ...players[i], total: v })),
  });
  const s = stats(
    [
      game("1", [200, 180]),
      game("2", [210, 210]),
      game("3", [100, 140]),
      game("4", [250]),
    ],
    "a",
  );
  assert.equal(s.played, 4);
  assert.equal(s.wins, 1);
  assert.equal(s.ties, 1);
  assert.equal(s.average, 190);
  assert.equal(s.best, 250);
  assert.deepEqual(
    [s.rivals[0].wins, s.rivals[0].losses, s.rivals[0].ties],
    [1, 1, 1],
  );
});
test("milestones and category averages come from scorecards, with bonus Yahtzees counted", () => {
  const g = createGame(players);
  for (const p of g.players) {
    for (const [k, , face] of CATEGORIES) p.scores[k] = face ? face * 3 : 0;
    p.scores.yahtzee = 50;
    p.bonus = 100;
  }
  g.finishedAt = "2026-12-04";
  const result = insights([summary(g)], "a");
  assert.equal(result.upperBonuses, 1);
  assert.equal(result.yahtzees, 2);
  assert.equal(result.categories.find((c) => c.key === "sixes").average, 18);
  assert.equal(
    result.milestones.find((m) => m.name === "The 300 club").earned,
    false,
  );
  assert.equal(
    result.milestones.find((m) => m.name === "One more, for luck").earned,
    true,
  );
});
