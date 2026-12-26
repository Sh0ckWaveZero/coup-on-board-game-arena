import { Pool } from "pg";
import { makeSignature } from "better-auth/crypto";
import assert from "node:assert/strict";
import { recordMatch } from "../src/server/members";
const origin = process.env.BETTER_AUTH_URL;
assert.equal(origin, "http://127.0.0.1:33989");
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
assert.equal(new URL(process.env.DATABASE_URL).pathname, "/court_member_test");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
async function fixture(id) {
  const token = crypto.randomUUID();
  await pool.query(
    'insert into "user"(id,name,email) values ($1,$1,$2)',
    [id, id + "@example.invalid"]
  );
  await pool.query(
    "insert into session(id,user_id,token,updated_at,expires_at) values($1,$2,$1,now(),now()+interval '10 minutes')",
    [token, id]
  );
  const cookie =
    "court.session_token=" +
    encodeURIComponent(
      token + "." + (await makeSignature(token, process.env.BETTER_AUTH_SECRET))
    );
  const api = async (action, target, status = 200) => {
    const res = await fetch(origin + "/coup/api/member", {
      headers: { origin, cookie, "content-type": "application/json" },
      method: action ? "POST" : "GET",
      body: action ? JSON.stringify({ action, target }) : undefined,
    });
    assert.equal(res.status, status);
    return res.json();
  };
  assert.equal((await api()).me?.id, id);
  return { cookie, api };
}
const a = await fixture("test-a"),
  b = await fixture("test-b");
await b.api("ban", "test-a", 403);
await a.api("invite", "test-b");
assert.equal((await b.api("accept", "test-a")).people[0].accepted, true);
await b.api("remove", "test-a");
await b.api("card", "phoenix", 403);
for (const match of ["a", "a", "b"])
  await recordMatch(match, "classic", [{ id: "1", userId: "test-b" }], "1");
assert.equal((await b.api()).stats.xp, 100);
assert.equal((await b.api("card", "phoenix")).me.card, "phoenix");
function connect(user, payload) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(origin.replace("http", "ws") + "/coup/ws", {
      headers: { origin, cookie: user.cookie },
    });
    const timeout = setTimeout(() => reject(Error("timeout")), 3000);
    ws.onopen = () => ws.send(JSON.stringify(payload));
    ws.onmessage = (e) => {
      clearTimeout(timeout);
      resolve({ ws, ...JSON.parse(e.data) });
    };
  });
}
const seat = await connect(a, { type: "create", name: "tester" });
assert.equal(seat.type, "joined");
const denied = await connect(b, {
  type: "resume",
  roomId: seat.roomId,
  sessionToken: seat.sessionToken,
});
assert.equal(denied.type, "error");
const resumed = await connect(a, { type: "resume", roomId: seat.roomId });
assert.equal(resumed.type, "joined");
denied.ws.close();
const seen = (ws, matches) =>
  new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Flair not seen")), 3000);
    ws.addEventListener("message", function listen(event) {
      const message = JSON.parse(event.data);
      const flair = message.type === "roster" && message.players[1]?.flair;
      if (!flair || !matches(flair)) return;
      clearTimeout(timeout);
      ws.removeEventListener("message", listen);
      resolve(flair);
    });
  });
const joinedLook = seen(resumed.ws, () => true);
const opponent = await connect(b, {
  type: "join",
  roomId: seat.roomId,
  flair: { level: 99, card: "eclipse", effect: "aurora" },
});
assert.equal(opponent.type, "joined");
assert.deepEqual(await joinedLook, { level: 2, card: "phoenix", effect: "none" });
const changedLook = seen(resumed.ws, (flair) => flair.card === "classic");
await b.api("card", "classic");
await changedLook;
const started = new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(Error("Game did not start")), 3000);
  resumed.ws.onmessage = (event) => {
    if (JSON.parse(event.data).type === "state") {
      clearTimeout(timeout);
      resolve();
    }
  };
});
resumed.ws.send(JSON.stringify({ type: "start", firstPlayerId: opponent.playerId }));
await started;
resumed.ws.close();
await Bun.sleep(Number(process.env.DISCONNECT_GRACE_MS || 6000) + 500);
assert.ok((await a.api()).rooms.includes(seat.roomId));
const reclaimed = await connect(a, { type: "resume", roomId: seat.roomId });
assert.equal(reclaimed.type, "joined");
assert.equal(reclaimed.playerId, seat.playerId);
reclaimed.ws.close();
opponent.ws.close();
await a.api("ban", "test-b");
assert.equal((await b.api()).banned, true);
await a.api("unban", "test-b");
console.log("Member integration passed");
await pool.query("delete from \"user\" where id in ('test-a','test-b')");
await pool.end();
process.exit(0);
