import { SUPPORT_MAP, UNIT_MAP } from "./cards";
import { canUseAttack } from "./engine";
import { attacksOf, canPay, cname, stacks } from "./helpers";
import { foe, type Action, type GameState, type Pid, type Rps, type Unit } from "./types";

function placeHeld(s: GameState, p: Pid): Action {
  const card = s.heldCard;
  if (!card) return { type: "END_TURN" };
  if (card.kind !== "support") return { type: "STASH_HELD" };
  const pl = s.players[p];
  if (pl.supportThisTurn || pl.lockSupport || !pl.active) return { type: "STASH_HELD" };
  const def = SUPPORT_MAP[card.defId];
  if (!def) return { type: "STASH_HELD" };
  if (def.kind === "instant") {
    if (def.id === "csui" && !s.players[foe(p)].active) return { type: "STASH_HELD" };
    if (def.id !== "csui" && def.id !== "uno") return { type: "STASH_HELD" };
    return { type: "GIVE_HELD", uid: pl.active.uid };
  }
  const host = [pl.active, ...pl.bench].find((u) => u.hp > 0 && !u.support);
  if (!host) return { type: "STASH_HELD" };
  return { type: "GIVE_HELD", uid: host.uid };
}

function handUnits(s: GameState, p: Pid) {
  return s.players[p].hand.filter((c) => c.kind === "unit");
}

function bestUnitUid(s: GameState, p: Pid): string | null {
  const cards = handUnits(s, p);
  if (!cards.length) return null;
  cards.sort((a, b) => (UNIT_MAP[b.defId]?.hp ?? 0) - (UNIT_MAP[a.defId]?.hp ?? 0));
  return cards[0].uid;
}

function attachUid(s: GameState, p: Pid): string | null {
  const pl = s.players[p];
  const sym = s.pendingEnergy;
  const units = [pl.active, ...pl.bench].filter((u): u is Unit => !!u && u.hp > 0);
  if (!units.length || !sym) return null;
  let best = units[0];
  let score = -1;
  for (const u of units) {
    let sc = u.uid === pl.active?.uid ? 4 : 0;
    const next = [...u.energy, sym];
    for (const a of attacksOf(u)) {
      const before = canPay(u.energy, a.cost);
      const after = canPay(next, a.cost);
      if (after && !before) sc += 10 + a.power / 8;
      else if (!after) sc += 0.4;
    }
    if (sc > score) {
      score = sc;
      best = u;
    }
  }
  return best.uid;
}

function bestAttack(s: GameState, p: Pid): Action | null {
  const active = s.players[p].active;
  if (!active) return null;
  const opp = s.players[foe(p)];
  let best: { id: string; score: number; target?: string } | null = null;
  for (const atk of attacksOf(active)) {
    if (!canUseAttack(s, p, atk.id).ok) continue;
    let score = atk.power;
    if (opp.active && atk.power >= opp.active.hp) score += 80;
    if (atk.id === "giang-clean") {
      const hurt = [active, ...s.players[p].bench].some((u) => u.statuses.some((st) => st.id !== "guard"));
      score = hurt ? 30 : -5;
    }
    if (atk.id === "chi-pizza") score = s.players[p].bench.length ? 12 : -5;
    if (atk.id === "phuc-draw") score = 6;
    let target: string | undefined;
    if (atk.target === "opp-bench" && opp.bench[0]) {
      target = [...opp.bench].sort((a, b) => a.hp - b.hp)[0].uid;
    } else if (atk.target === "opp-field") {
      const all = [opp.active, ...opp.bench].filter((u): u is Unit => !!u);
      if (all[0]) target = [...all].sort((a, b) => a.hp - b.hp)[0].uid;
    } else if (atk.target === "ally-bench" && s.players[p].bench[0]) {
      target = [...s.players[p].bench].sort((a, b) => b.hp - a.hp)[0].uid;
    } else if (atk.target === "own-hand") {
      const id = bestUnitUid(s, p);
      if (!id) continue;
      target = id;
    }
    if (!best || score > best.score) best = { id: atk.id, score, target };
  }
  if (!best || best.score < 0) return null;
  return { type: "ATTACK", attackId: best.id, targetUid: best.target };
}

function bestSupport(s: GameState, p: Pid): Action | null {
  const pl = s.players[p];
  if (pl.supportThisTurn || pl.lockSupport || !pl.active) return null;
  const active = pl.active;
  const hand = pl.hand.filter((c) => c.kind === "support");
  const has = (id: string) => hand.find((c) => c.defId === id);
  const equip = (id: string, uid = active.uid): Action => ({ type: "PLAY_SUPPORT", uid: has(id)!.uid, target: uid });
  if (!active.support && active.hp < active.maxHp * 0.55 && has("pizza")) return equip("pizza");
  if (!active.support && active.hp < active.maxHp * 0.7 && has("blanket")) return equip("blanket");
  if (!active.support && has("gloves")) return equip("gloves");
  if (!active.support && UNIT_MAP[active.defId]?.tier === "ed" && has("chessboard")) return equip("chessboard");
  if (!active.support && has("glasses")) return equip("glasses");
  if (has("uno") && pl.hand.length < 5) return { type: "PLAY_SUPPORT", uid: has("uno")!.uid };
  if (has("csui") && s.players[foe(p)].active) return { type: "PLAY_SUPPORT", uid: has("csui")!.uid };
  if (!active.support && has("squishy") && active.statuses.some((st) => st.id !== "guard")) return equip("squishy");
  if (!active.support && has("ipad")) return equip("ipad");
  if (!active.support && has("notebook")) return equip("notebook");
  void cname;
  void stacks;
  void SUPPORT_MAP;
  return null;
}

function shouldRetreat(s: GameState, p: Pid): string | null {
  const pl = s.players[p];
  if (!pl.active || pl.attacked || pl.retreated || pl.immobilized || pl.active.rooted) return null;
  if (pl.active.hp > pl.active.maxHp * 0.38) return null;
  const better = pl.bench.find((u) => u.hp > pl.active!.hp);
  if (!better) return null;
  if (pl.active.energy.length < (pl.active.support === "ipad" ? 0 : 1) && !pl.active.energy.length) {
    const cost = pl.active.support === "ipad" ? 0 : 1;
    if (pl.active.energy.length < cost) return null;
  }
  return better.uid;
}

export function chooseAction(s: GameState, actor: Pid): Action {
  if (s.phase === "over") return { type: "ACK" };
  if (s.prompt) {
    if (s.prompt.player !== actor) return { type: "ACK" };
    const pr = s.prompt;
    if (pr.type === "coin" || pr.type === "pass" || pr.type === "setup") return { type: "ACK" };
    if (pr.type === "attach") {
      const uid = attachUid(s, actor);
      if (uid) return { type: "PICK", uid };
      return { type: "END_TURN" };
    }
    if (pr.type === "promote") {
      const bench = s.players[actor].bench;
      const pick = [...bench].sort((a, b) => b.hp - a.hp)[0];
      if (pick) return { type: "PICK", uid: pick.uid };
      return { type: "ACK" };
    }
    if (pr.type === "deploy") {
      const uid = bestUnitUid(s, actor);
      if (uid) return { type: "PLAY_UNIT", uid };
      return { type: "ACK" };
    }
    if (pr.type === "rps") {
      const hands: Rps[] = ["rock", "paper", "scissors"];
      return { type: "RPS", pick: hands[(s.seed + s.seq) % 3] };
    }
    if (pr.type === "pick" && pr.cards?.length) {
      const pick = [...pr.cards].sort((a, b) => b.score - a.score)[0];
      return { type: "PICK", uid: pick.uid };
    }
    return { type: "ACK" };
  }
  if (s.phase !== "play" || s.current !== actor) return { type: "ACK" };
  if (s.heldCard) return placeHeld(s, actor);
  const pl = s.players[actor];
  if (!pl.drew && pl.deck.length > 0) return { type: "DRAW_PILE" };
  if (!pl.tookEnergy) return { type: "ENERGY_PILE" };
  if (s.pendingEnergy && pl.active) {
    const uid = attachUid(s, actor);
    if (uid) return { type: "ATTACH_ENERGY", uid };
  }
  if (!pl.active) {
    const uid = bestUnitUid(s, actor);
    if (uid) return { type: "PLAY_UNIT", uid };
    return { type: "END_TURN" };
  }
  const threat = bestAttack(s, actor);
  if (threat && "score" in threat) {
    /* noop to satisfy narrowing */
  }
  if (threat && threat.type === "ATTACK") {
    const atk = attacksOf(pl.active).find((a) => a.id === threat.attackId);
    if (atk && atk.power >= (s.players[foe(actor)].active?.hp ?? 999)) return threat;
  }
  if (pl.bench.length < 2) {
    const uid = bestUnitUid(s, actor);
    if (uid) return { type: "PLAY_UNIT", uid };
  }
  const sup = bestSupport(s, actor);
  if (sup) return sup;
  if (threat) return threat;
  const back = shouldRetreat(s, actor);
  if (back && !threat) return { type: "RETREAT", uid: back };
  if (pl.bench.length < 3) {
    const uid = bestUnitUid(s, actor);
    if (uid && s.turn <= 6) return { type: "PLAY_UNIT", uid };
  }
  return { type: "END_TURN" };
}
