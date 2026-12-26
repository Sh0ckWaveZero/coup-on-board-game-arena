import {loadMember} from "../../features/profile/Member";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { BotDifficulty } from "../../../shared/engine";
import { appBasePath, type PublicRoomSummary, type ScreenMode, type SetupTab } from "../model";
import type { ConnectRoom } from "./useRoomConnection";

export type SetupForm = ReturnType<typeof useSetupForm>["form"];
export type SetupFormActions = ReturnType<typeof useSetupForm>["formActions"];

export type SetupField = "playerName" | "roomCode";

/** What the player has filled in on the setup screen, and which required fields were found empty. */
export function useSetupForm() {
  const [setupTab, setSetupTab] = useState<SetupTab>(() => (new URL(location.href).searchParams.has("room") ? "join" : "solo"));
  const [playerCount, setPlayerCount] = useState(4);
  const [soloReformation, setSoloReformation] = useState(false);
  const [soloBotDifficulty, setSoloBotDifficulty] = useState<BotDifficulty>("normal");
  const [createPublic, setCreatePublic] = useState(false);
  const [createBotDifficulty, setCreateBotDifficulty] = useState<BotDifficulty>("normal");
  const [firstSeat, setFirstSeat] = useState(-1);
  const [name, setName] = useState("");
  useEffect(()=>{void loadMember("member?summary").then(data=>{if(data.me)setName(old=>old||data.me!.nickname);}).catch(()=>{});},[]);
  const [roomCodeInput, setRoomCodeInput] = useState(() => (new URL(location.href).searchParams.get("room") || "").toUpperCase());

  const [emptyFields, setEmptyFields] = useState<readonly SetupField[]>([]);

  const formActions = useMemo(() => {
    const markField = (field: SetupField, empty: boolean) =>
      setEmptyFields((current) => (current.includes(field) === empty ? current : empty ? [...current, field] : current.filter((id) => id !== field)));
    return {
      setSetupTab, setPlayerCount, setSoloReformation, setSoloBotDifficulty, setCreatePublic, setCreateBotDifficulty, setFirstSeat,
      markField,
      setName: (value: string) => { setName(value); markField("playerName", false); },
      setRoomCodeInput: (value: string) => { setRoomCodeInput(value); markField("roomCode", false); },
      /** Marks a required field as empty and moves the player to it. */
      flagField: (field: SetupField) => { markField(field, true); document.getElementById(field)?.focus(); },
    };
  }, []);

  return {
    form: {
      setupTab, playerCount, soloReformation, soloBotDifficulty, createPublic, createBotDifficulty, firstSeat, name, roomCodeInput, emptyFields,
    },
    formActions,
  };
}

export function usePublicRooms(screen: ScreenMode, setupTab: SetupTab) {
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublicRooms, setLoadingPublicRooms] = useState(false);

  const fetchPublicRooms = useCallback(async () => {
    setLoadingPublicRooms(true);
    try {
      const res = await fetch(`${appBasePath()}api/rooms`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      if (Array.isArray(data.rooms)) setPublicRooms(data.rooms);
    } catch {
      /* Network error optional */
    } finally {
      setLoadingPublicRooms(false);
    }
  }, []);

  useEffect(() => {
    if (screen === "setup" && setupTab === "join") {
      void fetchPublicRooms();
    }
  }, [screen, setupTab, fetchPublicRooms]);

  return { publicRooms, loadingPublicRooms, fetchPublicRooms };
}

export function useSetupSubmit(form: SetupForm, { flagField, startSoloGame, connectRoom }: {
  flagField: (field: SetupField) => void;
  startSoloGame: (cleanName: string) => void;
  connectRoom: ConnectRoom;
}) {
  const { name, setupTab, createPublic, createBotDifficulty, roomCodeInput } = form;
  return useCallback((event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim().slice(0, 22);
    if (!cleanName) return flagField("playerName");
    if (setupTab === "solo") {
      startSoloGame(cleanName);
    } else if (setupTab === "create") {
      connectRoom("create", { name: cleanName, isPublic: createPublic, botDifficulty: createBotDifficulty });
    } else {
      const code = roomCodeInput.trim().toUpperCase();
      if (!code) return flagField("roomCode");
      connectRoom("join", { name: cleanName, roomCode: code });
    }
  }, [name, flagField, setupTab, startSoloGame, createPublic, createBotDifficulty, connectRoom, roomCodeInput]);
}
