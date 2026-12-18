import { useEffect, useRef, useState } from "react";
import { SUPPORT_MAP, TAG_MAP, UNIT_MAP, tierLabel, unitEnergies } from "./cards";
import { GLYPH, STATUS_META, type StatusId, type Sym, type Unit } from "./types";

export function Syms({ syms, bare = false }: { syms: Sym[]; bare?: boolean }) {
  return (
    <span className={bare ? "syms bare" : "syms"}>
      {syms.map((s, i) => (
        <i key={i} className={"sym " + s} title={s}>
          {GLYPH[s]}
        </i>
      ))}
    </span>
  );
}

export function Points({ value, who }: { value: number; who: string }) {
  return (
    <div className="points" title={`${who}: ${value} điểm`}>
      <span>{who}</span>
      <b>
        {[0, 1, 2].map((i) => (
          <em key={i} className={i < Math.min(3, value) ? "on" : ""}>
            ✿
          </em>
        ))}
      </b>
      <small>{value}</small>
    </div>
  );
}

function useFlash(hp: number) {
  const prev = useRef(hp);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    if (hp < prev.current) setFlash("hurt");
    else if (hp > prev.current) setFlash("mend");
    prev.current = hp;
    const t = window.setTimeout(() => setFlash(""), 520);
    return () => window.clearTimeout(t);
  }, [hp]);
  return flash;
}

export function PaperCard({
  defId,
  unit,
  faceDown,
  size = "hand",
  selected,
  hot,
  dim,
  onClick,
}: {
  defId?: string;
  unit?: Unit;
  faceDown?: boolean;
  size?: "hand" | "bench" | "active" | "mini" | "pocket" | "sheet";
  selected?: boolean;
  hot?: boolean;
  dim?: boolean;
  onClick?: () => void;
}) {
  const id = unit?.defId ?? defId;
  const flash = useFlash(unit?.hp ?? 0);
  if (faceDown || !id) {
    return (
      <button type="button" className={"card back " + size + (selected ? " selected" : "")} onClick={onClick} aria-label="Lá úp">
        <span>Sân Trường</span>
      </button>
    );
  }
  const support = SUPPORT_MAP[id];
  const unitDef = UNIT_MAP[id];
  const art = support?.art ?? unitDef?.art ?? ["#ddd", "#bbb"];
  const emoji = support?.emoji ?? unitDef?.emoji ?? "🂠";
  const name = support?.name ?? unitDef?.name ?? id;
  const hp = unit?.hp ?? unitDef?.hp;
  const max = unit?.maxHp ?? unitDef?.hp ?? 1;
  const tier = unitDef ? tierLabel(unitDef.tier, unitDef.banned) : "";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={[
        "card",
        size,
        unitDef?.tier ? "tier-" + unitDef.tier : "support-card",
        unitDef?.banned ? "banned" : "",
        selected ? "selected" : "",
        hot ? "hot" : "",
        dim ? "dim" : "",
        flash,
      ].join(" ")}
      onClick={onClick}
    >
      <span className="art" style={{ background: `linear-gradient(145deg, ${art[0]}, ${art[1]})` }}>
        <em>{emoji}</em>
        {tier && <b className="seal">{tier}</b>}
        {unitDef?.banned && <b className="ban">CẤM</b>}
      </span>
      <span className="card-name">{name}</span>
      {unitDef && (
        <span className="hp-row">
          <i style={{ width: `${Math.max(0, Math.min(100, ((hp ?? 0) / max) * 100))}%` }} />
          <small>
            {hp}/{max}
          </small>
        </span>
      )}
      {unit && unit.energy.length > 0 && <Syms syms={unit.energy} />}
      {unit && unit.statuses.length > 0 && (
        <span className="statuses">
          {unit.statuses.map((st) => (
            <em key={st.id} className={STATUS_META[st.id].bad ? "bad" : "good"} title={STATUS_META[st.id].blurb}>
              {STATUS_META[st.id as StatusId].name}
              {st.stacks > 1 ? ` ${st.stacks}` : ""}
            </em>
          ))}
        </span>
      )}
      {unit?.support && <span className="tool">{SUPPORT_MAP[unit.support]?.emoji} {SUPPORT_MAP[unit.support]?.name}</span>}
      {unit?.rooted && <span className="flag">Khóa chân</span>}
      {unit?.haoOn && <span className="flag">Bù nhìn</span>}
      {unit?.shield === 1 && <span className="flag">Đỡ đòn</span>}
      {unit?.copiedDefId && <span className="flag">Đang sao chép</span>}
      {!unit && size !== "mini" && size !== "pocket" && <Printed id={id} />}
    </Tag>
  );
}

function Printed({ id }: { id: string }) {
  const unitDef = UNIT_MAP[id];
  const support = SUPPORT_MAP[id];
  if (unitDef) {
    const types = unitEnergies(id);
    return (
      <span className="printed">
        <span className="meta-line">
          <b>{unitDef.hp} HP</b>
          <b>{unitDef.points} điểm</b>
          {types.length > 0 && <Syms syms={types} />}
        </span>
        {unitDef.tags.length > 0 && (
          <span className="tags">
            {unitDef.tags.map((t) => (
              <em key={t} title={TAG_MAP[t]?.text}>
                {TAG_MAP[t]?.mark ? `${TAG_MAP[t].mark} ` : ""}
                {TAG_MAP[t]?.name ?? t}
              </em>
            ))}
          </span>
        )}
        {unitDef.attacks.map((a) => (
          <span key={a.id} className="atk">
            <span className="atk-top">
              <Syms syms={a.cost} />
              <b>{a.special && !a.name.includes("SPECIAL") ? `${a.name} · SPECIAL` : a.name}</b>
              {a.power > 0 && <strong>{a.power}</strong>}
            </span>
            <small>{a.text}</small>
          </span>
        ))}
      </span>
    );
  }
  if (support) {
    return (
      <span className="printed">
        <span className="meta-line">{support.kind === "instant" ? "Dùng ngay" : "Phụ trợ"}</span>
        <small className="blurb">{support.text}</small>
      </span>
    );
  }
  return null;
}

export function EmptySlot({ label, hot, onClick }: { label: string; hot?: boolean; onClick?: () => void }) {
  return (
    <button type="button" className={"slot" + (hot ? " hot" : "")} onClick={onClick}>
      {label}
    </button>
  );
}
