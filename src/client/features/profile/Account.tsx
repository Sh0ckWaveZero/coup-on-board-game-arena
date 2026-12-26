import type { ReactNode } from "react";
import { Check, Crown, Lock, Pencil, Swords, Trophy } from "lucide-react";
import { rewards } from "../../../shared/rewards";
import type { Change, Data } from "./memberTypes";
import { cardSkin } from "./useFlair";
import { useAccount, type AccountTab } from "./useAccount";

type PanelProps = { data: Data; th: boolean; change: Change };

const REWARD_NAMES: Record<string, [en: string, th: string]> = {
  classic: ["Classic", "คลาสสิก"],
  phoenix: ["Phoenix", "ฟีนิกซ์"],
  eclipse: ["Eclipse", "สุริยคราส"],
  none: ["None", "ไม่มี"],
  embers: ["Embers", "ถ่านไฟ"],
  aurora: ["Aurora", "แสงเหนือ"],
};

export function Account({
  data,
  th,
  warning,
  logout,
  change,
  onResume,
}: PanelProps & {
  warning: ReactNode;
  logout: ReactNode;
  onResume: (room: string) => void;
}) {
  const { tab, setTab, editing, toggleEditing, rename, inputRef, editRef } = useAccount(change);
  const tabs: [AccountTab, string][] = [
    ["rewards", th ? "รางวัล" : "Rewards"],
    ["history", th ? "ประวัติ" : "History"],
    ["board", th ? "อันดับเดือนนี้" : "Monthly"],
    ["friends", th ? "เพื่อน" : "Friends"],
  ];
  return (
    <section className="membership membership--bare account">
      {warning}
      <div className="account-card">
        <Summary data={data} th={th}>
          <button
            ref={editRef}
            type="button"
            className="account-edit"
            aria-label={th ? "แก้ชื่อในเกม" : "Edit nickname"}
            aria-expanded={editing}
            onClick={toggleEditing}
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
        </Summary>
        {editing && (
          <form className="account-rename" onSubmit={rename}>
            <input
              ref={inputRef}
              aria-label={th ? "ชื่อในเกม" : "Nickname"}
              name="nickname"
              required
              maxLength={22}
              defaultValue={data.me!.nickname}
            />
            <button type="submit">{th ? "บันทึกชื่อ" : "Save name"}</button>
          </form>
        )}
        {data.rooms.map((room) => (
          <button key={room} type="button" onClick={() => onResume(room)}>
            {th ? "กลับห้อง" : "Resume"} {room}
          </button>
        ))}
      </div>
      <nav className="account-tabs" aria-label={th ? "ข้อมูลสมาชิก" : "Member details"}>
        {tabs.map(([id, label]) => (
          <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      <div className="account-panel">
        {tab === "rewards" && <Rewards data={data} th={th} change={change} />}
        {tab === "history" && <History data={data} th={th} />}
        {tab === "board" && <Board data={data} th={th} />}
        {tab === "friends" && <Friends data={data} th={th} change={change} />}
      </div>
      {logout}
    </section>
  );
}

function Summary({ data, th, children }: Omit<PanelProps, "change"> & { children: ReactNode }) {
  const { level, stats } = data;
  const me = data.me!;
  const progress = stats.xp % 100;
  return (
    <div className="account-summary">
      <div className="account-portrait">
        {me.image ? (
          <img src={me.image} width="84" height="84" alt="" />
        ) : (
          <span className="member-bar__initial" aria-hidden="true">
            {me.nickname.slice(0, 1)}
          </span>
        )}
        <b>
          <span className="visually-hidden">{th ? "เลเวล" : "Level"} </span>
          {level}
        </b>
      </div>
      <div className="account-summary__body">
        <div className="account-name">
          <strong>{me.nickname}</strong>
          {children}
        </div>
        <small>
          {th
            ? `ชนะ ${stats.wins} จาก ${stats.played} เกมออนไลน์`
            : `${stats.wins} wins in ${stats.played} online matches`}
        </small>
        <div className="member-bar__track" aria-hidden="true">
          <span style={{ width: progress + "%" }} />
        </div>
        <div className="account-summary__line">
          <small>{progress}/100 XP</small>
          <small>
            {th
              ? `อีก ${100 - progress} XP ถึงเลเวล ${level + 1}`
              : `${100 - progress} XP to level ${level + 1}`}
          </small>
        </div>
      </div>
    </div>
  );
}

function Rewards({ data, th, change }: PanelProps) {
  return (
    <>
      <h3>{th ? "หลังการ์ด" : "Card backs"}</h3>
      <Collectibles kind="card" data={data} th={th} change={change} />
      <h3>{th ? "เอฟเฟกต์การ์ด" : "Card effects"}</h3>
      <Collectibles kind="effect" data={data} th={th} change={change} />
      <h3>{th ? "ความสำเร็จ" : "Achievements"}</h3>
      <Achievements data={data} th={th} />
      <small className="account-note">
        {th
          ? "จบเกมออนไลน์ +25 XP · ชนะเพิ่มอีก 25 XP"
          : "Online match +25 XP · Victory bonus +25 XP"}
      </small>
    </>
  );
}

function Collectibles({ kind, data, th, change }: PanelProps & { kind: "card" | "effect" }) {
  const equipped = data.me![kind];
  return (
    <div className="collectibles" {...(kind === "effect" ? cardSkin({ card: data.me!.card, effect: "none" }) : {})}>
      {rewards.flatMap((item) => {
        if (item.kind !== kind) return [];
        const locked = data.level < item.level;
        return (
          <button
            key={item.id}
            type="button"
            disabled={locked}
            aria-pressed={equipped === item.id}
            onClick={() => change(kind, item.id)}
          >
            <span
              className={`collectibles__card ${item.id}`}
              {...(item.kind === "card" ? cardSkin({ card: item.id, effect: "none" }) : {})}
            >
              <RewardMark locked={locked} equipped={equipped === item.id} />
            </span>
            <span>{REWARD_NAMES[item.id]![th ? 1 : 0]}</span>
            <small className="collectibles__state">
              {rewardState(locked, equipped === item.id, item.level, th)}
            </small>
          </button>
        );
      })}
    </div>
  );
}

function RewardMark({ locked, equipped }: { locked: boolean; equipped: boolean }) {
  if (!locked && !equipped) return null;
  const Icon = locked ? Lock : Check;
  return (
    <span className="collectibles__mark">
      <Icon size={16} aria-hidden="true" />
    </span>
  );
}

function rewardState(locked: boolean, equipped: boolean, level: number, th: boolean) {
  if (locked) return th ? `ปลดล็อกเลเวล ${level}` : `Unlocks at ${level}`;
  if (equipped) return th ? "ใช้อยู่" : "Equipped";
  return th ? "แตะเพื่อใช้" : "Tap to equip";
}

function Achievements({ data, th }: Omit<PanelProps, "change">) {
  const { wins, played } = data.stats;
  const goals = [
    { Icon: Trophy, name: th ? "ชัยชนะแรก" : "First victory", unit: th ? "ชนะ" : "Wins", value: wins, goal: 1 },
    { Icon: Swords, name: th ? "ผู้ท้าชิง" : "Challenger", unit: th ? "เล่น" : "Matches", value: played, goal: 10 },
    { Icon: Crown, name: th ? "เจ้าบัลลังก์" : "Sovereign", unit: th ? "ชนะ" : "Wins", value: wins, goal: 25 },
  ];
  return (
    <ul role="list" className="achievements">
      {goals.map(({ Icon, name, unit, value, goal }) => (
        <li key={name} className={value >= goal ? "is-done" : undefined}>
          <span className="achievements__medal">
            <Icon size={24} aria-hidden="true" />
          </span>
          <div>
            <span>{name}</span>
            <small>
              {unit} {Math.min(value, goal)}/{goal}
            </small>
          </div>
        </li>
      ))}
    </ul>
  );
}

function History({ data, th }: Omit<PanelProps, "change">) {
  if (!data.history.length)
    return <p>{th ? "ยังไม่มีประวัติเกมออนไลน์" : "No online matches yet"}</p>;
  return (
    <ul role="list" className="account-list">
      {data.history.map((h) => (
        <li key={h.match}>
          <b>{h.won ? (th ? "ชนะ" : "Won") : th ? "แพ้" : "Lost"}</b>
          <span className="account-list__main">
            {h.mode} <small>{new Date(h.ended).toLocaleString(th ? "th-TH" : "en-GB")}</small>
          </span>
          <small>+{h.xp} XP</small>
        </li>
      ))}
    </ul>
  );
}

function Board({ data, th }: Omit<PanelProps, "change">) {
  if (!data.board.length)
    return <p>{th ? "เดือนนี้ยังไม่มีอันดับ" : "No rankings this month yet"}</p>;
  return (
    <ol role="list" className="account-list">
      {data.board.map((p, index) => (
        <li key={p.id}>
          <b>{index + 1}</b>
          <span className="account-list__main">{p.nickname}</span>
          <small>
            {p.xp} XP · {th ? `ชนะ ${p.wins}` : `${p.wins} wins`}
          </small>
        </li>
      ))}
    </ol>
  );
}

function Friends({ data, th, change }: PanelProps) {
  const me = data.me!;
  if (!data.people.length)
    return <p>{th ? "ยังไม่มีสมาชิกคนอื่น" : "No other members yet"}</p>;
  return (
    <ul role="list" className="account-list">
      {data.people.map((p) => (
        <li key={p.id}>
          <span className="account-list__main">
            {p.nickname}
            {p.accepted && " ✓"}
          </span>
          {!p.sender && (
            <button type="button" onClick={() => change("invite", p.id)}>
              {th ? "เพิ่มเพื่อน" : "Add friend"}
            </button>
          )}
          {p.sender && !p.accepted && p.sender !== me.id && (
            <button type="button" onClick={() => change("accept", p.id)}>
              {th ? "ยอมรับ" : "Accept"}
            </button>
          )}
          {p.sender && (
            <button type="button" onClick={() => change("remove", p.id)}>
              {p.accepted ? (th ? "ลบเพื่อน" : "Remove") : th ? "ยกเลิก" : "Cancel"}
            </button>
          )}
          {data.admin && (
            <button type="button" onClick={() => change(p.banned ? "unban" : "ban", p.id)}>
              {p.banned ? "Unban" : "Ban"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
