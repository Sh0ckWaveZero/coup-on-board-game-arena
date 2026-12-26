import {
  pgTable,
  text,
  boolean,
  integer,
  timestamp,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
import { user } from "./authSchema";
const owner = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
export const profiles = pgTable("profiles", {
  id: owner().primaryKey(),
  nickname: text().notNull(),
  banned: boolean().default(false).notNull(),
  card: text().default("classic").notNull(),
  effect: text().default("none").notNull(),
});
export const results = pgTable(
  "results",
  {
    match: text().notNull(),
    member: owner(),
    mode: text().notNull(),
    won: boolean().notNull(),
    xp: integer().notNull(),
    ended: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.match, t.member] }),
    index("member_history").on(t.member, t.ended),
  ]
);
export const friends = pgTable(
  "friends",
  {
    low: owner(),
    high: owner(),
    sender: owner(),
    accepted: boolean().default(false).notNull(),
  },
  (t) => [primaryKey({ columns: [t.low, t.high] })]
);
