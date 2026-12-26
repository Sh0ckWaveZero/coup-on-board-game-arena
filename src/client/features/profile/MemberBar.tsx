import { ChevronRight } from "lucide-react";

export function MemberBar({
  name,
  image,
  level,
  xp,
  th,
  onOpen,
}: {
  name: string;
  image?: string;
  level: number;
  xp: number;
  th: boolean;
  onOpen?: () => void;
}) {
  const progress = xp % 100;
  return (
    <button type="button" className="member-bar" onClick={onOpen}>
      {image ? (
        <img src={image} width="44" height="44" alt="" />
      ) : (
        <span className="member-bar__initial" aria-hidden="true">
          {name.slice(0, 1)}
        </span>
      )}
      <span className="member-bar__body">
        <span className="member-bar__name">{name}</span>
        <span className="member-bar__progress">
          <span className="member-bar__track" aria-hidden="true">
            <span style={{ width: progress + "%" }} />
          </span>
          <small>{progress}/100 XP</small>
        </span>
      </span>
      <span className="member-bar__level">
        {th ? "เลเวล" : "Level"} <b>{level}</b>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  );
}
