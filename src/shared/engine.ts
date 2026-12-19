import { pushEvent, type GameEvent } from "./events";

export const ROLE_IDS = ["duke", "assassin", "captain", "ambassador", "contessa"] as const;
export const REFORMATION_ROLE_IDS = ["duke", "assassin", "captain", "inquisitor", "contessa"] as const;
export const ALL_ROLE_IDS = ["duke", "assassin", "captain", "ambassador", "inquisitor", "contessa"] as const;
export type RoleId = (typeof ALL_ROLE_IDS)[number];
export type FactionId = "loyalist" | "reformist";
export type Lang = "en" | "th";
export type BotDifficulty = "normal" | "hard";
export type ActionId =
  | "income"
  | "foreignAid"
  | "coup"
  | "taxes"
  | "assassinate"
  | "steal"
  | "exchange"
  | "convertSelf"
  | "convertOther"
  | "embezzle"
  | "examine";
export type ActionKind = "open" | "block" | "target" | "claim" | "targetClaim";
export type GamePhase = "chooseFaction" | "action" | "challenge" | "block" | "prove" | "loseInfluence" | "exchange" | "examineSelect" | "examine" | "embezzleResponse" | "finished";

export interface GameOptions {
  reformation?: boolean;
  botDifficulty?: BotDifficulty;
}

export interface RoleDefinition {
  name: string;
  color: string;
  insignia: string;
  ability: string;
  abilityTh: string;
}

export interface ActionDefinition {
  id: ActionId;
  name: string;
  nameTh: string;
  detail: string;
  detailTh: string;
  role?: RoleId;
  kind: ActionKind;
  reformationOnly?: boolean;
}

export interface InfluenceCard {
  role: RoleId;
  faceUp: boolean;
}

export interface InfluenceCardView {
  index: number;
  role: RoleId | null;
  faceUp: boolean;
}

export interface PlayerDefinition {
  id: string;
  name: string;
  isBot?: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  coins: number;
  faction: FactionId | null;
  influence: InfluenceCard[];
}

export interface PlayerView {
  id: string;
  name: string;
  isBot: boolean;
  coins: number;
  faction: FactionId | null;
  alive: boolean;
  influence: InfluenceCardView[];
}

export interface ActionInput {
  id: ActionId;
  targetId?: string | null;
}

export interface ExamineState {
  targetId: string;
  slotIndex: number | null;
  role: RoleId | null;
}

export interface PendingState {
  actorId: string;
  action: ActionInput;
  role?: RoleId | null;
  blockerId?: string | null;
  blockRole?: RoleId | null;
  blockRoles?: RoleId[];
  draw?: RoleId[] | null;
  examine?: ExamineState | null;
}

export interface ChallengeState {
  claimantId: string;
  challengerId: string;
  role: RoleId;
  context: "action" | "block" | "embezzle";
}

export interface LossState {
  playerId: string;
  actorId: string;
  reason?: ActionId;
  outcome?: "challengerLost" | "claimantLost" | "embezzleHasDuke" | "embezzleConceded";
  context?: "action" | "block" | "embezzle";
}

export type ExchangeSelection =
  | { drawnIndex: number; replaceIndex: number }
  | { keepRoles: RoleId[] };

export interface GameState {
  players: PlayerState[];
  deck: RoleId[];
  reformation: boolean;
  botDifficulty: BotDifficulty;
  treasuryReserve: number;
  turnIndex: number;
  turnNumber: number;
  phase: GamePhase;
  currentResponderId: string | null;
  pending: PendingState | null;
  challengeContext: "action" | "block" | "embezzle" | null;
  challengeRole: RoleId | null;
  challengeQueue: string[];
  challengeCursor: number;
  currentChallenge: ChallengeState | null;
  blockQueue: string[];
  blockCursor: number;
  loss: LossState | null;
  winnerId: string | null;
  claimHistory: Record<string, RoleId[]>;
  /** Structured history the bots reason with; absent in games saved before it existed. */
  events?: GameEvent[];
  log: string[];
}

export interface GameView {
  viewerId: string;
  reformation: boolean;
  botDifficulty: BotDifficulty;
  treasuryReserve: number;
  phase: GamePhase;
  turnNumber: number;
  currentPlayerId: string | null;
  currentResponderId: string | null;
  players: PlayerView[];
  pending: {
    actorId: string;
    action: ActionInput;
    role: RoleId | null;
    blockerId: string | null;
    blockRole: RoleId | null;
    blockRoles: RoleId[];
    draw: RoleId[] | null;
    examine: { targetId: string; slotIndex: number | null; role: RoleId | null } | null;
  } | null;
  challengeContext: "action" | "block" | "embezzle" | null;
  challengeRole: RoleId | null;
  currentChallenge: ChallengeState | null;
  loss: LossState | null;
  winnerId: string | null;
  claimHistory: Record<string, RoleId[]>;
  deckCount: number;
  log: string[];
}

export const ROLES: Record<RoleId, RoleDefinition> = {
  duke: {
    name: "Duke",
    color: "#a967d7",
    insignia: "✦",
    ability: "Take 3 coins · blocks Foreign Aid",
    abilityTh: "รับ 3 เหรียญ · บล็อกเงินช่วยเหลือ",
  },
  assassin: {
    name: "Assassin",
    color: "#9ccbe0",
    insignia: "⌁",
    ability: "Pay 3 coins to assassinate · blocked by Contessa",
    abilityTh: "จ่าย 3 เหรียญ ลอบสังหาร · Contessa บล็อกได้",
  },
  captain: {
    name: "Captain",
    color: "#48a9e5",
    insignia: "⌖",
    ability: "Steal up to 2 coins · blocks stealing",
    abilityTh: "ขโมยได้สูงสุด 2 เหรียญ · บล็อกการขโมย",
  },
  ambassador: {
    name: "Ambassador",
    color: "#d3d765",
    insignia: "⌬",
    ability: "Exchange up to 2 hidden cards · blocks stealing",
    abilityTh: "สลับไพ่คว่ำได้สูงสุด 2 ใบ · บล็อกการขโมย",
  },
  inquisitor: {
    name: "Inquisitor",
    color: "#e69c4c",
    insignia: "☤",
    ability: "Exchange 1 card or examine a rival's card · blocks stealing",
    abilityTh: "สลับไพ่ 1 ใบ หรือตรวจไพ่คู่แข่ง · บล็อกการขโมย",
  },
  contessa: {
    name: "Contessa",
    color: "#ed5f55",
    insignia: "♜",
    ability: "Blocks assassination",
    abilityTh: "บล็อกการลอบสังหาร",
  },
};

export const ACTIONS: ActionDefinition[] = [
  { id: "income", name: "Income", nameTh: "รายได้", detail: "Take 1 coin from the Treasury.", detailTh: "รับ 1 เหรียญจากคลัง", kind: "open" },
  { id: "foreignAid", name: "Foreign Aid", nameTh: "เงินช่วยเหลือ", detail: "Take 2 coins. Any rival may block with the Duke.", detailTh: "รับ 2 เหรียญ คู่แข่งคนใดก็ได้บล็อกด้วย Duke", kind: "block" },
  { id: "coup", name: "Coup", nameTh: "รัฐประหาร", detail: "Pay 7 coins. A rival loses an influence.", detailTh: "จ่าย 7 เหรียญ บังคับคู่แข่งเปิดไพ่คว่ำ 1 ใบ", kind: "target" },
  { id: "taxes", name: "Tax", nameTh: "เก็บภาษี", detail: "Claim the Duke to take 3 coins.", detailTh: "อ้างว่าเป็น Duke เพื่อรับ 3 เหรียญ", role: "duke", kind: "claim" },
  { id: "assassinate", name: "Assassinate", nameTh: "ลอบสังหาร", detail: "Pay 3 coins. Target loses an influence; Contessa may block.", detailTh: "จ่าย 3 เหรียญ บังคับเป้าหมายเปิดไพ่คว่ำ 1 ใบ · Contessa บล็อกได้", role: "assassin", kind: "targetClaim" },
  { id: "steal", name: "Steal", nameTh: "ขโมย", detail: "Claim the Captain to take up to 2 coins. Target may block.", detailTh: "อ้างว่าเป็น Captain เพื่อขโมยสูงสุด 2 เหรียญ เป้าหมายบล็อกได้", role: "captain", kind: "targetClaim" },
  { id: "exchange", name: "Exchange", nameTh: "สลับไพ่", detail: "Claim the Ambassador to draw 2 and keep your best cards.", detailTh: "อ้างว่าเป็น Ambassador จั่ว 2 ใบ แล้วเลือกเก็บไพ่ที่ต้องการ", role: "ambassador", kind: "claim" },
  { id: "examine", name: "Examine", nameTh: "ตรวจไพ่", detail: "Claim the Inquisitor to inspect 1 rival card and force a swap or keep.", detailTh: "อ้างว่าเป็น Inquisitor ดูไพ่คว่ำคู่แข่ง 1 ใบ แล้วสั่งเปลี่ยนหรือปล่อยไว้", role: "inquisitor", kind: "targetClaim", reformationOnly: true },
  { id: "convertSelf", name: "Convert Self", nameTh: "เปลี่ยนฝ่ายตัวเอง", detail: "Pay 1 coin to the Reserve to switch your own faction.", detailTh: "จ่าย 1 เหรียญเข้าคลังกลาง เพื่อสลับฝ่ายของตัวเอง", kind: "open", reformationOnly: true },
  { id: "convertOther", name: "Convert Rival", nameTh: "เปลี่ยนฝ่ายคู่แข่ง", detail: "Pay 2 coins to the Reserve to switch any rival's faction.", detailTh: "จ่าย 2 เหรียญเข้าคลังกลาง เพื่อสลับฝ่ายคู่แข่ง", kind: "target", reformationOnly: true },
  { id: "embezzle", name: "Embezzle", nameTh: "ยักยอกคลังกลาง", detail: "Claim you do not have the Duke to take all Reserve coins. Anyone may challenge.", detailTh: "อ้างว่าไม่มี Duke เพื่อรับเหรียญทั้งหมดในคลังกลาง ทุกคนท้าทายได้", kind: "claim", reformationOnly: true },
];

export const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    appKicker: "A court of secrets · 2–10 players",
    subtitle: "Every claim has a cost. Every crown can be borrowed.",
    solo: "Solo with bots", create: "Create room", join: "Join room", name: "Your name", namePlaceholder: "Choose a court name",
    players: "Players", firstTurn: "First turn", start: "Enter the court", createRoom: "Create private room", joinRoom: "Join with code", roomCode: "Room code", roomPlaceholder: "e.g. F7KQ2",
    chooseFirst: "Choose who moves first", rulebook: "Reference card", rules: "Rules of the court", sound: "Sound", motion: "Reduced motion", cameraOn: "Camera on", cameraOff: "Camera off", micOn: "Mic on", micOff: "Mic off", mediaTitle: "Voice & camera", mediaHint: "Optional voice & camera", audioOnly: "Audio only", noCamera: "Camera off", disconnected: "Not connected", mediaError: "Camera or microphone permission was denied.", mediaSecure: "Camera and microphone need HTTPS or localhost.", deviceMissing: "This device does not provide that media input.",
    treasury: "Treasury", court: "The court", yourTurn: "Your turn", activeTurn: "Current turn", waiting: "The court is deciding…", waitingFor: "is choosing an action…", waitingTag: "WAITING", chooseAction: "Choose an action", actionHint: "You may claim any role. A rival can challenge the claim.",
    tagClaim: "CLAIM", tagNoChallenge: "NO CHALLENGE", tagDukeBlock: "DUKE MAY BLOCK", tagOpenAction: "OPEN ACTION",
    target: "Choose a target", confirm: "Declare action", challenge: "Challenge", pass: "Pass", block: "Block", allow: "Allow action", prove: "Prove claim", proveWith: "Prove with", decline: "Decline proof", chooseInfluence: "Choose an influence to reveal", loseInfluence: "Reveal an influence", loseInfluenceCoup: "A Coup cannot be challenged or blocked. Choose one face-down card to reveal.", loseInfluenceHint: "Choose one face-down card to reveal.", revealCard: "Reveal card", chooseSwap: "Choose cards to keep, or keep your hand", exchangeHint: "Flip the 2 drawn cards, then pick which cards to keep (swap 0, 1, or 2).", keepCurrent: "Keep current hand", finishSwap: "Confirm exchange", cancel: "Cancel", restart: "New game", copy: "Copy invite link", waitingPlayers: "Waiting for players", hostStart: "Start game", online: "Online room", roomFull: "Room is full", needPlayers: "At least 2 players are needed.", unknownName: "Guest", help: "Help", close: "Close", turn: "Turn", coins: "coins", influences: "influence", eliminated: "Eliminated", you: "You", bank: "Bank", privateHand: "Your hidden influence", hidden: "Hidden influence", faceUp: "Revealed", noTarget: "No eligible target", mustCoup: "You have 10+ coins. Coup is mandatory.", notEnough: "Not enough coins", copied: "Invite link copied", error: "Something went wrong", crown: "Court of Ashes", statusLobby: "Waiting for the court to gather", statusPlaying: "The court is in session", winner: "wins the court", connect: "Connecting to room…", reconnecting: "Reconnecting…", seat: "Seat", ready: "Ready", host: "Host", references: "Five roles · up to 25 cards · one survivor", tutorialLine: "Read the move, then read the room.", select: "Select", selected: "Selected", revealProofTitle: "Answer the challenge", revealProofHint: "Show a matching card, or choose to decline proof.", blockPrompt: "The action is aimed at you. Raise a valid block or allow it.", blockPromptForeignAid: "Foreign Aid was declared. Claim Duke to block or allow it.", blockChallengeHeading: "declared a block", claimChallengeHeading: "claimed", blockChallengePrompt: "Challenge this block or let it stand.", claimChallengePrompt: "Challenge this claim or pass.", invite: "Invite other players to this room.", joinError: "Room code not found or already in play.", passHint: "Passing leaves the claim or block unchallenged.", proveHint: "A proven card returns to the deck and is replaced. The challenger loses an influence.", declineHint: "Declining proof means you lose an influence and the claim fails.", cardHand: "Your court cards", referenceSubtitle: "Abilities and blocks at a glance", available: "Available", local: "Local table", setupNote: "Two to ten seats. Bots fill the remaining places.", endTitle: "The court is yours", anotherRound: "Gather another court", blockOptions: "Claim a matching block", drawNotice: "Two cards drawn from the Court deck.", openRules: "Open rules", poweredBy: "Bluff · Challenge · Survive", copyLink: "Copy room link", reference: "Role reference", closeDialog: "Close rules", gameMode: "Game mode", hostNote: "Create a private room and invite one to nine other players.", inspectCard: "Inspect card", closeCard: "Close card details", dealSkip: "Skip", dealContinue: "Enter table", dealFirstPlayer: "First player", viewTable: "View table", openTurnModal: "Choose action", openDecisionModal: "Respond now", cardsLeft: "cards",
  },
  th: {
    appKicker: "ราชสำนักแห่งความลับ · ผู้เล่น 2–10 คน",
    subtitle: "ทุกคำกล่าวอ้างมีความเสี่ยง ทุกบัลลังก์ถูกช่วงชิงได้",
    solo: "เล่นกับบอท", create: "สร้างห้อง", join: "เข้าห้อง", name: "ชื่อของคุณ", namePlaceholder: "ตั้งชื่อในราชสำนัก",
    players: "จำนวนผู้เล่น", firstTurn: "ผู้เล่นเริ่มก่อน", start: "เข้าสู่ราชสำนัก", createRoom: "สร้างห้องส่วนตัว", joinRoom: "เข้าด้วยรหัส", roomCode: "รหัสห้อง", roomPlaceholder: "เช่น F7KQ2",
    chooseFirst: "เลือกผู้เล่นคนแรก", rulebook: "สรุปบทบาท", rules: "กติกา", sound: "เสียง", motion: "ลดการเคลื่อนไหว", cameraOn: "กล้อง: เปิด", cameraOff: "กล้อง: ปิด", micOn: "ไมค์: เปิด", micOff: "ไมค์: ปิด", mediaTitle: "เสียงและวิดีโอ", mediaHint: "เลือกเปิดกล้องและไมค์ได้", audioOnly: "เสียงเท่านั้น", noCamera: "ปิดกล้อง", disconnected: "ไม่ได้เชื่อมต่อ", mediaError: "ไม่ได้รับอนุญาตให้ใช้กล้องหรือไมโครโฟน", mediaSecure: "กล้องและไมโครโฟนต้องใช้ HTTPS หรือ localhost", deviceMissing: "ไม่พบกล้องหรือไมโครโฟนในอุปกรณ์นี้",
    treasury: "คลังหลวง", court: "ผู้เล่น", yourTurn: "ตาคุณ", activeTurn: "กำลังเล่น", waiting: "กำลังรอการตอบกลับ…", waitingFor: "กำลังเลือกการกระทำ…", waitingTag: "รอผู้เล่น", chooseAction: "เลือกการกระทำ", actionHint: "คุณอ้างบทบาทใดก็ได้ คู่แข่งอาจท้าทายคำกล่าวอ้าง",
    tagClaim: "อ้างบทบาท", tagNoChallenge: "ท้าทายไม่ได้", tagDukeBlock: "Duke บล็อกได้", tagOpenAction: "ทำได้ทันที",
    target: "เลือกเป้าหมาย", confirm: "ประกาศการกระทำ", challenge: "ท้าทาย", pass: "ผ่าน", block: "บล็อก", allow: "ยอมให้ทำ", prove: "พิสูจน์คำกล่าวอ้าง", proveWith: "พิสูจน์ด้วย", decline: "ไม่พิสูจน์", chooseInfluence: "เลือกไพ่คว่ำที่จะเปิดเผย", loseInfluence: "เปิดเผยไพ่อิทธิพล", loseInfluenceCoup: "รัฐประหารท้าทายและบล็อกไม่ได้ เลือกไพ่คว่ำ 1 ใบ เพื่อเปิดเผย", loseInfluenceHint: "เลือกไพ่คว่ำ 1 ใบ เพื่อเปิดเผย", revealCard: "เปิดไพ่ใบนี้", chooseSwap: "เลือกเก็บไพ่ที่ต้องการ (สลับได้สูงสุด 2 ใบ)", exchangeHint: "พลิกดูไพ่ 2 ใบที่จั่ว แล้วเลือกเก็บไพ่ตามจำนวนที่ถืออยู่ หรือกดคงไพ่เดิม", keepCurrent: "คงไพ่เดิม", finishSwap: "ยืนยันการสลับ", cancel: "ยกเลิก", restart: "เริ่มเกมใหม่", copy: "คัดลอกลิงก์เชิญ", waitingPlayers: "รอผู้เล่นเข้าร่วม", hostStart: "เริ่มเกม", online: "ห้องออนไลน์", roomFull: "ห้องเต็มแล้ว", needPlayers: "ต้องมีผู้เล่นอย่างน้อย 2 คน", unknownName: "ผู้เล่น", help: "วิธีเล่น", close: "ปิด", turn: "ตา", coins: "เหรียญ", influences: "ไพ่อิทธิพล", eliminated: "ออกจากเกม", you: "คุณ", bank: "คลัง", privateHand: "ไพ่คว่ำของคุณ", hidden: "ไพ่คว่ำ", faceUp: "เปิดเผยแล้ว", noTarget: "ไม่มีเป้าหมายที่เลือกได้", mustCoup: "คุณมี 10 เหรียญขึ้นไป ต้องทำรัฐประหาร", notEnough: "เหรียญไม่พอ", copied: "คัดลอกลิงก์แล้ว", error: "เกิดข้อผิดพลาด", crown: "ราชสำนักแห่งเถ้าถ่าน", statusLobby: "กำลังรอผู้เล่น", statusPlaying: "ราชสำนักเริ่มประชุม", winner: "เป็นผู้ชนะ", connect: "กำลังเชื่อมต่อห้อง…", reconnecting: "กำลังเชื่อมต่อใหม่…", seat: "ที่นั่ง", ready: "พร้อม", host: "หัวหน้าห้อง", references: "5 บทบาท · ไพ่สูงสุด 25 ใบ · ผู้รอดชีวิตหนึ่งเดียว", tutorialLine: "อ่านการกระทำ แล้วอ่านใจผู้เล่น", select: "เลือก", selected: "เลือกแล้ว", revealProofTitle: "ตอบคำท้าทาย", revealProofHint: "แสดงไพ่บทบาทที่ตรง หรือเลือกไม่พิสูจน์", blockPrompt: "มีการกระทำเล็งมาที่คุณ เลือกบล็อก หรือยอมให้ทำ", blockPromptForeignAid: "มีการขอรับเงินช่วยเหลือ คุณสามารถอ้าง Duke เพื่อบล็อก หรือปล่อยผ่าน", blockChallengeHeading: "ประกาศบล็อกด้วย", claimChallengeHeading: "อ้างบทบาท", blockChallengePrompt: "เลือกท้าทายการบล็อกนี้ หรือปล่อยผ่าน", claimChallengePrompt: "เลือกท้าทายคำกล่าวอ้างนี้ หรือผ่าน", invite: "เชิญผู้เล่นอื่นเข้าห้องนี้", joinError: "ไม่พบรหัสห้อง หรือเกมเริ่มไปแล้ว", passHint: "การผ่านหมายถึงไม่ท้าทายคำกล่าวอ้างหรือการบล็อก", proveHint: "ไพ่ที่พิสูจน์แล้วจะกลับเข้ากองและจั่วใบใหม่ ผู้ท้าทายเสียไพ่อิทธิพล", declineHint: "หากไม่พิสูจน์ คุณต้องเสียไพ่อิทธิพลและคำกล่าวอ้างล้มเหลว", cardHand: "ไพ่ในมือคุณ", referenceSubtitle: "สรุปความสามารถและการบล็อก", available: "ว่าง", local: "โต๊ะส่วนตัว", setupNote: "รองรับ 2–10 ที่นั่ง บอทจะเติมที่นั่งที่เหลือให้", endTitle: "ราชสำนักเป็นของคุณ", anotherRound: "เล่นอีกรอบ", blockOptions: "อ้างบทบาทเพื่อบล็อก", drawNotice: "จั่วไพ่ 2 ใบจากกองแล้ว", openRules: "เปิดกติกา", poweredBy: "บลัฟ · ท้าทาย · อยู่รอดเป็นคนสุดท้าย", copyLink: "คัดลอกลิงก์ห้อง", reference: "สรุปบทบาท", closeDialog: "ปิดกติกา", gameMode: "โหมดเกม", hostNote: "สร้างห้องส่วนตัว แล้วเชิญผู้เล่นอีก 1–9 คน", inspectCard: "ดูรายละเอียดไพ่", closeCard: "ปิดรายละเอียดไพ่", dealSkip: "ข้าม", dealContinue: "เข้าสู่โต๊ะ", dealFirstPlayer: "ผู้เล่นคนแรก", viewTable: "ดูโต๊ะ", openTurnModal: "เลือกการกระทำ", openDecisionModal: "ตอบกลับตอนนี้", cardsLeft: "ใบ",
  },
};

export const ACTION_LABEL = (actionId: ActionId, lang: Lang = "en"): string => {
  const action = ACTIONS.find((item) => item.id === actionId);
  return lang === "th" ? (action?.nameTh ?? action?.name ?? actionId) : (action?.name ?? actionId);
};

const TH_LOG_PATTERNS: [RegExp, string][] = [
  [/^(.+) wins the court\.$/, "$1 เป็นผู้ชนะในราชสำนัก"],
  [/^(.+) starts the first turn\.$/, "$1 เริ่มเล่นเป็นคนแรก"],
  [/^(.+) chooses the (Loyalist|Reformist) faction\. Factions alternate in turn order\.$/, "$1 เลือกฝ่าย $2 จากนั้นแจกฝ่ายสลับตามลำดับ"],
  [/^(.+) declares (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa)\.$/, "$1 อ้างบทบาท $2"],
  [/^(.+) claims a (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa) block\.$/, "$1 อ้างบทบาท $2 เพื่อบล็อก"],
  [/^(.+) draws two cards from the Court deck\.$/, "$1 จั่วไพ่ 2 ใบจากกองกลาง"],
  [/^(.+) draws one card from the Court deck\.$/, "$1 จั่วไพ่ 1 ใบจากกองกลาง"],
  [/^(.+) converts to (Loyalist|Reformist)\.$/, "$1 เปลี่ยนฝ่ายเป็น $2"],
  [/^(.+) converts (.+) to (Loyalist|Reformist)\.$/, "$1 เปลี่ยนฝ่าย $2 เป็น $3"],
  [/^(.+) embezzles (\d+) coins? from the Reserve\.$/, "$1 ยักยอก $2 เหรียญ จากคลังกลาง"],
  [/^(.+) claims not to have the Duke and attempts to Embezzle\.$/, "$1 อ้างว่าไม่มี Duke และพยายามยักยอกคลังกลาง"],
  [/^(.+) challenges (.+)'s claim not to have the Duke\.$/, "$1 ท้าทายคำกล่าวอ้างว่า $2 ไม่มี Duke"],
  [/^(.+) has the Duke\. The Reserve remains untouched, and (.+) loses the challenge\.$/, "$1 มี Duke คลังกลางจึงไม่ถูกแตะ และ $2 แพ้คำท้าทาย"],
  [/^(.+) may concede the Embezzle challenge or show their hidden cards\.$/, "$1 เลือกยอมแพ้คำท้า Embezzle หรือเปิดไพ่คว่ำได้"],
  [/^(.+) concedes the Embezzle challenge\. The Reserve remains untouched\.$/, "$1 ยอมแพ้คำท้า Embezzle คลังกลางจึงไม่ถูกแตะ"],
  [/^(.+) shows (.+) and has no Duke\. Their cards are shuffled and replaced\.$/, "$1 เปิดไพ่ $2 และไม่มี Duke ไพ่คว่ำถูกสับกลับกองและจั่วทดแทน"],
  [/^(.+) asks (.+) to show one hidden card\.$/, "$1 ขอให้ $2 เลือกเปิดไพ่คว่ำหนึ่งใบให้ดู"],
  [/^(.+) shows one card to the Inquisitor\.$/, "$1 เปิดไพ่หนึ่งใบให้ Inquisitor ดู"],
  [/^(.+) examines (.+)'s card\.$/, "$1 ตรวจไพ่ของ $2"],
  [/^(.+) forces (.+) to swap a card\.$/, "$1 สั่งให้ $2 เปลี่ยนไพ่ใบใหม่"],
  [/^(.+) allows (.+) to keep their card\.$/, "$1 ปล่อยให้ $2 เก็บไพ่เดิมไว้"],
  [/^(.+) takes 1 coin as Income\.$/, "$1 รับรายได้ 1 เหรียญ"],
  [/^(.+) receives 2 coins in Foreign Aid\.$/, "$1 รับเงินช่วยเหลือ 2 เหรียญ"],
  [/^(.+)'s target is no longer in the court\.$/, "เป้าหมายของ $1 ออกจากเกมไปแล้ว"],
  [/^(.+) must choose an influence to reveal\.$/, "$1 ต้องเลือกเปิดไพ่คว่ำ 1 ใบ"],
  [/^(.+) takes 3 coins in Tax\.$/, "$1 เก็บภาษี รับ 3 เหรียญ"],
  [/^(.+) steals (\d+) coins? from (.+)\.$/, "$1 ขโมย $2 เหรียญ จาก $3"],
  [/^(.+)'s block stands\. The action is stopped\.$/, "การบล็อกของ $1 สำเร็จ การกระทำถูกหยุด"],
  [/^(.+) pays 7 coins to Coup (.+)\.$/, "$1 จ่าย 7 เหรียญ ทำรัฐประหารใส่ $2"],
  [/^(.+) allows the action\.$/, "$1 ยอมให้การกระทำผ่าน"],
  [/^(.+) challenges (.+)'s (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa) claim\.$/, "$1 ท้าทายการอ้างบทบาท $3 ของ $2"],
  [/^(.+) passes\.$/, "$1 ผ่าน"],
  [/^(.+) proves the (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa)\. Their card returns to the deck and is replaced\.$/, "$1 พิสูจน์ $2 สำเร็จ นำไพ่กลับกองแล้วจั่วใบใหม่"],
  [/^(.+) declines proof of the (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa)\.$/, "$1 ไม่พิสูจน์บทบาท $2"],
  [/^(.+) reveals the (Duke|Assassin|Captain|Ambassador|Inquisitor|Contessa)\.$/, "$1 เปิดเผยไพ่ $2"],
  [/^The block fails\. The original action continues\.$/, "การบล็อกล้มเหลว การกระทำเดิมดำเนินต่อ"],
  [/^(.+) exchanges (\d+) hidden influences?\.$/, "$1 สลับไพ่คว่ำ $2 ใบ"],
  [/^(.+) exchanges one hidden influence\.$/, "$1 สลับไพ่คว่ำ 1 ใบ"],
  [/^(.+) keeps their current influence\.$/, "$1 คงไพ่เดิมไว้ทั้งหมด"],
];

const TH_ERROR_MAP: Record<string, string> = {
  "It is not time to choose an action.": "ยังไม่ถึงเวลาเลือกการกระทำ",
  "It is not this player's turn.": "ยังไม่ถึงตาของคุณ",
  "A player with 10 or more coins must coup.": "คุณมี 10 เหรียญขึ้นไป ต้องทำรัฐประหาร",
  "A coup costs 7 coins.": "การทำรัฐประหารต้องใช้ 7 เหรียญ",
  "Assassination costs 3 coins.": "การลอบสังหารต้องใช้ 3 เหรียญ",
  "Choose an active rival to target.": "กรุณาเลือกคู่แข่งที่ยังอยู่ในเกม",
  "This player cannot block now.": "ยังไม่สามารถบล็อกได้ในขณะนี้",
  "That role cannot block this action.": "บทบาทนี้ไม่สามารถบล็อกการกระทำนี้ได้",
  "This player cannot answer now.": "ยังไม่สามารถตอบได้ในขณะนี้",
  "This player cannot answer the challenge.": "ยังไม่สามารถตอบคำท้าทายได้ในขณะนี้",
  "Choose a hidden card that matches the claim.": "กรุณาเลือกไพ่คว่ำที่ตรงกับบทบาทที่อ้าง",
  "This player cannot choose an influence now.": "ยังไม่สามารถเลือกไพ่คว่ำได้ในขณะนี้",
  "Choose one of your hidden influence cards.": "กรุณาเลือกไพ่คว่ำของคุณ 1 ใบ",
  "This player cannot exchange cards now.": "ยังไม่สามารถสลับไพ่ได้ในขณะนี้",
  "Choose one new card and one hidden influence to exchange.": "กรุณาเลือกไพ่ที่จั่วมา 1 ใบ และไพ่คว่ำของคุณ 1 ใบเพื่อสลับ",
  "Room code not found, already in play, or full.": "ไม่พบรหัสห้อง เกมเริ่มไปแล้ว หรือห้องเต็มแล้ว",
  "This room session has expired. Create a new room.": "เซสชันห้องนี้หมดอายุแล้ว กรุณาสร้างห้องใหม่",
  "Only the host can start the game.": "หัวหน้าห้องเท่านั้นที่เริ่มเกมได้",
  "Coup rooms need 2 to 10 players.": "ห้องเล่นต้องมีผู้เล่น 2–10 คน",
  "The host has not started the game.": "หัวหน้าห้องยังไม่เริ่มเกม",
  "Room session not found.": "ไม่พบเซสชันของห้องนี้",
  "The action could not be applied.": "ไม่สามารถดำเนินการนี้ได้",
  "LiveKit is not configured on this server.": "ยังไม่ได้ตั้งค่า LiveKit บนเซิร์ฟเวอร์นี้",
  "You cannot target a player of the same faction while both factions remain.": "ไม่สามารถโจมตีฝ่ายเดียวกันได้ขณะที่ยังมีทั้งสองฝ่ายอยู่ในเกม",
  "Converting yourself costs 1 coin.": "การเปลี่ยนฝ่ายตัวเองต้องใช้ 1 เหรียญ",
  "Converting a rival costs 2 coins.": "การเปลี่ยนฝ่ายคู่แข่งต้องใช้ 2 เหรียญ",
  "This player cannot choose a card to show now.": "ยังไม่ถึงเวลาที่ผู้เล่นนี้จะเลือกไพ่ให้ดู",
  "This player cannot answer the Embezzle challenge now.": "ยังไม่ถึงเวลาตอบคำท้า Embezzle",
  "A player of the same faction cannot block Foreign Aid while both factions remain.": "ผู้เล่นฝ่ายเดียวกันบล็อกเงินช่วยเหลือไม่ได้ ขณะที่ยังมีทั้งสองฝ่ายอยู่ในเกม",
  "This player cannot choose the starting faction now.": "ยังไม่ถึงเวลาที่ผู้เล่นนี้จะเลือกฝ่ายเริ่มต้น",
  "Camera and microphone require HTTPS.": "กล้องและไมโครโฟนต้องใช้งานผ่าน HTTPS หรือ localhost",
  "Camera or microphone permission was denied.": "ไม่ได้รับอนุญาตให้ใช้กล้องหรือไมโครโฟน กรุณาตรวจสอบสิทธิ์ของเบราว์เซอร์",
  "No camera device found.": "ไม่พบกล้องในอุปกรณ์นี้",
  "No microphone device found.": "ไม่พบไมโครโฟนในอุปกรณ์นี้",
  "Camera is already in use by another app.": "กล้องกำลังถูกใช้งานโดยแอปอื่น",
  "Microphone is already in use by another app.": "ไมโครโฟนกำลังถูกใช้งานโดยแอปอื่น",
  "Room code not found or already closed.": "ไม่พบรหัสห้องหรือห้องปิดไปแล้ว",
  "Spectator capacity reached.": "มีผู้ชมเต็มจำนวนแล้ว",
  "Spectators cannot perform player actions.": "ผู้ชมไม่สามารถสั่งการแทนผู้เล่นได้",
  "Wait for the current round to finish before joining as a player.": "กรุณารอจบรอบปัจจุบันก่อนเข้าร่วมเป็นผู้เล่น",
};

export function formatLog(line: string, lang: Lang = "en"): string {
  if (lang !== "th" || typeof line !== "string") return line;
  for (const [pattern, replacement] of TH_LOG_PATTERNS) {
    if (pattern.test(line)) return line.replace(pattern, replacement);
  }
  return line;
}

export function localizeError(message: string | undefined, lang: Lang = "en"): string {
  if (!message) return "";
  if (lang !== "th") return message;
  if (message.startsWith("Unable to connect to LiveKit media server.")) {
    const detail = message.slice("Unable to connect to LiveKit media server.".length).trim();
    return detail ? `ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เสียงและวิดีโอได้ ${detail}` : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เสียงและวิดีโอได้";
  }
  return TH_ERROR_MAP[message] ?? message;
}

const clone = <T>(value: T): T => structuredClone(value);
const hiddenCards = (player: PlayerState) => player.influence.filter((card) => !card.faceUp);
const alive = (player: PlayerState | undefined): boolean => Boolean(player && hiddenCards(player).length > 0);

function shuffle<T>(cards: T[], random: () => number = Math.random): T[] {
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const playerById = (game: { players: PlayerState[] }, id: string | null | undefined): PlayerState | undefined =>
  game.players.find((player) => player.id === id);

const currentPlayer = (game: GameState): PlayerState | undefined => game.players[game.turnIndex];

const addLog = (game: GameState, message: string): void => {
  game.log.push(message);
  if (game.log.length > 80) game.log.shift();
};

function setWinnerIfLast(game: GameState): boolean {
  const survivors = game.players.filter(alive);
  if (survivors.length <= 1) {
    game.winnerId = survivors[0]?.id ?? null;
    game.phase = "finished";
    game.currentResponderId = null;
    game.challengeQueue = [];
    game.blockQueue = [];
    game.loss = null;
    if (game.winnerId) addLog(game, `${playerById(game, game.winnerId)?.name ?? "Winner"} wins the court.`);
    return true;
  }
  return false;
}

function activeAfter(game: GameState, playerId: string, omit: string[] = []): string[] {
  const omitted = new Set(omit);
  const start = game.players.findIndex((player) => player.id === playerId);
  const ordered: string[] = [];
  for (let offset = 1; offset < game.players.length; offset += 1) {
    const player = game.players[(start + offset) % game.players.length];
    if (alive(player) && !omitted.has(player.id)) ordered.push(player.id);
  }
  return ordered;
}

function finishTurn(game: GameState, actorId: string): void {
  if (setWinnerIfLast(game)) return;
  const oldIndex = game.players.findIndex((player) => player.id === actorId);
  for (let offset = 1; offset <= game.players.length; offset += 1) {
    const nextIndex = (oldIndex + offset) % game.players.length;
    if (alive(game.players[nextIndex])) {
      game.turnIndex = nextIndex;
      game.turnNumber += 1;
      game.phase = "action";
      game.currentResponderId = null;
      game.pending = null;
      game.challengeContext = null;
      game.challengeRole = null;
      game.challengeQueue = [];
      game.challengeCursor = 0;
      game.currentChallenge = null;
      game.blockQueue = [];
      game.blockCursor = 0;
      game.loss = null;
      return;
    }
  }
  setWinnerIfLast(game);
}

function drawCard(game: { deck: RoleId[] }): RoleId {
  const card = game.deck.pop();
  if (!card) throw new Error("The Court deck has no card to draw.");
  return card;
}

export function canTargetPlayer(game: Pick<GameState, "players" | "reformation">, actorId: string, targetId: string): boolean {
  if (!targetId || targetId === actorId) return false;
  const actor = game.players.find((p) => p.id === actorId);
  const target = game.players.find((p) => p.id === targetId);
  if (!actor || !target || !alive(target)) return false;
  if (!game.reformation) return true;
  const aliveFactions = new Set(game.players.filter(alive).map((p) => p.faction).filter(Boolean));
  if (aliveFactions.size <= 1) return true;
  return actor.faction !== target.faction;
}

export function createGame(
  definitions: PlayerDefinition[],
  firstPlayerId: string = definitions[0]?.id ?? "",
  random: () => number = Math.random,
  options: GameOptions = {},
): GameState {
  if (definitions.length < 2 || definitions.length > 10) throw new Error("Coup requires 2 to 10 players.");
  const reformation = Boolean(options.reformation);
  const roleSet = reformation ? REFORMATION_ROLE_IDS : ROLE_IDS;
  const copiesPerRole = definitions.length <= 6 ? 3 : definitions.length <= 8 ? 4 : 5;
  const deck = shuffle(roleSet.flatMap((role) => Array.from({ length: copiesPerRole }, () => role)), random);
  const turnIndex = Math.max(0, definitions.findIndex((player) => player.id === firstPlayerId));
  const players: PlayerState[] = definitions.map((definition, idx) => {
    return {
      id: definition.id,
      name: String(definition.name || "Guest").trim().slice(0, 22) || "Guest",
      isBot: Boolean(definition.isBot),
      coins: 2,
      faction: null,
      influence: [
        { role: drawCard({ deck }), faceUp: false },
        { role: drawCard({ deck }), faceUp: false },
      ],
    };
  });
  const starterName = players[turnIndex]?.name ?? players[0].name;
  const botDifficulty: BotDifficulty = options.botDifficulty === "hard" ? "hard" : "normal";
  const claimHistory: Record<string, RoleId[]> = Object.fromEntries(players.map((p) => [p.id, []]));
  return {
    players,
    deck,
    reformation,
    botDifficulty,
    treasuryReserve: 0,
    turnIndex,
    turnNumber: 1,
    phase: reformation ? "chooseFaction" : "action",
    currentResponderId: reformation ? players[turnIndex]?.id ?? null : null,
    pending: null,
    challengeContext: null,
    challengeRole: null,
    challengeQueue: [],
    challengeCursor: 0,
    currentChallenge: null,
    blockQueue: [],
    blockCursor: 0,
    loss: null,
    winnerId: null,
    claimHistory,
    events: [],
    log: [`${starterName} starts the first turn.`],
  };
}

function recordClaim(game: GameState, playerId: string, role: RoleId): void {
  if (!game.claimHistory) game.claimHistory = {};
  const list = game.claimHistory[playerId] ?? [];
  if (!list.includes(role)) {
    game.claimHistory[playerId] = [...list, role];
  }
}

export function chooseStartingFaction(game: GameState, playerId: string, faction: FactionId): void {
  if (!game.reformation || game.phase !== "chooseFaction" || game.currentResponderId !== playerId) {
    throw new Error("This player cannot choose the starting faction now.");
  }
  const startIndex = game.players.findIndex((player) => player.id === playerId);
  if (startIndex < 0) throw new Error("Player not found.");
  for (let offset = 0; offset < game.players.length; offset += 1) {
    const player = game.players[(startIndex + offset) % game.players.length];
    player.faction = offset % 2 === 0 ? faction : faction === "loyalist" ? "reformist" : "loyalist";
  }
  const starter = playerById(game, playerId);
  addLog(game, `${starter?.name} chooses the ${faction === "loyalist" ? "Loyalist" : "Reformist"} faction. Factions alternate in turn order.`);
  game.phase = "action";
  game.currentResponderId = null;
}

function beginClaim(game: GameState, actorId: string, action: ActionInput, role: RoleId): void {
  recordClaim(game, actorId, role);
  pushEvent(game, { type: "claim", playerId: actorId, role, kind: "action", action: action.id });
  game.pending = { actorId, action: clone(action), role, blockerId: null, blockRole: null, draw: null };
  game.challengeContext = "action";
  game.challengeRole = role;
  game.challengeQueue = activeAfter(game, actorId);
  game.challengeCursor = 0;
  addLog(game, `${playerById(game, actorId)?.name} declares ${ROLES[role].name}.`);
  if (game.challengeQueue.length) {
    game.phase = "challenge";
    game.currentResponderId = game.challengeQueue[0];
  } else {
    afterActionClaim(game);
  }
}

function afterActionClaim(game: GameState): void {
  if (!game.pending) return;
  const { action, actorId } = game.pending;
  game.challengeContext = null;
  game.challengeRole = null;
  game.currentResponderId = null;
  game.challengeQueue = [];
  if (action.id === "assassinate") return beginBlockWindow(game, "assassinate", actorId, action.targetId ?? null, ["contessa"]);
  if (action.id === "steal") {
    return beginBlockWindow(game, "steal", actorId, action.targetId ?? null, game.reformation ? ["captain", "inquisitor"] : ["captain", "ambassador"]);
  }
  if (action.id === "exchange") return beginExchange(game, actorId);
  if (action.id === "examine") return beginExamine(game, actorId, action.targetId ?? null);
  resolveAction(game);
}

function beginBlockWindow(game: GameState, actionId: ActionId, actorId: string, targetId: string | null, roles: RoleId[]): void {
  let targets = actionId === "foreignAid" || actionId === "embezzle"
    ? activeAfter(game, actorId)
    : (targetId && alive(playerById(game, targetId)) ? [targetId] : []);
  if (actionId === "foreignAid" && game.reformation) {
    const actor = playerById(game, actorId);
    const factions = new Set(game.players.filter(alive).map((player) => player.faction).filter(Boolean));
    if (actor && factions.size > 1) targets = targets.filter((id) => playerById(game, id)?.faction !== actor.faction);
  }
  game.pending = { actorId, action: { id: actionId, targetId }, role: null, blockerId: null, blockRole: null, blockRoles: roles };
  game.blockQueue = targets;
  game.blockCursor = 0;
  if (!targets.length) return resolveAction(game);
  game.phase = "block";
  game.currentResponderId = targets[0];
}

function beginBlockChallenge(game: GameState, blockerId: string, role: RoleId): void {
  if (!game.pending) return;
  recordClaim(game, blockerId, role);
  pushEvent(game, { type: "claim", playerId: blockerId, role, kind: "block", action: game.pending.action.id });
  game.pending.blockerId = blockerId;
  game.pending.blockRole = role;
  game.challengeContext = "block";
  game.challengeRole = role;
  game.challengeQueue = activeAfter(game, blockerId);
  game.challengeCursor = 0;
  game.blockQueue = [];
  game.blockCursor = 0;
  addLog(game, `${playerById(game, blockerId)?.name} claims a ${ROLES[role].name} block.`);
  if (!game.challengeQueue.length) return acceptBlock(game);
  game.phase = "challenge";
  game.currentResponderId = game.challengeQueue[0];
}

function beginExchange(game: GameState, actorId: string): void {
  const player = playerById(game, actorId);
  if (!player || !game.pending) return;
  const drawCount = game.reformation ? 1 : 2;
  const drawn: RoleId[] = Array.from({ length: drawCount }, () => drawCard(game));
  game.pending.draw = drawn;
  game.phase = "exchange";
  game.currentResponderId = actorId;
  addLog(game, drawCount === 1 ? `${player.name} draws one card from the Court deck.` : `${player.name} draws two cards from the Court deck.`);
}

function beginExamine(game: GameState, actorId: string, targetId: string | null): void {
  const actor = playerById(game, actorId);
  const target = targetId ? playerById(game, targetId) : null;
  if (!actor || !target || !alive(target) || !game.pending) {
    if (actor) finishTurn(game, actor.id);
    return;
  }
  if (!hiddenCards(target).length) {
    finishTurn(game, actor.id);
    return;
  }
  game.pending.examine = { targetId: target.id, slotIndex: null, role: null };
  game.phase = "examineSelect";
  game.currentResponderId = target.id;
  addLog(game, `${actor.name} asks ${target.name} to show one hidden card.`);
}

export function chooseExamineCard(game: GameState, targetId: string, slotIndex: number): void {
  const pending = game.pending;
  const examine = pending?.examine;
  if (game.phase !== "examineSelect" || !pending || !examine || examine.targetId !== targetId || game.currentResponderId !== targetId) {
    throw new Error("This player cannot choose a card to show now.");
  }
  const target = playerById(game, targetId);
  const card = target?.influence[slotIndex];
  if (!target || !card || card.faceUp) throw new Error("Choose one of your hidden influence cards.");
  examine.slotIndex = slotIndex;
  examine.role = card.role;
  game.phase = "examine";
  game.currentResponderId = pending.actorId;
  addLog(game, `${target.name} shows one card to the Inquisitor.`);
}

/** An unclaiming move still says a little about the roles the actor chose not to use. */
function pushOpenAction(game: GameState, actor: PlayerState, action: "income" | "foreignAid", gained: number): void {
  const coins = actor.coins - gained;
  if (coins >= 7) return;
  const rival = (player: PlayerState) => player.id !== actor.id && alive(player) && canTargetPlayer(game, actor.id, player.id);
  pushEvent(game, {
    type: "openAction",
    playerId: actor.id,
    action,
    coins,
    rivalWithCoins: game.players.some((player) => rival(player) && player.coins >= 2),
    rivalTargetable: game.players.some(rival),
  });
}

function resolveAction(game: GameState): void {
  const pending = game.pending;
  if (!pending) return;
  const actor = playerById(game, pending.actorId);
  if (!actor) return;
  const target = pending.action.targetId ? playerById(game, pending.action.targetId) : null;
  switch (pending.action.id) {
    case "income":
      actor.coins += 1;
      addLog(game, `${actor.name} takes 1 coin as Income.`);
      pushOpenAction(game, actor, "income", 1);
      finishTurn(game, actor.id);
      return;
    case "foreignAid":
      actor.coins += 2;
      addLog(game, `${actor.name} receives 2 coins in Foreign Aid.`);
      pushOpenAction(game, actor, "foreignAid", 2);
      finishTurn(game, actor.id);
      return;
    case "coup":
    case "assassinate":
      if (!target || !alive(target)) {
        addLog(game, `${actor.name}'s target is no longer in the court.`);
        finishTurn(game, actor.id);
        return;
      }
      game.phase = "loseInfluence";
      game.currentResponderId = target.id;
      game.loss = { playerId: target.id, actorId: actor.id, reason: pending.action.id };
      addLog(game, `${target.name} must choose an influence to reveal.`);
      return;
    case "taxes":
      actor.coins += 3;
      addLog(game, `${actor.name} takes 3 coins in Tax.`);
      finishTurn(game, actor.id);
      return;
    case "steal": {
      const amount = target && alive(target) ? Math.min(2, target.coins) : 0;
      if (target) target.coins -= amount;
      actor.coins += amount;
      addLog(game, `${actor.name} steals ${amount} coin${amount === 1 ? "" : "s"} from ${target?.name ?? "the target"}.`);
      finishTurn(game, actor.id);
      return;
    }
    case "embezzle": {
      const amount = game.treasuryReserve;
      game.treasuryReserve = 0;
      actor.coins += amount;
      addLog(game, `${actor.name} embezzles ${amount} coin${amount === 1 ? "" : "s"} from the Reserve.`);
      finishTurn(game, actor.id);
      return;
    }
    default:
      throw new Error("Unsupported action.");
  }
}

function acceptBlock(game: GameState): void {
  if (!game.pending) return;
  const actorId = game.pending.actorId;
  const blockerId = game.pending.blockerId;
  addLog(game, `${playerById(game, blockerId)?.name}'s block stands. The action is stopped.`);
  finishTurn(game, actorId);
}

export function submitAction(game: GameState, actorId: string, action: ActionInput): void {
  if (game.phase !== "action") throw new Error("It is not time to choose an action.");
  if (currentPlayer(game)?.id !== actorId) throw new Error("It is not this player's turn.");
  const actor = playerById(game, actorId);
  if (!actor) throw new Error("Player not found.");
  const forced = actor.coins >= 10;
  if (forced && action.id !== "coup") throw new Error("A player with 10 or more coins must coup.");
  if (action.id === "income") {
    game.pending = { actorId, action: { id: "income" } };
    return resolveAction(game);
  }
  if (action.id === "foreignAid") {
    game.pending = { actorId, action: { id: "foreignAid" } };
    return beginBlockWindow(game, "foreignAid", actorId, null, ["duke"]);
  }
  if (action.id === "coup") {
    if (actor.coins < 7) throw new Error("A coup costs 7 coins.");
    if (!action.targetId || action.targetId === actorId || !alive(playerById(game, action.targetId))) {
      throw new Error("Choose an active rival to target.");
    }
    if (!canTargetPlayer(game, actorId, action.targetId)) {
      throw new Error("You cannot target a player of the same faction while both factions remain.");
    }
    actor.coins -= 7;
    game.pending = { actorId, action: { id: "coup", targetId: action.targetId } };
    addLog(game, `${actor.name} pays 7 coins to Coup ${playerById(game, action.targetId)?.name}.`);
    return resolveAction(game);
  }
  if (action.id === "assassinate") {
    if (actor.coins < 3) throw new Error("Assassination costs 3 coins.");
    if (!action.targetId || action.targetId === actorId || !alive(playerById(game, action.targetId))) {
      throw new Error("Choose an active rival to target.");
    }
    if (!canTargetPlayer(game, actorId, action.targetId)) {
      throw new Error("You cannot target a player of the same faction while both factions remain.");
    }
    actor.coins -= 3;
    return beginClaim(game, actorId, action, "assassin");
  }
  if (action.id === "taxes") return beginClaim(game, actorId, action, "duke");
  if (action.id === "steal") {
    if (!action.targetId || action.targetId === actorId || !alive(playerById(game, action.targetId))) {
      throw new Error("Choose an active rival to target.");
    }
    if (!canTargetPlayer(game, actorId, action.targetId)) {
      throw new Error("You cannot target a player of the same faction while both factions remain.");
    }
    return beginClaim(game, actorId, action, "captain");
  }
  if (action.id === "exchange") return beginClaim(game, actorId, action, game.reformation ? "inquisitor" : "ambassador");
  if (action.id === "examine") {
    if (!game.reformation) throw new Error("Unknown action.");
    if (!action.targetId || action.targetId === actorId || !alive(playerById(game, action.targetId))) {
      throw new Error("Choose an active rival to target.");
    }
    if (!canTargetPlayer(game, actorId, action.targetId)) {
      throw new Error("You cannot target a player of the same faction while both factions remain.");
    }
    return beginClaim(game, actorId, action, "inquisitor");
  }
  if (action.id === "convertSelf") {
    if (!game.reformation) throw new Error("Unknown action.");
    if (actor.coins < 1) throw new Error("Converting yourself costs 1 coin.");
    actor.coins -= 1;
    game.treasuryReserve += 1;
    actor.faction = actor.faction === "loyalist" ? "reformist" : "loyalist";
    addLog(game, `${actor.name} converts to ${actor.faction === "loyalist" ? "Loyalist" : "Reformist"}.`);
    return finishTurn(game, actorId);
  }
  if (action.id === "convertOther") {
    if (!game.reformation) throw new Error("Unknown action.");
    if (actor.coins < 2) throw new Error("Converting a rival costs 2 coins.");
    const target = action.targetId ? playerById(game, action.targetId) : null;
    if (!target || target.id === actorId || !alive(target)) {
      throw new Error("Choose an active rival to target.");
    }
    actor.coins -= 2;
    game.treasuryReserve += 2;
    target.faction = target.faction === "loyalist" ? "reformist" : "loyalist";
    addLog(game, `${actor.name} converts ${target.name} to ${target.faction === "loyalist" ? "Loyalist" : "Reformist"}.`);
    return finishTurn(game, actorId);
  }
  if (action.id === "embezzle") {
    if (!game.reformation) throw new Error("Unknown action.");
    game.pending = { actorId, action: { id: "embezzle" } };
    pushEvent(game, { type: "embezzleClaim", playerId: actorId });
    game.challengeContext = "embezzle";
    game.challengeRole = "duke";
    game.challengeQueue = activeAfter(game, actorId);
    game.challengeCursor = 0;
    addLog(game, `${actor.name} claims not to have the Duke and attempts to Embezzle.`);
    if (!game.challengeQueue.length) return resolveAction(game);
    game.phase = "challenge";
    game.currentResponderId = game.challengeQueue[0];
    return;
  }
  throw new Error("Unknown action.");
}

export function respondBlock(game: GameState, playerId: string, choice: "block" | "allow", role: RoleId | null = null): void {
  if (game.phase !== "block" || game.currentResponderId !== playerId || !game.pending) throw new Error("This player cannot block now.");
  if (choice === "block") {
    if (!role || !game.pending.blockRoles?.includes(role)) throw new Error("That role cannot block this action.");
    if (game.reformation && game.pending.action.id === "foreignAid") {
      const actor = playerById(game, game.pending.actorId);
      const factions = new Set(game.players.filter(alive).map((player) => player.faction).filter(Boolean));
      if (actor && factions.size > 1 && playerById(game, playerId)?.faction === actor.faction) {
        throw new Error("A player of the same faction cannot block Foreign Aid while both factions remain.");
      }
    }
    return beginBlockChallenge(game, playerId, role);
  }
  if (choice !== "allow") throw new Error("Choose whether to block or allow the action.");
  addLog(game, `${playerById(game, playerId)?.name} allows the action.`);
  pushEvent(game, { type: "allow", playerId, action: game.pending.action.id, targetCoins: playerById(game, playerId)?.coins ?? 0 });
  game.blockCursor += 1;
  if (game.blockCursor < game.blockQueue.length) {
    game.currentResponderId = game.blockQueue[game.blockCursor];
  } else {
    game.currentResponderId = null;
    game.blockQueue = [];
    resolveAction(game);
  }
}

export function respondChallenge(game: GameState, playerId: string, decision: "challenge" | "pass"): void {
  if (game.phase !== "challenge" || game.currentResponderId !== playerId || !game.pending || !game.challengeContext || !game.challengeRole) {
    throw new Error("This player cannot answer now.");
  }
  if (decision === "challenge") {
    const claimantId = (game.challengeContext === "block" ? game.pending.blockerId : game.pending.actorId) ?? "";
    if (game.challengeContext === "embezzle") {
      const actor = playerById(game, claimantId);
      if (!actor) throw new Error("Player not found.");
      addLog(game, `${playerById(game, playerId)?.name} challenges ${actor.name}'s claim not to have the Duke.`);
      game.challengeQueue = [];
      game.challengeCursor = 0;
      game.currentResponderId = null;
      game.challengeContext = null;
      game.challengeRole = null;
      const hiddenSlots = actor.influence
        .map((card, index) => ({ card, index }))
        .filter((entry) => !entry.card.faceUp);
      if (hiddenSlots.some((entry) => entry.card.role === "duke")) {
        pushEvent(game, { type: "embezzleHasDuke", playerId: actor.id, challengerId: playerId });
        addLog(game, `${actor.name} has the Duke. The Reserve remains untouched, and ${actor.name} loses the challenge.`);
        game.loss = { playerId: actor.id, actorId: actor.id, outcome: "embezzleHasDuke", context: "embezzle" };
        game.phase = "loseInfluence";
        game.currentResponderId = actor.id;
        game.currentChallenge = null;
        return;
      }
      game.currentChallenge = { claimantId: actor.id, challengerId: playerId, role: "duke", context: "embezzle" };
      game.phase = "embezzleResponse";
      game.currentResponderId = actor.id;
      addLog(game, `${actor.name} may concede the Embezzle challenge or show their hidden cards.`);
      return;
    }
    game.currentChallenge = { claimantId, challengerId: playerId, role: game.challengeRole, context: game.challengeContext };
    game.phase = "prove";
    game.currentResponderId = claimantId;
    addLog(game, `${playerById(game, playerId)?.name} challenges ${playerById(game, claimantId)?.name}'s ${ROLES[game.challengeRole].name} claim.`);
    return;
  }
  if (decision !== "pass") throw new Error("Choose challenge or pass.");
  addLog(game, `${playerById(game, playerId)?.name} passes.`);
  game.challengeCursor += 1;
  if (game.challengeCursor < game.challengeQueue.length) {
    game.currentResponderId = game.challengeQueue[game.challengeCursor];
    return;
  }
  const context = game.challengeContext;
  game.currentResponderId = null;
  game.challengeContext = null;
  game.challengeRole = null;
  game.challengeQueue = [];
  if (context === "block") acceptBlock(game);
  else if (context === "embezzle") resolveAction(game);
  else afterActionClaim(game);
}

export function respondEmbezzle(game: GameState, actorId: string, decision: "concede" | "show"): void {
  const challenge = game.currentChallenge;
  if (game.phase !== "embezzleResponse" || game.currentResponderId !== actorId || !game.pending || challenge?.context !== "embezzle") {
    throw new Error("This player cannot answer the Embezzle challenge now.");
  }
  const actor = playerById(game, actorId);
  if (!actor) throw new Error("Player not found.");
  const hiddenSlots = actor.influence
    .map((card, index) => ({ card, index }))
    .filter((entry) => !entry.card.faceUp);
  if (hiddenSlots.some((entry) => entry.card.role === "duke")) {
    throw new Error("A player with the Duke must concede the Embezzle challenge.");
  }
  if (decision === "concede") {
    addLog(game, `${actor.name} concedes the Embezzle challenge. The Reserve remains untouched.`);
    pushEvent(game, { type: "embezzleConceded", playerId: actor.id, challengerId: challenge.challengerId });
    game.loss = { playerId: actor.id, actorId: actor.id, outcome: "embezzleConceded", context: "embezzle" };
    game.currentChallenge = null;
    game.phase = "loseInfluence";
    game.currentResponderId = actor.id;
    return;
  }
  if (decision !== "show") throw new Error("Choose whether to concede or show your cards.");
  const shownRoles = hiddenSlots.map((entry) => entry.card.role);
  game.deck.push(...shownRoles);
  shuffle(game.deck);
  for (const entry of hiddenSlots) actor.influence[entry.index] = { role: drawCard(game), faceUp: false };
  pushEvent(game, { type: "handReplaced", playerId: actor.id, reason: "embezzleShow" });
  addLog(game, `${actor.name} shows ${shownRoles.map((role) => ROLES[role].name).join(" and ")} and has no Duke. Their cards are shuffled and replaced.`);
  const amount = game.treasuryReserve;
  game.treasuryReserve = 0;
  actor.coins += amount;
  addLog(game, `${actor.name} embezzles ${amount} coin${amount === 1 ? "" : "s"} from the Reserve.`);
  game.loss = { playerId: challenge.challengerId, actorId: actor.id, outcome: "challengerLost", context: "embezzle" };
  game.currentChallenge = null;
  game.phase = "loseInfluence";
  game.currentResponderId = challenge.challengerId;
}

export function answerChallenge(game: GameState, claimantId: string, decision: "prove" | "decline", slotIndex: number | null = null): void {
  if (game.phase !== "prove" || game.currentResponderId !== claimantId || !game.currentChallenge || !game.pending) {
    throw new Error("This player cannot answer the challenge.");
  }
  const claimant = playerById(game, claimantId);
  if (!claimant) throw new Error("Player not found.");
  const challengedCard = slotIndex !== null ? claimant.influence[slotIndex] : undefined;
  if (decision === "prove") {
    if (!challengedCard || challengedCard.faceUp || challengedCard.role !== game.currentChallenge.role || slotIndex === null) {
      throw new Error("Choose a hidden card that matches the claim.");
    }
    const role = challengedCard.role;
    game.deck.push(role);
    shuffle(game.deck);
    claimant.influence[slotIndex] = { role: drawCard(game), faceUp: false };
    pushEvent(game, { type: "proved", playerId: claimantId, role, challengerId: game.currentChallenge.challengerId });
    addLog(game, `${claimant.name} proves the ${ROLES[role].name}. Their card returns to the deck and is replaced.`);
    game.loss = { playerId: game.currentChallenge.challengerId, outcome: "challengerLost", context: game.currentChallenge.context, actorId: game.pending.actorId };
  } else if (decision === "decline") {
    addLog(game, `${claimant.name} declines proof of the ${ROLES[game.currentChallenge.role].name}.`);
    pushEvent(game, { type: "declined", playerId: claimantId, role: game.currentChallenge.role, challengerId: game.currentChallenge.challengerId });
    game.loss = { playerId: claimantId, outcome: "claimantLost", context: game.currentChallenge.context, actorId: game.pending.actorId };
  } else {
    throw new Error("Choose a proof card or decline.");
  }
  game.phase = "loseInfluence";
  game.currentResponderId = game.loss.playerId;
  game.currentChallenge = null;
}

export function chooseInfluence(game: GameState, playerId: string, slotIndex: number): void {
  if (game.phase !== "loseInfluence" || game.currentResponderId !== playerId || !game.loss) {
    throw new Error("This player cannot choose an influence now.");
  }
  const player = playerById(game, playerId);
  const card = player?.influence[slotIndex];
  if (!player || !card || card.faceUp) throw new Error("Choose one of your hidden influence cards.");
  card.faceUp = true;
  addLog(game, `${player.name} reveals the ${ROLES[card.role].name}.`);
  const loss = game.loss;
  game.currentResponderId = null;
  game.loss = null;
  game.currentChallenge = null;
  if (setWinnerIfLast(game)) return;
  if (!loss.outcome) {
    finishTurn(game, loss.actorId);
    return;
  }
  const isProved = loss.outcome === "challengerLost";
  if (loss.context === "embezzle") {
    finishTurn(game, loss.actorId);
    return;
  }
  if (loss.context === "action") {
    if (isProved) afterActionClaim(game);
    else finishTurn(game, loss.actorId);
  } else if (loss.context === "block") {
    if (isProved) acceptBlock(game);
    else if (game.pending) {
      addLog(game, "The block fails. The original action continues.");
      game.pending.blockerId = null;
      game.pending.blockRole = null;
      resolveAction(game);
    }
  }
}

export function completeExchange(game: GameState, actorId: string, selection: ExchangeSelection | null = null): void {
  if (game.phase !== "exchange" || game.currentResponderId !== actorId || !game.pending) {
    throw new Error("This player cannot exchange cards now.");
  }
  const actor = playerById(game, actorId);
  if (!actor) throw new Error("Player not found.");
  const drawn = game.pending.draw ?? [];
  const hiddenSlots = actor.influence
    .map((card, index) => ({ card, index }))
    .filter((entry) => !entry.card.faceUp);

  if (selection && "keepRoles" in selection) {
    const keep = selection.keepRoles;
    if (!Array.isArray(keep) || keep.length !== hiddenSlots.length) {
      throw new Error("Choose one new card and one hidden influence to exchange.");
    }
    const pool: RoleId[] = [...hiddenSlots.map((entry) => entry.card.role), ...drawn];
    const remaining = [...pool];
    for (const role of keep) {
      const idx = remaining.indexOf(role);
      if (idx < 0) throw new Error("Choose one new card and one hidden influence to exchange.");
      remaining.splice(idx, 1);
    }
    const oldRoles = hiddenSlots.map((entry) => entry.card.role);
    let swapped = 0;
    const oldCopy = [...oldRoles];
    for (const role of keep) {
      const idx = oldCopy.indexOf(role);
      if (idx >= 0) oldCopy.splice(idx, 1);
      else swapped += 1;
    }
    hiddenSlots.forEach((entry, i) => {
      actor.influence[entry.index] = { role: keep[i], faceUp: false };
    });
    game.deck.push(...remaining);
    pushEvent(game, { type: "exchange", playerId: actorId, swapped });
    shuffle(game.deck);
    addLog(
      game,
      swapped === 0
        ? `${actor.name} keeps their current influence.`
        : swapped === 1
          ? `${actor.name} exchanges one hidden influence.`
          : `${actor.name} exchanges ${swapped} hidden influences.`,
    );
    finishTurn(game, actorId);
    return;
  }

  let replacedCard: RoleId | null = null;
  if (selection && "drawnIndex" in selection) {
    const { drawnIndex, replaceIndex } = selection;
    const newRole = drawn[drawnIndex];
    const oldCard = actor.influence[replaceIndex];
    if (!newRole || !oldCard || oldCard.faceUp) throw new Error("Choose one new card and one hidden influence to exchange.");
    replacedCard = oldCard.role;
    actor.influence[replaceIndex] = { role: newRole, faceUp: false };
  }
  game.deck.push(...drawn.filter((_, index) => !selection || !("drawnIndex" in selection) || index !== selection.drawnIndex));
  if (replacedCard) game.deck.push(replacedCard);
  pushEvent(game, { type: "exchange", playerId: actorId, swapped: replacedCard ? 1 : 0 });
  shuffle(game.deck);
  addLog(game, selection ? `${actor.name} exchanges one hidden influence.` : `${actor.name} keeps their current influence.`);
  finishTurn(game, actorId);
}

export function completeExamine(game: GameState, actorId: string, decision: "forceSwap" | "keep"): void {
  if (game.phase !== "examine" || game.currentResponderId !== actorId || !game.pending?.examine) {
    throw new Error("This player cannot examine a card now.");
  }
  const actor = playerById(game, actorId);
  const { targetId, slotIndex } = game.pending.examine;
  const target = playerById(game, targetId);
  if (!actor || !target || slotIndex === null) throw new Error("Player not found.");
  const card = target.influence[slotIndex];
  pushEvent(game, { type: "examine", actorId, targetId, slotIndex, role: card?.role ?? "ambassador", forcedSwap: decision === "forceSwap" && Boolean(card) && !card.faceUp });
  if (decision === "forceSwap" && card && !card.faceUp) {
    const replacement = drawCard(game);
    game.deck.push(card.role);
    shuffle(game.deck);
    target.influence[slotIndex] = { role: replacement, faceUp: false };
    addLog(game, `${actor.name} forces ${target.name} to swap a card.`);
  } else {
    addLog(game, `${actor.name} allows ${target.name} to keep their card.`);
  }
  finishTurn(game, actorId);
}

export function viewGameForPlayer(game: GameState, viewerId: string): GameView {
  const pending = game.pending ? {
    actorId: game.pending.actorId,
    action: clone(game.pending.action),
    role: game.pending.role ?? null,
    blockerId: game.pending.blockerId ?? null,
    blockRole: game.pending.blockRole ?? null,
    blockRoles: game.pending.blockRoles ? [...game.pending.blockRoles] : [],
    draw: viewerId === game.pending.actorId && game.pending.draw ? [...game.pending.draw] : null,
    examine: game.pending.examine
      ? {
          targetId: game.pending.examine.targetId,
          slotIndex: game.pending.examine.slotIndex,
          role: viewerId === game.pending.actorId ? game.pending.examine.role : null,
        }
      : null,
  } : null;
  return {
    viewerId,
    reformation: game.reformation,
    botDifficulty: game.botDifficulty ?? "normal",
    treasuryReserve: game.treasuryReserve,
    phase: game.phase,
    turnNumber: game.turnNumber,
    currentPlayerId: currentPlayer(game)?.id ?? null,
    currentResponderId: game.currentResponderId,
    players: game.players.map((player) => ({
      id: player.id,
      name: player.name,
      isBot: player.isBot,
      coins: player.coins,
      faction: player.faction,
      alive: alive(player),
      influence: player.influence.map((card, index) => ({
        index,
        role: card.faceUp || player.id === viewerId || game.phase === "finished" ? card.role : null,
        faceUp: card.faceUp,
      })),
    })),
    pending,
    challengeContext: game.challengeContext,
    challengeRole: game.challengeRole,
    currentChallenge: game.currentChallenge ? { ...game.currentChallenge } : null,
    loss: game.loss ? { ...game.loss } : null,
    winnerId: game.winnerId,
    claimHistory: clone(game.claimHistory ?? {}),
    deckCount: game.deck.length,
    log: [...game.log],
  };
}

export function roleCopiesCount(playerCount: number): number {
  return playerCount <= 6 ? 3 : playerCount <= 8 ? 4 : 5;
}

function unknownRoleCopies(game: GameState, observer: PlayerState, role: RoleId): number {
  const totalCopies = roleCopiesCount(game.players.length);
  let known = 0;
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.role === role && (card.faceUp || player.id === observer.id)) known += 1;
    }
  }
  return Math.max(0, totalCopies - known);
}

function publicDeadRoleCopies(game: GameState, role: RoleId): number {
  let dead = 0;
  for (const player of game.players) {
    for (const card of player.influence) {
      if (card.faceUp && card.role === role) dead += 1;
    }
  }
  return dead;
}

function botPersonalityBias(name: string): { challenge: number; bluff: number } {
  const key = name.toLowerCase();
  if (key.includes("morrow") || key.includes("rook") || key.includes("corvin")) return { challenge: 0.08, bluff: -0.02 };
  if (key.includes("vela") || key.includes("nyx") || key.includes("iris")) return { challenge: -0.02, bluff: 0.1 };
  return { challenge: 0.03, bluff: 0.03 };
}

function scoreRoleUtility(game: GameState, ownerId: string, role: RoleId): number {
  const rivalsThreat = game.players.some((p) => p.id !== ownerId && alive(p) && p.coins >= 3);
  const aliveCount = game.players.filter(alive).length;
  switch (role) {
    case "duke":
      return 92;
    case "contessa":
      return rivalsThreat ? 86 : 42;
    case "captain":
      return aliveCount <= 3 ? 82 : 76;
    case "assassin":
      return 74;
    case "inquisitor":
      return 70;
    case "ambassador":
      return aliveCount <= 2 ? 48 : 65;
  }
}

function hardBotTarget(game: GameState, actorId: string, actionId: ActionId): string | null {
  const candidates = game.players.filter((player) => canTargetPlayer(game, actorId, player.id));
  if (!candidates.length) return null;
  const claims = game.claimHistory ?? {};
  const scored = candidates.map((player) => {
    const cardsLeft = hiddenCards(player).length;
    const rivalClaims = claims[player.id] ?? [];
    let score = player.coins * 3 + (cardsLeft === 2 ? 8 : 14);
    if (player.coins >= 7) score += 28;
    if (actionId === "steal") {
      score += Math.min(2, player.coins) * 20 + player.coins * 2;
      if (player.coins === 0) score -= 60;
      if (rivalClaims.includes("captain") || rivalClaims.includes("ambassador") || rivalClaims.includes("inquisitor")) {
        score -= 14;
      }
    } else if (actionId === "assassinate") {
      if (rivalClaims.includes("contessa") && candidates.length > 1) score -= 18;
      if (cardsLeft === 1) score += 16;
    } else if (actionId === "coup") {
      if (player.coins >= 7) score += 24;
      if (cardsLeft === 1) score += 10;
    }
    return { id: player.id, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.min(2, scored.length));
  return scored[0].score - (top[1]?.score ?? -999) > 16 ? scored[0].id : top[Math.floor(Math.random() * top.length)].id;
}

function botTarget(game: GameState, actorId: string, preference: "coins" | "influence" = "coins"): string | null {
  const candidates = game.players.filter((player) => canTargetPlayer(game, actorId, player.id));
  if (!candidates.length) return null;
  candidates.sort((a, b) => (preference === "coins" ? b.coins - a.coins : hiddenCards(b).length - hiddenCards(a).length));
  const top = candidates.slice(0, Math.min(2, candidates.length));
  return top[Math.floor(Math.random() * top.length)].id;
}

export function botChooseAction(game: GameState, actorId: string): ActionInput {
  const actor = playerById(game, actorId);
  if (!actor) return { id: "income" };
  const roles = hiddenCards(actor).map((card) => card.role);
  const has = (role: RoleId) => roles.includes(role);
  if (game.botDifficulty === "hard") {
    const bias = botPersonalityBias(actor.name);
    const coupTarget = hardBotTarget(game, actorId, "coup");
    if (actor.coins >= 10 && coupTarget) return { id: "coup", targetId: coupTarget };
    const topThreat = coupTarget ? playerById(game, coupTarget) : null;
    if (actor.coins >= 7 && coupTarget && ((topThreat?.coins ?? 0) >= 7 || (topThreat && hiddenCards(topThreat).length === 1) || Math.random() < 0.86)) {
      return { id: "coup", targetId: coupTarget };
    }
    if (game.reformation && game.treasuryReserve >= 2 && !has("duke") && Math.random() < 0.72) {
      return { id: "embezzle" };
    }
    const assTarget = hardBotTarget(game, actorId, "assassinate");
    if (actor.coins >= 3 && assTarget && (has("assassin") || Math.random() < 0.16 + bias.bluff)) {
      return { id: "assassinate", targetId: assTarget };
    }
    if (has("duke")) return { id: "taxes" };
    const stealTarget = hardBotTarget(game, actorId, "steal");
    const stealTargetPlayer = stealTarget ? playerById(game, stealTarget) : null;
    if (stealTarget && (stealTargetPlayer?.coins ?? 0) >= 2 && (has("captain") || Math.random() < 0.24 + bias.bluff)) {
      return { id: "steal", targetId: stealTarget };
    }
    if (game.reformation && has("inquisitor")) {
      const exTarget = hardBotTarget(game, actorId, "examine");
      if (exTarget && Math.random() < 0.55) return { id: "examine", targetId: exTarget };
      if (roles.length === 2 && roles[0] === roles[1]) return { id: "exchange" };
    }
    if (has("ambassador") && roles.length === 2 && roles[0] === roles[1]) return { id: "exchange" };
    const claimedRoles = game.claimHistory?.[actorId] ?? [];
    if (claimedRoles.includes("duke") && Math.random() < 0.45 + bias.bluff) return { id: "taxes" };
    const totalCopies = roleCopiesCount(game.players.length);
    const allDukesDead = publicDeadRoleCopies(game, "duke") >= totalCopies;
    if (allDukesDead || (actor.coins < 3 && Math.random() < 0.48)) return { id: "foreignAid" };
    if (has("ambassador") || has("inquisitor")) return { id: "exchange" };
    if (!claimedRoles.length && Math.random() < 0.22 + bias.bluff) return { id: "taxes" };
    return { id: "income" };
  }
  const target = botTarget(game, actorId, actor.coins < 4 ? "coins" : "influence");
  if (actor.coins >= 10 && target) return { id: "coup", targetId: target };
  if (actor.coins >= 7 && target && Math.random() < 0.65) return { id: "coup", targetId: target };
  if (game.reformation && game.treasuryReserve > 0 && Math.random() < 0.45) return { id: "embezzle" };
  if (actor.coins >= 3 && target && (has("assassin") || Math.random() < 0.23)) return { id: "assassinate", targetId: target };
  if (game.reformation && target && has("inquisitor") && Math.random() < 0.35) return { id: "examine", targetId: target };
  if (target && (has("captain") || Math.random() < 0.3)) return { id: "steal", targetId: target };
  if (has("duke") || Math.random() < 0.24) return { id: "taxes" };
  if ((has("ambassador") || has("inquisitor")) && Math.random() < 0.5) return { id: "exchange" };
  if (game.reformation && actor.coins >= 1 && Math.random() < 0.12) return { id: "convertSelf" };
  if (actor.coins < 2 && Math.random() < 0.55) return { id: "foreignAid" };
  return { id: "income" };
}

export function botChooseStartingFaction(_game: GameState, _playerId: string): FactionId {
  return Math.random() < 0.5 ? "loyalist" : "reformist";
}

export function botChooseExamine(game: GameState, _actorId: string): "forceSwap" | "keep" {
  const role = game.pending?.examine?.role;
  if (role === "duke" || role === "assassin" || role === "contessa") return "forceSwap";
  if (game.botDifficulty === "hard" && role === "captain") return "forceSwap";
  return Math.random() < 0.45 ? "forceSwap" : "keep";
}

export function botChooseExamineCard(game: GameState, targetId: string): number {
  return playerById(game, targetId)?.influence.findIndex((card) => !card.faceUp) ?? -1;
}

export function botChooseEmbezzleResponse(_game: GameState, _actorId: string): "concede" | "show" {
  return "show";
}

export function botShouldChallenge(game: GameState, responderId: string): boolean {
  const responder = playerById(game, responderId);
  if (!responder || game.phase === "prove") return false;
  if (game.challengeContext === "block" && game.pending?.blockerId === responderId) return false;
  if (game.pending?.action.id === "coup") return false;
  const actorId = game.challengeContext === "block" ? game.pending?.blockerId : game.pending?.actorId;
  const actor = playerById(game, actorId);
  if (!actor || !game.challengeRole) return false;

  if (game.botDifficulty === "hard") {
    const unknown = unknownRoleCopies(game, responder, game.challengeRole);
    // Card-counting guarantee: zero unseen copies exist outside our hand / revealed pile!
    if (unknown <= 0) return true;
    const bias = botPersonalityBias(responder.name);
    const myCards = hiddenCards(responder).length;
    const actorClaims = game.claimHistory?.[actor.id] ?? [];
    let chance = game.challengeContext === "block" ? 0.14 : 0.16;
    chance += bias.challenge;
    if (unknown === 1) chance += 0.24;
    if (actorClaims.length >= 3) chance += 0.18;
    if (actor.influence.some((card) => card.faceUp && card.role === game.challengeRole)) chance += 0.12;
    if (game.challengeContext === "block" && game.pending?.action.id === "assassinate" && game.pending.actorId === responderId) {
      chance += hiddenCards(actor).length === 1 ? 0.2 : 0.08;
    }
    if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === responderId) chance += 0.1;
    if (myCards === 1 && !(game.challengeContext === "block" && game.pending?.actorId === responderId)) chance -= 0.09;
    return Math.random() < Math.min(0.82, Math.max(0.05, chance));
  }

  let chance = game.challengeContext === "block" ? 0.16 : 0.18;
  if (actor.influence.some((card) => card.faceUp && card.role === game.challengeRole)) chance += 0.1;
  if (game.pending?.action.id === "assassinate") chance += 0.08;
  if (game.pending?.action.id === "taxes" && actor.coins >= 6) chance += 0.06;
  if (game.challengeContext === "block" && game.pending?.action.id === "foreignAid") chance += 0.05;
  if (hiddenCards(responder).length === 1) chance -= 0.07;
  return Math.random() < Math.max(0.04, chance);
}

export function botChooseBlock(game: GameState, blockerId: string): { choice: "block" | "allow"; role?: RoleId } {
  const player = playerById(game, blockerId);
  const blockRoles = game.pending?.blockRoles ?? [];
  if (!player) return { choice: "allow" };
  const matchingRole = blockRoles.find((role) => hiddenCards(player).some((card) => card.role === role));
  if (matchingRole) return { choice: "block", role: matchingRole };
  if (game.botDifficulty === "hard") {
    const bias = botPersonalityBias(player.name);
    // Survival bluff: if Assassinate targets our final hidden card, blocking with Contessa is always better than accepting death!
    if (game.pending?.action.id === "assassinate" && game.pending.action.targetId === blockerId && hiddenCards(player).length === 1) {
      return { choice: "block", role: "contessa" };
    }
    if (game.pending?.action.id === "steal" && hiddenCards(player).length === 2 && blockRoles.length > 0 && Math.random() < 0.16 + bias.bluff) {
      return { choice: "block", role: blockRoles[blockRoles.length - 1] };
    }
    const dukeAlreadyClaimed = (game.claimHistory?.[blockerId] ?? []).includes("duke");
    if (game.pending?.action.id === "foreignAid" && unknownRoleCopies(game, player, "duke") > 0) {
      if (Math.random() < (dukeAlreadyClaimed ? 0.34 : 0.12) + bias.bluff) return { choice: "block", role: "duke" };
    }
    return { choice: "allow" };
  }
  if (game.pending?.action.id === "foreignAid" && Math.random() < 0.14) return { choice: "block", role: "duke" };
  return { choice: "allow" };
}

export function botChooseProof(game: GameState, claimantId: string): { decision: "prove" | "decline"; slotIndex?: number } {
  const claimant = playerById(game, claimantId);
  if (!claimant || !game.currentChallenge) return { decision: "decline" };
  const matchingIndex = claimant.influence.findIndex((card) => !card.faceUp && card.role === game.currentChallenge?.role);
  if (matchingIndex >= 0) return { decision: "prove", slotIndex: matchingIndex };
  return { decision: "decline" };
}

export function botChooseLoss(game: GameState, playerId: string): number {
  const player = playerById(game, playerId);
  if (!player) return -1;
  const choices = player.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  if (game.botDifficulty === "hard" && choices.length > 1) {
    choices.sort((a, b) => scoreRoleUtility(game, playerId, a.card.role) - scoreRoleUtility(game, playerId, b.card.role));
    return choices[0].index;
  }
  return choices[Math.floor(Math.random() * choices.length)]?.index ?? -1;
}

export function botChooseExchange(game: GameState, actorId: string): ExchangeSelection | null {
  const actor = playerById(game, actorId);
  if (!actor) return null;
  const hidden = actor.influence.map((card, index) => ({ card, index })).filter(({ card }) => !card.faceUp);
  const drawn = game.pending?.draw ?? [];
  if (!hidden.length || !drawn.length) return null;
  if (game.botDifficulty === "hard") {
    const pool: RoleId[] = [...hidden.map(({ card }) => card.role), ...drawn];
    pool.sort((a, b) => scoreRoleUtility(game, actorId, b) - scoreRoleUtility(game, actorId, a));
    const poolCounts = new Map<RoleId, number>();
    for (const role of pool) poolCounts.set(role, (poolCounts.get(role) ?? 0) + 1);
    const keepRoles: RoleId[] = [];
    const seen = new Set<RoleId>();
    const keptCounts = new Map<RoleId, number>();
    for (const role of pool) {
      if (keepRoles.length >= hidden.length) break;
      if (!seen.has(role)) {
        seen.add(role);
        keepRoles.push(role);
        keptCounts.set(role, 1);
      }
    }
    for (const role of pool) {
      if (keepRoles.length >= hidden.length) break;
      if ((keptCounts.get(role) ?? 0) < (poolCounts.get(role) ?? 0)) {
        keepRoles.push(role);
        keptCounts.set(role, (keptCounts.get(role) ?? 0) + 1);
      }
    }
    return { keepRoles };
  }
  const currentRoles = new Set(hidden.map(({ card }) => card.role));
  const preferred = drawn.findIndex((role) => !currentRoles.has(role));
  return preferred >= 0 ? { drawnIndex: preferred, replaceIndex: hidden[0].index } : null;
}
