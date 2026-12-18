import { useEffect, useReducer, useState } from "react";
import { chooseAction } from "./ai";
import { PRESET_CLASS, PRESET_YARD, SUPPORT_MAP, TAG_MAP, UNIT_MAP } from "./cards";
import { apply, canRetreat, canUseAttack, createMatch } from "./engine";
import { attacksOf } from "./helpers";
import { foe, GLYPH, SYM_NAME, type CardInst, type GameState, type Pid, type Rps, type Unit } from "./types";
import { EmptySlot, PaperCard, Points, Syms } from "./widgets";

function rivalDeck(deck: string[]): string[] {
  const same = deck.length === PRESET_YARD.length && deck.every((id, i) => id === PRESET_YARD[i]);
  return same ? PRESET_CLASS : PRESET_YARD;
}

export function Match({
  deck,
  binder,
  mode,
  onExit,
}: {
  deck: string[];
  binder: string[];
  mode: "ai" | "hotseat";
  onExit: () => void;
}) {
  const [state, dispatch] = useReducer(apply, undefined, () =>
    createMatch({
      deck0: deck,
      deck1: mode === "ai" ? rivalDeck(deck) : deck,
      mode,
      binder,
    }),
  );
  const [hold, setHold] = useState<string | null>(null);
  const [arm, setArm] = useState<"deck" | "energy" | null>(null);
  const [retreating, setRetreating] = useState(false);
  const [discardOf, setDiscardOf] = useState<Pid | null>(null);

  useEffect(() => {
    setArm(null);
    setHold(null);
    setRetreating(false);
  }, [state.turn, state.current]);

  useEffect(() => {
    if (state.mode !== "ai" || state.phase === "over" || state.phase === "setup" || state.phase === "coin") return;
    const actor = state.prompt ? state.prompt.player : state.current;
    if (actor !== 1) return;
    const t = window.setTimeout(() => dispatch(chooseAction(state, 1)), 720);
    return () => window.clearTimeout(t);
  }, [state]);

  const viewer: Pid | null =
    state.prompt?.type === "coin" || state.prompt?.type === "pass"
      ? null
      : state.mode === "ai"
        ? 0
        : (state.prompt?.player ?? state.current);
  const opp: Pid | null = viewer == null ? null : foe(viewer);

  return (
    <div className="table-page">
      <header className="topbar">
        <button type="button" className="texty" onClick={onExit}>
          ← Sảnh
        </button>
        <Points value={state.players[state.mode === "ai" ? 1 : 0].points} who={state.names[state.mode === "ai" ? 1 : 0]} />
        <div className="turnpill">
          {state.phase === "over" ? "Kết thúc" : state.phase === "setup" ? "Dựng sân" : `Lượt ${state.turn || 1}`}
          {state.toTeLeft > 0 && <small> · Tồ tề {state.toTeLeft}</small>}
        </div>
        <Points value={state.players[state.mode === "ai" ? 0 : viewer ?? 0].points} who={state.mode === "ai" ? state.names[0] : state.names[viewer ?? 0]} />
        <span className="brand">Sân Trường</span>
      </header>

      {viewer == null || opp == null ? (
        <Splash state={state} dispatch={dispatch} />
      ) : (
        <Board
          state={state}
          viewer={viewer}
          opp={opp}
          dispatch={dispatch}
          hold={hold}
          setHold={setHold}
          arm={arm}
          setArm={setArm}
          retreating={retreating}
          setRetreating={setRetreating}
          onDiscard={setDiscardOf}
        />
      )}

      {state.phase === "over" && (
        <div className="overlay">
          <div className="sheet win">
            <p className="kicker">Trận đấu</p>
            <h2>{state.names[state.winner ?? 0]} thắng</h2>
            <p>{state.winReason}</p>
            <p className="scoreline">
              {state.players[0].points} – {state.players[1].points}
            </p>
            <button type="button" className="solid" onClick={onExit}>
              Về sảnh
            </button>
          </div>
        </div>
      )}

      {discardOf != null && (
        <div className="overlay" onClick={() => setDiscardOf(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Chồng hủy của {state.names[discardOf]}</h3>
            <div className="card-row">
              {state.players[discardOf].discard.length === 0 && <p>Chưa có lá nào.</p>}
              {state.players[discardOf].discard.map((c) => (
                <PaperCard key={c.uid} defId={c.defId} size="hand" />
              ))}
            </div>
            <button type="button" className="solid" onClick={() => setDiscardOf(null)}>
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Splash({ state, dispatch }: { state: GameState; dispatch: (a: Parameters<typeof apply>[1]) => void }) {
  const coin = state.prompt?.type === "coin";
  return (
    <div className="overlay static">
      <div className="sheet">
        {coin ? <div className={"coin " + (state.prompt?.first === 0 ? "heads" : "tails")}>✿</div> : <div className="pass-mark">Đưa máy</div>}
        <h2>{state.prompt?.title}</h2>
        {coin && <p>Người đi trước không rút thêm lá và không nhận thuộc tính ở lượt 1.</p>}
        <button type="button" className="solid" onClick={() => dispatch({ type: "ACK" })}>
          {coin ? "Bắt đầu" : "Tôi sẵn sàng"}
        </button>
      </div>
    </div>
  );
}

function Board({
  state,
  viewer,
  opp,
  dispatch,
  hold,
  setHold,
  arm,
  setArm,
  retreating,
  setRetreating,
  onDiscard,
}: {
  state: GameState;
  viewer: Pid;
  opp: Pid;
  dispatch: (a: Parameters<typeof apply>[1]) => void;
  hold: string | null;
  setHold: (id: string | null) => void;
  arm: "deck" | "energy" | null;
  setArm: (arm: "deck" | "energy" | null) => void;
  retreating: boolean;
  setRetreating: (v: boolean) => void;
  onDiscard: (p: Pid) => void;
}) {
  const me = state.players[viewer];
  const them = state.players[opp];
  const pr = state.prompt;
  const mine = pr?.player === viewer;

  function hot(unit: Unit, owner: Pid) {
    if (pr && mine) {
      if (pr.type === "attach" || pr.type === "setup") return owner === viewer;
      if (pr.type === "promote") return owner === viewer && me.bench.some((b) => b.uid === unit.uid);
      if (pr.type === "pick") {
        if (pr.accept === "opp-field") return owner === opp;
        if (pr.accept === "opp-bench") return owner === opp && them.bench.some((b) => b.uid === unit.uid);
        if (pr.accept === "ally-bench") return owner === viewer && me.bench.some((b) => b.uid === unit.uid);
        if (pr.cards?.some((c) => c.uid === unit.uid)) return true;
      }
    }
    if (!pr && state.current === viewer && owner === viewer) {
      if (arm === "energy" && state.pendingEnergy) return true;
      if (arm === "deck" && state.heldCard?.kind === "support") return true;
      if (hold) return true;
      if (retreating && me.bench.some((b) => b.uid === unit.uid)) return true;
    }
    return false;
  }

  function clickUnit(unit: Unit, owner: Pid) {
    if (pr?.type === "setup" && pr.player === viewer && owner === viewer) {
      dispatch({ type: "SETUP_RETURN", uid: unit.uid });
      return;
    }
    if (pr?.type === "attach" && pr.player === viewer && owner === viewer) {
      dispatch({ type: "PICK", uid: unit.uid });
      return;
    }
    if (pr?.type === "promote" && pr.player === viewer && owner === viewer) {
      dispatch({ type: "PICK", uid: unit.uid });
      return;
    }
    if (pr?.type === "pick" && pr.player === viewer && (hot(unit, owner) || pr.cards?.some((c) => c.uid === unit.uid))) {
      dispatch({ type: "PICK", uid: unit.uid });
      return;
    }
    if (!pr && state.current === viewer && owner === viewer && !hold && !retreating) {
      if (arm === "energy" && state.pendingEnergy) {
        dispatch({ type: "ATTACH_ENERGY", uid: unit.uid });
        setArm(null);
        return;
      }
      if (arm === "deck" && state.heldCard?.kind === "support") {
        dispatch({ type: "GIVE_HELD", uid: unit.uid });
        setArm(null);
        return;
      }
    }
    if (hold && owner === viewer && state.current === viewer && !pr) {
      dispatch({ type: "PLAY_SUPPORT", uid: hold, target: unit.uid });
      setHold(null);
      return;
    }
    if (retreating && owner === viewer && me.bench.some((b) => b.uid === unit.uid)) {
      dispatch({ type: "RETREAT", uid: unit.uid });
      setRetreating(false);
    }
  }

  function clickHand(card: CardInst) {
    if (pr?.type === "setup" && pr.player === viewer) {
      if (card.kind === "unit") dispatch({ type: "SETUP_PLAY", uid: card.uid });
      return;
    }
    if (pr?.type === "deploy" && pr.player === viewer && card.kind === "unit") {
      dispatch({ type: "PLAY_UNIT", uid: card.uid });
      return;
    }
    if (pr?.type === "pick" && pr.player === viewer && pr.cards?.some((c) => c.uid === card.uid)) {
      dispatch({ type: "PICK", uid: card.uid });
      return;
    }
    if (pr || state.current !== viewer || state.phase !== "play") return;
    if (card.kind === "unit") {
      dispatch({ type: "PLAY_UNIT", uid: card.uid });
      return;
    }
    const def = SUPPORT_MAP[card.defId];
    if (!def) return;
    if (def.kind === "instant") dispatch({ type: "PLAY_SUPPORT", uid: card.uid });
    else setHold(hold === card.uid ? null : card.uid);
  }

  const retreat = canRetreat(state, viewer);
  const thinking = state.mode === "ai" && (state.prompt ? state.prompt.player === 1 : state.current === 1) && state.phase === "play";
  const firstLock = state.opening && state.first === viewer && state.current === viewer && state.phase === "play";
  const mineHeld = state.current === viewer ? state.heldCard : null;
  const mineEnergy = state.current === viewer ? state.pendingEnergy : null;
  const canAct = state.phase === "play" && state.current === viewer && !pr && !state.pending;

  function clickDeck() {
    if (!canAct) return;
    setArm("deck");
    if (!me.drew && !state.heldCard && !firstLock) dispatch({ type: "DRAW_PILE" });
  }

  function clickEnergy() {
    if (!canAct) return;
    setArm("energy");
    if (!me.tookEnergy && !state.pendingEnergy && !firstLock) dispatch({ type: "ENERGY_PILE" });
  }

  function stashHeld() {
    if (!canAct || !state.heldCard) return;
    dispatch({ type: "STASH_HELD" });
    setArm(null);
  }

  return (
    <div className="felt">
      <Zone
        name={state.names[opp]}
        player={them}
        owner={opp}
        align="opp"
        onUnit={(u) => clickUnit(u, opp)}
        hot={(u) => hot(u, opp)}
        hideHand
        onDiscard={() => onDiscard(opp)}
      />

      <div className="logstrip">
        {state.log.slice(-5).map((line) => (
          <p key={line.id} className={line.tone}>
            {line.text}
          </p>
        ))}
        {me.secret && <p className="gold">{me.secret}</p>}
        {thinking && <p className="info">Máy đang đi...</p>}
      </div>

      <Zone
        name={state.names[viewer]}
        player={me}
        owner={viewer}
        align="me"
        onUnit={(u) => clickUnit(u, viewer)}
        hot={(u) => hot(u, viewer)}
        onDiscard={() => onDiscard(viewer)}
        attacks={
          me.active && state.phase === "play" ? (
            <div className="moves">
              {attacksOf(me.active).map((atk) => {
                const gate = canUseAttack(state, viewer, atk.id);
                return (
                  <button
                    key={atk.id}
                    type="button"
                    className={"move" + (atk.special ? " special" : "")}
                    disabled={!gate.ok || state.current !== viewer}
                    title={gate.reason}
                    onClick={() => dispatch({ type: "ATTACK", attackId: atk.id })}
                  >
                    <span>
                      <b>{atk.name}</b>
                      <Syms syms={atk.cost} />
                    </span>
                    <small>{atk.text}</small>
                    {!gate.ok && state.current === viewer && !state.prompt && <em>{gate.reason}</em>}
                  </button>
                );
              })}
            </div>
          ) : null
        }
      />

      {pr && mine && pr.type !== "setup" && (
        <div className="promptbar">
          <p>{pr.title}</p>
          {state.pendingEnergy && pr.type === "attach" && (
            <strong className={"sym big " + state.pendingEnergy}>{GLYPH[state.pendingEnergy]} {SYM_NAME[state.pendingEnergy]}</strong>
          )}
          {pr.type === "rps" && (
            <div className="rps">
              {(["rock", "paper", "scissors"] as Rps[]).map((pick) => (
                <button key={pick} type="button" className="solid" onClick={() => dispatch({ type: "RPS", pick })}>
                  {pick === "rock" ? "Búa" : pick === "paper" ? "Bao" : "Kéo"}
                </button>
              ))}
            </div>
          )}
          {pr.cards && pr.type === "pick" && (
            <div className="choices">
              {pr.cards.map((c) => (
                <button key={c.uid} type="button" onClick={() => dispatch({ type: "PICK", uid: c.uid })}>
                  <b>{c.label}</b>
                  {c.sub && <small>{c.sub}</small>}
                </button>
              ))}
            </div>
          )}
          {state.pending && !state.pending.stage && (pr.type === "pick" || pr.type === "rps") && (
            <button type="button" className="texty" onClick={() => dispatch({ type: "CANCEL" })}>
              Hủy chiêu
            </button>
          )}
        </div>
      )}

      {pr?.type === "setup" && mine && <p className="hint">{pr.title}</p>}
      {pr?.type === "deploy" && mine && <p className="hint">{pr.title} Bấm một nhân vật trên tay.</p>}
      {hold && <p className="hint">Chọn thẻ của bạn để đeo {SUPPORT_MAP[me.hand.find((c) => c.uid === hold)?.defId ?? ""]?.name}. Bấm lại lá phụ trợ để thôi.</p>}
      {retreating && <p className="hint">Chọn lá hàng chờ để đưa ra sân.</p>}
      {firstLock && <p className="hint">Lượt đầu không bốc bài và không nhận thuộc tính.</p>}
      {mineHeld && canAct && arm === "deck" && (
        <p className="hint">
          {mineHeld.kind === "support"
            ? "Bấm một lá trên sân để đeo phụ trợ, hoặc đưa lá này vào chỗ chưa lên trận."
            : "Đưa lá nhân vật vào chỗ chưa lên trận, rồi bấm lá đó để ra sân."}
          <button type="button" className="texty" onClick={stashHeld}>
            Đưa vào chưa lên trận
          </button>
        </p>
      )}
      {mineEnergy && canAct && arm === "energy" && (
        <p className="hint">
          Bấm một lá của bạn để gắn {GLYPH[mineEnergy]} {SYM_NAME[mineEnergy]}.
        </p>
      )}

      <div className="piles">
        <div className={"pile" + (arm === "deck" ? " on" : "") + (!canAct || firstLock ? " off" : "")}>
          <PaperCard faceDown size="mini" selected={arm === "deck"} onClick={clickDeck} />
          <small>Bài bốc {me.deck.length}</small>
        </div>
        {mineHeld && <PaperCard defId={mineHeld.defId} size="hand" selected onClick={stashHeld} />}
        <div className={"pile" + (arm === "energy" ? " on" : "") + (!canAct || firstLock ? " off" : "")}>
          <button type="button" className={"card back mini" + (arm === "energy" ? " selected" : "")} onClick={clickEnergy}>
            {mineEnergy ? <i className={"sym big " + mineEnergy}>{GLYPH[mineEnergy]}</i> : <span>Thuộc tính</span>}
          </button>
          <small>Bài thuộc tính {state.energyDeck.length}</small>
        </div>
      </div>

      <div className="wait-zone">
        <p className="wait-label">Chưa lên trận</p>
        <div className="hand">
          {me.hand.map((card) => (
            <PaperCard
              key={card.uid}
              defId={card.defId}
              size="hand"
              selected={hold === card.uid}
              hot={pr?.type === "setup" || pr?.type === "deploy" || pr?.cards?.some((c) => c.uid === card.uid)}
              onClick={() => clickHand(card)}
            />
          ))}
          {Array.from({ length: Math.max(0, 5 - me.hand.length) }).map((_, i) => (
            <EmptySlot key={i} label="Trống" hot={!!mineHeld && canAct} onClick={stashHeld} />
          ))}
        </div>
      </div>

      <footer className="dock">
        <span>
          Bộ bài {me.deck.length} · <button type="button" className="texty" onClick={() => onDiscard(viewer)}>Hủy {me.discard.length}</button>
        </span>
        {state.phase === "setup" && mine && (
          <button type="button" className="solid" disabled={!me.active} onClick={() => dispatch({ type: "SETUP_CONFIRM" })}>
            Xác nhận sân
          </button>
        )}
        {state.phase === "play" && state.current === viewer && (
          <>
            <button
              type="button"
              className="ghost"
              disabled={!retreat.ok}
              title={retreat.reason}
              onClick={() => {
                if (me.bench.length === 1) dispatch({ type: "RETREAT", uid: me.bench[0].uid });
                else setRetreating(!retreating);
              }}
            >
              Rút lui
            </button>
            <button type="button" className="solid end" disabled={!!pr && pr.type !== "attach"} onClick={() => dispatch({ type: "END_TURN" })}>
              Hết lượt
            </button>
          </>
        )}
      </footer>
    </div>
  );
}

function Zone({
  name,
  player,
  owner,
  align,
  onUnit,
  hot,
  hideHand,
  onDiscard,
  attacks,
}: {
  name: string;
  player: GameState["players"][number];
  owner: Pid;
  align: "opp" | "me";
  onUnit: (u: Unit) => void;
  hot: (u: Unit) => boolean;
  hideHand?: boolean;
  onDiscard: () => void;
  attacks?: React.ReactNode;
}) {
  void owner;
  const bench = <BenchRow player={player} hot={hot} onUnit={onUnit} />;
  return (
    <section className={"zone " + align}>
      <div className="zone-head">
        <strong>{name}</strong>
        {hideHand ? (
          <div className="backs">
            {player.hand.slice(0, 8).map((c) => (
              <i key={c.uid} />
            ))}
            <em>{player.hand.length}</em>
          </div>
        ) : (
          <span className="quiet">Tay {player.hand.length}</span>
        )}
        <button type="button" className="texty" onClick={onDiscard}>
          Hủy {player.discard.length}
        </button>
        <span className="quiet">Bài bốc {player.deck.length}</span>
      </div>
      {align === "opp" && bench}
      <div className="active-row">
        {player.active ? (
          <PaperCard unit={player.active} size="active" hot={hot(player.active)} onClick={() => onUnit(player.active!)} />
        ) : (
          <EmptySlot label="Trống" />
        )}
        {player.active && align === "opp" && (
          <div className="opp-moves">
            {attacksOf(player.active).map((atk) => (
              <p key={atk.id}>
                <b>{atk.name}</b> <Syms syms={atk.cost} bare />
                <small>{atk.text}</small>
              </p>
            ))}
            <p className="tags-inline">
              {UNIT_MAP[player.active.defId]?.tags.map((t) => (
                <em key={t} title={TAG_MAP[t]?.text}>
                  {TAG_MAP[t]?.name ?? t}
                </em>
              ))}
            </p>
          </div>
        )}
        {attacks}
      </div>
      {align === "me" && bench}
    </section>
  );
}

function BenchRow({
  player,
  hot,
  onUnit,
}: {
  player: GameState["players"][number];
  hot: (u: Unit) => boolean;
  onUnit: (u: Unit) => void;
}) {
  return (
    <div className="bench">
      {player.bench.map((u) => (
        <PaperCard key={u.uid} unit={u} size="bench" hot={hot(u)} onClick={() => onUnit(u)} />
      ))}
      {Array.from({ length: Math.max(0, 3 - player.bench.length) }).map((_, i) => (
        <EmptySlot key={i} label="Hàng chờ" />
      ))}
    </div>
  );
}
