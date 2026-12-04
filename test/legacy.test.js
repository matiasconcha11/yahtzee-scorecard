import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLegacy } from "../src/legacy.js";
test("classic scorecards keep names, valid scores, bonuses and turn without replacing new games", () => {
  const data = { game: null, games: [], profiles: [] };
  assert.equal(
    migrateLegacy(
      {
        turn: 1,
        players: [
          { name: "Matías", s: { sixes: 18, yahtzee: 50 }, b: 2 },
          { name: "Player 2", s: { ones: 3, twos: 99 }, b: 0 },
        ],
      },
      data,
    ),
    true,
  );
  assert.equal(data.game.players[0].bonus, 200);
  assert.equal(data.game.players[0].scores.sixes, 18);
  assert.equal(data.game.players[1].scores.twos, undefined);
  assert.equal(data.game.turn, 1);
  assert.equal(data.profiles[0].name, "Matías");
  assert.equal(
    migrateLegacy({ players: [{ name: "Other", s: { ones: 3 } }] }, data),
    false,
  );
});
