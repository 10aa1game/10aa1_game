import { useEffect, useMemo, useRef, useState } from "react";
import { PRESET_BINDER, PRESET_CLASS, SUPPORTS, TAGS, UNITS, energiesFromBinder, tierLabel, unitEnergies } from "./cards";
import { Match } from "./Match";
import { GLYPH, STATUS_META, SYM_NAME, SYMS, type Sym } from "./types";
import { PaperCard, Syms } from "./widgets";

type Screen = "home" | "rules" | "collection" | "deck" | "binder" | "match";
type BinderBook = { id: string; name: string; cards: string[] };

const DECK_KEY = "san-truong-deck";
const BAN_KEY = "san-truong-ban";
const BINDER_KEY = "san-truong-binder";
const BINDERS_KEY = "san-truong-binders";
const ACTIVE_KEY = "san-truong-binder-id";

function knownCardIds() {
  return new Set([...UNITS.map((u) => u.id), ...SUPPORTS.map((s) => s.id)]);
}

function cleanCards(cards: unknown): string[] | null {
  if (!Array.isArray(cards)) return null;
  const known = knownCardIds();
  return cards.filter((id): id is string => typeof id === "string" && known.has(id)).slice(0, 20);
}

function presetBook(): BinderBook {
  return { id: "mau", name: "Binder mẫu", cards: [...PRESET_BINDER] };
}

function readLibrary(): { books: BinderBook[]; activeId: string } {
  const allow = localStorage.getItem(BAN_KEY) === "1";
  let books: BinderBook[] = [];
  try {
    const raw = localStorage.getItem(BINDERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as BinderBook[]) : [];
    if (Array.isArray(parsed)) {
      books = parsed.flatMap((b) => {
        if (!b || typeof b.id !== "string" || typeof b.name !== "string") return [];
        const cards = cleanCards(b.cards);
        if (!cards) return [];
        return [{ id: b.id, name: b.name.slice(0, 32), cards }];
      });
    }
  } catch {
    books = [];
  }
  if (!books.length) {
    let legacy: string[] | null = null;
    try {
      legacy = cleanCards(JSON.parse(localStorage.getItem(BINDER_KEY) || "null"));
    } catch {
      legacy = null;
    }
    books = [presetBook()];
    if (legacy && legacy.length && legacy.join("|") !== PRESET_BINDER.join("|")) {
      books.unshift({ id: "cu", name: "Binder đang sửa", cards: legacy });
    }
  }
  if (!books.some((b) => b.id === "mau")) books.push(presetBook());
  let activeId = localStorage.getItem(ACTIVE_KEY) ?? "";
  const playableBook = (b: BinderBook) => !validateBinder(b.cards, allow);
  if (!books.some((b) => b.id === activeId && playableBook(b))) {
    activeId = books.find(playableBook)?.id ?? "mau";
  }
  return { books, activeId };
}

function loadDeck(): string[] {
  try {
    const raw = localStorage.getItem(DECK_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : PRESET_CLASS;
    return Array.isArray(parsed) && parsed.length ? parsed : PRESET_CLASS;
  } catch {
    return [...PRESET_CLASS];
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [deck, setDeck] = useState<string[]>(loadDeck);
  const [books, setBooks] = useState<BinderBook[]>(() => readLibrary().books);
  const [activeId, setActiveId] = useState(() => readLibrary().activeId);
  const [allowBan, setAllowBan] = useState(() => localStorage.getItem(BAN_KEY) === "1");
  const [mode, setMode] = useState<"ai" | "hotseat">("ai");
  const [inspect, setInspect] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(DECK_KEY, JSON.stringify(deck));
  }, [deck]);
  useEffect(() => {
    localStorage.setItem(BINDERS_KEY, JSON.stringify(books));
    localStorage.setItem(ACTIVE_KEY, activeId);
  }, [books, activeId]);
  useEffect(() => {
    localStorage.setItem(BAN_KEY, allowBan ? "1" : "0");
  }, [allowBan]);

  const activeBook = books.find((b) => b.id === activeId) ?? books[0];
  const issue = useMemo(() => validate(deck, allowBan), [deck, allowBan]);
  const binderIssue = useMemo(() => validateBinder(activeBook?.cards ?? [], allowBan), [activeBook, allowBan]);

  function saveBook(book: BinderBook) {
    setBooks((prev) => (prev.some((b) => b.id === book.id) ? prev.map((b) => (b.id === book.id ? book : b)) : [...prev, book]));
    setActiveId(book.id);
  }

  function removeBook(id: string) {
    const rest = books.filter((b) => b.id !== id);
    const next = rest.length ? rest : [presetBook()];
    setBooks(next);
    if (activeId === id) {
      const ok = next.find((b) => !validateBinder(b.cards, allowBan));
      setActiveId((ok ?? next[0]).id);
    }
  }

  function start(next: "ai" | "hotseat", cards?: string[]) {
    const using = cards ?? activeBook?.cards ?? [];
    if (validateBinder(using, allowBan)) {
      setScreen("binder");
      return;
    }
    if (issue) {
      setScreen("deck");
      return;
    }
    setMode(next);
    setScreen("match");
  }

  return (
    <div className="app">
      {screen === "home" && (
        <main className="home">
          <div className="hero">
            <p className="kicker">Thẻ bài 1v1 theo lượt</p>
            <h1>Sân Trường</h1>
            <p className="lede">
              Mỗi người một bộ nhân vật, mỗi lượt một viên thuộc tính. Hạ gục đủ 3 điểm thì tan học.
            </p>
            <div className="legend">
              {SYMS.map((s) => (
                <span key={s}>
                  <i className={"sym " + s}>{GLYPH[s]}</i>
                  {SYM_NAME[s]}
                  {s === "circle" ? " · mọi hệ đều trả được" : ""}
                </span>
              ))}
            </div>
            <p className="quiet">Binder đem vào trận</p>
            <div className="binder-pick">
              {books.map((b) => {
                const bad = validateBinder(b.cards, allowBan);
                return (
                  <button key={b.id} type="button" className={b.id === activeId ? "solid" : "ghost"} onClick={() => setActiveId(b.id)}>
                    {b.name} {b.cards.length}/20{bad ? " · chưa chơi được" : ""}
                  </button>
                );
              })}
            </div>
            {binderIssue && <p className="warn">{binderIssue} Chọn binder khác hoặc sửa rồi lưu.</p>}
            {issue && <p className="warn">{issue}</p>}
            <div className="home-actions">
              <button type="button" className="solid big" onClick={() => start("ai")}>
                Đấu với máy
              </button>
              <button type="button" className="ghost big" onClick={() => start("hotseat")}>
                Hai người một máy
              </button>
              <button type="button" className="ghost" onClick={() => setScreen("deck")}>
                Bộ bài {deck.length}
                {issue ? " · chưa hợp lệ" : ""}
              </button>
              <button type="button" className="ghost" onClick={() => setScreen("binder")}>
                Sửa binder · {activeBook?.name ?? "Binder"}
              </button>
              <button type="button" className="ghost" onClick={() => setScreen("collection")}>
                Bộ sưu tập
              </button>
              <button type="button" className="ghost" onClick={() => setScreen("rules")}>
                Luật chơi
              </button>
            </div>
            <p className="copy">© Nguyễn Hoàng Duy</p>
          </div>
        </main>
      )}

      {screen === "rules" && (
        <main className="page">
          <button type="button" className="texty" onClick={() => setScreen("home")}>
            ← Sảnh
          </button>
          <h2>Luật chơi</h2>
          <Rules />
        </main>
      )}

      {screen === "collection" && (
        <main className="page">
          <button type="button" className="texty" onClick={() => setScreen("home")}>
            ← Sảnh
          </button>
          <h2>Bộ sưu tập</h2>
          <Catalog onPick={setInspect} />
          {inspect && <Inspect id={inspect} onClose={() => setInspect(null)} />}
        </main>
      )}

      {screen === "binder" && (
        <BinderScreen
          books={books}
          activeId={activeId}
          allowBan={allowBan}
          onBack={() => setScreen("home")}
          onSelect={setActiveId}
          onSave={saveBook}
          onDelete={removeBook}
          onPlay={start}
        />
      )}

      {screen === "deck" && (
        <DeckScreen
          deck={deck}
          setDeck={setDeck}
          allowBan={allowBan}
          setAllowBan={setAllowBan}
          issue={issue}
          onBack={() => setScreen("home")}
          onStart={start}
        />
      )}

      {screen === "match" && (
        <Match
          key={deck.join("|") + (activeBook?.id ?? "") + (activeBook?.cards.join("|") ?? "") + mode + allowBan}
          deck={playable(deck, allowBan)}
          binder={activeBook?.cards ?? [...PRESET_BINDER]}
          mode={mode}
          onExit={() => setScreen("home")}
        />
      )}
    </div>
  );
}

function playable(deck: string[], allowBan: boolean) {
  return deck.filter((id) => {
    const u = UNITS.find((x) => x.id === id);
    if (u?.banned && !allowBan) return false;
    return true;
  });
}

function validate(deck: string[], allowBan: boolean): string | null {
  const cards = playable(deck, allowBan);
  const units = cards.filter((id) => UNITS.some((u) => u.id === id));
  if (cards.length < 8) return "Bộ bài cần ít nhất 8 lá.";
  if (cards.length > 16) return "Bộ bài tối đa 16 lá.";
  if (units.length < 4) return "Cần ít nhất 4 nhân vật.";
  const counts = new Map<string, number>();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, n] of counts) {
    if (UNITS.some((u) => u.id === id) && n > 1) return "Mỗi nhân vật chỉ có một lá.";
    if (n > 2) return "Mỗi phụ trợ tối đa 2 lá.";
  }
  if (!allowBan && deck.some((id) => UNITS.find((u) => u.id === id)?.banned)) return "Đang có thẻ Global Ban. Bật cho phép hoặc gỡ ra.";
  return null;
}

function Rules() {
  return (
    <div className="prose">
      <p>Tung đồng xu chọn người đi trước. Người đó ở lượt 1 không rút thêm lá và không nhận thuộc tính.</p>
      <p>Mỗi lượt sau đó được bốc 1 lá và 1 thuộc tính. Bấm chồng bài bốc, rồi bấm một lá trên sân để đeo phụ trợ, hoặc đưa lá vừa bốc vào chỗ 5 lá chưa lên trận. Bấm chồng thuộc tính, rồi bấm một lá của bạn để gắn. Từ chỗ chưa lên trận, đưa nhân vật ra sân. Mỗi lượt đeo hoặc dùng 1 phụ trợ, rút lui hoặc tấn công một lần.</p>
      <p>Sân có 1 ô hoạt động và 3 ô hàng chờ. 〇 trên chi phí giống lá thường của TCG Pocket: mọi thuộc tính đều trả được 〇, kể cả △. Lá 〇 gắn trên người chỉ là Tròn, không thay ☐, △, ☆ hay ▭.</p>
      <p>Binder là 20 lá nhân vật và phụ trợ. Chồng thuộc tính được xếp theo hệ của nhân vật trong binder, như TCG Pocket: lá hệ nào thì thuộc tính đó càng nhiều. Nhân vật hai hệ cho cả hai thuộc tính. Phụ trợ không tạo thuộc tính. Hết chồng thì xáo lại đúng tỷ lệ đó.</p>
      <p>Năng lượng không mất sau đòn, trừ khi chiêu ghi tiêu thụ. Rút lui tốn 1 thuộc tính. Ipad và Phi công tương lai được miễn.</p>
      <p>Hạ gục thường được 1 điểm, lá (ED) được 2, lá (EDT) được 3. Đủ 3 điểm thì thắng. Hết người trên sân cũng thua.</p>
      <p>Mỗi nhân vật chỉ đeo một phụ trợ. Hạ gục thì phụ trợ đi theo. Một lượt chỉ dùng một lá phụ trợ.</p>
      <p>Đòn đánh có 85% độ chính xác. Vở học thêm +20%, kính mắt +10%, tối đa 100%.</p>
      <h3>Trạng thái</h3>
      <ul>
        {Object.values(STATUS_META).map((st) => (
          <li key={st.name}>
            <b>{st.name}.</b> {st.blurb}
          </li>
        ))}
      </ul>
      <h3>Tag</h3>
      <ul>
        {TAGS.map((t) => (
          <li key={t.id}>
            <b>{t.name}</b> {t.exclusive ? "(độc quyền)" : `(${t.mark})`}: {t.text}
          </li>
        ))}
      </ul>
      <p>Hai lá GLOBAL BAN — Trần Minh Quân và Nguyễn Thị Thùy — không vào trận thường trừ khi bạn bật cho phép trong bộ bài.</p>
    </div>
  );
}

function Catalog({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "unit" | "support" | "ed" | "ban">("all");
  const query = q.trim().toLowerCase();
  const units = UNITS.filter((u) => {
    if (tab === "support") return false;
    if (tab === "ed" && u.tier !== "ed" && u.tier !== "tag") return false;
    if (tab === "ban" && !u.banned) return false;
    if (tab === "unit" && u.banned) return false;
    return !query || u.name.toLowerCase().includes(query) || u.tags.some((t) => t.includes(query));
  });
  const supports = SUPPORTS.filter((s) => (tab === "all" || tab === "support") && (!query || s.name.toLowerCase().includes(query)));
  return (
    <>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc tag" />
        {(
          [
            ["all", "Tất cả"],
            ["unit", "Nhân vật"],
            ["support", "Phụ trợ"],
            ["ed", "ED / Tag"],
            ["ban", "Global ban"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "solid" : "ghost"} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid">
        {units.map((u) => (
          <button key={u.id} type="button" className="grid-card" onClick={() => onPick(u.id)}>
            <PaperCard defId={u.id} size="hand" />
          </button>
        ))}
        {supports.map((s) => (
          <button key={s.id} type="button" className="grid-card" onClick={() => onPick(s.id)}>
            <PaperCard defId={s.id} size="hand" />
          </button>
        ))}
      </div>
    </>
  );
}

function Inspect({ id, onClose }: { id: string; onClose: () => void }) {
  const unit = UNITS.find((u) => u.id === id);
  const support = SUPPORTS.find((s) => s.id === id);
  return (
    <div className="overlay" onClick={onClose}>
      <article className="sheet inspect" onClick={(e) => e.stopPropagation()}>
        <PaperCard defId={id} size="active" />
        <div>
          <h3>{unit?.name ?? support?.name}</h3>
          {unit && (
            <>
              <p>
                {unit.hp} HP · {unit.points} điểm {tierLabel(unit.tier, unit.banned) && `· ${tierLabel(unit.tier, unit.banned)}`}
                {unit.banned ? " · GLOBAL BAN" : ""}
              </p>
              <p>{unit.tags.map((t) => TAGS.find((x) => x.id === t)?.name).filter(Boolean).join(" · ") || "Không tag"}</p>
              {unit.attacks.map((a) => (
                <p key={a.id}>
                  <b>{a.special ? "SPECIAL · " : ""}{a.name}</b> <Syms syms={a.cost} />
                  <br />
                  {a.text}
                </p>
              ))}
            </>
          )}
          {support && <p>{support.text}</p>}
          <button type="button" className="solid" onClick={onClose}>
            Đóng
          </button>
        </div>
      </article>
    </div>
  );
}

function DeckScreen({
  deck,
  setDeck,
  allowBan,
  setAllowBan,
  issue,
  onBack,
  onStart,
}: {
  deck: string[];
  setDeck: (d: string[]) => void;
  allowBan: boolean;
  setAllowBan: (v: boolean) => void;
  issue: string | null;
  onBack: () => void;
  onStart: (m: "ai" | "hotseat") => void;
}) {
  function add(id: string) {
    const banned = UNITS.find((u) => u.id === id)?.banned;
    if (banned && !allowBan) return;
    const isUnit = UNITS.some((u) => u.id === id);
    const n = deck.filter((d) => d === id).length;
    if (isUnit && n >= 1) return;
    if (!isUnit && n >= 2) return;
    if (deck.length >= 16) return;
    setDeck([...deck, id]);
  }
  function removeAt(index: number) {
    setDeck(deck.filter((_, i) => i !== index));
  }
  return (
    <main className="page deck-page">
      <div>
        <button type="button" className="texty" onClick={onBack}>
          ← Sảnh
        </button>
        <h2>Bộ bài</h2>
        <label className="check">
          <input type="checkbox" checked={allowBan} onChange={(e) => setAllowBan(e.target.checked)} />
          Cho phép thẻ Global Ban
        </label>
        <div className="grid compact">
          {UNITS.filter((u) => allowBan || !u.banned).map((u) => (
            <button key={u.id} type="button" className="mini-add" onClick={() => add(u.id)}>
              <b>{u.emoji} {u.name}</b>
              <small>
                {u.hp} HP {tierLabel(u.tier, u.banned)}
              </small>
            </button>
          ))}
          {SUPPORTS.map((s) => (
            <button key={s.id} type="button" className="mini-add" onClick={() => add(s.id)}>
              <b>{s.emoji} {s.name}</b>
              <small>Phụ trợ</small>
            </button>
          ))}
        </div>
      </div>
      <aside>
        <h3>{deck.length} lá</h3>
        {issue && <p className="warn">{issue}</p>}
        <ol>
          {deck.map((id, i) => {
            const u = UNITS.find((x) => x.id === id);
            const s = SUPPORTS.find((x) => x.id === id);
            return (
              <li key={id + i}>
                <span>{u?.emoji ?? s?.emoji} {u?.name ?? s?.name}</span>
                <button type="button" onClick={() => removeAt(i)} aria-label="Gỡ">
                  ×
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" className="ghost" onClick={() => setDeck([...PRESET_CLASS])}>
          Lấy bộ Ban cán sự
        </button>
        <button type="button" className="solid" disabled={!!issue} onClick={() => onStart("ai")}>
          Đấu với máy
        </button>
        <button type="button" className="ghost" disabled={!!issue} onClick={() => onStart("hotseat")}>
          Hai người
        </button>
      </aside>
    </main>
  );
}

function validateBinder(binder: string[], allowBan: boolean): string | null {
  if (binder.length !== 20) return "Binder cần đúng 20 lá nhân vật và phụ trợ.";
  const counts = new Map<string, number>();
  for (const id of binder) {
    const unit = UNITS.find((u) => u.id === id);
    const support = SUPPORTS.find((s) => s.id === id);
    if (!unit && !support) return "Binder có lá không tồn tại.";
    if (unit?.banned && !allowBan) return "Binder đang có thẻ Global Ban.";
    const n = (counts.get(id) ?? 0) + 1;
    counts.set(id, n);
    if (unit && n > 1) return "Mỗi nhân vật chỉ có một lá.";
    if (support && n > 2) return "Mỗi phụ trợ tối đa 2 lá.";
  }
  if (!binder.some((id) => unitEnergies(id).length)) return "Cần ít nhất một nhân vật để có thuộc tính.";
  return null;
}

function pad20(cards: string[]): (string | null)[] {
  const slots: (string | null)[] = cards.slice(0, 20);
  while (slots.length < 20) slots.push(null);
  return slots;
}

type Ghost = { id: string; slot: number; x: number; y: number; dx: number; dy: number; scale: number; live: boolean };

function BinderScreen({
  books,
  activeId,
  allowBan,
  onBack,
  onSelect,
  onSave,
  onDelete,
  onPlay,
}: {
  books: BinderBook[];
  activeId: string;
  allowBan: boolean;
  onBack: () => void;
  onSelect: (id: string) => void;
  onSave: (book: BinderBook) => void;
  onDelete: (id: string) => void;
  onPlay: (mode: "ai" | "hotseat", cards?: string[]) => void;
}) {
  const opened = books.find((b) => b.id === activeId) ?? books[0];
  const [draftId, setDraftId] = useState<string | null>(opened?.id ?? null);
  const [name, setName] = useState(opened?.name ?? "Binder mới");
  const [slots, setSlots] = useState<(string | null)[]>(() => pad20(opened?.cards ?? []));
  const [queue, setQueue] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [run, setRun] = useState(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [note, setNote] = useState("");
  const queueHead = useRef<HTMLButtonElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);

  const seenActive = useRef(activeId);
  useEffect(() => {
    if (seenActive.current === activeId) return;
    seenActive.current = activeId;
    const book = books.find((b) => b.id === activeId);
    if (!book || book.id === draftId) return;
    setSlots(pad20(book.cards));
    setName(book.name);
    setDraftId(book.id);
    setQueue([]);
    setRun(false);
    setGhost(null);
  }, [activeId, books, draftId]);

  useEffect(() => {
    if (!run || ghost || queue.length === 0) {
      if (run && !ghost && queue.length === 0) setRun(false);
      return;
    }
    const slot = slots.findIndex((s) => s == null);
    if (slot < 0) {
      setRun(false);
      return;
    }
    const id = queue[0];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fromEl = queueHead.current;
    const toEl = slotRefs.current[slot];
    if (reduce || !fromEl || !toEl) {
      setSlots((prev) => {
        const next = [...prev];
        let qi = 0;
        const pending = queue;
        for (let i = 0; i < next.length && qi < pending.length; i++) {
          if (!next[i]) next[i] = pending[qi++];
        }
        return next;
      });
      setQueue([]);
      setRun(false);
      return;
    }
    const from = fromEl.getBoundingClientRect();
    const to = toEl.getBoundingClientRect();
    setGhost({
      id,
      slot,
      x: from.left,
      y: from.top,
      dx: to.left + to.width / 2 - (from.left + from.width / 2),
      dy: to.top + to.height / 2 - (from.top + from.height / 2),
      scale: to.width / Math.max(1, from.width),
      live: false,
    });
  }, [run, ghost, queue, slots]);

  useEffect(() => {
    if (!ghost || ghost.live) return;
    const raf = requestAnimationFrame(() => setGhost((g) => (g ? { ...g, live: true } : g)));
    return () => cancelAnimationFrame(raf);
  }, [ghost]);

  useEffect(() => {
    if (!ghost?.live) return;
    const { slot, id } = ghost;
    const t = window.setTimeout(() => {
      setSlots((prev) => prev.map((s, i) => (i === slot && s == null ? id : s)));
      setQueue((pending) => (pending[0] === id ? pending.slice(1) : pending));
      setGhost(null);
    }, 640);
    return () => window.clearTimeout(t);
  }, [ghost]);

  const filled = slots.filter((id): id is string => !!id);
  const issue = validateBinder(filled, allowBan);
  const energies = energiesFromBinder(filled);
  const counts = Object.fromEntries(SYMS.map((s) => [s, energies.filter((x) => x === s).length])) as Record<Sym, number>;
  const query = q.trim().toLowerCase();
  const running = run || !!ghost;

  function held(id: string) {
    return slots.filter((s) => s === id).length + queue.filter((s) => s === id).length;
  }
  function enqueue(id: string) {
    if (running) return;
    const unit = UNITS.find((u) => u.id === id);
    if (unit?.banned && !allowBan) return;
    const n = held(id);
    if (unit && n >= 1) return;
    if (!unit && n >= 2) return;
    if (filled.length + queue.length >= 20) return;
    setNote("");
    setQueue((pending) => [...pending, id]);
  }
  function clearSlot(index: number) {
    if (running) return;
    setSlots((prev) => prev.map((s, i) => (i === index ? null : s)));
  }
  function openBook(book: BinderBook) {
    if (running) return;
    setSlots(pad20(book.cards));
    setQueue([]);
    setName(book.name);
    setDraftId(book.id);
    setGhost(null);
    setRun(false);
    setNote("");
    onSelect(book.id);
  }
  function blank() {
    if (running) return;
    setDraftId(null);
    setSlots(pad20([]));
    setQueue([]);
    setName("Binder mới");
    setNote("");
  }
  function commit(mode: "ai" | "hotseat" | null) {
    if (running) return;
    const book: BinderBook = { id: draftId ?? `b-${Date.now()}`, name: name.trim() || "Binder", cards: filled };
    onSave(book);
    setDraftId(book.id);
    setNote("Đã lưu.");
    if (mode && !validateBinder(book.cards, allowBan)) onPlay(mode, book.cards);
  }

  const units = UNITS.filter((u) => (allowBan || !u.banned) && (!query || u.name.toLowerCase().includes(query)));
  const supports = SUPPORTS.filter((s) => !query || s.name.toLowerCase().includes(query));

  return (
    <main className="page binder-page">
      <button type="button" className="texty" onClick={onBack}>
        ← Sảnh
      </button>
      <h2>Binder</h2>
      <p className="lede">Chọn lá cho chúng hiện thành hàng, rồi cho lần lượt bay vào binder. Lưu xong, ở sảnh chọn binder đó để vào trận.</p>
      <div className="binder-books">
        {books.map((b) => (
          <button key={b.id} type="button" className={b.id === draftId ? "solid" : "ghost"} onClick={() => openBook(b)}>
            {b.name} {b.cards.length}/20
          </button>
        ))}
        <button type="button" className="ghost" onClick={blank}>
          Binder mới
        </button>
      </div>
      <div className="binder-actions">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} aria-label="Tên binder" />
        <button type="button" className="ghost" disabled={running} onClick={() => commit(null)}>
          Lưu binder
        </button>
        <button type="button" className="solid" disabled={!!issue || running} onClick={() => commit("ai")}>
          Lưu và đấu với máy
        </button>
        <button type="button" className="ghost" disabled={!!issue || running} onClick={() => commit("hotseat")}>
          Lưu và hai người
        </button>
        {draftId && (
          <button type="button" className="texty" disabled={running} onClick={() => onDelete(draftId)}>
            Xóa binder này
          </button>
        )}
      </div>
      {note && <p className="quiet">{note} Ở sảnh, binder này đang được chọn để vào game.</p>}
      {issue && <p className="warn">{issue}</p>}
      <p className="quiet">
        Trong binder {filled.length}/20
        {queue.length > 0 ? ` · đang chờ ${queue.length}` : ""}
        {" · "}chồng thuộc tính{" "}
        {energies.length === 0
          ? "chưa có"
          : SYMS.filter((s) => counts[s] > 0)
              .map((s) => `${GLYPH[s]} ${counts[s]}`)
              .join("  ")}
      </p>
      <section className="album" aria-label="Trang binder">
        <div className="album-grid">
          {slots.map((id, i) => (
            <div key={i} ref={(el) => { slotRefs.current[i] = el; }} className={"binder-slot" + (ghost?.slot === i ? " land" : "")}>
              {id ? (
                <PaperCard defId={id} size="sheet" onClick={() => clearSlot(i)} />
              ) : (
                <div className="binder-hole" />
              )}
            </div>
          ))}
        </div>
      </section>
      <h3>Lá đang chờ</h3>
      <div className="binder-queue">
        {queue.length === 0 && <p className="quiet">Bấm một lá bên dưới. Lá sẽ nằm ở đây trước khi bay vào binder.</p>}
        {queue.map((id, i) => (
          <button
            key={id + i}
            type="button"
            className="queue-card"
            ref={i === 0 ? queueHead : undefined}
            style={{ visibility: ghost && i === 0 ? "hidden" : "visible" }}
            onClick={() => {
              if (running) return;
              setQueue((pending) => pending.filter((_, idx) => idx !== i));
            }}
            aria-label="Bỏ khỏi hàng chờ"
          >
            <PaperCard defId={id} size="hand" />
          </button>
        ))}
      </div>
      <div className="binder-actions">
        <button type="button" className="solid" disabled={running || queue.length === 0 || filled.length >= 20} onClick={() => setRun(true)}>
          Cho vào binder
        </button>
        <button
          type="button"
          className="ghost"
          disabled={running}
          onClick={() => {
            setSlots(pad20([...PRESET_BINDER]));
            setQueue([]);
            setName("Binder mẫu");
          }}
        >
          Lấy binder mẫu
        </button>
      </div>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm lá để cho vào binder" />
      </div>
      <div className="grid binder-catalog">
        {units.map((u) => {
          const full = held(u.id) >= 1;
          return (
            <button key={u.id} type="button" className="grid-card" disabled={full || running || filled.length + queue.length >= 20} onClick={() => enqueue(u.id)}>
              <PaperCard defId={u.id} size="hand" dim={full} />
            </button>
          );
        })}
        {supports.map((s) => {
          const full = held(s.id) >= 2;
          return (
            <button key={s.id} type="button" className="grid-card" disabled={full || running || filled.length + queue.length >= 20} onClick={() => enqueue(s.id)}>
              <PaperCard defId={s.id} size="hand" dim={full} />
            </button>
          );
        })}
      </div>
      {ghost && (
        <div
          className="binder-ghost"
          style={{
            left: ghost.x,
            top: ghost.y,
            transform: ghost.live ? `translate(${ghost.dx}px, ${ghost.dy}px) scale(${ghost.scale})` : "none",
          }}
        >
          <PaperCard defId={ghost.id} size="hand" />
        </div>
      )}
    </main>
  );
}
