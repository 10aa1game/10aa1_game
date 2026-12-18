export type Pid = 0 | 1;
export type Sym = "square" | "circle" | "triangle" | "star" | "rect";
export type Rps = "rock" | "paper" | "scissors";
export type StatusId =
  | "sleep"
  | "guard"
  | "stun"
  | "burn"
  | "bleed"
  | "intimidate"
  | "weaken";
export type Tone = "info" | "dmg" | "heal" | "good" | "bad" | "gold";
export type TargetKind =
  | "none"
  | "opp-active"
  | "opp-field"
  | "opp-bench"
  | "ally-bench"
  | "own-hand"
  | "steal"
  | "look"
  | "rps";

export const WIN_POINTS = 3;
export const BENCH_MAX = 3;
export const SYMS: Sym[] = ["square", "circle", "triangle", "star", "rect"];

export const GLYPH: Record<Sym, string> = {
  square: "☐",
  circle: "〇",
  triangle: "△",
  star: "☆",
  rect: "▭",
};

export const SYM_NAME: Record<Sym, string> = {
  square: "Vuông",
  circle: "Tròn",
  triangle: "Tam giác",
  star: "Sao",
  rect: "Chữ nhật",
};

export const STATUS_META: Record<
  StatusId,
  { name: string; bad: boolean; blurb: string }
> = {
  sleep: {
    name: "Ru ngủ",
    bad: true,
    blurb: "70% khi gắn. Lượt tới không tấn công hay rút lui, rồi tỉnh.",
  },
  guard: {
    name: "Miễn thương",
    bad: false,
    blurb: "Mỗi tầng giảm 10% sát thương nhận vào, tối đa 60%.",
  },
  stun: {
    name: "Choáng",
    bad: true,
    blurb: "Mất trọn lượt tiếp theo.",
  },
  burn: {
    name: "Bỏng",
    bad: true,
    blurb: "Đầu lượt, mỗi tầng có 60% gây 30 sát thương.",
  },
  bleed: {
    name: "Chảy máu",
    bad: true,
    blurb: "Đầu lượt mất 5 HP mỗi tầng.",
  },
  intimidate: {
    name: "Hăm dọa",
    bad: true,
    blurb: "Mỗi tầng giảm 5% sát thương chủ thể gây ra, tối đa 80%.",
  },
  weaken: {
    name: "Suy nhược",
    bad: true,
    blurb: "Mỗi tầng tăng 10% sát thương nhận vào. Mất khi rời sân.",
  },
};

export interface AttackDef {
  id: string;
  name: string;
  cost: Sym[];
  text: string;
  target: TargetKind;
  power: number;
  special?: boolean;
  needsFoe?: boolean;
}

export interface UnitDef {
  id: string;
  name: string;
  hp: number;
  tags: string[];
  tier: "base" | "ed" | "edt" | "tag";
  points: number;
  banned?: boolean;
  art: [string, string];
  emoji: string;
  attacks: AttackDef[];
}

export interface SupportDef {
  id: string;
  name: string;
  text: string;
  kind: "aura" | "instant";
  stealable: boolean;
  art: [string, string];
  emoji: string;
}

export interface TagInfo {
  id: string;
  name: string;
  mark: string;
  text: string;
  exclusive?: boolean;
}

export interface StatusInst {
  id: StatusId;
  stacks: number;
}

export interface Unit {
  uid: string;
  defId: string;
  owner: Pid;
  hp: number;
  maxHp: number;
  energy: Sym[];
  support: string | null;
  statuses: StatusInst[];
  rooted: boolean;
  dodgeReady: boolean;
  magicianPending: boolean;
  booted: boolean;
  skipAttack: boolean;
  returnGuard: boolean;
  haoOn: boolean;
  haoUsed: boolean;
  copiedDefId: string | null;
  shield: 0 | 1 | 2;
}

export interface CardInst {
  uid: string;
  defId: string;
  kind: "unit" | "support";
}

export interface PlayerState {
  deck: CardInst[];
  hand: CardInst[];
  discard: CardInst[];
  active: Unit | null;
  bench: Unit[];
  points: number;
  aeUsed: boolean;
  historyCount: number;
  supportThisTurn: boolean;
  attacked: boolean;
  retreated: boolean;
  immobilized: boolean;
  thuyUsed: boolean;
  lockSupport: boolean;
  armSupportLock: boolean;
  recentDraws: string[];
  secret: string | null;
  taken: number;
  drew: boolean;
  tookEnergy: boolean;
}

export interface PromptCard {
  uid: string;
  label: string;
  score: number;
  sub?: string;
}

export interface Prompt {
  type: "setup" | "coin" | "pass" | "attach" | "pick" | "rps" | "promote" | "deploy";
  player: Pid;
  title: string;
  scope?: "target" | "ae" | "history" | "steal" | "look" | "switch" | "hand";
  accept?: "opp-field" | "opp-bench" | "ally-bench" | "own-field";
  cards?: PromptCard[];
  first?: Pid;
}

export interface Pending {
  attackId: string;
  srcUid: string;
  targetUid?: string;
  choiceUid?: string;
  rps?: Rps;
  stage?: string;
}

export interface LogLine {
  id: number;
  text: string;
  tone: Tone;
}

export interface KienSlot {
  unit: Unit;
  owner: Pid;
  appearAtTurn: number;
}

export interface GameState {
  mode: "ai" | "hotseat" | "sim";
  seed: number;
  seq: number;
  uid: number;
  turn: number;
  current: Pid;
  first: Pid;
  opening: boolean;
  phase: "setup" | "coin" | "play" | "over";
  players: [PlayerState, PlayerState];
  energyDeck: Sym[];
  binder: Sym[];
  heldCard: CardInst | null;
  pendingEnergy: Sym | null;
  prompt: Prompt | null;
  queue: Prompt[];
  pending: Pending | null;
  log: LogLine[];
  winner: Pid | null;
  winReason: string;
  toTeUsed: boolean;
  toTeLeft: number;
  names: [string, string];
  lastAttack: [string | null, string | null];
  kienSpent: boolean;
  kienSlot: KienSlot | null;
  koQueue: { uid: string; beneficiary: Pid }[];
  koLock: number;
  sudden: boolean;
  fxTick: number;
  afterPass: "setup" | null;
  delayStart: boolean;
}

export type Action =
  | { type: "SETUP_PLAY"; uid: string }
  | { type: "SETUP_RETURN"; uid: string }
  | { type: "SETUP_CONFIRM" }
  | { type: "ACK" }
  | { type: "CANCEL" }
  | { type: "PICK"; uid: string }
  | { type: "RPS"; pick: Rps }
  | { type: "PLAY_UNIT"; uid: string }
  | { type: "PLAY_SUPPORT"; uid: string; target?: string }
  | { type: "RETREAT"; uid: string }
  | { type: "ATTACK"; attackId: string; targetUid?: string }
  | { type: "END_TURN" }
  | { type: "DRAW_PILE" }
  | { type: "ENERGY_PILE" }
  | { type: "STASH_HELD" }
  | { type: "GIVE_HELD"; uid: string }
  | { type: "ATTACH_ENERGY"; uid: string };

export function foe(p: Pid): Pid {
  return p === 0 ? 1 : 0;
}
