import type { FormEvent } from "react";
import { m } from "../../../paraglide/messages";
import { useAppView } from "../../app/appView";
import type { SetupField } from "../../app/hooks/useSetupForm";

const MESSAGES: Record<SetupField, () => string> = {
  playerName: m["app.name_required"],
  roomCode: m["app.room_code_required"],
};

/** The visible message for a required field, and the props that tie the field to it. */
export function useFieldError(field: SetupField) {
  const { emptyFields, markField } = useAppView();
  const empty = emptyFields.includes(field);
  const errorId = `${field}-error`;
  return {
    error: empty ? MESSAGES[field]() : "",
    errorId,
    fieldProps: {
      "aria-invalid": empty,
      "aria-describedby": empty ? errorId : undefined,
      onBlur: (event: FormEvent<HTMLInputElement>) => {
        if (event.currentTarget.matches(":user-invalid")) markField(field, true);
      },
      // The message below the field replaces the browser's bubble, which also means moving focus here.
      onInvalid: (event: FormEvent<HTMLInputElement>) => {
        event.preventDefault();
        markField(field, true);
        const input = event.currentTarget;
        if (input.form?.querySelector("input:invalid") === input) input.focus();
      },
    },
  };
}
