import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreLocalPlayers } from "../src/roster.js";
test("a new device restores local rivals by stable ID without importing online account seats", () => {
  const profiles = [{ id: "known", name: "Current name" }];
  const games = [
    {
      source: "local",
      players: [
        { id: "owner", name: "Matías" },
        { id: "new", name: "Player 2" },
        { id: "known", name: "Old name" },
      ],
    },
    {
      source: "room",
      players: [{ id: "remote-user", name: "Remote profile" }],
    },
    { source: "local", players: [{ id: "new", name: "Earlier name" }] },
  ];
  restoreLocalPlayers(profiles, games, "owner");
  assert.deepEqual(
    profiles.map((p) => [p.id, p.name]),
    [
      ["known", "Current name"],
      ["new", "Player 2"],
    ],
  );
  restoreLocalPlayers(profiles, games, "owner");
  assert.equal(profiles.length, 2);
});
