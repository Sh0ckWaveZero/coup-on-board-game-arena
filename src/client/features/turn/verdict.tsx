import { useDisclosure } from "../../components/useDisclosure";
import { portraitImage } from "../../lib/cardArt";
import { ChronicleBadge } from "../game/ChronicleBadge";
import { FactionBadge, FactionThumb } from "../../components/FactionBadge";
import { HouseCrest } from "../../components/HouseCrest";
import {
  createContext,
  useContext,
  useId,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AlignLeft, BadgeCheck, Drama, Info } from "lucide-react";
import { ROLES, type GameView, type Lang, type RoleId } from "../../../shared/engine";
import { RoleCard } from "../../components/RoleCard";
import { playerColor, roleColor } from "../../lib/theme";
import { m } from "../../../paraglide/messages";
import type { HiddenCard } from "./turnModel";
import { useQuestionFocus } from "./useQuestionFocus";
import { actionTile, courtArtwork } from "./actionArt";

export function PlayerName({ game, id }: { game: GameView; id: string }) {
  const player = game.players.find((item) => item.id === id);
  if (!player) return null;
  return <strong className="log-player" style={{ "--player-color": playerColor(player.crest) } as CSSProperties}>{player.name}</strong>;
}

/** Whether full explanations are shown. Off by default and remembered on this device. */
export const DetailsContext = createContext({ open: false, toggle: () => {} });

export function DetailsToggle() {
  const { open, toggle } = useContext(DetailsContext);
  return (
    <button type="button" className="details-toggle" aria-pressed={open} onClick={toggle}>
      <AlignLeft size={16} aria-hidden="true" /> {m["turn.details"]()}
    </button>
  );
}

type VerdictPlayer = GameView["players"][number] | undefined;

/** The picture beside the heading: what happens when the panel shows an action, otherwise who is involved. */
function VerdictEmblem({ game, player, tile, threat }: { game: GameView; player: VerdictPlayer; tile?: number; threat: boolean }) {
  const crest = player && <HouseCrest crest={player.crest} damaged={player.influence.some((card) => card.faceUp)} winner={false} />;
  const shownTile = threat && game.pending ? actionTile(game, game.pending.action.id) : tile;
  if (shownTile === undefined) {
    return player && <span className="verdict-emblem"><FactionThumb faction={player.faction} />{crest}</span>;
  }
  return (
    <span className="verdict-emblem" aria-hidden="true">
      <span className="verdict-heading__art" style={courtArtwork(shownTile)} />
      {threat && crest}
    </span>
  );
}

/** The line for a threat. The dialog's colour shows the attacker's faction, so only screen readers get it in words. */
function ThreatLine({ player, line, question }: { player: VerdictPlayer; line?: ReactNode; question: ReactNode }) {
  return (
    <>
      <span className="visually-hidden"><FactionBadge faction={player?.faction} /> </span>
      {line}{line && " · "}<strong className="verdict-question">{question}</strong>
    </>
  );
}

/** The frame every answer shares: who is involved, what happened, then the choices. */
export function VerdictPanel({ game, playerId, tile, title, threat, line, duel, detail, role, children }: {
  game: GameView;
  playerId?: string | null;
  tile?: number;
  title: ReactNode;
  /** Headline when the viewer is the target. It takes the heading, and the question moves down to the line. */
  threat?: string;
  /** Who did it and what they claim, under the heading. Leave out whatever the threat headline already says. */
  line?: ReactNode;
  /** Shows both sides of an attack. It replaces the crest and the visible line, which stays for screen readers. */
  duel?: ReactNode;
  detail?: string;
  role?: RoleId;
  children: ReactNode;
}) {
  const player = game.players.find((item) => item.id === playerId);
  const { open } = useContext(DetailsContext);
  const heading = useQuestionFocus(`${playerId ?? ""} ${typeof title === "string" ? title : ""}`);
  const lineId = useId();
  // The heading leads with what happens. Whoever does it rides on the emblem's corner and opens the line below.
  return (
    <section className="verdict-panel" style={role ? { "--role-color": roleColor(role) } as CSSProperties : undefined}>
      <header className="verdict-heading">
        {!duel && <VerdictEmblem game={game} player={player} tile={tile} threat={Boolean(threat)} />}
        <div>
          <h2 ref={heading} tabIndex={-1} aria-describedby={lineId}>{threat ?? title}</h2>
          <p className={duel ? "visually-hidden" : "verdict-line"} id={lineId}>
            {threat
              ? <ThreatLine player={player} line={line} question={title} />
              : <>{tile !== undefined && !duel && <FactionThumb faction={player?.faction} />}{line}</>}
          </p>
        </div>
        <DetailsToggle />
      </header>
      {duel}
      {open && detail && <p className="verdict-detail">{detail}</p>}
      {children}
    </section>
  );
}

export function RolePortrait({ role, caption = ROLES[role].name, absent = false, held }: { role: RoleId; caption?: string; absent?: boolean; held?: boolean }) {
  return (
    <figure className={`verdict-portrait${absent ? " is-absent" : ""}`} style={{ "--role-color": roleColor(role) } as CSSProperties}>
      <div className="verdict-portrait__frame">
        <img {...portraitImage(role)} alt="" />
        <figcaption>{caption}</figcaption>
      </div>
      {held !== undefined && <ClaimTag held={held} roleName={caption} />}
    </figure>
  );
}

/** Whether the viewer really holds the role a claim would name, or would be bluffing. Only the viewer's own hand decides it. */
export function ClaimTag({ held, roleName }: { held: boolean; roleName: string }) {
  return <ClaimStatusLockup held={held} roleName={roleName} />;
}

export function ClaimStatusLockup({ held, roleName, result = false, labelOverride }: { held: boolean; roleName: string; result?: boolean; labelOverride?: string }) {
  const { open, toggle, close } = useDisclosure();
  const label = labelOverride ?? (held ? m["turn.claim_held"]() : m["turn.claim_bluff"]());
  const Icon = held ? BadgeCheck : Drama;
  return (
    <span className={`claim-status-lockup${result ? " is-result" : ""}${open ? " is-open" : ""}`}>
      <button
        type="button"
        className={`claim-status-mark${held ? " is-held" : " is-bluff"}${result ? " is-result" : ""}`}
        aria-label={`${roleName}: ${label}`}
        aria-expanded={open}
        onClick={(event) => { event.stopPropagation(); toggle(); }}
        // On an action card a double-click declares the action, so the badge must keep it from reaching the card.
        onDoubleClick={(event) => event.stopPropagation()}
        onBlur={close}
      >
        <Icon size={result ? 26 : 20} strokeWidth={2} aria-hidden="true" />
      </button>
      <span className="claim-status-role">{roleName}</span>
      <span className="claim-status-mark__label" role="tooltip">{label}</span>
    </span>
  );
}

export const emblem = (kind: string) => <ChronicleBadge kind={kind} line="" />;

/** The cracked crest of whoever loses a card. */
export function LossCrest({ game, id }: { game: GameView; id: string }) {
  const player = game.players.find((item) => item.id === id);
  return player ? <HouseCrest crest={player.crest} damaged winner={false} /> : null;
}

/** One choice and what follows from it, in plain words. `detail` is the full sentence, shown on request. */
export type Outcome = { label: string; art: ReactNode; result: string; detail: string; tone?: "win" | "loss" };

export const youLose = (cards: number) => cards > 1 ? m["turn.you_lose_two"]() : m["turn.you_lose_one"]();

export function VerdictOutcomes({ rows }: { rows: Outcome[] }) {
  const { open } = useContext(DetailsContext);
  return (
    <ul role="list" className="verdict-outcomes">
      {rows.map(({ label, art, result, detail, tone }) => (
        <li key={label} className={tone && `is-${tone}`}>
          <span className="verdict-outcomes__art" aria-hidden="true">{art}</span>
          <small>{label}</small>
          <strong>{result}</strong>
          {open && <p>{detail}</p>}
        </li>
      ))}
    </ul>
  );
}

/** `id` tells answers with the same icon apart. */
export type Answer = { id?: string; icon: string; label: ReactNode; tone: "quiet" | "primary" | "secondary" | "danger"; disabled?: boolean; onClick: () => void };

/** The answers, always side by side at the bottom of the dialog. */
export function VerdictActions({ answers }: { answers: Answer[] }) {
  return (
    <div className="verdict-footer" data-answers={answers.length}>
      {answers.map(({ icon, id = icon, label, tone, disabled, onClick }) => (
        <button key={id} type="button" className={`button button--${tone}`} disabled={disabled} onClick={onClick}>
          <span className="verdict-footer__art">{emblem(icon)}</span>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Tapping a card here picks it, so what the card does sits behind its own button. */
export function InspectableChoice({ role, inspectable = true, onInspectRole, children }: {
  role: RoleId;
  inspectable?: boolean;
  onInspectRole: (role: RoleId) => void;
  children: ReactNode;
}) {
  return (
    <div className="choice-slot">
      {children}
      {inspectable && (
        <button type="button" className="choice-slot__info" aria-label={m["role_card.inspect"]({ role: ROLES[role].name })} onClick={() => onInspectRole(role)}>
          <Info size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function CardChoices({ cards, lang, reduceMotion, tone, label, onChoose, onInspectRole }: {
  cards: HiddenCard[];
  lang: Lang;
  reduceMotion: boolean;
  tone: "danger" | "primary";
  label: (role: string) => string;
  onChoose: (slotIndex: number) => void;
  onInspectRole: (role: RoleId) => void;
}) {
  return (
    <div className="verdict-cards">
      {cards.map((card) => (
        <InspectableChoice key={card.index} role={card.role} onInspectRole={onInspectRole}>
          <button type="button" className="proof-choice" onClick={() => onChoose(card.index)}>
            <RoleCard role={card.role} lang={lang} compact showAbility={false} reduceMotion={reduceMotion} />
            <span className={`button button--${tone}`}>{label(ROLES[card.role].name)}</span>
          </button>
        </InspectableChoice>
      ))}
    </div>
  );
}
