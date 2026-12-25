import { useState } from "react";
import type { useAppView } from "../../app/appView";

/** The draft lives beside the drawer so a keystroke re-renders the chat alone, not every screen that reads the app view. */
export function useChatDraft(roomId: ReturnType<typeof useAppView>["roomId"], send: ReturnType<typeof useAppView>["handleChatSubmit"]) {
  // A draft belongs to one room, so one written in another room counts as empty.
  const [draft, setDraft] = useState({ roomId, text: "" });
  const chatDraft = draft.roomId === roomId ? draft.text : "";
  const setChatDraft = (text: string) => setDraft({ roomId, text });
  const submit = (event: Parameters<typeof send>[0]) => {
    if (send(event, chatDraft)) setChatDraft("");
  };
  return { chatDraft, setChatDraft, submit };
}
