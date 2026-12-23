import type { CSSProperties, ReactNode } from "react";
import { ALL_ROLE_IDS, ROLES, formatLog, type Lang } from "../shared/engine";
import { roleColor } from "./theme";

export function classifyLog(rawLine: string): { kind: string; tag: string } {
  if (/wins the court/i.test(rawLine)) return { kind: "win", tag: "★" };
  if (/reveals the|must choose an influence|declines proof|shows .* and has no Duke/i.test(rawLine)) return { kind: "reveal", tag: "✕" };
  if (/pays 7 coins to Coup|target is no longer/i.test(rawLine)) return { kind: "attack", tag: "⚡" };
  if (/challenges /i.test(rawLine)) return { kind: "challenge", tag: "!" };
  if (/block/i.test(rawLine)) return { kind: "block", tag: "◈" };
  if (/steals /i.test(rawLine)) return { kind: "steal", tag: "⇄" };
  if (/takes \d+ coin|receives \d+ coin/i.test(rawLine)) return { kind: "coin", tag: "+" };
  if (/declares |proves the |draws (?:one|two) cards?|exchanges? |keeps their|converts |embezzles |shows one card|forces .*swap|asks .*show|concedes the Embezzle challenge|may concede the Embezzle challenge/i.test(rawLine)) return { kind: "claim", tag: "✦" };
  if (/passes\.|allows the action\./i.test(rawLine)) return { kind: "quiet", tag: "·" };
  return { kind: "info", tag: "•" };
}

export function renderLogTokens(rawLine: string, lang: Lang, playerNames: string[]) {
  const text = formatLog(rawLine, lang);
  const roleMap = new Map(ALL_ROLE_IDS.map((id) => [ROLES[id].name, roleColor(id)]));
  const sortedNames = [...new Set(playerNames.filter(Boolean))].sort((a, b) => b.length - a.length);
  const nameSet = new Set(sortedNames);
  const parts: ReactNode[] = [];
  const escapedNames = sortedNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rolePattern = ALL_ROLE_IDS.map((id) => ROLES[id].name).join("|");
  const tokenRegex = new RegExp(
    `(\\d+\\s*(?:เหรียญ|coins?)|\\b(?:${rolePattern})\\b${escapedNames.length ? `|${escapedNames.join("|")}` : ""})`,
    "gi",
  );
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const roleColor = roleMap.get(token);
    if (roleColor) {
      parts.push(<span key={key++} className="log-role" style={{ "--role-color": roleColor } as CSSProperties}>{token}</span>);
    } else if (/^\d+\s*(?:เหรียญ|coins?)$/i.test(token)) {
      parts.push(<span key={key++} className="log-coin">{token}</span>);
    } else if (nameSet.has(token)) {
      parts.push(<strong key={key++} className="log-player">{token}</strong>);
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}
