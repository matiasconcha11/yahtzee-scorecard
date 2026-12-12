export const CATEGORIES = [
  ["ones", "Ones", 1],
  ["twos", "Twos", 2],
  ["threes", "Threes", 3],
  ["fours", "Fours", 4],
  ["fives", "Fives", 5],
  ["sixes", "Sixes", 6],
  ["three", "Three of a kind"],
  ["four", "Four of a kind"],
  ["full", "Full house"],
  ["small", "Small straight"],
  ["large", "Large straight"],
  ["yahtzee", "Yahtzee"],
  ["chance", "Chance"],
];
export const COLORS = [
  "#b4f272",
  "#b6acff",
  "#ffb780",
  "#7cd7ed",
  "#f7a7cc",
  "#f0d967",
  "#9cbaff",
  "#c4d6bc",
];
export const copy = (value) => structuredClone(value);
export const upper = (p) =>
  CATEGORIES.slice(0, 6).reduce((n, [k]) => n + (p.scores[k] || 0), 0);
export const total = (p) =>
  Object.values(p.scores).reduce((a, b) => a + b, 0) +
  (upper(p) >= 63 ? 35 : 0) +
  (p.bonus || 0);
export const filled = (p) => Object.keys(p.scores).length;
export const complete = (g) => g.players.every((p) => filled(p) === 13);
export function createGame(players, mode = "physical", status = "playing") {
  if (
    !["physical", "virtual"].includes(mode) ||
    players.length < 1 ||
    players.length > 8
  )
    throw Error("Choose 1 to 8 players and a dice mode.");
  return {
    id: crypto.randomUUID(),
    mode,
    status,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      scores: {},
      bonus: 0,
    })),
    turn: 0,
    dice: [1, 2, 3, 4, 5],
    held: [false, false, false, false, false],
    rolls: 0,
    lastRoll: null,
    history: [],
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
}
export function scoreDice(dice, key, joker = false) {
  const counts = Array(7).fill(0);
  dice.forEach((d) => counts[d]++);
  const sum = dice.reduce((a, b) => a + b, 0),
    max = Math.max(...counts),
    face = CATEGORIES.find((c) => c[0] === key)?.[2];
  if (face) return counts[face] * face;
  if (key === "three") return max >= 3 ? sum : 0;
  if (key === "four") return max >= 4 ? sum : 0;
  if (key === "full")
    return joker || (counts.includes(3) && counts.includes(2)) ? 25 : 0;
  const unique = [...new Set(dice)].sort().join("");
  if (key === "small")
    return joker || ["1234", "2345", "3456"].some((s) => unique.includes(s))
      ? 30
      : 0;
  if (key === "large")
    return joker || ["12345", "23456"].includes(unique) ? 40 : 0;
  if (key === "yahtzee") return max === 5 ? 50 : 0;
  if (key === "chance") return sum;
  throw Error("Unknown category.");
}
export function jokerInfo(g, p) {
  const isFive = g.rolls > 0 && new Set(g.dice).size === 1;
  const repeat = isFive && p.scores.yahtzee !== undefined;
  const upperKey = CATEGORIES[g.dice[0] - 1][0];
  const force = repeat && p.scores[upperKey] === undefined ? upperKey : null;
  const lowerOpen = CATEGORIES.slice(6).some(
    ([k]) => p.scores[k] === undefined,
  );
  return {
    repeat,
    bonus: repeat && p.scores.yahtzee === 50 ? 100 : 0,
    force,
    lowerOnly: repeat && !force && lowerOpen,
    joker: repeat && !force,
  };
}
export function options(g, p = g.players[g.turn]) {
  const j = jokerInfo(g, p);
  return Object.fromEntries(
    CATEGORIES.map(([k, , face]) => [
      k,
      {
        value: scoreDice(g.dice, k, j.joker),
        allowed:
          p.scores[k] === undefined &&
          (!j.force || j.force === k) &&
          (!j.lowerOnly || !face),
      },
    ]),
  );
}
export function randomDie() {
  const b = new Uint8Array(1);
  do {
    crypto.getRandomValues(b);
  } while (b[0] >= 252);
  return (b[0] % 6) + 1;
}
export function applyAction(
  input,
  action,
  { random = randomDie, allowUndo = true } = {},
) {
  const g = copy(allowUndo ? input : { ...input, history: [] }),
    p = g.players[g.turn];
  if (g.status !== "playing") throw Error("This game is not in progress.");
  if (action.type === "undo") {
    if (!allowUndo || !g.history.length) throw Error("Nothing to undo.");
    const snapshot = g.history.pop();
    return { ...g, ...snapshot };
  }
  if (action.type === "roll") {
    if (g.mode !== "virtual" || g.rolls >= 3)
      throw Error("No rolls left. Choose a category.");
    g.lastRoll = {
      id: crypto.randomUUID(),
      indices: g.held.flatMap((held, i) => (held ? [] : [i])),
    };
    g.dice = g.dice.map((d, i) => (g.held[i] ? d : random()));
    g.rolls++;
    return g;
  }
  if (action.type === "keep") {
    if (
      g.mode !== "virtual" ||
      !g.rolls ||
      !Array.isArray(action.held) ||
      action.held.length !== 5 ||
      action.held.some((held) => typeof held !== "boolean")
    )
      throw Error("Roll first, then choose five dice to keep or release.");
    g.held = [...action.held];
    return g;
  }
  if (action.type === "hold") {
    if (
      g.mode !== "virtual" ||
      !g.rolls ||
      !Number.isInteger(action.index) ||
      action.index < 0 ||
      action.index > 4
    )
      throw Error("Roll first, then choose dice to keep.");
    if (action.held !== undefined && typeof action.held !== "boolean")
      throw Error("Choose whether to keep this die.");
    g.held[action.index] = action.held ?? !g.held[action.index];
    return g;
  }
  if (action.type !== "score") throw Error("Unknown move.");
  const cat = CATEGORIES.find(([k]) => k === action.key);
  if (!cat || p.scores[action.key] !== undefined)
    throw Error("Choose an open category.");
  let value = action.value,
    bonus = 0;
  if (g.mode === "virtual") {
    if (!g.rolls) throw Error("Roll the dice first.");
    const o = options(g)[action.key];
    if (!o.allowed)
      throw Error("The Yahtzee joker rule requires another category.");
    value = o.value;
    bonus = jokerInfo(g, p).bonus;
  } else {
    const fixed = { full: 25, small: 30, large: 40, yahtzee: 50 };
    if (
      !Number.isInteger(value) ||
      value < 0 ||
      value > (fixed[action.key] || 30) ||
      (cat[2] && (value > cat[2] * 5 || value % cat[2] !== 0)) ||
      (fixed[action.key] && value !== 0 && value !== fixed[action.key])
    )
      throw Error("That score is not valid for this category.");
    if (action.bonus) {
      if (p.scores.yahtzee !== 50)
        throw Error("A bonus requires a previous 50-point Yahtzee.");
      bonus = 100;
    }
  }
  if (allowUndo) {
    const { history, ...snapshot } = copy(input);
    g.history.push(snapshot);
  }
  p.scores[action.key] = value;
  p.bonus += bonus;
  g.rolls = 0;
  g.lastRoll = null;
  g.held.fill(false);
  if (complete(g)) {
    g.status = "finished";
    g.finishedAt = new Date().toISOString();
  } else
    for (let d = 1; d <= g.players.length; d++) {
      const n = (g.turn + d) % g.players.length;
      if (filled(g.players[n]) < 13) {
        g.turn = n;
        break;
      }
    }
  return g;
}
export function summary(g) {
  return {
    id: g.id,
    mode: g.mode,
    source: g.source || "local",
    startedAt: g.startedAt,
    finishedAt: g.finishedAt,
    players: g.players.map((p) => ({ ...p, total: total(p) })),
  };
}
export function stats(games, id) {
  const mine = games.filter((g) => g.players.some((p) => p.id === id));
  const scores = mine.map((g) => g.players.find((p) => p.id === id).total);
  let wins = 0,
    ties = 0,
    streak = 0;
  const rivals = new Map();
  for (const g of [...mine].sort((a, b) =>
    a.finishedAt.localeCompare(b.finishedAt),
  )) {
    const me = g.players.find((p) => p.id === id),
      best = Math.max(...g.players.map((p) => p.total));
    const tied = g.players.filter((p) => p.total === best).length > 1;
    if (g.players.length > 1) {
      if (me.total === best) {
        if (tied) ties++;
        else wins++;
        streak++;
      } else streak = 0;
    }
    for (const p of g.players.filter((p) => p.id !== id)) {
      const r = rivals.get(p.id) || {
        id: p.id,
        name: p.name,
        played: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        margin: 0,
      };
      r.name = p.name;
      r.played++;
      r.margin += me.total - p.total;
      if (me.total > p.total) r.wins++;
      else if (me.total < p.total) r.losses++;
      else r.ties++;
      rivals.set(p.id, r);
    }
  }
  return {
    played: mine.length,
    wins,
    ties,
    streak,
    best: Math.max(0, ...scores),
    average: scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : 0,
    rivals: [...rivals.values()].sort((a, b) => b.played - a.played),
    scores,
  };
}
export function insights(games, id) {
  const records = games.flatMap((g) => g.players.filter((p) => p.id === id));
  const categories = CATEGORIES.map(([key, name]) => {
    const values = records.map((p) => p.scores[key]);
    return {
      key,
      name,
      average: values.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) /
          10
        : 0,
      best: Math.max(0, ...values),
      scratches: values.filter((v) => v === 0).length,
    };
  });
  const upperBonuses = records.filter((p) => upper(p) >= 63).length;
  const yahtzees = records.reduce(
    (n, p) => n + (p.scores.yahtzee === 50 ? 1 : 0) + (p.bonus || 0) / 100,
    0,
  );
  const milestones = [
    {
      name: "A seat at the table",
      description: "Finish your first game",
      earned: records.length > 0,
    },
    {
      name: "The upper hand",
      description: "Earn the 35-point upper bonus",
      earned: upperBonuses > 0,
    },
    {
      name: "Five of a feeling",
      description: "Score your first Yahtzee",
      earned: yahtzees > 0,
    },
    {
      name: "The 300 club",
      description: "Finish a game with 300+ points",
      earned: records.some((p) => p.total >= 300),
    },
    {
      name: "Regular at the table",
      description: "Finish ten games",
      earned: records.length >= 10,
    },
    {
      name: "One more, for luck",
      description: "Score an extra Yahtzee bonus",
      earned: records.some((p) => p.bonus > 0),
    },
  ];
  return { categories, upperBonuses, yahtzees, milestones };
}
