import { afterEach, beforeEach, expect, test } from "bun:test";
import { findSeat, forgetSeat, pruneSeats, saveSeat } from "../src/client/lib/roomSeats";

const DAY = 24 * 60 * 60 * 1000;
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let store: Record<string, string>;

beforeEach(() => {
  store = {};
  // Methods sit on the prototype, so Object.keys() lists only the stored keys, as in a browser.
  const methods = {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
  };
  store = Object.create(methods);
  Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

test("a seat is found again and forgotten completely", () => {
  saveSeat("ab12", "p1", "secret");
  expect(findSeat("AB12")).toEqual({ playerId: "p1", token: "secret" });
  forgetSeat("ab12");
  expect(Object.keys(store)).toEqual([]);
});

test("pruning drops old rooms, keeps the current one, and dates entries that have no date", () => {
  for (const id of ["OLD1", "HERE", "NEW1", "NODATE"]) saveSeat(id, id, "t");
  store["court-room-seen:OLD1"] = store["court-room-seen:HERE"] = String(Date.now() - 8 * DAY);
  delete store["court-room-seen:NODATE"];
  pruneSeats("here");
  expect(findSeat("OLD1")).toEqual({ playerId: null, token: null });
  for (const id of ["HERE", "NEW1", "NODATE"]) expect(findSeat(id).token).toBe("t");
  expect(Number(store["court-room-seen:NODATE"])).toBeGreaterThan(Date.now() - 1000);
});
