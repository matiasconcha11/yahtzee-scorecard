import { CATEGORIES, total, upper, filled, options } from "./engine.js";
export const PLAYER_COLORS = [
  "#d63c2f",
  "#2f6fdb",
  "#1f8f5f",
  "#8a4fd1",
  "#e08c2b",
  "#0b8f96",
  "#d1368a",
  "#8a6d1f",
];
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fixed = { full: 25, small: 30, large: 40, yahtzee: 50 };
const hints = {
  three: "Add all dice",
  four: "Add all dice",
  full: "Three + a pair",
  small: "Four in a row",
  large: "Five in a row",
  yahtzee: "Five of a kind",
  chance: "Anything goes",
};
export function dieIcon(face) {
  const pips = {
    1: [[12, 12]],
    2: [
      [7, 7],
      [17, 17],
    ],
    3: [
      [7, 7],
      [12, 12],
      [17, 17],
    ],
    4: [
      [7, 7],
      [17, 7],
      [7, 17],
      [17, 17],
    ],
    5: [
      [7, 7],
      [17, 7],
      [12, 12],
      [7, 17],
      [17, 17],
    ],
    6: [
      [7, 6.5],
      [17, 6.5],
      [7, 12],
      [17, 12],
      [7, 17.5],
      [17, 17.5],
    ],
  };
  return `<svg class="category-die" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="5" fill="white" stroke="#b9c4d3"/>${pips[face].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#172130"/>`).join("")}</svg>`;
}
function badge(key, face) {
  return face
    ? dieIcon(face)
    : `<span class="category-chip">${fixed[key] || "Σ"}</span>`;
}
export function scorecard(g, { wide = false, canPlay = true } = {}) {
  const over = g.status === "finished",
    scores = g.players.map(total),
    best = Math.max(...scores),
    suggestions = options(g),
    round = Math.min(13, Math.min(...g.players.map(filled)) + 1);
  const star = (i) =>
    g.players.length > 1 && scores[i] === best && best > 0
      ? '<span class="leader-star" aria-label="Leading">★</span>'
      : "";
  const cell = (p, i, key) => {
    const value = p.scores[key],
      enabled =
        value === undefined &&
        i === g.turn &&
        !over &&
        canPlay &&
        (g.mode === "physical" || (g.rolls > 0 && suggestions[key].allowed));
    return `<button class="score-cell ${value === undefined ? (enabled ? "open" : "empty") : `filled ${value === 0 ? "zero" : ""}`}" data-action="score" data-key="${key}" ${enabled ? "" : "disabled"} aria-label="${esc(p.name)}, ${CATEGORIES.find((c) => c[0] === key)[1]}, ${value === undefined ? (g.mode === "virtual" && enabled ? suggestions[key].value + " points available" : "unfilled") : value + " points"}">${value === undefined ? (g.mode === "virtual" && enabled ? suggestions[key].value : "+") : value}</button>`;
  };
  const bonus = (p) =>
    upper(p) >= 63
      ? '<span class="bonus-won">+35!</span>'
      : `<div class="bonus-meter"><i style="width:${Math.min(100, (upper(p) / 63) * 100)}%"></i></div><small>${upper(p)} / 63</small>`;
  const player = (p, i) =>
    `<span class="player-name">${esc(p.name)}</span>${wide ? `<small>${over ? "Finished!" : i === g.turn ? "Your turn!" : filled(p) + " of 13 scored"}</small>` : `<span class="player-total">${scores[i]}${star(i)}</span>`}`;
  let html;
  if (wide) {
    html = `<colgroup><col style="width:155px">${"<col>".repeat(15)}<col style="width:90px"></colgroup><thead><tr class="board-groups"><th></th><th colspan="7">Upper section <small>63+ earns a 35-point bonus</small></th><th colspan="8">Lower section <small>Something good has to fit!</small></th><th></th></tr><tr class="board-categories"><th class="player-label">Player</th>${CATEGORIES.slice(
      0,
      6,
    )
      .map(
        ([key, n, face]) =>
          `<th scope="col">${badge(key, face)}<span>${n}</span></th>`,
      )
      .join(
        "",
      )}<th><span class="category-chip">35</span><span>Bonus</span></th>${CATEGORIES.slice(
      6,
    )
      .map(([key, n]) => `<th scope="col">${badge(key)}<span>${n}</span></th>`)
      .join(
        "",
      )}<th><span class="category-chip">100</span><span>Extra Yahtzee</span></th><th class="board-total">Total</th></tr></thead><tbody>${g.players
      .map(
        (p, i) =>
          `<tr class="${i === g.turn && !over ? "active" : ""}" style="--pc:${PLAYER_COLORS[i]}"><th class="player-label" scope="row">${player(p, i)}</th>${CATEGORIES.slice(
            0,
            6,
          )
            .map(([k]) => `<td>${cell(p, i, k)}</td>`)
            .join(
              "",
            )}<td class="upper-bonus">${bonus(p)}</td>${CATEGORIES.slice(6)
            .map(([k]) => `<td>${cell(p, i, k)}</td>`)
            .join(
              "",
            )}<td>${p.bonus ? `<strong>+${p.bonus}</strong>` : "—"}</td><td class="board-total total">${scores[i]}${star(i)}</td></tr>`,
      )
      .join("")}</tbody>`;
  } else {
    html = `<colgroup><col style="width:${g.players.length > 3 ? "155px" : "40%"}">${"<col>".repeat(g.players.length)}</colgroup><thead><tr><th class="round-corner">${over ? "Finished!" : "Round"}<strong>${round}<small> / 13</small></strong></th>${g.players.map((p, i) => `<th scope="col" class="player-heading ${i === g.turn && !over ? "active" : ""}" style="--pc:${PLAYER_COLORS[i]}">${player(p, i)}</th>`).join("")}</tr></thead><tbody>${CATEGORIES.map(([key, n, face], index) => `${index === 0 || index === 6 ? `<tr class="board-section"><th colspan="${g.players.length + 1}">${index === 0 ? "Upper section" : "Lower section"}<small>${index === 0 ? "63+ earns 35 bonus points" : "Pick a box. Make it count."}</small></th></tr>` : ""}<tr><th scope="row" class="category-label">${badge(key, face)}<span>${n}<small>${face ? `Add up the ${face}s` : hints[key]}</small></span></th>${g.players.map((p, i) => `<td class="${i === g.turn && !over ? "active" : ""}" style="--pc:${PLAYER_COLORS[i]}">${cell(p, i, key)}</td>`).join("")}</tr>${index === 5 ? `<tr><th class="category-label"><span class="category-chip">35</span><span>Bonus<small>Automatic at 63+</small></span></th>${g.players.map((p, i) => `<td class="upper-bonus" style="--pc:${PLAYER_COLORS[i]}">${bonus(p)}</td>`).join("")}</tr>` : ""}`).join("")}<tr><th class="category-label"><span class="category-chip">100</span><span>Yahtzee bonus<small>Each extra Yahtzee</small></span></th>${g.players.map((p) => `<td>${p.bonus ? `+${p.bonus}` : "—"}</td>`).join("")}</tr><tr class="total"><th>Total</th>${g.players.map((p, i) => `<td style="--pc:${PLAYER_COLORS[i]}">${scores[i]}</td>`).join("")}</tr></tbody>`;
  }
  return `<div class="score-wrap classic-board ${wide ? "board-wide" : "board-tall"}"><table class="score-table" style="${!wide && g.players.length > 3 ? `min-width:${155 + g.players.length * 76}px` : ""}"><caption class="screen-reader">Yahtzee scorecard. Select an open category for the current player.</caption>${html}</table></div>`;
}
