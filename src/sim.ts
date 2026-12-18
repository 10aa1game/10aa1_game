import { PRESET_CLASS, PRESET_YARD, SUPPORTS, UNITS } from "./cards";
import { chooseAction } from "./ai";
import { createMatch, apply } from "./engine";
import { canPay } from "./helpers";
import type { GameState } from "./types";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

assert(!canPay(["circle"], ["square"]), "circle is a normal energy");
assert(canPay(["triangle"], ["circle"]), "triangle pays circle");
assert(canPay(["square"], ["circle"]), "square pays circle");
assert(canPay(["star", "rect"], ["circle", "circle"]), "any energy pays circle");
assert(!canPay(["circle", "circle"], ["square", "circle"]), "circle does not pay square");
assert(canPay(["square", "triangle"], ["square", "circle"]), "triangle covers the circle cost");
assert(!canPay(["square", "triangle"], ["square", "square"]), "missing square");

function randomDeck(seed: number, allowBan: boolean): string[] {
  let x = seed >>> 0;
  const next = () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
  const units = UNITS.filter((u) => allowBan || !u.banned);
  const bag = [...units.map((u) => u.id), ...SUPPORTS.map((s) => s.id), ...SUPPORTS.map((s) => s.id)];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  const deck: string[] = [];
  const seen = new Set<string>();
  for (const id of bag) {
    if (deck.length >= 12) break;
    if (UNITS.some((u) => u.id === id)) {
      if (seen.has(id)) continue;
      seen.add(id);
      deck.push(id);
    } else {
      const n = deck.filter((d) => d === id).length;
      if (n >= 2) continue;
      deck.push(id);
    }
  }
  const nUnits = deck.filter((id) => UNITS.some((u) => u.id === id)).length;
  if (nUnits < 4) {
    for (const u of units) {
      if (nUnits >= 6) break;
      if (!deck.includes(u.id)) deck.push(u.id);
    }
  }
  return deck.slice(0, 14);
}

function play(seed: number, deck0: string[], deck1: string[]): GameState {
  let s = createMatch({ deck0, deck1, mode: "sim", seed });
  let guard = 0;
  let stuck = 0;
  let lastTurn = s.turn;
  while (s.winner == null && s.phase !== "over" && guard++ < 1400) {
    const actor = s.prompt ? s.prompt.player : s.current;
    const action = chooseAction(s, actor);
    const next = apply(s, action);
    if (next.turn === lastTurn && next.phase === s.phase && next.prompt?.title === s.prompt?.title && next.current === s.current) {
      stuck += 1;
      if (stuck > 12) {
        const tail = next.log.slice(-12).map((l) => l.text).join("\n");
        throw new Error(`stuck seed ${seed} action ${JSON.stringify(action)} prompt ${next.prompt?.type ?? "-"} ${next.prompt?.title ?? ""}\n${tail}`);
      }
    } else stuck = 0;
    lastTurn = next.turn;
    s = next;
  }
  if (s.winner == null) {
    const tail = s.log.slice(-15).map((l) => l.text).join("\n");
    throw new Error(`no winner seed ${seed} turn ${s.turn}\n${tail}`);
  }
  return s;
}

let wins = [0, 0];
let turns = 0;
const games: { seed: number; a: string[]; b: string[] }[] = [
  { seed: 1, a: PRESET_CLASS, b: PRESET_YARD },
  { seed: 2, a: PRESET_YARD, b: PRESET_CLASS },
  { seed: 7, a: PRESET_CLASS, b: PRESET_CLASS },
];
for (let i = 0; i < 24; i++) {
  games.push({ seed: 100 + i * 17, a: randomDeck(1000 + i, false), b: randomDeck(5000 + i, false) });
}

for (const g of games) {
  const end = play(g.seed, g.a, g.b);
  wins[end.winner!] += 1;
  turns += end.turn;
  console.log(`seed ${g.seed} winner P${end.winner} in ${end.turn} turns — ${end.winReason} (${end.players[0].points}-${end.players[1].points})`);
}

console.log(`ok ${games.length} games, turns avg ${Math.round(turns / games.length)}, score ${wins[0]}-${wins[1]}`);
