import type { CSSProperties, ReactNode } from "react";
import { ALL_ROLE_IDS, ROLES, formatLog, type Lang, type PlayerView } from "../../shared/engine";
import { playerColor, roleColor } from "./theme";

type NamedCrest = Pick<PlayerView, "name" | "crest">;

export function classifyLog(rawLine: string): { kind: string } {
  if (/wins the court/i.test(rawLine)) return { kind: "win" };
  if (/reveals the|must choose an influence|declines proof|shows .* and has no Duke/i.test(rawLine)) return { kind: "reveal" };
  if (/pays 7 coins to Coup|target is no longer/i.test(rawLine)) return { kind: "attack" };
  if (/challenges /i.test(rawLine)) return { kind: "challenge" };
  if (/block/i.test(rawLine)) return { kind: "block" };
  if (/steals /i.test(rawLine)) return { kind: "steal" };
  if (/takes \d+ coin|receives \d+ coin/i.test(rawLine)) return { kind: "coin" };
  if (/declares |proves the |draws (?:one|two) cards?|exchanges? |keeps their|converts |embezzles |shows one card|forces .*swap|asks .*show|concedes the Embezzle challenge|may concede the Embezzle challenge/i.test(rawLine)) return { kind: "claim" };
  if (/passes\.|allows the action\./i.test(rawLine)) return { kind: "quiet" };
  return { kind: "info" };
}

export function renderLogTokens(rawLine: string, lang: Lang, players: NamedCrest[]) {
  return highlightLogText(formatLog(rawLine, lang), players);
}

/** Highlights player names, role names and coin amounts in already-localized text. */
export function highlightLogText(text: string, players: NamedCrest[]) {
  const roleMap = new Map(ALL_ROLE_IDS.map((id) => [ROLES[id].name, roleColor(id)]));
  const sortedNames = [...new Set(players.map((player) => player.name).filter(Boolean))].sort((a, b) => b.length - a.length);

  const parts: ReactNode[] = [];
  const escapedNames = sortedNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rolePattern = ALL_ROLE_IDS.map((id) => ROLES[id].name).join("|");
  const tokenRegex = new RegExp(
    // A name swallows a trailing possessive so "Vela's" renders as one highlighted chip.
    `(\\d+\\s*(?:เหรียญ|coins?)|\\b(?:${rolePattern})\\b${escapedNames.length ? `|(?:${escapedNames.join("|")})(?:'s\\b)?` : ""})`,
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
    } else {
      const player = players.find(({ name }) => name === token.replace(/'s$/, ""));
      parts.push(!player ? token : (
        <strong key={key++} className="log-player" style={{ "--player-color": playerColor(player.crest) } as CSSProperties}>
          {token}
        </strong>
      ));
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}
