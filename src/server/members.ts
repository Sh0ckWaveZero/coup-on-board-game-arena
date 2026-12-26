import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./authSchema";
import { profiles, results } from "./memberSchema";
import { levelFor, matchXP, rewards, type Flair } from "../shared/rewards";

const env = process.env;
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
});
const db = drizzle(pool);
const admins = new Set(env.ADMIN_USER_IDS?.split(",").map((s) => s.trim()));
export const enabled = Boolean(
  env.DATABASE_URL &&
    env.DISCORD_CLIENT_ID &&
    env.DISCORD_CLIENT_SECRET &&
    env.BETTER_AUTH_SECRET &&
    env.BETTER_AUTH_URL
);
const origin = enabled ? new URL(env.BETTER_AUTH_URL!).origin : "";
const auth = enabled
  ? betterAuth({
      baseURL: origin,
      basePath:
        ((env.BASE_PATH ?? "/coup").replace(/\/$/, "") || "") + "/api/auth",
      secret: env.BETTER_AUTH_SECRET,
      database: drizzleAdapter(db, { provider: "pg", schema }),
      socialProviders: {
        discord: {
          clientId: env.DISCORD_CLIENT_ID!,
          clientSecret: env.DISCORD_CLIENT_SECRET!,
        },
      },
      session: { expiresIn: 30 * 86400 },
      advanced: { cookiePrefix: "court" },
      account: { encryptOAuthTokens: true },
    })
  : null;
export type Identity = {
  id: string;
  session: string;
  expires: number;
  name: string;
  banned: boolean;
};
export async function identify(
  headers: Headers
): Promise<Identity | undefined> {
  const current = await auth?.api.getSession({ headers });
  if (!current) return;
  const { user, session } = current;
  await db
    .insert(profiles)
    .values({ id: user.id, nickname: user.name.slice(0, 22) || "Guest" })
    .onConflictDoNothing();
  const {
    rows: [p],
  } = await pool.query("select nickname,banned from profiles where id=$1", [
    user.id,
  ]);
  return {
    id: user.id,
    name: p.nickname,
    banned: p.banned,
    session: session.id,
    expires: +new Date(session.expiresAt),
  };
}
export async function recordMatch(
  match: string,
  mode: string,
  players: { userId?: string; id: string }[],
  winner: string,
  ended = Date.now()
) {
  const rows = players.flatMap((p) =>
    p.userId
      ? [
          {
            match,
            member: p.userId,
            ended: new Date(ended),
            mode,
            won: p.id === winner,
            xp: matchXP(p.id === winner),
          },
        ]
      : []
  );
  if (rows.length) await db.insert(results).values(rows).onConflictDoNothing();
}
export async function loadFlair(id: string): Promise<Flair | undefined> {
  const { rows: [row] } = await pool.query(
    'select p.card,p.effect,u.image,(select coalesce(sum(xp),0)::int from results where member=p.id) xp from profiles p join "user" u using(id) where p.id=$1',
    [id]
  );
  if (!row) return;
  return { image: row.image ?? undefined, level: levelFor(row.xp), card: row.card, effect: row.effect };
}
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "no-store" } });
async function totals(id: string) {
  return (
    await pool.query(
      "select coalesce(sum(xp),0)::int xp,count(*)::int played,count(*) filter(where won)::int wins from results where member=$1",
      [id]
    )
  ).rows[0];
}
export async function membership(
  req: Request,
  path: string,
  active: (id: string) => string[],
  disconnect: (id: string, session?: string) => void,
  flairChanged: (id: string) => void
) {
  if (!auth) return json({ enabled: false });
  if (path.startsWith("/api/auth/")) {
    const logout =
      path === "/api/auth/sign-out" ? await identify(req.headers) : undefined;
    const response = await auth.handler(req);
    if (logout && response.ok) disconnect(logout.id, logout.session);
    return response;
  }
  const me = await identify(req.headers);
  if (!me) return json({ enabled: true });
  if (me.banned) return json({ enabled: true, banned: true });
  const id = me.id,
    admin = admins.has(id);
  if (req.method === "GET" && new URL(req.url).searchParams.has("summary")) {
    const {rows:[profile]} = await pool.query("select * from profiles where id=$1",[id]);
    return json({enabled:true,me:profile});
  }
  const stats = await totals(id);
  const level = levelFor(stats.xp);
  if (req.method === "POST") {
    if (
      req.headers.get("origin") !== origin ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      return json({}, 403);
    const { action, target } = await req.json();
    if (typeof target !== "string" || !target.trim() || target.length > 128)
      return json({}, 400);
    const pair = [id, target].sort();
    const item = rewards.find(
      (r) => r.id === target && r.kind === action && r.level <= level
    );
    if (item) {
      await pool.query(
        item.kind === "card"
          ? "update profiles set card=$2 where id=$1"
          : "update profiles set effect=$2 where id=$1",
        [id, target]
      );
      flairChanged(id);
    }
    else if (action === "rename")
      await pool.query("update profiles set nickname=$2 where id=$1", [
        id,
        target.trim().slice(0, 22),
      ]);
    else if (target === id) return json({}, 400);
    else if (action === "invite")
      await pool.query(
        "insert into friends(low,high,sender) select $1,$2,$3 from profiles where id=$4 and not banned on conflict do nothing",
        [...pair, id, target]
      );
    else if (action === "accept")
      await pool.query(
        "update friends set accepted=true where low=$1 and high=$2 and sender<>$3",
        [...pair, id]
      );
    else if (action === "remove")
      await pool.query("delete from friends where low=$1 and high=$2", pair);
    else if (
      admin &&
      !admins.has(target) &&
      (action === "ban" || action === "unban")
    ) {
      await pool.query("update profiles set banned=$2 where id=$1", [
        target,
        action === "ban",
      ]);
      if (action === "ban") disconnect(target);
    } else return json({}, 403);
  }
  const [profile, history, board, people] = await Promise.all([
    pool.query(
      'select p.*,u.image from profiles p join "user" u using(id) where id=$1',
      [id]
    ),
    pool.query(
      "select * from results where member=$1 order by ended desc limit 50",
      [id]
    ),
    pool.query(
      `select p.id,p.nickname,sum(r.xp)::int xp,count(*) filter(where won)::int wins from results r join profiles p on p.id=r.member where not banned and ended>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' group by p.id order by xp desc,wins desc,p.id limit 50`
    ),
    pool.query(
      `select p.*,f.sender,f.accepted from profiles p left join friends f on (low=$1 and high=p.id or high=$1 and low=p.id) where p.id<>$1 and ($2 or not banned) order by f.sender nulls last,p.nickname`,
      [id, admin]
    ),
  ]);
  return json({
    enabled: true,
    me: profile.rows[0],
    admin,
    stats,
    level,
    history: history.rows,
    board: board.rows,
    people: people.rows,
    rooms: active(id),
  });
}

export async function invalidSessions(ids:string[]){
 if(!ids.length)return [];
 const {rows}=await pool.query('select s.id from session s join profiles p on s.user_id=p.id where s.id=any($1::text[]) and not p.banned and s.expires_at>now()', [ids]);
 const valid=new Set(rows.map(row=>row.id));
 return ids.filter(id=>!valid.has(id));
}
