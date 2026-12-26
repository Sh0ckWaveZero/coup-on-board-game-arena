import type { Flair } from "../../../shared/rewards";

export type Person = {
  id: string;
  nickname: string;
  sender?: string;
  accepted: boolean;
  banned: boolean;
};
export type Data = {
  enabled: boolean;
  banned?: boolean;
  me?: Person & { image?: string; card: Flair["card"]; effect: Flair["effect"] };
  admin: boolean;
  stats: { xp: number; played: number; wins: number };
  level: number;
  rooms: string[];
  history: {
    match: string;
    ended: string;
    mode: string;
    won: boolean;
    xp: number;
  }[];
  board: (Person & { xp: number; wins: number })[];
  people: Person[];
};
export type Change = (action: string, target: string) => void;
