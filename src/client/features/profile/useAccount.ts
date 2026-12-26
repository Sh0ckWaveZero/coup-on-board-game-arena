import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Change } from "./memberTypes";

export type AccountTab = "rewards" | "history" | "board" | "friends";

export function useAccount(change: Change) {
  const [tab, setTab] = useState<AccountTab>("rewards");
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);
  const toggleEditing = () => setEditing((open) => !open);
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    change("rename", String(new FormData(event.currentTarget).get("nickname")));
    setEditing(false);
    editRef.current?.focus();
  };
  return { tab, setTab, editing, toggleEditing, rename, inputRef, editRef };
}
