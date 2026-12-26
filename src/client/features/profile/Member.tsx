import useSWR from "swr";
import { useState } from "react";
import { appBasePath } from "../../app/model";
import { rewards } from "../../../shared/rewards";
import "./member.css";
type Person = {
  id: string;
  nickname: string;
  sender?: string;
  accepted: boolean;
  banned: boolean;
};
type Data = {
  enabled: boolean;
  banned?: boolean;
  me?: Person & { image?: string; card: string; effect: string };
  admin: boolean;
  stats: { xp: number; played: number; wins: number };
  level: number;
  rooms: string[];
  history: {
    match: string;
    ended: string;
    mode: string;
    won: boolean;
    xp: number;
  }[];
  board: (Person & { xp: number; wins: number })[];
  people: Person[];
};
const api = () => appBasePath() + "api/";
async function request(path: string, body?: object) {
  const res = await fetch(
    api() + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}
  );
  if (!res.ok) throw Error("Account unavailable");
  return res.json();
}
let original = "";
function apply(data: Data) {
  const root = document.documentElement;
  original ||= root.style.getPropertyValue("--bg-card-back");
  root.style.setProperty("--bg-card-back", original);
  root.dataset.effect = data.me?.effect ?? "none";
  root.dataset.card = data.me?.card ?? "classic";
  if (data.me && data.me.card !== "classic")
    root.style.setProperty(
      "--bg-card-back",
      'url("' + appBasePath() + data.me.card + '.webp")'
    );
}
export async function loadMember(path="member") {
  const data: Data = await request(path);
  apply(data);
  return data;
}
function resume(room: string) {
  const url = new URL(location.href);
  url.searchParams.set("room", room);
  url.searchParams.set("resume", "member");
  location.assign(url.href);
}
export function Member({
  lang,
  compact = false,
  onOpen,
}: {
  lang: string;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const {
    data,
    mutate: set,
    error: loadError,
  } = useSWR("member", loadMember);
  const [error, fail] = useState(false);

  const th = lang === "th";

  function run(job: Promise<unknown>) {
    fail(false);
    void job.catch(() => fail(true));
  }
  function change(action: string, target: string) {
    run(
      request("member", { action, target }).then((next) => {
        apply(next);
        void set(next, false);
      })
    );
  }
  const warning =
    error || loadError ? (
      <p role="alert">{th ? "เชื่อมต่อบัญชีไม่ได้" : "Account unavailable"}</p>
    ) : null;
  if (!data?.enabled) return warning;
  const logout = (
    <button
      type="button"
      onClick={() =>
        run(request("auth/sign-out", {}).then(() => location.reload()))
      }
    >
      {th ? "ออกจากระบบ" : "Sign out"}
    </button>
  );
  if (data.banned)
    return (
      <section className="membership">
        {th ? "บัญชีถูกระงับ" : "Account suspended"}
        {logout}
      </section>
    );
  const me = data.me;
  if (!me)
    return (
      <section className="membership">
        {warning}
        <button
          type="button"
          onClick={() =>
            run(
              request("auth/sign-in/social", {
                provider: "discord",
                callbackURL: location.href,
              }).then((result) => location.assign(result.url))
            )
          }
        >
          {th ? "เข้าสู่ระบบด้วย Discord" : "Sign in with Discord"}
        </button>
      </section>
    );
  const { level } = data;
  const title = (
    <>
      {" "}
      {me.image && <img src={me.image} width="32" height="32" alt="" />}
      {me.nickname} · Lv. {level}
    </>
  );
  if (compact)
    return (
      <section className="membership">
        <button type="button" onClick={onOpen}>
          {title}
        </button>
      </section>
    );
  return (
    <Account
      data={data}
      th={th}
      title={title}
      warning={warning}
      logout={logout}
      change={change}
    />
  );
}
function Account({
  data,
  th,
  title,
  warning,
  logout,
  change,
}: {
  data: Data;
  th: boolean;
  title: React.ReactNode;
  warning: React.ReactNode;
  logout: React.ReactNode;
  change: Change;
}) {
  const [tab, select] = useState("rewards");
  const { level, stats, rooms } = data;
  const me = data.me!;
  const tabs = {
    rewards: th ? "รางวัล" : "Rewards",
    history: th ? "ประวัติ" : "History",
    board: th ? "อันดับเดือนนี้" : "Monthly",
    friends: th ? "เพื่อน" : "Friends",
  };
  return (
    <section className="membership">
      {warning}
      <strong>{title}</strong>
      <span>
        {stats.xp} XP · {stats.wins}/{stats.played} {th ? "ชนะ" : "wins"}
      </span>
      <div className="xp-line">
        <div style={{ width: (stats.xp % 100) + "%" }} />
      </div>
      <small>
        {100 - (stats.xp % 100)} XP → Lv. {level + 1}
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change(
            "rename",
            String(new FormData(e.currentTarget).get("nickname"))
          );
        }}
      >
        <input
          aria-label={th ? "ชื่อในเกม" : "Nickname"}
          name="nickname"
          required
          maxLength={22}
          defaultValue={me.nickname}
        />
        <button type="submit">{th ? "บันทึก" : "Save"}</button>
      </form>
      {rooms.map((room) => (
        <button key={room} type="button" onClick={() => resume(room)}>
          {th ? "กลับห้อง" : "Resume"} {room}
        </button>
      ))}
      <nav>
        {Object.entries(tabs).map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={tab === id}
            onClick={() => select(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "rewards" && <Rewards data={data} th={th} change={change} />}
      {tab === "history" &&
        data.history.map((h) => (
          <p key={h.match}>
            {new Date(h.ended).toLocaleString()} · {h.mode} ·{" "}
            {h.won ? (th ? "ชนะ" : "Won") : th ? "แพ้" : "Lost"} +{h.xp} XP
          </p>
        ))}
      {tab === "board" && (
        <ol>
          {data.board.map((p) => (
            <li key={p.id}>
              {p.nickname} · {p.xp} XP · {p.wins} 🏆
            </li>
          ))}
        </ol>
      )}
      {tab === "friends" && <Friends data={data} th={th} change={change} />}
      {logout}
    </section>
  );
}

type Change = (action: string, target: string) => void;
function Friends({
  data,
  th,
  change,
}: {
  data: Data;
  th: boolean;
  change: Change;
}) {
  const me = data.me!;
  return (
    <>
      {" "}
      {data.people.map((p) => (
        <div className="friend-row" key={p.id}>
          {p.nickname}
          {p.accepted && " ✓"}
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
              {p.accepted
                ? th
                  ? "ลบเพื่อน"
                  : "Remove"
                : th
                ? "ยกเลิก"
                : "Cancel"}
            </button>
          )}
          {data.admin && (
            <button
              type="button"
              onClick={() => change(p.banned ? "unban" : "ban", p.id)}
            >
              {p.banned ? "Unban" : "Ban"}
            </button>
          )}
        </div>
      ))}
    </>
  );
}

function Rewards({
  data,
  th,
  change,
}: {
  data: Data;
  th: boolean;
  change: Change;
}) {
  const me = data.me!;
  const { stats, level } = data;
  return (
    <>
      <p>
        {th
          ? "จบเกมออนไลน์ +25 XP · ชนะเพิ่มอีก 25 XP"
          : "Online match +25 XP · Victory bonus +25 XP"}
      </p>
      <div className="collectibles">
        {rewards.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={level < item.level}
            aria-pressed={me[item.kind] === item.id}
            onClick={() => change(item.kind, item.id)}
          >
            {item.kind === "card" && item.id !== "classic" ? (
              <img
                src={appBasePath() + item.id + ".webp"}
                width="64"
                height="96"
                alt=""
              />
            ) : (
              <span className={item.id}>✦</span>
            )}
            {item.id} · Lv. {item.level}
          </button>
        ))}
      </div>
      <h3>{th ? "ความสำเร็จ" : "Achievements"}</h3>
      {[
        [th ? "ชัยชนะแรก" : "First victory", stats.wins >= 1],
        [th ? "ผู้ท้าชิง" : "Challenger", stats.played >= 10],
        [th ? "เจ้าบัลลังก์" : "Sovereign", stats.wins >= 25],
      ].map(([name, done]) => (
        <span key={String(name)}>
          {done ? "◆" : "◇"} {name}{" "}
        </span>
      ))}
    </>
  );
}
