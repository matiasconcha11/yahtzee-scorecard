import { dieIcon } from "./scoreboard.js";

export function startDiceRoll(indices) {
  const tray = document.getElementById("dice-tray");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dice = indices
    .map((i) => tray?.querySelector(`[data-index="${i}"]`))
    .filter(Boolean);
  const controls = [
    ...document.querySelectorAll(
      '[data-action="hold"], [data-action="roll"], .score-cell.open, [data-action="undo"]',
    ),
  ];
  const originals = controls.map((node) => ({
    node,
    disabled: node.disabled,
    label: node.getAttribute("aria-label"),
    html: node.innerHTML,
  }));
  const roll = document.querySelector('[data-action="roll"]');
  controls.forEach((node) => (node.disabled = true));
  if (roll) {
    roll.textContent = "Rolling…";
    roll.setAttribute("aria-busy", "true");
  }
  tray?.setAttribute("aria-busy", "true");
  if (!reduced)
    for (const [offset, node] of dice.entries()) {
      node.style.setProperty(
        "--cube-depth",
        `${Math.max(12, node.getBoundingClientRect().width / 2 - 2)}px`,
      );
      node.style.setProperty("--tumble-speed", `${580 + offset * 41}ms`);
      node.style.setProperty("--tumble-delay", `${-offset * 113}ms`);
      node.setAttribute(
        "aria-label",
        `Rolling die ${Number(node.dataset.index) + 1}`,
      );
      node.classList.add("is-tumbling");
      node.innerHTML = `<span class="rolling-cube" aria-hidden="true">${[
        ["front", 1],
        ["back", 6],
        ["left", 4],
        ["right", 3],
        ["top", 2],
        ["bottom", 5],
      ]
        .map(
          ([side, face]) =>
            `<span class="cube-face cube-${side}">${dieIcon(face)}</span>`,
        )
        .join("")}</span>`;
    }
  let resolve,
    timer,
    closed = false;
  const minimum = new Promise((done) => {
    resolve = done;
    timer = setTimeout(done, reduced ? 0 : 1000);
  });
  function cleanup() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    resolve();
    for (const { node, disabled, label, html } of originals) {
      if (!node.isConnected) continue;
      node.disabled = disabled;
      node.innerHTML = html;
      if (label === null) node.removeAttribute("aria-label");
      else node.setAttribute("aria-label", label);
      node.classList.remove("is-tumbling");
      node.removeAttribute("aria-busy");
    }
    tray?.removeAttribute("aria-busy");
  }
  return {
    tray,
    cancel: cleanup,
    async finish() {
      await minimum;
      cleanup();
    },
  };
}

export function settleDice(indices) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const i of indices)
    document
      .querySelector(`#dice-tray [data-index="${i}"]`)
      ?.classList.add("just-rolled");
}

export function newRoomRoll(previous, next) {
  return (
    next?.mode === "virtual" &&
    next.status === "playing" &&
    next.rolls > 0 &&
    previous?.id === next.id &&
    !!next.lastRoll?.id &&
    previous.lastRoll?.id !== next.lastRoll.id
  );
}
