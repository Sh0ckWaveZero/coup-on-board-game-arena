/** The seat this browser holds in each room, so an invite link reopened in a new tab returns to it. */
const PLAYER = "court-room-player:";
const TOKEN = "court-room-token:";
const SEEN = "court-room-seen:";
/** Rooms do not live this long, so an older entry opens nothing. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function saveSeat(roomId: string, playerId: string, token: string) {
  const id = roomId.toUpperCase();
  try {
    localStorage.setItem(PLAYER + id, playerId);
    if (token) localStorage.setItem(TOKEN + id, token);
    localStorage.setItem(SEEN + id, String(Date.now()));
  } catch {}
}

export function forgetSeat(roomId: string) {
  try {
    for (const prefix of [PLAYER, TOKEN, SEEN]) localStorage.removeItem(prefix + roomId.toUpperCase());
  } catch {}
}

export function findSeat(roomId: string) {
  try {
    return { playerId: localStorage.getItem(PLAYER + roomId), token: localStorage.getItem(TOKEN + roomId) };
  } catch {
    return { playerId: null, token: null };
  }
}

/** Drops seats in rooms long gone. Entries from before the date was stored start counting now. */
export function pruneSeats(currentRoom?: string) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PLAYER)) continue;
      const id = key.slice(PLAYER.length);
      const seen = Number(localStorage.getItem(SEEN + id));
      if (!seen) localStorage.setItem(SEEN + id, String(Date.now()));
      else if (id !== currentRoom?.toUpperCase() && Date.now() - seen > MAX_AGE_MS) forgetSeat(id);
    }
  } catch {}
}
