import { expect, test } from "bun:test";
import { RoomStore } from "../src/server/roomStore";
import { levelFor, matchXP, rewards } from "../src/shared/rewards";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("lifetime levels and online rewards", () => {
  expect(matchXP(true)).toBe(50);
  expect(matchXP(false)).toBe(25);
  expect([0, 99, 100, 199, 200].map(levelFor)).toEqual([1, 1, 2, 2, 3]);
  expect(rewards.filter(item => item.level <= levelFor(100)).map(item => item.id)).toEqual(["classic","phoenix","none"]);
});

test("queued match results survive restarts and are acknowledged once", () => {
  const old = process.env.ROOMS_DB_PATH;
  const dir = mkdtempSync(join(tmpdir(), "members-"));
  process.env.ROOMS_DB_PATH = join(dir,"rooms.sqlite");
  try {
    const first = new RoomStore();
    first.queueResult("a","first");
    first.queueResult("a","duplicate");
    first.close();
    const second = new RoomStore();
    expect(second.pendingResults().map(row => row.payload)).toEqual(["first"]);
    second.acknowledgeResult("a");
    expect(second.pendingResults()).toHaveLength(0);
    second.close();
  } finally {
    if(old === undefined) delete process.env.ROOMS_DB_PATH;
    else process.env.ROOMS_DB_PATH = old;
    rmSync(dir,{recursive:true});
  }
});
