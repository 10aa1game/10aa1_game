import { PRESET_BINDER, UNIT_MAP, energiesFromBinder, isSupportId } from "./cards";
import { runAttack } from "./attacks";
import {
  attacksOf,
  bootUnit,
  canPay,
  checkAe,
  cname,
  dealDamage,
  cardName,
  emptyPlayer,
  ensureEnergy,
  findUnit,
  foe,
  heal,
  historyOffer,
  log,
  matrixPeek,
  onBecomeActive,
  pname,
  placeFromHand,
  playSupport,
  popMagician,
  removeBenchNoPoint,
  retreat,
  retreatCost,
  returnToHand,
  rng,
  setPrompt,
  shiftPrompt,
  stacks,
  takeDiscard,
  unitsOf,
  valorantPeek,
  withKos,
} from "./helpers";
import {
  BENCH_MAX,
  GLYPH,
  STATUS_META,
  SYM_NAME,
  type Action,
  type AttackDef,
  type GameState,
  type Pending,
  type Pid,
  type Prompt,
  type Unit,
} from "./types";

export interface MatchOpts {
  deck0: string[];
  deck1: string[];
  mode: GameState["mode"];
  seed?: number;
  names?: [string, string];
  binder?: string[];
}

function fail(reason: string) {
  return { ok: false, reason };
}

export function canUseAttack(s: GameState, pid: Pid, attackId: string): { ok: boolean; reason: string } {
  if (s.phase !== "play") return fail("Chưa vào trận");
  if (s.current !== pid) return fail("Chưa tới lượt");
  if (s.prompt) return fail("Đang có việc cần xử lý");
  if (s.pending) return fail("Đang dùng chiêu");
  const pl = s.players[pid];
  const active = pl.active;
  if (!active || active.hp <= 0) return fail("Không có thẻ hoạt động");
  if (pl.attacked) return fail("Đã tấn công lượt này");
  if (pl.immobilized) return fail("Đang bất động");
  if (active.skipAttack) return fail("Vừa quay lại, chưa thể đánh");
  const atk = attacksOf(active).find((a) => a.id === attackId);
  if (!atk) return fail("Không có chiêu này");
  if (!canPay(active.energy, atk.cost)) return fail("Chưa đủ thuộc tính");
  if (attackId === "phuc-copy" && !s.lastAttack[foe(pid)]) return fail("Đối thủ chưa ra đòn");
  if (attackId === "gminh-swap" && !pl.hand.some((c) => c.kind === "unit")) return fail("Không có nhân vật trên tay");
  const opp = s.players[foe(pid)];
  if (atk.target === "opp-bench" && opp.bench.length === 0) return fail("Đối thủ không có hàng chờ");
  if ((atk.target === "opp-active" || atk.target === "rps") && !opp.active) return fail("Đối thủ không có thẻ hoạt động");
  if (atk.target === "opp-field" && unitsOf(s, foe(pid)).length === 0) return fail("Không có mục tiêu");
  if (attackId === "khai-rad" && unitsOf(s, foe(pid)).length === 0) return fail("Không có mục tiêu");
  if (atk.needsFoe && attackId !== "khai-rad" && !opp.active) return fail("Đối thủ không có thẻ hoạt động");
  return { ok: true, reason: "" };
}

export function canRetreat(s: GameState, pid: Pid): { ok: boolean; reason: string } {
  if (s.phase !== "play" || s.current !== pid) return fail("Chưa tới lượt");
  if (s.prompt || s.pending) return fail("Đang bận");
  const pl = s.players[pid];
  if (!pl.active) return fail("Không có thẻ hoạt động");
  if (pl.attacked) return fail("Đã tấn công");
  if (pl.retreated) return fail("Đã rút lui lượt này");
  if (pl.immobilized) return fail("Đang bất động");
  if (pl.active.rooted) return fail("Bị khóa chân");
  if (!pl.bench.length) return fail("Hàng chờ trống");
  if (pl.active.energy.length < retreatCost(pl.active)) return fail("Thiếu thuộc tính để rút lui");
  return { ok: true, reason: "" };
}

function cardLabel(defId: string): string {
  return UNIT_MAP[defId]?.name ?? defId;
}

function makeDeck(s: GameState, ids: string[]) {
  return ids.map((id) => {
    s.uid += 1;
    return { uid: "c" + s.uid, defId: id, kind: isSupportId(id) ? ("support" as const) : ("unit" as const) };
  });
}

function drawOpening(s: GameState, p: Pid) {
  const pl = s.players[p];
  for (let attempt = 0; attempt < 6; attempt++) {
    const batch = [];
    for (let i = 0; i < 5 && pl.deck.length; i++) batch.push(pl.deck.shift()!);
    pl.hand.push(...batch);
    pl.taken += batch.length;
    if (batch.some((c) => c.kind === "unit") || pl.deck.length === 0) break;
    pl.deck.push(...pl.hand);
    pl.hand = [];
    pl.taken -= batch.length;
    pl.deck = rng(s).shuffle(pl.deck);
  }
  pl.recentDraws = [];
}

function autoSetup(s: GameState, p: Pid) {
  const units = s.players[p].hand.filter((c) => c.kind === "unit");
  units.sort((a, b) => (UNIT_MAP[b.defId]?.hp ?? 0) - (UNIT_MAP[a.defId]?.hp ?? 0));
  units.slice(0, 4).forEach((c, i) => placeFromHand(s, p, c.uid, i === 0 ? "active" : "bench", false));
}

function bootField(s: GameState) {
  for (const p of [0, 1] as const) {
    for (const u of unitsOf(s, p)) bootUnit(s, u);
    if (s.players[p].active) onBecomeActive(s, s.players[p].active!);
  }
}

function afterAllSetup(s: GameState) {
  bootField(s);
  s.players[0].recentDraws = [];
  s.players[1].recentDraws = [];
  const first: Pid = rng(s).chance(0.5) ? 0 : 1;
  s.first = first;
  s.current = first;
  s.opening = true;
  s.turn = 0;
  if (s.mode === "sim") {
    s.phase = "play";
    s.prompt = null;
    startTurn(s, 0);
    return;
  }
  s.phase = "coin";
  s.prompt = {
    type: "coin",
    player: 0,
    title: `${s.names[first]} đi trước. Lượt đầu không rút bài và không nhận thuộc tính.`,
    first,
  };
  s.queue = [];
}

function popSquishy(s: GameState, unit: Unit) {
  if (unit.support !== "squishy") return;
  if (!unit.statuses.some((st) => STATUS_META[st.id].bad)) return;
  unit.statuses = [];
  unit.support = null;
  s.uid += 1;
  s.players[unit.owner].discard.push({ uid: "q" + s.uid, defId: "squishy", kind: "support" });
  log(s, `${cname(unit)} bóp Squishy, gỡ sạch trạng thái.`, "good");
}

function tickStatus(s: GameState, unit: Unit) {
  const bleed = stacks(unit, "bleed");
  if (bleed > 0 && unit.hp > 0) {
    dealDamage(s, {
      src: null,
      target: unit,
      base: 5 * bleed,
      fromAttack: false,
      direct: false,
      beneficiary: foe(unit.owner),
      label: "Chảy máu",
    });
  }
  const burn = stacks(unit, "burn");
  if (unit.hp > 0 && burn > 0) {
    for (let i = 0; i < burn; i++) {
      if (unit.hp <= 0) break;
      if (rng(s).chance(0.6)) {
        dealDamage(s, {
          src: null,
          target: unit,
          base: 30,
          fromAttack: false,
          direct: false,
          beneficiary: foe(unit.owner),
          label: "Bỏng",
        });
      } else log(s, `Bỏng trên ${cname(unit)} không bùng.`);
    }
  }
}

function bringKien(s: GameState, p: Pid) {
  if (!s.kienSlot || s.kienSlot.owner !== p || s.turn < s.kienSlot.appearAtTurn) return;
  const unit = s.kienSlot.unit;
  s.kienSlot = null;
  const pl = s.players[p];
  if (!pl.active) pl.active = unit;
  else if (pl.bench.length < BENCH_MAX) pl.bench.push(unit);
  else {
    const low = [...pl.bench].sort((a, b) => a.hp - b.hp)[0];
    pl.bench = pl.bench.filter((u) => u.uid !== low.uid);
    pl.hand.push({ uid: low.uid, defId: low.defId, kind: "unit" });
    if (low.support) {
      s.uid += 1;
      pl.hand.push({ uid: "h" + s.uid, defId: low.support, kind: "support" });
    }
    pl.bench.push(unit);
    log(s, `${cname(low)} phải về tay để nhường chỗ cho Kiên.`);
  }
  log(s, "Kiên quay lại với 30 HP.", "gold");
}

function startTurn(s: GameState, depth: number) {
  if (s.phase === "over") return;
  if (depth > 4) {
    for (const p of [0, 1] as const) {
      for (const u of unitsOf(s, p)) u.statuses = u.statuses.filter((st) => st.id !== "stun");
    }
  }
  s.turn += 1;
  const p = s.current;
  const pl = s.players[p];
  pl.attacked = false;
  pl.retreated = false;
  pl.supportThisTurn = false;
  pl.drew = false;
  pl.tookEnergy = false;
  pl.immobilized = false;
  pl.thuyUsed = false;
  pl.secret = null;
  bringKien(s, p);
  for (const u of unitsOf(s, p)) popSquishy(s, u);
  withKos(s, () => {
    for (const u of [...unitsOf(s, p)]) if (u.hp > 0) tickStatus(s, u);
  });
  if (s.winner != null) return;
  if (depth <= 4 && pl.active && stacks(pl.active, "stun") > 0) {
    pl.active.statuses = pl.active.statuses.filter((st) => st.id !== "stun");
    log(s, `${pname(s, p)} bị choáng và mất lượt.`, "bad");
    passTurn(s, depth + 1);
    return;
  }
  for (const u of unitsOf(s, p)) if (u.support === "pizza" && u.hp > 0) heal(s, u, 15);
  if (pl.active && stacks(pl.active, "sleep") > 0) {
    pl.immobilized = true;
    log(s, `${cname(pl.active)} đang ngủ, không tấn công hay rút lui được.`, "bad");
  }
  if (pl.armSupportLock) {
    pl.lockSupport = true;
    pl.armSupportLock = false;
    log(s, `${pname(s, p)} không dùng được phụ trợ lượt này.`, "bad");
  }
  if (s.mode === "hotseat" && s.phase === "play") {
    setPrompt(s, {
      type: "pass",
      player: p,
      title: `Lượt của ${pname(s, p)}. Đưa máy sang và không nhìn bài.`,
    });
  }
  const restricted = s.opening && p === s.first;
  valorantPeek(s, p);
  pl.recentDraws = [];
  if (restricted) {
    pl.drew = true;
    pl.tookEnergy = true;
    log(s, `Lượt 1 của ${pname(s, p)}: không rút bài, không nhận thuộc tính.`, "gold");
  } else {
    matrixPeek(s, p);
    historyOffer(s, p);
  }
  for (const u of unitsOf(s, p)) popMagician(s, u);
  for (const side of [0, 1] as const) for (const u of unitsOf(s, side)) u.haoUsed = false;
  checkAe(s, p);
  if (s.turn >= 46 && s.winner == null) {
    s.sudden = true;
    log(s, "Hết giờ. Sân trường siết lại, mỗi thẻ mất 20 HP.", "gold");
    withKos(s, () => {
      for (const side of [0, 1] as const) {
        for (const u of [...unitsOf(s, side)]) {
          if (u.hp > 0) {
            dealDamage(s, {
              src: null,
              target: u,
              base: 20,
              fromAttack: false,
              ignoreEffects: true,
              beneficiary: foe(side),
              label: "Hết giờ",
            });
          }
        }
      }
    });
    s.sudden = false;
  }
}

function passTurn(s: GameState, depth: number) {
  if (s.phase === "over") return;
  const p = s.current;
  const pl = s.players[p];
  if (s.heldCard) {
    pl.hand.push(s.heldCard);
    s.heldCard = null;
    log(s, "Lá vừa bốc vào chỗ chưa lên trận.");
  }
  if (s.pendingEnergy) {
    const host = pl.active ?? pl.bench[0];
    if (host) {
      host.energy.push(s.pendingEnergy);
      log(s, `${cname(host)} nhận ${GLYPH[s.pendingEnergy]}.`);
    }
    s.pendingEnergy = null;
  }
  if (pl.immobilized && pl.active) pl.active.statuses = pl.active.statuses.filter((st) => st.id !== "sleep");
  pl.immobilized = false;
  pl.lockSupport = false;
  pl.secret = null;
  for (const u of unitsOf(s, p)) {
    if (u.shield === 2) u.shield = 1;
    if (u.skipAttack) u.skipAttack = false;
  }
  for (const u of unitsOf(s, foe(p))) if (u.shield === 1) u.shield = 0;
  if (s.toTeLeft > 0) {
    s.toTeLeft -= 1;
    if (s.toTeLeft === 0) log(s, "Tồ tề hết hiệu lực.");
  }
  if (s.opening && p === s.first) s.opening = false;
  s.prompt = null;
  s.queue = [];
  s.pending = null;
  s.current = foe(p);
  startTurn(s, depth);
}

function continueAttack(s: GameState) {
  if (!s.pending || s.phase === "over") return;
  const owner = findUnit(s, s.pending.srcUid)?.player;
  const box: { step: "done" | "wait" } = { step: "done" };
  withKos(s, () => {
    if (s.pending) box.step = runAttack(s, s.pending);
  });
  if (s.winner != null) {
    s.pending = null;
    return;
  }
  if (box.step === "wait" && !s.prompt) box.step = "done";
  if (box.step === "done") {
    if (owner !== undefined) s.players[owner].attacked = true;
    s.pending = null;
  }
}

function targetPrompt(s: GameState, pid: Pid, atk: AttackDef): Prompt {
  const opp = foe(pid);
  if (atk.target === "opp-field") {
    return {
      type: "pick",
      player: pid,
      scope: "target",
      accept: "opp-field",
      title: `${atk.name}: chọn một lá trên sân đối thủ.`,
      cards: unitsOf(s, opp).map((u) => ({ uid: u.uid, label: cname(u), score: 200 - u.hp, sub: `${u.hp} HP` })),
    };
  }
  if (atk.target === "opp-bench") {
    return {
      type: "pick",
      player: pid,
      scope: "target",
      accept: "opp-bench",
      title: `${atk.name}: chọn một lá hàng chờ.`,
      cards: s.players[opp].bench.map((u) => ({ uid: u.uid, label: cname(u), score: 200 - u.hp, sub: `${u.hp} HP` })),
    };
  }
  if (atk.target === "ally-bench") {
    return {
      type: "pick",
      player: pid,
      scope: "target",
      accept: "ally-bench",
      title: `${atk.name}: chọn đồng minh hàng chờ chịu 20 sát thương.`,
      cards: s.players[pid].bench.map((u) => ({ uid: u.uid, label: cname(u), score: u.hp, sub: `${u.hp} HP` })),
    };
  }
  const hand = s.players[pid].hand.filter((c) => c.kind === "unit");
  return {
    type: "pick",
    player: pid,
    scope: "hand",
    title: `${atk.name}: chọn nhân vật trên tay để đổi ra sân.`,
    cards: hand.map((c) => ({ uid: c.uid, label: cardLabel(c.defId), score: UNIT_MAP[c.defId]?.hp ?? 1 })),
  };
}

function needsTarget(s: GameState, pid: Pid, atk: AttackDef): boolean {
  if (atk.target === "opp-field" || atk.target === "opp-bench" || atk.target === "own-hand") return true;
  if (atk.target === "ally-bench") return s.players[pid].bench.length > 0;
  return false;
}

function beginAttack(s: GameState, attackId: string, targetUid?: string) {
  const pid = s.current;
  const gate = canUseAttack(s, pid, attackId);
  if (!gate.ok) {
    log(s, gate.reason, "bad");
    return;
  }
  const active = s.players[pid].active!;
  const atk = attacksOf(active).find((a) => a.id === attackId)!;
  const pending: Pending = { attackId, srcUid: active.uid, targetUid };
  s.pending = pending;
  if (needsTarget(s, pid, atk) && !targetUid) {
    setPrompt(s, targetPrompt(s, pid, atk));
    return;
  }
  continueAttack(s);
}

function sanity(s: GameState) {
  for (const p of [0, 1] as const) {
    const pl = s.players[p];
    if (pl.bench.length > BENCH_MAX) throw new Error("bench overflow");
    const seen = new Set<string>();
    for (const u of unitsOf(s, p)) {
      if (u.hp < 0) throw new Error("negative hp");
      if (u.owner !== p) throw new Error("owner mismatch");
      if (seen.has(u.uid)) throw new Error("duplicate unit");
      seen.add(u.uid);
    }
  }
}

function reduce(s: GameState, action: Action) {
  if (s.phase === "over") return;
  switch (action.type) {
    case "ACK": {
      if (s.prompt?.type === "coin") {
        s.prompt = null;
        s.queue = [];
        s.phase = "play";
        startTurn(s, 0);
        return;
      }
      if (s.prompt?.type === "pass" && s.afterPass === "setup") {
        s.afterPass = null;
        s.prompt = { type: "setup", player: 1, title: "Người chơi 2, chọn nhân vật ra sân. Bấm xác nhận khi đã có lá hoạt động." };
        return;
      }
      if (s.prompt?.type === "pass") {
        s.prompt = null;
        shiftPrompt(s);
      }
      return;
    }
    case "CANCEL": {
      if (!s.pending || s.pending.stage) return;
      if (!s.prompt || !["pick", "rps"].includes(s.prompt.type)) return;
      s.pending = null;
      s.prompt = null;
      shiftPrompt(s);
      log(s, "Đã hủy chiêu.");
      return;
    }
    case "SETUP_PLAY": {
      if (s.prompt?.type !== "setup") return;
      const p = s.prompt.player;
      const pl = s.players[p];
      if (!pl.active) placeFromHand(s, p, action.uid, "active", false);
      else placeFromHand(s, p, action.uid, "bench", false);
      return;
    }
    case "SETUP_RETURN": {
      if (s.prompt?.type !== "setup") return;
      returnToHand(s, s.prompt.player, action.uid);
      return;
    }
    case "SETUP_CONFIRM": {
      if (s.prompt?.type !== "setup") return;
      const p = s.prompt.player;
      if (!s.players[p].active) {
        log(s, "Hãy chọn một nhân vật làm thẻ hoạt động.", "bad");
        return;
      }
      if (s.mode === "hotseat" && p === 0) {
        s.prompt = { type: "pass", player: 1, title: "Đưa máy cho Người chơi 2. Không nhìn bài của họ." };
        s.afterPass = "setup";
        return;
      }
      s.prompt = null;
      afterAllSetup(s);
      return;
    }
    case "PICK": {
      const pr = s.prompt;
      if (!pr) return;
      if (pr.type === "attach") {
        const found = findUnit(s, action.uid);
        if (!found || found.player !== pr.player || !s.pendingEnergy) return;
        found.unit.energy.push(s.pendingEnergy);
        log(s, `${cname(found.unit)} gắn ${GLYPH[s.pendingEnergy]} ${SYM_NAME[s.pendingEnergy]}.`, "good");
        s.pendingEnergy = null;
        s.prompt = null;
        shiftPrompt(s);
        return;
      }
      if (pr.type === "promote") {
        const pl = s.players[pr.player];
        const b = pl.bench.find((u) => u.uid === action.uid);
        if (!b) return;
        pl.bench = pl.bench.filter((u) => u.uid !== b.uid);
        pl.active = b;
        onBecomeActive(s, b);
        log(s, `${cname(b)} bước ra thay.`, "good");
        s.prompt = null;
        shiftPrompt(s);
        return;
      }
      if (pr.type === "pick") {
        s.prompt = null;
        if (pr.scope === "ae") {
          removeBenchNoPoint(s, action.uid);
          shiftPrompt(s);
          return;
        }
        if (pr.scope === "history") {
          takeDiscard(s, pr.player, action.uid);
          shiftPrompt(s);
          return;
        }
        if (s.pending) {
          s.pending.choiceUid = action.uid;
          s.pending.targetUid = action.uid;
          continueAttack(s);
          if (s.winner == null && !s.prompt) shiftPrompt(s);
        } else shiftPrompt(s);
        return;
      }
      return;
    }
    case "RPS": {
      if (s.prompt?.type !== "rps" || !s.pending) return;
      s.prompt = null;
      s.pending.rps = action.pick;
      continueAttack(s);
      if (s.winner == null && !s.prompt) shiftPrompt(s);
      return;
    }
    case "PLAY_UNIT": {
      if (s.prompt?.type === "deploy") {
        const p = s.prompt.player;
        s.prompt = null;
        placeFromHand(s, p, action.uid, "active", true);
        if (!s.players[p].active) {
          s.prompt = { type: "deploy", player: p, title: `${pname(s, p)} phải đưa một nhân vật ra sân.` };
          return;
        }
        if (!s.prompt) shiftPrompt(s);
        return;
      }
      if (s.prompt || s.phase !== "play") return;
      const p = s.current;
      const pl = s.players[p];
      if (!pl.active) placeFromHand(s, p, action.uid, "active", true);
      else if (pl.bench.length < BENCH_MAX) placeFromHand(s, p, action.uid, "bench", true);
      return;
    }
    case "PLAY_SUPPORT": {
      if (s.prompt || s.phase !== "play" || s.pending) return;
      playSupport(s, s.current, action.uid, action.target);
      return;
    }
    case "RETREAT": {
      const gate = canRetreat(s, s.current);
      if (!gate.ok) {
        log(s, gate.reason, "bad");
        return;
      }
      withKos(s, () => retreat(s, s.current, action.uid, false));
      return;
    }
    case "ATTACK": {
      if (s.prompt || s.pending || s.phase !== "play") return;
      beginAttack(s, action.attackId, action.targetUid);
      return;
    }
    case "DRAW_PILE": {
      if (s.phase !== "play" || s.prompt || s.pending) return;
      const pl = s.players[s.current];
      if (pl.drew || s.heldCard) return;
      if (!pl.deck.length) {
        pl.drew = true;
        log(s, `${pname(s, s.current)} hết bài để rút.`);
        return;
      }
      const card = pl.deck.shift()!;
      pl.taken += 1;
      pl.recentDraws.push(cardName(card.defId));
      pl.drew = true;
      s.heldCard = card;
      log(s, `${pname(s, s.current)} bốc 1 lá.`);
      return;
    }
    case "ENERGY_PILE": {
      if (s.phase !== "play" || s.prompt || s.pending) return;
      const pl = s.players[s.current];
      if (pl.tookEnergy || s.pendingEnergy) return;
      ensureEnergy(s);
      const sym = s.energyDeck.shift();
      pl.tookEnergy = true;
      if (!sym) {
        log(s, "Hết thuộc tính để bốc.");
        return;
      }
      s.pendingEnergy = sym;
      log(s, `${pname(s, s.current)} bốc ${GLYPH[sym]} ${SYM_NAME[sym]}.`);
      return;
    }
    case "STASH_HELD": {
      if (s.phase !== "play" || s.prompt || s.pending || !s.heldCard) return;
      s.players[s.current].hand.push(s.heldCard);
      log(s, "Lá vừa bốc vào chỗ chưa lên trận.");
      s.heldCard = null;
      return;
    }
    case "GIVE_HELD": {
      if (s.phase !== "play" || s.prompt || s.pending || !s.heldCard) return;
      const card = s.heldCard;
      if (card.kind !== "support") {
        log(s, "Nhân vật chỉ đưa vào chỗ chưa lên trận.", "bad");
        return;
      }
      const pl = s.players[s.current];
      s.heldCard = null;
      pl.hand.push(card);
      const ok = playSupport(s, s.current, card.uid, action.uid);
      if (!ok) {
        const i = pl.hand.findIndex((c) => c.uid === card.uid);
        if (i >= 0) {
          const [back] = pl.hand.splice(i, 1);
          s.heldCard = back;
        }
      }
      return;
    }
    case "ATTACH_ENERGY": {
      if (s.phase !== "play" || s.prompt || s.pending || !s.pendingEnergy) return;
      const found = findUnit(s, action.uid);
      if (!found || found.player !== s.current || found.unit.hp <= 0) return;
      found.unit.energy.push(s.pendingEnergy);
      log(s, `${cname(found.unit)} gắn ${GLYPH[s.pendingEnergy]} ${SYM_NAME[s.pendingEnergy]}.`, "good");
      s.pendingEnergy = null;
      return;
    }
    case "END_TURN": {
      if (s.phase !== "play" || s.pending) return;
      if (s.prompt && s.prompt.type !== "attach") return;
      if (s.prompt?.type === "attach") {
        const host = s.players[s.current].active ?? s.players[s.current].bench[0];
        if (host && s.pendingEnergy) {
          host.energy.push(s.pendingEnergy);
          log(s, `${cname(host)} gắn ${GLYPH[s.pendingEnergy]}.`);
        }
        s.pendingEnergy = null;
        s.prompt = null;
        shiftPrompt(s);
        if (s.prompt) return;
      }
      passTurn(s, 0);
      return;
    }
    default:
      return;
  }
}

export function createMatch(opts: MatchOpts): GameState {
  const names = opts.names ?? (opts.mode === "hotseat" ? ["Người chơi 1", "Người chơi 2"] : opts.mode === "sim" ? ["P1", "P2"] : ["Bạn", "Máy"]);
  const s: GameState = {
    mode: opts.mode,
    seed: (opts.seed ?? Math.floor(Math.random() * 1_000_000_000)) >>> 0,
    seq: 1,
    uid: 1,
    turn: 0,
    current: 0,
    first: 0,
    opening: true,
    phase: "setup",
    players: [emptyPlayer(), emptyPlayer()],
    energyDeck: [],
    binder: [],
    heldCard: null,
    pendingEnergy: null,
    prompt: null,
    queue: [],
    pending: null,
    log: [],
    winner: null,
    winReason: "",
    toTeUsed: false,
    toTeLeft: 0,
    names,
    lastAttack: [null, null],
    kienSpent: false,
    kienSlot: null,
    koQueue: [],
    koLock: 0,
    sudden: false,
    fxTick: 1,
    afterPass: null,
    delayStart: false,
  };
  const cards = opts.binder?.length === 20 ? opts.binder : PRESET_BINDER;
  const energies = energiesFromBinder(cards);
  s.binder = energies.length ? energies : ["circle"];
  s.energyDeck = rng(s).shuffle(s.binder);
  s.players[0].deck = rng(s).shuffle(makeDeck(s, opts.deck0));
  s.players[1].deck = rng(s).shuffle(makeDeck(s, opts.deck1));
  drawOpening(s, 0);
  drawOpening(s, 1);
  if (opts.mode === "sim" || opts.mode === "ai") autoSetup(s, 1);
  if (opts.mode === "sim") {
    autoSetup(s, 0);
    afterAllSetup(s);
    return s;
  }
  s.prompt = {
    type: "setup",
    player: 0,
    title: "Chọn nhân vật ra sân. Lá đầu tiên là thẻ hoạt động, tối đa 3 lá hàng chờ.",
  };
  log(s, "Bài đã xáo. Hãy dựng sân.", "gold");
  return s;
}

export function apply(state: GameState, action: Action): GameState {
  const s = structuredClone(state);
  reduce(s, action);
  sanity(s);
  s.seq += 1;
  return s;
}
