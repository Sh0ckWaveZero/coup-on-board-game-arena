import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GameView } from "../src/shared/engine";
import { SHUFFLE_STYLES } from "../src/shared/shuffle";

interface Msg {
  type: string;
  [key: string]: unknown;
}

function roomClient(url: string) {
  // The DOM typing hides Bun's second argument, which sets the Origin a browser would send.
  const socket = new WebSocket(url, { headers: { origin: new URL(url).origin.replace(/^ws/, "http") } } as unknown as string[]);
  const inbox: Msg[] = [];
  const waiters: { type: string; predicate: (m: Msg) => boolean; resolve: (m: Msg) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }[] = [];
  socket.addEventListener("message", (event) => {
    let message: Msg;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    const index = waiters.findIndex((waiter) => waiter.type === message.type && waiter.predicate(message));
    if (index >= 0) {
      const [waiter] = waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    } else inbox.push(message);
  });
  return {
    socket,
    opened: new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("WebSocket error")), { once: true });
    }),
    send(message: unknown) { socket.send(JSON.stringify(message)); },
    /** Whether a message of this type has arrived and not been consumed. */
    has(type: string) { return inbox.some((message) => message.type === type); },
    wait(type: string, predicate: (m: Msg) => boolean = () => true): Promise<Msg> {
      const index = inbox.findIndex((message) => message.type === type && predicate(message));
      if (index >= 0) return Promise.resolve(inbox.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = { type, predicate, resolve, reject, timer: setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 4500) };
        waiters.push(waiter);
      });
    },
  };
}

async function waitForServer(url: string, proc: ReturnType<typeof Bun.spawn>) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (proc.exitCode !== null) throw new Error("Room server exited before it became ready.");
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) return;
    } catch { /* Server is still starting. */ }
    await Bun.sleep(60);
  }
  throw new Error("Room server did not become ready.");
}

test("a 3-player Bun TS WebSocket room keeps hidden hands private and advances a challenged action", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const redirectRes = await fetch(`${base}/coup?room=ABCDE`, { redirect: "manual" });
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("location")).toBe("/coup/?room=ABCDE");
    const subHealth = await fetch(`${base}/coup/health`);
    expect(subHealth.ok).toBe(true);
    const metaHtml = await (await fetch(`${base}/coup/?room=ABCDE`, {
      headers: { "x-forwarded-proto": "https", "x-forwarded-host": "game.midseelee.com" },
    })).text();
    expect(metaHtml).toContain('property="og:title" content="เข้าร่วมห้อง ABCDE · COUP — ราชสำนักแห่งเถ้าถ่าน"');
    expect(metaHtml).toContain('property="og:image" content="https://game.midseelee.com/coup/assets/og-cover.jpg"');
    expect(metaHtml).toContain('property="og:url" content="https://game.midseelee.com/coup/?room=ABCDE"');
    const ogRes = await fetch(`${base}/coup/assets/og-cover.jpg`);
    expect(ogRes.ok).toBe(true);
    expect(ogRes.headers.get("content-type")).toBe("image/jpeg");
    const pwaRes = await fetch(`${base}/coup/manifest.webmanifest`);
    expect(pwaRes.ok).toBe(true);
    expect(pwaRes.headers.get("content-type")).toContain("application/manifest+json");

    const a = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(a);
    await a.opened;
    a.send({ type: "create", name: "Host" });
    const host = await a.wait("joined");

    const b = roomClient(`ws://127.0.0.1:${port}/ws`); clients.push(b);
    await b.opened;
    b.send({ type: "join", roomId: host.roomId, name: "Second" });
    const second = await b.wait("joined");

    const c = roomClient(`ws://127.0.0.1:${port}/ws`); clients.push(c);
    await c.opened;
    c.send({ type: "join", roomId: host.roomId, name: "Third" });
    const third = await c.wait("joined");

    const players = [a, b, c];
    const lobby = await a.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 3);
    expect(lobby.hostId).toBe(host.playerId);

    a.send({ type: "start", firstPlayerId: second.playerId });
    const states = await Promise.all(players.map((client) => client.wait("state")));
    expect(states.every((m) => (m.state as GameView).currentPlayerId === second.playerId)).toBe(true);
    for (const message of states) {
      const state = message.state as GameView;
      const own = state.players.find((item) => item.id === state.viewerId)!;
      expect(own.influence.every((card) => card.role !== null)).toBe(true);
      expect(state.players.filter((item) => item.id !== state.viewerId).every((item) => item.influence.every((card) => card.faceUp || card.role === null))).toBe(true);
    }

    // Seats are drawn at random, so whoever sits after Second answers first and plays next.
    const nextId = (states[0].state as GameView).nextPlayerId!;
    expect([host.playerId, third.playerId]).toContain(nextId);
    const next = nextId === third.playerId ? c : a;

    b.send({ type: "action", action: { id: "taxes" } });
    const challengerState = await next.wait("state", (m) => (m.state as GameView).phase === "challenge");
    expect((challengerState.state as GameView).currentResponderId).toBe(nextId);
    next.send({ type: "challenge", decision: "challenge" });
    const proofState = await b.wait("state", (m) => ["prove", "loseInfluence"].includes((m.state as GameView).phase));
    const secondHand = (proofState.state as GameView).players.find((item) => item.id === second.playerId)!.influence;
    const duke = secondHand.find((card) => !card.faceUp && card.role === "duke");
    if (duke) {
      b.send({ type: "prove", decision: "prove", slotIndex: duke.index });
      await next.wait("state", (m) => (m.state as GameView).phase === "loseInfluence");
      next.send({ type: "lose", slotIndex: 0 });
    } else {
      b.send({ type: "lose", slotIndex: 0 });
    }
    const finalStates = await Promise.all(players.map((client) => client.wait("state", (m) => (m.state as GameView).turnNumber === 2)));
    expect(finalStates.every((m) => (m.state as GameView).currentPlayerId === nextId)).toBe(true);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("AFK timeout auto-acts then hands off to Auto-Bot on 2nd strike and lets player resume control", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      LIVEKIT_URL: "",
      LIVEKIT_API_KEY: "",
      LIVEKIT_API_SECRET: "",
      AFK_ACTION_MS: "160",
      AFK_RESPONSE_MS: "120",
      AFK_CHOICE_MS: "140",
      AFK_AUTOBOT_DELAY_MS: "80",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const a = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(a);
    await a.opened;
    a.send({ type: "create", name: "Host" });
    const host = await a.wait("joined");

    const b = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(b);
    await b.opened;
    b.send({ type: "join", roomId: host.roomId, name: "Second" });
    const second = await b.wait("joined");

    a.send({ type: "start", firstPlayerId: host.playerId });
    const [initialState] = await Promise.all([a.wait("state"), b.wait("state")]);
    expect(typeof initialState.turnRemainingMs).toBe("number");
    expect(initialState.turnRemainingMs as number).toBeGreaterThan(0);

    // Host does nothing -> 1st AFK timeout auto-acts Income -> turn 2 belongs to Second
    const turn2 = await b.wait("state", (m) => (m.state as GameView).turnNumber === 2);
    expect((turn2.state as GameView).currentPlayerId).toBe(String(second.playerId));
    expect((turn2.afkIds as string[])).toEqual([]);

    // Second takes Income -> turn 3 belongs to Host again
    b.send({ type: "action", action: { id: "income" } });
    await a.wait("state", (m) => (m.state as GameView).turnNumber === 3);

    // Host does nothing again -> 2nd consecutive AFK -> Host enters afkIds (Auto-Bot)
    const turn4 = await b.wait("state", (m) => (m.state as GameView).turnNumber === 4);
    expect((turn4.afkIds as string[])).toContain(String(host.playerId));

    // Host clicks Resume Control -> removed from afkIds
    a.send({ type: "resume-control" });
    const resumed = await a.wait("state", (m) => Array.isArray(m.afkIds) && !(m.afkIds as string[]).includes(String(host.playerId)));
    expect(resumed.afkIds).toEqual([]);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("online lobby supports adding bots, reactions, host transfer, kick, and rematch in same room", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const a = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(a);
    await a.opened;
    a.send({ type: "create", name: "Host" });
    const host = await a.wait("joined");

    const b = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(b);
    await b.opened;
    b.send({ type: "join", roomId: host.roomId, name: "Guest" });
    const guest = await b.wait("joined");

    // Host adds a bot
    a.send({ type: "add-bot" });
    const withBot = await a.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 3);
    const bot = (withBot.players as { id: string; isBot?: boolean }[]).find((p) => p.isBot);
    expect(Boolean(bot)).toBe(true);

    // Host transfers host to Guest, then Guest removes the bot
    a.send({ type: "transfer-host", targetId: guest.playerId });
    const transferred = await b.wait("lobby", (m) => m.hostId === guest.playerId);
    expect(transferred.hostId).toBe(guest.playerId);

    b.send({ type: "remove-player", targetId: bot!.id });
    const afterRemove = await b.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 2);
    expect((afterRemove.players as unknown[]).length).toBe(2);

    // Reaction broadcast works
    a.send({ type: "reaction", emoji: "🤔" });
    const reactMsg = await b.wait("reaction");
    expect(reactMsg.emoji).toBe("🤔");

    // Chat broadcast works with id, playerId, playerName, text, and ts
    a.send({ type: "chat", text: "สวัสดีทุกคน" });
    const chatMsg = await b.wait("chat");
    const entry = chatMsg.entry as { id: string; playerId: string; playerName: string; text: string; ts: number };
    expect(entry.playerId).toBe(String(host.playerId));
    expect(entry.playerName).toBe("Host");
    expect(entry.text).toBe("สวัสดีทุกคน");
    expect(typeof entry.ts).toBe("number");
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("leaving or disconnecting removes dangling players and promotes the next connected human to host", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      LIVEKIT_URL: "",
      LIVEKIT_API_KEY: "",
      LIVEKIT_API_SECRET: "",
      DISCONNECT_GRACE_MS: "180",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const a = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(a);
    await a.opened;
    a.send({ type: "create", name: "Creator" });
    const host = await a.wait("joined");

    const b = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(b);
    await b.opened;
    b.send({ type: "join", roomId: host.roomId, name: "Second" });
    const second = await b.wait("joined");

    const c = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(c);
    await c.opened;
    c.send({ type: "join", roomId: host.roomId, name: "Third" });
    const third = await c.wait("joined");

    await b.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 3);

    // Creator explicitly leaves -> removed immediately and Second becomes host
    a.send({ type: "leave" });
    const afterHostLeave = await b.wait("lobby", (m) => m.hostId === second.playerId && Array.isArray(m.players) && m.players.length === 2);
    expect((afterHostLeave.players as { id: string }[]).map((p) => p.id)).toEqual([String(second.playerId), String(third.playerId)]);

    // Second disconnects without "leave" -> after DISCONNECT_GRACE_MS, Second is removed and Third becomes host
    b.socket.close();
    const afterGrace = await c.wait("lobby", (m) => m.hostId === third.playerId && Array.isArray(m.players) && m.players.length === 1);
    expect((afterGrace.players as { id: string }[]).map((p) => p.id)).toEqual([String(third.playerId)]);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("public rooms listing and spectator mode keep hands private and forward state/chat", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);

    // Private room is NOT listed in /api/rooms
    const priv = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(priv);
    await priv.opened;
    priv.send({ type: "create", name: "SecretHost", isPublic: false });
    const privJoined = await priv.wait("joined");

    // A private room cannot be watched, even with its code
    const peeker = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(peeker);
    await peeker.opened;
    peeker.send({ type: "spectate", roomId: privJoined.roomId, name: "Peeker" });
    const peekRefused = await peeker.wait("error");
    expect(String(peekRefused.message)).toContain("private");

    // Public room IS listed in /api/rooms
    const host = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(host);
    await host.opened;
    host.send({ type: "create", name: "PubHost", isPublic: true, botDifficulty: "hard" });
    const pubJoined = await host.wait("joined");
    await host.wait("lobby");

    const listRes = await fetch(`${base}/coup/api/rooms`);
    expect(listRes.ok).toBe(true);
    const listJson = (await listRes.json()) as { rooms: { roomId: string; status: string; botDifficulty: string }[] };
    expect(listJson.rooms.some((r) => r.roomId === privJoined.roomId)).toBe(false);
    const pubInfo = listJson.rooms.find((r) => r.roomId === pubJoined.roomId);
    expect(pubInfo).toBeDefined();
    expect(pubInfo?.status).toBe("lobby");
    expect(pubInfo?.botDifficulty).toBe("hard");

    // Add bot and start game
    host.send({ type: "add-bot" });
    await host.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 2);
    host.send({ type: "start", firstPlayerId: pubJoined.playerId });
    await host.wait("state");

    // Spectator joins live game
    const spec = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(spec);
    await spec.opened;
    spec.send({ type: "spectate", roomId: pubJoined.roomId, name: "Watcher" });
    const specJoined = await spec.wait("joined");
    expect(specJoined.isSpectator).toBe(true);
    const specState = await spec.wait("state");
    const gv = specState.state as GameView;
    expect(gv.botDifficulty).toBe("hard");
    // Every player's face-down card must remain hidden (role: null) from the spectator
    for (const p of gv.players) {
      expect(p.influence.every((c) => c.faceUp || c.role === null)).toBe(true);
    }

    // Spectator cannot perform player actions
    spec.send({ type: "action", action: { id: "income" } });
    const specErr = await spec.wait("error");
    expect(String(specErr.message)).toContain("Spectators cannot");

    // Spectator chat reaches host with isSpectator flag
    spec.send({ type: "chat", text: "Good luck!" });
    const chatMsg = await host.wait("chat");
    expect((chatMsg.entry as { text: string; isSpectator?: boolean }).text).toBe("Good luck!");
    expect((chatMsg.entry as { isSpectator?: boolean }).isSpectator).toBe(true);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("room persistence restores active rooms and ongoing games across server restarts", async () => {
  const dir = mkdtempSync("/tmp/coup-persist-");
  const dbPath = join(dir, "rooms.sqlite");
  const port1 = 45000 + Math.floor(Math.random() * 12000);
  const base1 = `http://127.0.0.1:${port1}`;
  let server1: ReturnType<typeof Bun.spawn> | null = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port1), ROOMS_DB_PATH: dbPath, LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  let server2: ReturnType<typeof Bun.spawn> | null = null;
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base1, server1);
    const host1 = roomClient(`ws://127.0.0.1:${port1}/coup/ws`); clients.push(host1);
    await host1.opened;
    host1.send({ type: "create", name: "PersistHost", isPublic: true, botDifficulty: "hard" });
    const joined1 = await host1.wait("joined");
    await host1.wait("lobby");
    host1.send({ type: "add-bot" });
    await host1.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === 2);
    host1.send({ type: "chat", text: "Survive restart!" });
    await host1.wait("chat");
    host1.send({ type: "start", firstPlayerId: joined1.playerId, shuffle: "galaxy" });
    const s1 = await host1.wait("state");
    expect((s1.state as GameView).turnNumber).toBe(1);

    // Gracefully stop server1 (simulating deploy/restart)
    host1.socket.close();
    server1.kill("SIGTERM");
    await server1.exited;
    server1 = null;

    // Start server2 pointing at the same SQLite DB
    const port2 = 45000 + Math.floor(Math.random() * 12000);
    const base2 = `http://127.0.0.1:${port2}`;
    server2 = Bun.spawn(["bun", "src/server/server.ts"], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(port2), ROOMS_DB_PATH: dbPath, LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
      stdout: "ignore",
      stderr: "ignore",
    });
    await waitForServer(base2, server2);

    // Restored public room appears immediately in /api/rooms
    const listJson = (await fetch(`${base2}/coup/api/rooms`).then((r) => r.json())) as { rooms: { roomId: string; status: string }[] };
    expect(listJson.rooms.some((r) => r.roomId === joined1.roomId && r.status === "playing")).toBe(true);

    // Host resumes seamlessly with identical room, game state, and chat history
    const host2 = roomClient(`ws://127.0.0.1:${port2}/coup/ws`); clients.push(host2);
    await host2.opened;
    host2.send({ type: "resume", roomId: joined1.roomId, sessionToken: joined1.sessionToken });
    const resumed = await host2.wait("joined");
    expect(resumed.roomId).toBe(joined1.roomId);
    expect(resumed.playerId).toBe(joined1.playerId);
    expect(resumed.isHost).toBe(true);
    const state2 = await host2.wait("state");
    expect((state2.state as GameView).botDifficulty).toBe("hard");
    expect((state2.state as GameView).shuffleStyle).toBe("galaxy");
    expect((state2.chat as { text: string }[]).some((c) => c.text === "Survive restart!")).toBe(true);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    try { server1?.kill(); } catch {}
    try { server2?.kill(); } catch {}
    if (server1) await server1.exited;
    if (server2) await server2.exited;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resume requires the private session token, so a spectator cannot take over a seat by its public id", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const host = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(host);
    await host.opened;
    host.send({ type: "create", name: "Host", isPublic: true });
    const joined = await host.wait("joined");
    expect(typeof joined.sessionToken).toBe("string");
    expect(joined.sessionToken).not.toBe(joined.playerId);

    const spy = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(spy);
    await spy.opened;
    spy.send({ type: "spectate", roomId: joined.roomId, name: "Spy" });
    const spyJoined = await spy.wait("joined");
    expect(spyJoined.sessionToken).toBeUndefined();
    const lobby = await spy.wait("lobby");
    expect(JSON.stringify(lobby)).not.toContain(String(joined.sessionToken));

    const thief = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(thief);
    await thief.opened;
    thief.send({ type: "resume", roomId: joined.roomId, playerId: joined.playerId });
    const refused = await thief.wait("error");
    expect(String(refused.message)).toContain("expired");
    thief.send({ type: "resume", roomId: joined.roomId, sessionToken: "not-the-token" });
    await thief.wait("error");

    const again = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(again);
    await again.opened;
    again.send({ type: "resume", roomId: joined.roomId, sessionToken: joined.sessionToken });
    const resumed = await again.wait("joined");
    expect(resumed.playerId).toBe(joined.playerId);
    expect(resumed.sessionToken).toBe(joined.sessionToken);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

type RoundContext = { host: ReturnType<typeof roomClient>; joined: Msg; lobbyIds: string[]; connect: () => Promise<ReturnType<typeof roomClient>> };

/** Plays one round to the end. `duringPlay` runs while the host's first turn is still open. */
async function withFinishedRound(
  run: (ctx: RoundContext) => Promise<void>,
  duringPlay?: (ctx: RoundContext) => Promise<void>,
  // Every test client shares one address, so the cooldown is off unless a test is about it.
  cooldownMs = 0,
  bots = 1,
) {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      ROOMS_DB_PATH: ":memory:",
      LIVEKIT_URL: "",
      LIVEKIT_API_KEY: "",
      LIVEKIT_API_SECRET: "",
      AFK_ACTION_MS: duringPlay ? "1500" : "20",
      AFK_RESPONSE_MS: "20",
      AFK_CHOICE_MS: "20",
      AFK_MAX_STRIKES: "1",
      AFK_AUTOBOT_DELAY_MS: "1",
      JOIN_COOLDOWN_MS: String(cooldownMs),
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const host = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(host);
    await host.opened;
    host.send({ type: "create", name: "Host", isPublic: true });
    const joined = await host.wait("joined");
    for (let i = 0; i < bots; i += 1) host.send({ type: "add-bot" });
    const lobby = await host.wait("lobby", (m) => Array.isArray(m.players) && m.players.length === bots + 1);
    const lobbyIds = (lobby.players as { id: string }[]).map((player) => player.id);
    host.send({ type: "start", firstPlayerId: joined.playerId });
    const connect = async () => {
      const client = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(client);
      await client.opened;
      return client;
    };
    await duringPlay?.({ host, joined, lobbyIds, connect });

    // The idle host becomes an Auto-Bot after one timeout, so the round plays itself out.
    let finished: Msg | null = null;
    const deadline = Date.now() + 40_000;
    while (!finished && Date.now() < deadline) {
      finished = await host.wait("state", (m) => (m.state as GameView).phase === "finished").catch(() => null);
    }
    expect(finished).not.toBeNull();

    await run({ host, joined, lobbyIds, connect });
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
}

test("a spectator who joins after the round ends keeps everyone on the match summary and is seated by the rematch", async () => {
  await withFinishedRound(async ({ host, joined, connect }) => {
    const guest = await connect();
    guest.send({ type: "spectate", roomId: joined.roomId, name: "Latecomer" });
    await guest.wait("joined", (m) => m.isSpectator === true);
    guest.send({ type: "join-as-player" });
    await guest.wait("join-pending");
    const request = await host.wait("join-request");
    expect(request.name).toBe("Latecomer");
    host.send({ type: "join-respond", requestId: request.requestId, approve: true });
    await host.wait("join-request-resolved");
    const seated = await guest.wait("joined", (m) => m.isSpectator === false);
    expect(typeof seated.sessionToken).toBe("string");
    const guestView = await guest.wait("state");
    expect((guestView.state as GameView).phase).toBe("finished");

    const hostGotLobby = await Promise.race([
      host.wait("lobby", (m) => (m.players as { name: string }[]).some((p) => p.name === "Latecomer")).then(() => true, () => false),
      Bun.sleep(700).then(() => false),
    ]);
    expect(hostGotLobby).toBe(false);

    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const rematch = await guest.wait("state", (m) => (m.state as GameView).phase !== "finished");
    expect((rematch.state as GameView).players.map((p) => p.id)).toContain(String(seated.playerId));
  });
}, 60_000);

test("joining by room code after the round ends lands on the match summary and is seated by the rematch", async () => {
  await withFinishedRound(async ({ host, joined, connect }) => {
    const guest = await connect();
    guest.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
    await guest.wait("join-pending");
    const request = await host.wait("join-request");
    expect(request.name).toBe("Latecomer");
    host.send({ type: "join-respond", requestId: request.requestId, approve: true });
    const seated = await guest.wait("joined");
    expect(typeof seated.sessionToken).toBe("string");
    const guestView = await guest.wait("state");
    expect((guestView.state as GameView).phase).toBe("finished");

    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const rematch = await guest.wait("state", (m) => (m.state as GameView).phase !== "finished");
    expect((rematch.state as GameView).players.map((p) => p.id)).toContain(String(seated.playerId));
  });
}, 60_000);

test("the host brings a finished room back to the lobby, where more players join before the next round", async () => {
  await withFinishedRound(async ({ host, joined, lobbyIds, connect }) => {
    const waiting = await connect();
    waiting.send({ type: "join", roomId: joined.roomId, name: "Waiting" });
    await host.wait("join-request");

    host.send({ type: "return-to-lobby" });
    const isReturned = (m: Msg) => m.roundNumber === 2;
    const lobby = await host.wait("lobby", isReturned);
    const names = (lobby.players as { name: string }[]).map((p) => p.name);
    expect(names).toContain("Waiting");
    expect(Object.values(lobby.scores as Record<string, number>).reduce((sum, wins) => sum + wins, 0)).toBe(1);
    expect(lobby.history).toHaveLength(1);
    await waiting.wait("lobby", isReturned);

    const guest = await connect();
    guest.send({ type: "join", roomId: joined.roomId, name: "Newcomer" });
    const seated = await guest.wait("joined");
    host.send({ type: "add-bot" });
    await host.wait("lobby", (m) => (m.players as unknown[]).length === lobbyIds.length + 3);

    guest.send({ type: "return-to-lobby" });
    expect(String((await guest.wait("error")).message)).toContain("Only the host");

    host.send({ type: "start", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const next = await guest.wait("state");
    expect(next.roundNumber).toBe(2);
    expect((next.state as GameView).players.map((p) => p.id)).toContain(String(seated.playerId));
  }, async ({ host }) => {
    host.send({ type: "return-to-lobby" });
    expect(String((await host.wait("error")).message)).toContain("still in progress");
  });
}, 60_000);

test("a declined or abandoned join request after the round ends seats nobody", async () => {
  await withFinishedRound(async ({ host, joined, connect }) => {
    const guest = await connect();
    guest.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
    const request = await host.wait("join-request");
    host.send({ type: "join-respond", requestId: request.requestId, approve: false });
    await guest.wait("join-denied");

    // The declined socket is still unattached, so it can ask again; dropping it withdraws the request.
    guest.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
    const second = await host.wait("join-request");
    guest.socket.close();
    await host.wait("join-request-resolved", (m) => m.requestId === second.requestId);

    // A rematch puts an unanswered request back to waiting instead of seating it.
    const late = await connect();
    late.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
    await late.wait("join-pending", (m) => m.waitingForGame === false);
    const unanswered = await host.wait("join-request");
    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    await late.wait("join-pending", (m) => m.waitingForGame === true);
    await host.wait("join-request-resolved", (m) => m.requestId === unanswered.requestId);
    const rematch = await host.wait("state", (m) => (m.state as GameView).phase !== "finished");
    expect((rematch.state as GameView).players.map((p) => p.name)).not.toContain("Latecomer");
  });
}, 60_000);

test("joining during a round waits for it to finish before the players are asked", async () => {
  let guest!: ReturnType<typeof roomClient>;
  let watcher!: ReturnType<typeof roomClient>;
  await withFinishedRound(
    async ({ host, joined }) => {
      await guest.wait("join-pending", (m) => m.waitingForGame === false);
      await watcher.wait("join-pending", (m) => m.waitingForGame === false);
      const request = await host.wait("join-request", (m) => m.name === "Latecomer");
      host.send({ type: "join-respond", requestId: request.requestId, approve: true });
      await guest.wait("joined");

      // The other request is still unanswered: it waits through the next round and is asked again.
      host.send({ type: "rematch", firstPlayerId: joined.playerId });
      await watcher.wait("join-pending", (m) => m.waitingForGame === true);
      await watcher.wait("join-pending", (m) => m.waitingForGame === false);
    },
    async ({ host, joined, connect }) => {
      guest = await connect();
      guest.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
      await guest.wait("join-pending", (m) => m.waitingForGame === true);
      watcher = await connect();
      watcher.send({ type: "spectate", roomId: joined.roomId, name: "Watcher" });
      await watcher.wait("joined");
      watcher.send({ type: "join-as-player" });
      await watcher.wait("join-pending", (m) => m.waitingForGame === true);
      // A round trip on the host socket: anything sent to it before this has arrived.
      host.send({ type: "ping" });
      await host.wait("pong");
      expect(host.has("join-request")).toBe(false);
    },
  );
}, 90_000);

test("a declined requester has to wait before asking again", async () => {
  await withFinishedRound(
    async ({ host, joined, connect }) => {
      const guest = await connect();
      guest.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
      const request = await host.wait("join-request");
      host.send({ type: "join-respond", requestId: request.requestId, approve: false });
      await guest.wait("join-denied");

      // A fresh socket does not get around it.
      const retry = await connect();
      retry.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
      const blocked = await retry.wait("join-denied");
      expect(blocked.message).toMatch(/^Please wait \d+s before asking to join again\.$/);
      host.send({ type: "ping" });
      await host.wait("pong");
      expect(host.has("join-request")).toBe(false);

      await Bun.sleep(1600);
      retry.send({ type: "join", roomId: joined.roomId, name: "Latecomer" });
      await host.wait("join-request");
    },
    undefined,
    1500,
  );
}, 60_000);

test("an unusable ROOMS_DB_PATH starts the server without persistence instead of crashing", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: "/dev/null/nested/rooms.sqlite", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const host = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(host);
    await host.opened;
    host.send({ type: "create", name: "NoDisk" });
    const joined = await host.wait("joined");
    expect(typeof joined.roomId).toBe("string");
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
});

test("mid-game start, premature rematch, and non-object JSON frames are rejected without corrupting room state", async () => {
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "" },
    stdout: "ignore",
    stderr: "ignore",
  });
  const clients: ReturnType<typeof roomClient>[] = [];
  try {
    await waitForServer(base, child);
    const host = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(host);
    const guest = roomClient(`ws://127.0.0.1:${port}/coup/ws`); clients.push(guest);
    await Promise.all([host.opened, guest.opened]);

    host.socket.send("null");
    const badMsg = await host.wait("error");
    expect(badMsg.message).toBe("Invalid message.");

    host.send({ type: "create", name: "Host" });
    const joined = await host.wait("joined");
    await host.wait("lobby");
    guest.send({ type: "join", roomId: joined.roomId, name: "Guest" });
    await guest.wait("joined");
    await host.wait("lobby", (m) => (m.players as unknown[]).length === 2);

    host.send({ type: "start", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const started = await host.wait("state");
    expect((started.state as GameView).phase).toBe("action");

    // Duplicate start during an active game must be rejected.
    host.send({ type: "start", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const dupStart = await host.wait("error");
    expect(dupStart.message).toBe("The game has already started.");

    // Guest leaves mid-game (becomes Auto-Bot); premature rematch must not drop Guest from room.players.
    guest.send({ type: "leave" });
    await host.wait("state", (m) => (m.afkIds as string[]).length === 1);

    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const earlyRematch = await host.wait("error");
    expect(earlyRematch.message).toBe("The current game is still in progress.");

    // Host takes Income -> Guest (Auto-Bot) should still be able to act and advance the turn without deadlock.
    host.send({ type: "action", action: { id: "income" } });
    const nextTurn = await host.wait("state", (m) => (m.state as GameView).turnNumber >= 2);
    expect((nextTurn.state as GameView).turnNumber).toBeGreaterThanOrEqual(2);
  } finally {
    for (const client of clients) {
      try { client.socket.close(); } catch {}
    }
    child.kill();
    await child.exited;
  }
}, 30_000);

test("the host picks one shuffle per round, and everyone in the room gets it", async () => {
  await withFinishedRound(async ({ host, joined, connect }) => {
    const guest = await connect();
    guest.send({ type: "spectate", roomId: joined.roomId, name: "Guest" });
    await guest.wait("joined", (m) => m.isSpectator === true);
    guest.send({ type: "join-as-player" });
    const request = await host.wait("join-request");
    host.send({ type: "join-respond", requestId: request.requestId, approve: true });
    const seated = await guest.wait("joined", (m) => m.isSpectator === false);

    guest.send({ type: "rematch", shuffle: "fan" });
    expect(String((await guest.wait("error")).message)).toContain("Only the host");

    const playing = (m: Msg) => (m.state as GameView).phase !== "finished";
    // The finished round's own states may still be queued.
    while (host.has("state")) await host.wait("state");
    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0, shuffle: "vortex" });
    const views = await Promise.all([host.wait("state", playing), guest.wait("state", playing)]);
    expect(views.map((m) => (m.state as GameView).shuffleStyle)).toEqual(["vortex", "vortex"]);

    const again = await connect();
    again.send({ type: "resume", roomId: joined.roomId, sessionToken: seated.sessionToken });
    expect(((await again.wait("state")).state as GameView).shuffleStyle).toBe("vortex");
  });
}, 60_000);

test("an unknown shuffle request still deals a real style", async () => {
  await withFinishedRound(async ({ host, joined }) => {
    while (host.has("state")) await host.wait("state");
    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0, shuffle: "off" });
    const view = await host.wait("state", (m) => (m.state as GameView).phase !== "finished");
    expect(SHUFFLE_STYLES).toContain((view.state as GameView).shuffleStyle);
  });
}, 60_000);

test("the first game draws the seats, a rematch keeps them, and every game draws new crests", async () => {
  const ids = (view: GameView) => view.players.map((player) => player.id);
  const crests = (view: GameView) => Object.fromEntries(view.players.map((player) => [player.id, player.crest]));
  let first: GameView | null = null;
  await withFinishedRound(async ({ host, joined }) => {
    while (host.has("state")) await host.wait("state");
    host.send({ type: "rematch", firstPlayerId: joined.playerId, turnTimeoutSec: 0 });
    const rematch = (await host.wait("state", (m) => (m.state as GameView).phase !== "finished")).state as GameView;
    expect(ids(rematch)).toEqual(ids(first!));
    expect(new Set(Object.values(crests(rematch))).size).toBe(10);
    // Ten players make an accidental repeat a 1 in 3.6 million chance.
    expect(crests(rematch)).not.toEqual(crests(first!));
  }, async ({ host, lobbyIds }) => {
    first = (await host.wait("state")).state as GameView;
    expect([...ids(first)].sort()).toEqual([...lobbyIds].sort());
    expect(ids(first)).not.toEqual(lobbyIds);
  }, 0, 9);
}, 60_000);

test("WebSocket origin check, security headers, nonce and invite meta escaping", async () => {
  // A fixture build, so the assertions do not depend on a fresh dist/.
  const dist = mkdtempSync(join(tmpdir(), "coup-dist-"));
  writeFileSync(join(dist, "index.html"), [
    '<title>t</title><meta property="og:url" content="x">',
    '<link rel="preload" as="image" href="./cover.webp" data-cover-preload>',
    '<script type="module" nonce="__CSP_NONCE__" src="./app.js"></script>',
  ].join("\n"));
  writeFileSync(join(dist, "app.js"), "");
  const port = 45000 + Math.floor(Math.random() * 12000);
  const base = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", "src/server/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), DIST_DIR: dist, ROOMS_DB_PATH: ":memory:", LIVEKIT_URL: "", LIVEKIT_API_KEY: "", LIVEKIT_API_SECRET: "", ALLOWED_ORIGINS: "https://friend.example, other.example", FRAME_ANCESTORS: "https://portal.example; script-src *" },
    stdout: "ignore",
    stderr: "ignore",
  });
  try {
    await waitForServer(base, child);

    // 426 means the handshake got past the origin check and only lacked the upgrade headers.
    const ws = async (headers: Record<string, string>) => (await fetch(`${base}/coup/ws`, { headers })).status;
    expect(await ws({})).toBe(403);
    expect(await ws({ origin: base })).toBe(426);
    expect(await ws({ origin: "https://game.example", "x-forwarded-host": "game.example" })).toBe(426);
    expect(await ws({ origin: "https://friend.example" })).toBe(426);
    expect(await ws({ origin: "http://friend.example" })).toBe(403);
    expect(await ws({ origin: "https://other.example" })).toBe(426);
    // A proxy that ends TLS and forwards only the host: the page is https, the request is http.
    expect(await ws({ origin: base.replace("http:", "https:") })).toBe(426);
    expect(await ws({ origin: "https://evil.example" })).toBe(403);
    expect(await ws({ origin: "null" })).toBe(403);

    const page = await fetch(`${base}/coup/?room=AB&x=$&`);
    const html = await page.text();
    const csp = page.headers.get("content-security-policy") ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "";
    expect(nonce.length).toBeGreaterThan(20);
    expect(html).toContain(`nonce="${nonce}"`);
    expect(html).not.toContain("data-cover-preload");
    expect(html).toContain(`<meta property="og:url" content="${base}/coup/?room=AB&amp;x=$&amp;">`);
    expect(csp).toContain("frame-ancestors 'self' https://portal.example script-src *;");
    expect(csp).toContain("object-src 'none'; base-uri 'none'");
    expect(page.headers.get("content-security-policy-report-only")).toBe("require-trusted-types-for 'script'; report-to csp; report-uri csp-report");
    expect(page.headers.get("reporting-endpoints")).toBe('csp="csp-report"');
    expect(csp).toContain("report-to csp");
    expect(page.headers.get("cache-control")).toBe("no-cache");
    expect(page.headers.get("cross-origin-opener-policy")).toBe("same-origin-allow-popups");
    expect(page.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(page.headers.get("permissions-policy")).toContain("camera=(self)");
    expect(page.headers.get("x-frame-options")).toBeNull();
    expect(page.headers.get("strict-transport-security")).toBeNull();
    expect(await (await fetch(`${base}/coup/`)).text()).toContain("data-cover-preload");

    const asset = await fetch(`${base}/coup/app.js`);
    expect(asset.headers.get("x-content-type-options")).toBe("nosniff");
    expect(asset.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    const report = (body: string) => fetch(`${base}/coup/csp-report`, { method: "POST", body, headers: { "content-type": "application/reports+json" } });
    expect((await report(JSON.stringify([{ type: "csp-violation", body: { effectiveDirective: "script-src-elem", blockedURL: "https://x.example/a.js" } }]))).status).toBe(204);
    expect((await report('[null, 3, {"body": null}]')).status).toBe(204);
    expect((await report("{")).status).toBe(400);
    expect((await report("x".repeat(20_000))).status).toBe(413);
    expect((await fetch(`${base}/coup/csp-report`)).status).toBe(405);
    expect(asset.headers.get("cache-control")).toBe("no-cache");

    expect((await fetch(`${base}/coup/api/rooms`, { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    const rooms = await fetch(`${base}/coup/api/rooms`, { headers: { "sec-fetch-site": "same-origin" } });
    expect(rooms.status).toBe(200);
    expect(rooms.headers.get("vary")).toBe("Sec-Fetch-Site");
  } finally {
    child.kill();
    await child.exited;
    rmSync(dist, { recursive: true, force: true });
  }
});
