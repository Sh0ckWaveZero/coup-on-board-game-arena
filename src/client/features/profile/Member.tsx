import useSWR from "swr";
import { useState } from "react";
import { appBasePath } from "../../app/model";
import { Account } from "./Account";
import { DiscordMark } from "./DiscordMark";
import { MemberBar } from "./MemberBar";
import type { Data } from "./memberTypes";
import "./member.css";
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
export async function loadMember(path="member") {
  const data: Data = await request(path);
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
      className="account-logout"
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
      <section className="membership membership--bare">
        {warning}
        <button
          type="button"
          className="discord-button"
          onClick={() =>
            run(
              request("auth/sign-in/social", {
                provider: "discord",
                callbackURL: location.href,
              }).then((result) => location.assign(result.url))
            )
          }
        >
          <DiscordMark />
          {th ? "เข้าสู่ระบบด้วย Discord" : "Sign in with Discord"}
        </button>
      </section>
    );
  const { level } = data;
  if (compact)
    return (
      <section className="membership membership--bare">
        <MemberBar
          name={me.nickname}
          image={me.image}
          level={level}
          xp={data.stats.xp}
          th={th}
          onOpen={onOpen}
        />
      </section>
    );
  return (
    <Account
      data={data}
      th={th}
      warning={warning}
      logout={logout}
      change={change}
      onResume={resume}
    />
  );
}
