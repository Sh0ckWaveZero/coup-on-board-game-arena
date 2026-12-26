export const levelFor = (xp: number) => 1 + Math.floor(xp / 100);
export const rewards = [
  { kind: "card", id: "classic", level: 1 },
  { kind: "card", id: "phoenix", level: 2 },
  { kind: "effect", id: "none", level: 1 },
  { kind: "effect", id: "embers", level: 3 },
  { kind: "card", id: "eclipse", level: 5 },
  { kind: "effect", id: "aurora", level: 7 },
] as const;
export const matchXP = (won: boolean) => (won ? 50 : 25);
