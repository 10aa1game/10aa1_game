import { SUPPORT_MAP, TAG_MAP, UNIT_MAP } from "./cards";
import {
  BENCH_MAX,
  GLYPH,
  STATUS_META,
  WIN_POINTS,
  foe,
  type AttackDef,
  type CardInst,
  type GameState,
  type Pid,
  type PlayerState,
  type Prompt,
  type StatusId,
  type Sym,
  type Tone,
  type Unit,
} from "./types";

export function rng(s: GameState) {
  let seed = s.seed >>> 0;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const v = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    s.seed = seed;
    return v;
  };
  return {
    next,
    int(n: number) {
      return Math.floor(next() * n);
    },
    chance(p: number) {
      return next() < p;
    },
    pick<T>(arr: readonly T[]): T {
      return arr[Math.floor(next() * arr.length)];
    },
    shuffle<T>(arr: readonly T[]): T[] {
      const b = [...arr];
      for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = b[i];
        b[i] = b[j];
        b[j] = tmp;
      }
      return b;
    },
  };
}

export function log(s: GameState, text: string, tone: Tone = "info") {
  s.fxTick += 1;
  s.log.push({ id: s.fxTick, text, tone });
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}

export function unitDef(id: string) {
  return UNIT_MAP[id];
}

export function supportDef(id: string) {
  return SUPPORT_MAP[id];
}

export function cname(unit: Unit): string {
  return UNIT_MAP[unit.defId]?.name ?? "Thẻ";
}

export function cardName(defId: string): string {
  return UNIT_MAP[defId]?.name ?? SUPPORT_MAP[defId]?.name ?? defId;
}

export function hasTag(unit: Unit, tag: string): boolean {
  return UNIT_MAP[unit.defId]?.tags.includes(tag) ?? false;
}

export function attacksOf(unit: Unit): AttackDef[] {
  const id = unit.copiedDefId ?? unit.defId;
  return UNIT_MAP[id]?.attacks ?? [];
}

export function canPay(energy: readonly Sym[], cost: readonly Sym[]): boolean {
  const pool = [...energy];
  let circles = 0;
  for (const c of cost) {
    if (c === "circle") {
      circles += 1;
      continue;
    }
    const i = pool.indexOf(c);
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return pool.length >= circles;
}

export function stacks(unit: Unit, id: StatusId): number {
  return unit.statuses.find((st) => st.id === id)?.stacks ?? 0;
}

export function findUnit(s: GameState, uid: string): { unit: Unit; player: Pid; zone: "active" | "bench" } | null {
  for (const p of [0, 1] as const) {
    const pl = s.players[p];
    if (pl.active?.uid === uid) return { unit: pl.active, player: p, zone: "active" };
    const b = pl.bench.find((u) => u.uid === uid);
    if (b) return { unit: b, player: p, zone: "bench" };
  }
  return null;
}

export function alive(s: GameState, uid: string): Unit | null {
  const f = findUnit(s, uid);
  if (!f || f.unit.hp <= 0) return null;
  return f.unit;
}

export function unitsOf(s: GameState, p: Pid): Unit[] {
  const pl = s.players[p];
  return [...(pl.active ? [pl.active] : []), ...pl.bench];
}

export function pname(s: GameState, p: Pid): string {
  return s.names[p];
}

export function setPrompt(s: GameState, p: Prompt) {
  if (s.phase === "over") return;
  if (!s.prompt) s.prompt = p;
  else s.queue.push(p);
}

export function shiftPrompt(s: GameState) {
  if (s.phase === "over") {
    s.prompt = null;
    s.queue = [];
    return;
  }
  s.prompt = s.queue.shift() ?? null;
}

export function accuracy(unit: Unit): number {
  let a = 0.85;
  if (unit.support === "notebook") a += 0.2;
  if (unit.support === "glasses") a += 0.1;
  return Math.min(1, a);
}

export function retreatCost(unit: Unit): number {
  if (hasTag(unit, "pilot")) return 0;
  if (unit.support === "ipad") return 0;
  return 1;
}

function refillEnergy(s: GameState) {
  if (s.energyDeck.length >= 8 || !s.binder.length) return;
  s.energyDeck.push(...rng(s).shuffle(s.binder));
}

export function makeUnit(card: CardInst, owner: Pid): Unit {
  const d = UNIT_MAP[card.defId];
  return {
    uid: card.uid,
    defId: card.defId,
    owner,
    hp: d.hp,
    maxHp: d.hp,
    energy: [],
    support: null,
    statuses: [],
    rooted: false,
    dodgeReady: false,
    magicianPending: false,
    booted: false,
    skipAttack: false,
    returnGuard: false,
    haoOn: false,
    haoUsed: false,
    copiedDefId: null,
    shield: 0,
  };
}

export function emptyPlayer(): PlayerState {
  return {
    deck: [],
    hand: [],
    discard: [],
    active: null,
    bench: [],
    points: 0,
    aeUsed: false,
    historyCount: 0,
    supportThisTurn: false,
    attacked: false,
    retreated: false,
    immobilized: false,
    thuyUsed: false,
    lockSupport: false,
    armSupportLock: false,
    recentDraws: [],
    secret: null,
    taken: 0,
    drew: false,
    tookEnergy: false,
  };
}

function takeHand(pl: PlayerState, uid: string): CardInst | null {
  const i = pl.hand.findIndex((c) => c.uid === uid);
  if (i < 0) return null;
  const [c] = pl.hand.splice(i, 1);
  return c;
}

export function bootUnit(s: GameState, unit: Unit) {
  if (unit.booted) return;
  unit.booted = true;
  if (hasTag(unit, "m150")) unit.dodgeReady = true;
  if (hasTag(unit, "magician")) unit.magicianPending = true;
  if (hasTag(unit, "bancansu")) {
    const extra = unit.support === "classbook" ? 1 : 0;
    const foeA = s.players[foe(unit.owner)].active;
    if (foeA) {
      addStatus(s, foeA, "intimidate", 1 + extra);
      log(s, `${cname(unit)} vào sân, gây ${1 + extra} Hăm dọa.`, "bad");
    }
  } else if (unit.support === "classbook") {
    log(s, "Sổ đầu bài chỉ hợp với Ban cán sự.");
  }
  checkToTe(s);
}

export function onBecomeActive(s: GameState, unit: Unit) {
  if (hasTag(unit, "m150")) unit.dodgeReady = true;
  if (unit.returnGuard) {
    addStatus(s, unit, "guard", 1);
    unit.returnGuard = false;
    log(s, `${cname(unit)} quay lại và nhận Miễn thương.`, "good");
  }
}

export function placeFromHand(s: GameState, p: Pid, uid: string, slot: "active" | "bench", boot: boolean): boolean {
  const pl = s.players[p];
  const card = pl.hand.find((c) => c.uid === uid);
  if (!card || card.kind !== "unit") return false;
  if (slot === "active" && pl.active) return false;
  if (slot === "bench" && (pl.bench.length >= BENCH_MAX || !pl.active)) return false;
  takeHand(pl, uid);
  const unit = makeUnit(card, p);
  if (slot === "active") {
    pl.active = unit;
    if (boot) {
      bootUnit(s, unit);
      onBecomeActive(s, unit);
    }
  } else {
    pl.bench.push(unit);
    if (boot) bootUnit(s, unit);
  }
  if (boot) checkAe(s, p);
  return true;
}

export function returnToHand(s: GameState, p: Pid, uid: string): boolean {
  const pl = s.players[p];
  let unit: Unit | null = null;
  if (pl.active?.uid === uid) {
    unit = pl.active;
    pl.active = null;
  } else {
    const i = pl.bench.findIndex((u) => u.uid === uid);
    if (i >= 0) unit = pl.bench.splice(i, 1)[0];
  }
  if (!unit) return false;
  pl.hand.push({ uid: unit.uid, defId: unit.defId, kind: "unit" });
  return true;
}

export function drawCards(s: GameState, p: Pid, n: number, quiet = false): CardInst[] {
  const pl = s.players[p];
  const got: CardInst[] = [];
  for (let i = 0; i < n && pl.deck.length; i++) {
    const c = pl.deck.shift()!;
    pl.hand.push(c);
    pl.taken += 1;
    pl.recentDraws.push(cardName(c.defId));
    got.push(c);
  }
  if (!quiet && got.length) log(s, `${pname(s, p)} bốc ${got.length} lá.`);
  else if (!quiet && n > 0 && !got.length) log(s, `${pname(s, p)} hết bài để rút.`);
  return got;
}

export function mill(s: GameState, p: Pid, n: number) {
  const pl = s.players[p];
  let k = 0;
  for (let i = 0; i < n && pl.deck.length; i++) {
    pl.discard.push(pl.deck.shift()!);
    k += 1;
  }
  if (k) log(s, `Hủy ${k} lá trên cùng của ${pname(s, p)}.`, "bad");
  return k;
}

export function heal(s: GameState, unit: Unit, amount: number) {
  if (amount <= 0 || unit.hp <= 0) return 0;
  const before = unit.hp;
  unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  const got = unit.hp - before;
  if (got > 0) log(s, `${cname(unit)} hồi ${got} HP (${unit.hp}).`, "heal");
  return got;
}

export function addStatus(s: GameState, unit: Unit, id: StatusId, n: number): boolean {
  if (n <= 0 || unit.hp <= 0) return false;
  const meta = STATUS_META[id];
  if (meta.bad && unit.shield === 1 && s.current !== unit.owner) {
    log(s, `${cname(unit)} đỡ hiệu ứng ${meta.name}.`, "good");
    return false;
  }
  const cur = unit.statuses.find((st) => st.id === id);
  if (id === "sleep" || id === "stun") {
    if (cur) cur.stacks = 1;
    else unit.statuses.push({ id, stacks: 1 });
  } else if (cur) cur.stacks += n;
  else unit.statuses.push({ id, stacks: n });
  log(s, `${cname(unit)} dính ${meta.name}${n > 1 ? ` ×${n}` : ""}.`, meta.bad ? "bad" : "good");
  if (id === "sleep") coderDreams(s, unit);
  return true;
}

function coderDreams(s: GameState, unit: Unit) {
  if (unit.hp <= 0) return;
  const coder = unitsOf(s, foe(unit.owner)).find((u) => u.hp > 0 && hasTag(u, "coder"));
  if (!coder) return;
  dealDamage(s, {
    src: null,
    target: unit,
    base: 20,
    fromAttack: false,
    direct: false,
    ignoreEffects: true,
    beneficiary: coder.owner,
    label: "Coder",
  });
}

export function clearNegative(unit: Unit) {
  unit.statuses = unit.statuses.filter((st) => !STATUS_META[st.id].bad);
}

export function clearAllStatus(unit: Unit) {
  unit.statuses = [];
}

function award(s: GameState, p: Pid, pts: number) {
  if (s.phase === "over" || pts <= 0) return;
  s.players[p].points += pts;
  log(s, `${pname(s, p)} nhận ${pts} điểm (tổng ${s.players[p].points}).`, "gold");
  if (s.players[p].points >= WIN_POINTS) {
    s.winner = p;
    s.phase = "over";
    s.winReason = "Đủ 3 điểm";
    s.prompt = null;
    s.queue = [];
    s.pending = null;
  }
}

function rubikTransfer(s: GameState, unit: Unit) {
  if (unit.support !== "rubik" || !hasTag(unit, "rubik")) return;
  const allies = unitsOf(s, unit.owner).filter((u) => u.uid !== unit.uid && u.hp > 0);
  if (!allies.length || !unit.energy.length) return;
  const moved = unit.energy.splice(0, 2);
  allies[0].energy.push(...moved);
  log(s, `Rubik chuyển ${moved.map((x) => GLYPH[x]).join("")} sang ${cname(allies[0])}.`, "good");
}

export function discardUnit(s: GameState, unit: Unit) {
  const pl = s.players[unit.owner];
  if (pl.active?.uid === unit.uid) pl.active = null;
  else pl.bench = pl.bench.filter((u) => u.uid !== unit.uid);
  pl.discard.push({ uid: unit.uid, defId: unit.defId, kind: "unit" });
  if (unit.support) {
    s.uid += 1;
    pl.discard.push({ uid: "s" + s.uid, defId: unit.support, kind: "support" });
  }
}

function removeFromField(s: GameState, unit: Unit) {
  const pl = s.players[unit.owner];
  if (pl.active?.uid === unit.uid) pl.active = null;
  else pl.bench = pl.bench.filter((u) => u.uid !== unit.uid);
}

export function resolveKo(s: GameState, uid: string, beneficiary: Pid) {
  if (s.phase === "over") return;
  const found = findUnit(s, uid);
  if (!found || found.unit.hp > 0) return;
  const unit = found.unit;
  if (unit.defId === "kien" && !s.kienSpent) {
    s.kienSpent = true;
    unit.hp = 30;
    unit.skipAttack = true;
    unit.statuses = [];
    unit.rooted = false;
    unit.haoOn = false;
    unit.shield = 0;
    removeFromField(s, unit);
    s.kienSlot = { unit, owner: unit.owner, appearAtTurn: s.turn + 1 };
    log(s, "Kiên rời sân. Đầu lượt kế cậu quay lại với 30 HP và không tấn công được lượt đó.", "gold");
    const pl = s.players[unit.owner];
    if (!pl.active) {
      if (pl.bench.length) {
        setPrompt(s, { type: "promote", player: unit.owner, title: "Kiên rời sân. Chọn thẻ ra thay.", accept: "ally-bench" });
      } else {
        s.winner = beneficiary;
        s.phase = "over";
        s.winReason = "Không còn thẻ trên sân";
      }
    }
    return;
  }
  rubikTransfer(s, unit);
  const pts = UNIT_MAP[unit.defId]?.points ?? 1;
  log(s, `${cname(unit)} bị hạ gục.`, "gold");
  discardUnit(s, unit);
  award(s, beneficiary, pts);
  if (s.winner != null) return;
  const pl = s.players[unit.owner];
  if (!pl.active) {
    if (pl.bench.length) {
      setPrompt(s, {
        type: "promote",
        player: unit.owner,
        title: `${pname(s, unit.owner)} chọn thẻ ra thay.`,
        accept: "ally-bench",
      });
    } else {
      s.winner = beneficiary;
      s.phase = "over";
      s.winReason = "Không còn thẻ trên sân";
      s.prompt = null;
      s.queue = [];
      s.pending = null;
    }
  }
}

export function flushKos(s: GameState) {
  if (s.koLock > 0) return;
  let guard = 0;
  while (s.koQueue.length && guard++ < 12 && s.phase !== "over") {
    const job = s.koQueue.shift()!;
    resolveKo(s, job.uid, job.beneficiary);
  }
}

export function withKos(s: GameState, fn: () => void) {
  s.koLock += 1;
  try {
    fn();
  } finally {
    s.koLock -= 1;
    if (s.koLock === 0) flushKos(s);
  }
}

export interface Hit {
  src: Unit | null;
  target: Unit;
  base: number;
  direct?: boolean;
  aoe?: boolean;
  fromAttack?: boolean;
  ignoreEffects?: boolean;
  beneficiary?: Pid;
  capHp?: number;
  noReflect?: boolean;
  noQueue?: boolean;
  label?: string;
  onConnect?: () => void;
}

function modifiedAmount(s: GameState, src: Unit | null, target: Unit, base: number): number {
  let d = base;
  if (src?.support === "gloves") d += 10;
  if (src && src.support === "chessboard" && UNIT_MAP[src.defId]?.tier === "ed") d += 20;
  if (src && hasTag(src, "rubik")) {
    const face = rng(s).int(6) + 1;
    d += face;
    log(s, `${cname(src)} tung xúc xắc: ${face}.`);
  }
  const inti = src ? stacks(src, "intimidate") : 0;
  d *= 1 - Math.min(0.8, 0.05 * inti);
  d *= 1 + Math.min(0.8, 0.1 * stacks(target, "weaken"));
  d *= 1 - Math.min(0.6, 0.1 * stacks(target, "guard"));
  return Math.max(0, Math.round(d));
}

function applyHp(
  s: GameState,
  target: Unit,
  amount: number,
  beneficiary: Pid,
  capHp?: number,
  noQueue?: boolean,
) {
  if (amount <= 0 || target.hp <= 0) return 0;
  const before = target.hp;
  let hp = before - amount;
  if (s.toTeLeft > 0 && !s.sudden && hp <= 0) {
    hp = 1;
    log(s, "Tồ tề chặn kết liễu.", "gold");
  }
  if (capHp !== undefined && before > capHp && hp < capHp) hp = capHp;
  target.hp = Math.max(0, hp);
  const dealt = before - target.hp;
  if (target.hp <= 0 && !noQueue) s.koQueue.push({ uid: target.uid, beneficiary });
  return dealt;
}

export function grantPoints(s: GameState, p: Pid, pts: number) {
  award(s, p, pts);
}

export function dealDamage(s: GameState, hit: Hit): "hit" | "miss" {
  const target = alive(s, hit.target.uid) ?? (hit.target.hp > 0 ? hit.target : null);
  if (!target) return "miss";
  const src = hit.src;
  const beneficiary = hit.beneficiary ?? src?.owner ?? foe(target.owner);
  const fromAttack = hit.fromAttack !== false;
  if (fromAttack && target.shield === 1 && s.current !== target.owner) {
    log(s, `${cname(target)} đỡ trọn đòn.`, "good");
    return "miss";
  }
  if (fromAttack && !hit.ignoreEffects) {
    if (hit.direct !== false && !hit.aoe && hasTag(target, "m150") && target.dodgeReady) {
      target.dodgeReady = false;
      log(s, `${cname(target)} né đòn trực tiếp đầu tiên.`, "good");
      return "miss";
    }
    if (hasTag(target, "faker") && rng(s).chance(0.15)) {
      log(s, `${cname(target)} né như Faker.`, "good");
      return "miss";
    }
  }
  const amount = hit.ignoreEffects ? Math.max(0, Math.round(hit.base)) : modifiedAmount(s, src, target, hit.base);
  let toTarget = amount;
  const activeHao =
    target.haoOn &&
    !target.haoUsed &&
    !hit.ignoreEffects &&
    s.players[target.owner].active?.uid === target.uid;
  if (activeHao) {
    const ally = [...s.players[target.owner].bench].sort((a, b) => b.hp - a.hp)[0];
    const transfer = ally ? Math.floor(amount * 0.3) : 0;
    toTarget = amount - transfer;
    if (transfer > 0 && ally) {
      const d = applyHp(s, ally, transfer, beneficiary);
      if (d > 0) log(s, `${cname(target)} chuyển ${d} sát thương sang ${cname(ally)}.`, "dmg");
    }
    if (src && !hit.noReflect) {
      const back = Math.floor(hit.base * 0.25);
      if (back > 0 && src.hp > 0) {
        const d = applyHp(s, src, back, target.owner);
        if (d > 0) log(s, `Phản ${d} sát thương gốc về ${cname(src)}.`, "dmg");
      }
      addStatus(s, src, "intimidate", 1);
    }
    target.haoUsed = true;
  }
  const dealt = applyHp(s, target, toTarget, beneficiary, hit.capHp, hit.noQueue);
  if (dealt > 0) log(s, `${hit.label ?? cname(src ?? target)} gây ${dealt} sát thương lên ${cname(target)} (còn ${Math.max(0, target.hp)}).`, "dmg");
  else if (toTarget > 0 && target.hp > 0) log(s, `${cname(target)} không mất máu.`, "info");

  if (!hit.ignoreEffects && src && hasTag(src, "thuy") && !s.players[src.owner].thuyUsed && target.hp > 0) {
    s.players[src.owner].thuyUsed = true;
    const extra = applyHp(s, target, 10, beneficiary, hit.capHp, hit.noQueue);
    if (extra > 0) log(s, `Hs Cô Thúy cộng ${extra} sát thương chuẩn.`, "dmg");
  }
  if (dealt > 0) hit.onConnect?.();
  if (!hit.noReflect && !hit.ignoreEffects && target.support === "blanket" && target.hp > 0 && src && src.hp > 0 && dealt > 0) {
    const ref = Math.floor(dealt / 6);
    if (ref > 0) {
      const d = applyHp(s, src, ref, target.owner);
      if (d > 0) log(s, `Chăn phản ${d} sát thương.`, "dmg");
    }
  }
  if (s.koLock === 0) flushKos(s);
  return dealt > 0 || toTarget === 0 ? "hit" : target.hp <= 0 ? "hit" : "hit";
}

export function strike(
  s: GameState,
  src: Unit,
  target: Unit,
  base: number,
  opt?: Partial<Hit> & { acc?: boolean },
): "hit" | "miss" {
  const acc = opt?.acc !== false;
  const direct = opt?.direct !== false && !opt?.aoe;
  if (acc && !rng(s).chance(accuracy(src))) {
    log(s, `${cname(src)} đánh trượt ${cname(target)}.`, "bad");
    if (hasTag(src, "trex")) {
      dealDamage(s, {
        src,
        target,
        base,
        direct,
        fromAttack: true,
        ignoreEffects: true,
        beneficiary: opt?.beneficiary,
        capHp: opt?.capHp,
        noQueue: opt?.noQueue,
        noReflect: true,
        label: "Đòn 2",
        onConnect: opt?.onConnect,
      });
      return "hit";
    }
    return "miss";
  }
  const res = dealDamage(s, {
    src,
    target,
    base,
    direct,
    aoe: opt?.aoe,
    fromAttack: true,
    ignoreEffects: false,
    beneficiary: opt?.beneficiary,
    capHp: opt?.capHp,
    noQueue: opt?.noQueue,
    label: cname(src),
    onConnect: opt?.onConnect,
  });
  const still = alive(s, target.uid);
  if (still && hasTag(src, "trex")) {
    dealDamage(s, {
      src,
      target: still,
      base,
      direct,
      fromAttack: true,
      ignoreEffects: true,
      beneficiary: opt?.beneficiary,
      capHp: opt?.capHp,
      noQueue: opt?.noQueue,
      noReflect: true,
      label: `${cname(src)} đòn 2`,
      onConnect: opt?.onConnect,
    });
  }
  return res;
}

export function finishOff(s: GameState, target: Unit, beneficiary: Pid, reason: string) {
  if (target.hp <= 0) return;
  if (target.shield === 1 && s.current !== target.owner) {
    log(s, `${cname(target)} đỡ đòn kết liễu.`, "good");
    return;
  }
  if (s.toTeLeft > 0 && !s.sudden) {
    target.hp = 1;
    log(s, `${reason} bị Tồ tề chặn.`, "gold");
    return;
  }
  log(s, reason, "gold");
  target.hp = 0;
  s.koQueue.push({ uid: target.uid, beneficiary });
  if (s.koLock === 0) flushKos(s);
}

export function checkToTe(s: GameState) {
  if (s.toTeUsed) return;
  const any = [...unitsOf(s, 0), ...unitsOf(s, 1)].some((u) => hasTag(u, "tote"));
  if (!any) return;
  s.toTeUsed = true;
  s.toTeLeft = 3;
  log(s, "Tồ tề: trong 3 lượt, không ai kết liễu được ai.", "gold");
}

export function checkAe(s: GameState, p: Pid) {
  const pl = s.players[p];
  if (pl.aeUsed || s.phase === "over") return;
  const mine = unitsOf(s, p);
  if (mine.length < 4 || !mine.some((u) => hasTag(u, "ae"))) return;
  const bench = s.players[foe(p)].bench.filter((u) => u.hp > 0);
  if (!bench.length) return;
  pl.aeUsed = true;
  setPrompt(s, {
    type: "pick",
    player: p,
    scope: "ae",
    title: "Ae xã đoàn: chọn một thẻ hàng chờ của đối thủ để loại (không tính điểm).",
    cards: bench.map((u) => ({ uid: u.uid, label: cname(u), score: u.hp, sub: `${u.hp} HP` })),
  });
}

export function popMagician(s: GameState, unit: Unit) {
  if (!unit.magicianPending) return;
  unit.magicianPending = false;
  const foeA = s.players[foe(unit.owner)].active;
  if (foeA && foeA.energy.length) {
    const sym = foeA.energy.pop()!;
    log(s, `Ảo thuật gia hủy 1 ${GLYPH[sym]} trên ${cname(foeA)}.`, "bad");
  } else log(s, "Ảo thuật gia không thấy thuộc tính nào để hủy.");
}

export function retreat(s: GameState, p: Pid, benchUid: string, free: boolean): boolean {
  const pl = s.players[p];
  const active = pl.active;
  if (!active) return false;
  if (active.rooted) {
    log(s, `${cname(active)} bị khóa chân.`, "bad");
    return false;
  }
  if (pl.immobilized) {
    log(s, `${cname(active)} đang bất động.`, "bad");
    return false;
  }
  const idx = pl.bench.findIndex((u) => u.uid === benchUid);
  if (idx < 0) return false;
  const cost = free ? 0 : retreatCost(active);
  if (active.energy.length < cost) {
    log(s, "Không đủ thuộc tính để rút lui.", "bad");
    return false;
  }
  if (cost > 0) {
    const spent = active.energy.pop()!;
    log(s, `${cname(active)} trả ${GLYPH[spent]} để rút lui.`);
  }
  const next = pl.bench[idx];
  pl.bench[idx] = active;
  pl.active = next;
  active.haoOn = false;
  active.rooted = false;
  if (hasTag(active, "roblox")) active.returnGuard = true;
  const chess = unitsOf(s, foe(p)).find((u) => hasTag(u, "chess") && u.hp > 0);
  if (chess) {
    dealDamage(s, {
      src: chess,
      target: active,
      base: 10,
      direct: true,
      fromAttack: true,
      beneficiary: chess.owner,
      label: "Chess kid",
    });
  }
  if (s.players[p].active?.uid === next.uid) onBecomeActive(s, next);
  pl.retreated = true;
  log(s, `${cname(next)} bước ra sân.`, "good");
  return true;
}

export function stealOptions(s: GameState, owner: Pid) {
  const opp = s.players[foe(owner)];
  const cards: { uid: string; label: string; score: number; sub?: string; from: "hand" | "unit"; host?: string }[] = [];
  for (const c of opp.hand) {
    if (c.kind !== "support") continue;
    const d = SUPPORT_MAP[c.defId];
    if (!d?.stealable) continue;
    cards.push({ uid: c.uid, label: d.name, score: 2, sub: "trên tay", from: "hand" });
  }
  for (const u of unitsOf(s, foe(owner))) {
    if (u.support && SUPPORT_MAP[u.support]?.stealable) {
      cards.push({
        uid: "sup:" + u.uid,
        label: SUPPORT_MAP[u.support].name,
        score: 3,
        sub: `đang đeo trên ${cname(u)}`,
        from: "unit",
        host: u.uid,
      });
    }
  }
  return cards;
}

export function giveStolen(s: GameState, thief: Pid, uid: string): boolean {
  const opt = stealOptions(s, thief).find((c) => c.uid === uid);
  if (!opt) return false;
  const opp = s.players[foe(thief)];
  const mine = s.players[thief];
  if (opt.from === "hand") {
    const card = takeHand(opp, uid);
    if (!card) return false;
    mine.hand.push(card);
    log(s, `${pname(s, thief)} cướp ${cardName(card.defId)}.`, "good");
    return true;
  }
  const host = findUnit(s, opt.host ?? "");
  if (!host?.unit.support) return false;
  const defId = host.unit.support;
  host.unit.support = null;
  s.uid += 1;
  mine.hand.push({ uid: "g" + s.uid, defId, kind: "support" });
  log(s, `${pname(s, thief)} gỡ ${cardName(defId)} khỏi ${cname(host.unit)}.`, "good");
  return true;
}

export function playSupport(s: GameState, p: Pid, uid: string, targetUid?: string): boolean {
  const pl = s.players[p];
  if (pl.supportThisTurn || pl.lockSupport) {
    log(s, "Lượt này không dùng thêm phụ trợ.", "bad");
    return false;
  }
  const card = pl.hand.find((c) => c.uid === uid && c.kind === "support");
  if (!card) return false;
  const def = SUPPORT_MAP[card.defId];
  if (!def) return false;
  if (def.kind === "instant") {
    if (def.id === "csui") {
      const foeA = s.players[foe(p)].active;
      if (!foeA) {
        log(s, "Không có mục tiêu cho C sủi.", "bad");
        return false;
      }
      takeHand(pl, uid);
      pl.discard.push(card);
      addStatus(s, foeA, "intimidate", 5);
    } else if (def.id === "uno") {
      takeHand(pl, uid);
      pl.discard.push(card);
      drawCards(s, p, 2);
    } else return false;
    pl.supportThisTurn = true;
    log(s, `${pname(s, p)} dùng ${def.name}.`, "good");
    return true;
  }
  const host = targetUid ? findUnit(s, targetUid)?.unit : pl.active;
  if (!host || host.owner !== p || host.hp <= 0) {
    log(s, "Chọn một thẻ của bạn để đeo phụ trợ.", "bad");
    return false;
  }
  if (host.support) {
    log(s, `${cname(host)} đã có phụ trợ.`, "bad");
    return false;
  }
  takeHand(pl, uid);
  host.support = def.id;
  pl.supportThisTurn = true;
  log(s, `${cname(host)} đeo ${def.name}.`, "good");
  if (def.id === "classbook" && hasTag(host, "bancansu") && host.booted) {
    const foeA = s.players[foe(p)].active;
    if (foeA) addStatus(s, foeA, "intimidate", 1);
  }
  return true;
}

export function matrixPeek(s: GameState, p: Pid) {
  const host = unitsOf(s, p).find((u) => hasTag(u, "matrix") && u.hp > 0);
  if (!host) return;
  refillEnergy(s);
  const top = s.energyDeck.slice(0, 4);
  log(s, `Ma trận nhìn ${top.map((x) => GLYPH[x]).join(" ") || "trống"}.`);
  const idx = top.indexOf("circle");
  if (idx >= 0) {
    s.energyDeck.splice(idx, 1);
    host.energy.push("circle");
    log(s, `${cname(host)} gắn thẳng 1 〇.`, "good");
  }
}

export function historyOffer(s: GameState, p: Pid) {
  const host = unitsOf(s, p).find((u) => hasTag(u, "history") && u.hp > 0);
  if (!host) return;
  const pl = s.players[p];
  pl.historyCount += 1;
  if (pl.historyCount % 2 !== 0) return;
  const pile = pl.discard.filter((c) => c.kind === "unit").slice(-4);
  if (!pile.length) {
    log(s, "Lịch sử không thấy lá nào trong chồng hủy.");
    return;
  }
  setPrompt(s, {
    type: "pick",
    player: p,
    scope: "history",
    title: "Lịch sử: chọn 1 lá trong chồng hủy để lấy lại.",
    cards: pile.map((c) => ({
      uid: c.uid,
      label: cardName(c.defId),
      score: UNIT_MAP[c.defId]?.hp ?? 1,
      sub: tierOf(c.defId),
    })),
  });
}

function tierOf(id: string): string {
  const d = UNIT_MAP[id];
  if (!d) return "";
  if (d.banned) return "EDT · 3 điểm";
  if (d.tier === "ed") return "ED · 2 điểm";
  return `${d.hp} HP`;
}

export function takeDiscard(s: GameState, p: Pid, uid: string) {
  const pl = s.players[p];
  const i = pl.discard.findIndex((c) => c.uid === uid);
  if (i < 0) return;
  const [c] = pl.discard.splice(i, 1);
  pl.hand.push(c);
  log(s, `${pname(s, p)} lấy lại ${cardName(c.defId)} từ chồng hủy.`, "good");
}

export function valorantPeek(s: GameState, p: Pid) {
  if (!unitsOf(s, p).some((u) => hasTag(u, "valorant"))) return;
  const draws = s.players[foe(p)].recentDraws;
  if (!draws.length) return;
  const name = draws[rng(s).int(draws.length)];
  s.players[p].secret = `Valorant kid nhìn thấy: ${name}`;
}

export function removeBenchNoPoint(s: GameState, uid: string) {
  const found = findUnit(s, uid);
  if (!found || found.zone !== "bench") return;
  log(s, `Ae xã đoàn loại ${cname(found.unit)} khỏi hàng chờ. Không tính điểm.`, "gold");
  discardUnit(s, found.unit);
}

export function reshuffleExcept(s: GameState, exceptUid: string, attacker: Pid) {
  for (const p of [0, 1] as const) {
    const pl = s.players[p];
    const pool: CardInst[] = [...pl.hand, ...pl.discard, ...pl.deck];
    const kept = pl.active?.uid === exceptUid ? pl.active : pl.bench.find((u) => u.uid === exceptUid) ?? null;
    const leaving = unitsOf(s, p).filter((u) => u.uid !== exceptUid);
    for (const u of leaving) {
      pool.push({ uid: u.uid, defId: u.defId, kind: "unit" });
      if (u.support) {
        s.uid += 1;
        pool.push({ uid: "r" + s.uid, defId: u.support, kind: "support" });
      }
    }
    if (s.kienSlot && s.kienSlot.owner === p && s.kienSlot.unit.uid !== exceptUid) {
      pool.push({ uid: s.kienSlot.unit.uid, defId: s.kienSlot.unit.defId, kind: "unit" });
      s.kienSlot = null;
    }
    pl.hand = [];
    pl.discard = [];
    pl.deck = rng(s).shuffle(pool);
    pl.active = kept && kept.owner === p ? kept : null;
    pl.bench = [];
    pl.recentDraws = [];
    drawCards(s, p, 5, true);
    log(s, `${pname(s, p)} xáo bài và bốc lại 5 lá.`);
  }
  const hand = s.players[attacker].hand.filter((c) => UNIT_MAP[c.defId]?.tier === "ed" || UNIT_MAP[c.defId]?.tier === "edt");
  const benches = () => s.players[foe(attacker)].bench.filter((u) => u.hp > 0);
  for (const ed of hand) {
    const b = benches();
    if (!b.length) {
      log(s, `${cardName(ed.defId)} không có hàng chờ để trúng.`);
      continue;
    }
    const target = b[rng(s).int(b.length)];
    log(s, `Lá ${cardName(ed.defId)} nổ 50 sát thương.`);
    dealDamage(s, {
      src: findUnit(s, exceptUid)?.unit ?? null,
      target,
      base: 50,
      direct: true,
      fromAttack: true,
      ignoreEffects: true,
      beneficiary: attacker,
      label: cardName(ed.defId),
    });
  }
  const opp = s.players[foe(attacker)];
  if (!opp.active && s.phase !== "over") {
    const handUnits = opp.hand.filter((c) => c.kind === "unit");
    if (!handUnits.length) {
      s.winner = attacker;
      s.phase = "over";
      s.winReason = "Không còn thẻ trên sân";
      s.prompt = null;
      s.queue = [];
    } else {
      setPrompt(s, {
        type: "deploy",
        player: foe(attacker),
        title: `${pname(s, foe(attacker))} phải đưa một nhân vật ra sân.`,
      });
    }
  }
}

export function tagName(id: string): string {
  return TAG_MAP[id]?.name ?? id;
}

export { foe, refillEnergy as ensureEnergy };
