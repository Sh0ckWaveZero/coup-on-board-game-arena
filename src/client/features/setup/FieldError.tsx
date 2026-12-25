export function FieldError({ id, text }: { id: string; text: string }) {
  return text ? <p id={id} className="field-error">{text}</p> : null;
}
