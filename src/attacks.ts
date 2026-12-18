import { UNIT_MAP } from "./cards";
import {
  addStatus,
  alive,
  bootUnit,
  checkAe,
  cname,
  dealDamage,
  drawCards,
  finishOff,
  foe,
  giveStolen,
  grantPoints,
  heal,
  log,
  mill,
  onBecomeActive,
  pname,
  reshuffleExcept,
  retreat,
  rng,
  setPrompt,
  stacks,
  stealOptions,
  strike,
  unitDef,
  unitsOf,
} from "./helpers";
import { GLYPH, type GameState, type Pending, type Pid, type Rps, type Unit } from "./types";

function oppActive(s: GameState, p: Pid): Unit | null {
  return s.players[foe(p)].active;
}

function picked(s: GameState, uid?: string): Unit | null {
  if (!uid) return null;
  return alive(s, uid);
}

export function runAttack(s: GameState, p: Pending): "done" | "wait" {
  const src = alive(s, p.srcUid);
  if (!src) return "done";
  if (p.attackId === "phuc-copy") {
    const inner = s.lastAttack[foe(src.owner)];
    if (!inner || inner === "phuc-copy") {
      log(s, "Đối thủ chưa ra đòn để sao chép.", "bad");
      return "done";
    }
    p.attackId = inner;
    log(s, `${cname(src)} sao chép đòn vừa rồi.`);
    return runAttack(s, p);
  }
  s.lastAttack[src.owner] = p.attackId;
  const foeU = oppActive(s, src.owner);
  switch (p.attackId) {
    case "an-kick": {
      if (!foeU) return "done";
      if (strike(s, src, foeU, 30) === "hit") addStatus(s, foeU, "intimidate", 2);
      return "done";
    }
    case "an-all": {
      let n = 0;
      for (const b of s.players[src.owner].bench) {
        n += b.energy.length;
        src.energy.push(...b.energy);
        b.energy = [];
      }
      const dmg = 20 + 20 * Math.floor(n / 2);
      log(s, `Thu ${n} thuộc tính. Sát thương ${dmg}.`);
      if (foeU) strike(s, src, foeU, dmg);
      return "done";
    }
    case "bao-idk":
    case "gkhanh-t1": {
      if (!foeU) return "done";
      const face = rng(s).int(6) + 1;
      const dmg = face === 6 ? 60 : 30;
      log(s, `Xúc xắc ${face}${face === 6 ? ", thêm 30." : "."}`);
      strike(s, src, foeU, dmg);
      return "done";
    }
    case "bao-gambit": {
      if (!foeU) return "done";
      const dmg = 20 + Math.floor(foeU.maxHp * 0.6);
      strike(s, src, foeU, dmg);
      return "done";
    }
    case "chi-pizza": {
      for (const b of s.players[src.owner].bench) heal(s, b, Math.floor(b.maxHp * 0.2));
      if (!s.players[src.owner].bench.length) log(s, "Hàng chờ trống, pizza không có ai ăn.");
      return "done";
    }
    case "chi-hoc": {
      const opp = foe(src.owner);
      for (const b of [...s.players[opp].bench]) strike(s, src, b, 30, { aoe: true, direct: false });
      const attrs = unitsOf(s, opp).reduce((n, u) => n + u.energy.length, 0);
      const active = oppActive(s, src.owner);
      if (active && active.hp > 0) strike(s, src, active, 10 * attrs);
      return "done";
    }
    case "duy-sleep":
    case "ha-sleep": {
      if (!foeU) return "done";
      if (!rng(s).chance(0.7)) {
        log(s, "Ru ngủ trượt. Đối thủ không ngủ.", "bad");
        return "done";
      }
      addStatus(s, foeU, "sleep", 1);
      return "done";
    }
    case "duy-look": {
      if (!p.choiceUid) {
        const cards = s.players[foe(src.owner)].hand.slice(0, 5);
        if (!cards.length) {
          log(s, "Đối thủ không có bài trên tay.", "bad");
          return "done";
        }
        setPrompt(s, {
          type: "pick",
          player: src.owner,
          scope: "look",
          title: "Chọn 1 lá trên tay đối thủ để hủy.",
          cards: cards.map((c) => ({
            uid: c.uid,
            label: c.kind === "unit" ? (UNIT_MAP[c.defId]?.name ?? c.defId) : c.defId,
            score: UNIT_MAP[c.defId]?.hp ?? 1,
          })),
        });
        return "wait";
      }
      const pl = s.players[foe(src.owner)];
      const i = pl.hand.findIndex((c) => c.uid === p.choiceUid);
      if (i >= 0) {
        const [c] = pl.hand.splice(i, 1);
        pl.discard.push(c);
        log(s, `${pname(s, src.owner)} hủy 1 lá trên tay đối thủ.`, "bad");
      }
      return "done";
    }
    case "duong-touch": {
      if (!p.stage) {
        p.stage = "hit";
        if (foeU) strike(s, src, foeU, 15);
        const bench = s.players[src.owner].bench.filter((u) => alive(s, u.uid));
        if (bench.length === 1) retreat(s, src.owner, bench[0].uid, true);
        else if (bench.length > 1) {
          setPrompt(s, {
            type: "pick",
            player: src.owner,
            scope: "switch",
            title: "Sờ lây: chọn lá hàng chờ bước ra.",
            accept: "ally-bench",
            cards: bench.map((u) => ({ uid: u.uid, label: cname(u), score: u.hp, sub: `${u.hp} HP` })),
          });
          return "wait";
        } else log(s, "Không có hàng chờ để rút lui.");
        return "done";
      }
      if (p.choiceUid) retreat(s, src.owner, p.choiceUid, true);
      return "done";
    }
    case "duong-ipad": {
      if (!foeU) return "done";
      const n = s.players[foe(src.owner)].taken;
      strike(s, src, foeU, 10 + 10 * n);
      return "done";
    }
    case "giang-clean": {
      for (const u of unitsOf(s, src.owner)) {
        u.statuses = u.statuses.filter((st) => st.id === "guard");
      }
      log(s, "Cả đội được gỡ hiệu ứng bất lợi.", "good");
      return "done";
    }
    case "giang-vp": {
      if (!foeU) return "done";
      if (strike(s, src, foeU, 20) === "hit") {
        addStatus(s, foeU, "intimidate", 4);
        const lost = src.energy.splice(-2);
        if (lost.length) log(s, `Tiêu thụ ${lost.map((x) => GLYPH[x]).join("")}.`);
      }
      return "done";
    }
    case "ha-rps": {
      if (!foeU) return "done";
      if (!p.rps) {
        setPrompt(s, { type: "rps", player: src.owner, title: "Oẳn tù tì — chọn một mặt." });
        return "wait";
      }
      const hands: Rps[] = ["rock", "paper", "scissors"];
      const them = rng(s).pick(hands);
      const label: Record<Rps, string> = { rock: "Búa", paper: "Bao", scissors: "Kéo" };
      log(s, `Bạn ra ${label[p.rps]}, đối thủ ra ${label[them]}.`);
      if (p.rps === them) {
        p.rps = undefined;
        log(s, "Hòa. Chơi lại.", "gold");
        setPrompt(s, { type: "rps", player: src.owner, title: "Hòa rồi. Chọn lại." });
        return "wait";
      }
      const win = (p.rps === "rock" && them === "scissors") || (p.rps === "paper" && them === "rock") || (p.rps === "scissors" && them === "paper");
      if (win) {
        src.shield = 2;
        log(s, `${cname(src)} thắng. Lượt sau đỡ hết sát thương và hiệu ứng.`, "good");
      } else {
        log(s, `${cname(src)} thua oẳn tù tì.`, "bad");
        strike(s, src, foeU, 70, { acc: false });
        const self = alive(s, src.uid);
        if (self) {
          dealDamage(s, { src: null, target: self, base: 20, fromAttack: false, ignoreEffects: true, beneficiary: foe(src.owner), label: "Tự chịu" });
        }
      }
      return "done";
    }
    case "hao-steal":
    case "kien-steal": {
      if (!p.choiceUid) {
        const opts = stealOptions(s, src.owner);
        if (opts.length) {
          setPrompt(s, {
            type: "pick",
            player: src.owner,
            scope: "steal",
            title: "Chọn một phụ trợ chưa dùng để cướp.",
            cards: opts.map((o) => ({ uid: o.uid, label: o.label, score: o.score, sub: o.sub })),
          });
          return "wait";
        }
        log(s, "Không có phụ trợ nào cướp được.");
      } else giveStolen(s, src.owner, p.choiceUid);
      if (p.attackId === "kien-steal") {
        const active = oppActive(s, src.owner);
        if (active) strike(s, src, active, 10);
      }
      return "done";
    }
    case "hao-stance": {
      src.haoOn = true;
      src.haoUsed = false;
      log(s, `${cname(src)} dựng thế bù nhìn.`, "good");
      return "done";
    }
    case "ho-choke": {
      if (!foeU) return "done";
      const bonus = stacks(foeU, "guard") > 0 ? 40 : 0;
      strike(s, src, foeU, 20 + bonus);
      return "done";
    }
    case "ho-911": {
      if (foeU) strike(s, src, foeU, 50);
      for (const b of [...s.players[foe(src.owner)].bench]) {
        if (b.hp > 0) strike(s, src, b, 10, { aoe: true, direct: false });
      }
      return "done";
    }
    case "dhuy-bomb": {
      if (!foeU) return "done";
      if (strike(s, src, foeU, 10) === "hit") addStatus(s, foeU, "stun", 1);
      return "done";
    }
    case "dhuy-copy": {
      if (!foeU) return "done";
      src.copiedDefId = foeU.defId;
      foeU.energy = foeU.energy.map(() => "triangle");
      log(s, `${cname(src)} chụp chiêu của ${cname(foeU)}. Thuộc tính của họ hóa thành △.`, "good");
      return "done";
    }
    case "bhuy-weak": {
      if (!foeU) return "done";
      addStatus(s, foeU, "weaken", 3);
      return "done";
    }
    case "bhuy-coin": {
      if (!foeU) return "done";
      let heads = 0;
      const flips: string[] = [];
      for (let i = 0; i < 12; i++) {
        const head = rng(s).chance(0.5);
        flips.push(head ? "ngửa" : "sấp");
        if (!head) break;
        heads += 1;
      }
      log(s, `Đồng xu: ${flips.join(", ")}.`);
      strike(s, src, foeU, 10 + 20 * heads);
      return "done";
    }
    case "khai-burn": {
      if (!foeU) return "done";
      addStatus(s, foeU, "burn", 1);
      return "done";
    }
    case "khai-rad": {
      const all = unitsOf(s, foe(src.owner)).filter((u) => u.hp > 0);
      if (!all.length) return "done";
      const target = [...all].sort((a, b) => a.hp - b.hp)[0];
      strike(s, src, target, 40);
      return "done";
    }
    case "gkhanh-chair": {
      if (!foeU) return "done";
      if (strike(s, src, foeU, 60) === "hit" && foeU.hp > 0) {
        foeU.rooted = true;
        log(s, `${cname(foeU)} bị khóa chân.`, "bad");
      }
      return "done";
    }
    case "kien-5h": {
      if (!foeU) return "done";
      strike(s, src, foeU, 25);
      return "done";
    }
    case "lam-hit": {
      const target = picked(s, p.targetUid) ?? foeU;
      if (!target || target.owner === src.owner) return "done";
      strike(s, src, target, 20);
      return "done";
    }
    case "lam-trim": {
      if (!foeU) return "done";
      const dmg = Math.max(0, foeU.hp - 40);
      if (dmg === 0) log(s, "Đối thủ đã ở 40 HP hoặc thấp hơn.");
      else strike(s, src, foeU, dmg, { capHp: 40 });
      return "done";
    }
    case "gminh-bench": {
      const target = picked(s, p.targetUid);
      if (!target || target.owner === src.owner) return "done";
      strike(s, src, target, 20);
      return "done";
    }
    case "gminh-swap": {
      const pl = s.players[src.owner];
      const card = pl.hand.find((c) => c.uid === p.targetUid && c.kind === "unit");
      if (!card) {
        log(s, "Không có nhân vật trên tay để đổi.", "bad");
        return "done";
      }
      const returning = { uid: src.uid, defId: src.defId, kind: "unit" as const };
      pl.active = null;
      pl.hand = pl.hand.filter((c) => c.uid !== card.uid);
      pl.hand.push(returning);
      const newbie = {
        uid: card.uid,
        defId: card.defId,
        owner: src.owner,
        hp: UNIT_MAP[card.defId].hp,
        maxHp: UNIT_MAP[card.defId].hp,
        energy: [] as Unit["energy"],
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
        shield: 0 as const,
      };
      pl.active = newbie;
      bootUnit(s, newbie);
      onBecomeActive(s, newbie);
      checkAe(s, src.owner);
      log(s, `${UNIT_MAP[card.defId].name} đổi chỗ với Minh.`, "good");
      return "done";
    }
    case "tminh-india": {
      if (foeU) strike(s, src, foeU, 20);
      const bench = s.players[foe(src.owner)].bench.filter((u) => u.hp > 0);
      if (bench.length) {
        const low = [...bench].sort((a, b) => a.hp - b.hp)[0];
        strike(s, src, low, 10, { aoe: true, direct: false });
      }
      return "done";
    }
    case "tminh-bbc": {
      if (!foeU) return "done";
      if (strike(s, src, foeU, 80) === "hit" && foeU.hp > 0 && rng(s).chance(0.7)) addStatus(s, foeU, "sleep", 1);
      else if (foeU.hp > 0) log(s, "Ru ngủ không dính.", "bad");
      return "done";
    }
    case "mai-ic": {
      if (!foeU) return "done";
      strike(s, src, foeU, 10);
      s.players[foe(src.owner)].armSupportLock = true;
      log(s, "Lượt sau đối thủ không dùng được phụ trợ.", "bad");
      return "done";
    }
    case "mai-mike": {
      if (foeU) strike(s, src, foeU, 40);
      mill(s, foe(src.owner), 3);
      return "done";
    }
    case "ninh-sig": {
      if (!foeU) return "done";
      const extra = foeU.statuses.some((st) => st.id !== "guard") || foeU.support ? 20 : 0;
      strike(s, src, foeU, 30 + extra);
      return "done";
    }
    case "ninh-fire": {
      if (foeU) addStatus(s, foeU, "burn", 1);
      addStatus(s, src, "guard", 1);
      return "done";
    }
    case "phuc-draw": {
      drawCards(s, src.owner, 1);
      return "done";
    }
    case "phuong-tomato": {
      if (foeU) strike(s, src, foeU, 60);
      const ally = picked(s, p.targetUid);
      if (ally && ally.owner === src.owner) {
        strike(s, src, ally, 20, { beneficiary: foe(src.owner), acc: false });
      }
      return "done";
    }
    case "phuong-egg": {
      const pl = s.players[foe(src.owner)];
      pl.deck.push(...pl.hand);
      pl.hand = [];
      pl.deck = rng(s).shuffle(pl.deck);
      pl.recentDraws = [];
      drawCards(s, foe(src.owner), 5);
      log(s, `${pname(s, foe(src.owner))} phải tráo và bốc lại.`);
      return "done";
    }
    case "quynh-tyrant": {
      if (!foeU) return "done";
      strike(s, src, foeU, 10, { onConnect: () => addStatus(s, foeU, "bleed", 1) });
      return "done";
    }
    case "quynh-burger": {
      if (!foeU) return "done";
      strike(s, src, foeU, 80);
      const still = alive(s, foeU.uid);
      if (still) {
        addStatus(s, still, "bleed", 1);
        const tick = 5 * stacks(still, "bleed");
        dealDamage(s, {
          src,
          target: still,
          base: tick,
          fromAttack: true,
          ignoreEffects: true,
          label: "Chảy máu nổ",
        });
      }
      return "done";
    }
    case "thu-chalk": {
      let heads = 0;
      const flips: string[] = [];
      for (let i = 0; i < 3; i++) {
        const head = rng(s).chance(0.5);
        flips.push(head ? "ngửa" : "sấp");
        if (head) heads += 1;
      }
      log(s, `3 đồng xu: ${flips.join(", ")}.`);
      const bench = s.players[src.owner].bench.filter((u) => u.hp > 0);
      const hosts = bench.length ? bench : [src];
      for (let i = 0; i < heads; i++) hosts[i % hosts.length].energy.push("square");
      if (heads) log(s, `Gắn ${heads} ☐ cho đồng đội.`, "good");
      return "done";
    }
    case "thu-heal": {
      if (foeU) strike(s, src, foeU, 20);
      heal(s, src, Math.floor(src.maxHp * 0.1));
      return "done";
    }
    case "tag-al-100":
    case "tag-dm-100":
    case "tag-km-100": {
      if (foeU) strike(s, src, foeU, 100);
      return "done";
    }
    case "tag-al-spec": {
      if (!foeU) return "done";
      const diff = Math.max(0, foeU.energy.length - src.energy.length);
      strike(s, src, foeU, 10 + 30 * diff);
      return "done";
    }
    case "tag-dm-spec": {
      s.players[foe(src.owner)].armSupportLock = true;
      log(s, "Lượt sau đối thủ không dùng được phụ trợ.", "bad");
      const squares = src.energy.filter((e) => e === "square").length;
      if (squares >= 5 && foeU) finishOff(s, foeU, src.owner, "5 ô vuông. Kết liễu.");
      return "done";
    }
    case "tag-km-spec": {
      if (foeU) {
        strike(s, src, foeU, 70, { noQueue: true });
        if (foeU.hp <= 0) {
          const pts = unitDef(foeU.defId)?.points ?? 1;
          log(s, `${cname(foeU)} gục trước khi sân bị xáo.`, "gold");
          grantPoints(s, src.owner, pts);
        }
      }
      if (s.phase === "over") return "done";
      reshuffleExcept(s, src.uid, src.owner);
      return "done";
    }
    case "quan-pen": {
      if (!foeU) return "done";
      const n = src.energy.filter((e) => e === "square" || e === "triangle").length;
      strike(s, src, foeU, 50 + 50 * n);
      return "done";
    }
    case "thuy-exec": {
      if (!foeU) return "done";
      strike(s, src, foeU, foeU.hp);
      return "done";
    }
    default:
      log(s, "Chiêu chưa được viết.", "bad");
      return "done";
  }
}
