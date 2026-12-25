import { SunCoin } from "../../components/SunCoin";
import { useId } from "react";

const emblems: Record<string, string> = {
  win: "M2 6l6 5 4-9 4 9 6-5-3 11H5zm10 4-2 3 2 2 2-2zM5 19h14v2H5z",
  reveal: "M1 12Q12-3 23 12 12 27 1 12ZM5 12Q12 3 19 12 12 21 5 12ZM12 7a5 5 0 1 0 .01 0M12 9l-1.5 3L12 15l1.5-3z",
  choose: "M2 5l5-2v15l-2 1zM9 3h12v18H9zm6 3-4 6 4 6 4-6z",
  attack: "M2 2l6 1 9 11 3-3 1 3-3 3 4 3-2 2-3-4-3 3-3-1 3-3L3 8zm3 3 10 11 1-1z",
  challenge: "M2 2l5 1 10 12 3-3 1 2-3 3 4 3-2 2-3-4-3 3-2-1 3-3L3 7zM22 2l-1 5-6 5-3-3 5-6zM9 12l3 3-3 2 3 3-2 1-3-3-3 4-2-2 4-3-3-3 1-2 3 3z",
  block: "M12 1Q16 4 22 4 22 17 12 23 2 17 2 4 8 4 12 1ZM12 4l-7 2q1 9 7 13z",
  steal: "M15 1a6 6 0 1 0 .01 0M15 4l-2 3 2 3 2-3zM1 16l6-4 6 2q2 2-1 3l-4-1 5 3 9-6v3l-9 7-8-4-4 1z",
  claim: "M1 5l8 3 3 3 3-3 8-3-2 10-6 3-3-3-3 3-6-3zm3 5 2 3 4 1-2-3zm16 0-4 1-2 3 4-1z",
  proof: "M12 1l4 3 5 1v5l2 4-4 3-2 5-5-2-5 2-2-5-4-3 2-4V5l5-1zm-7 11 6 5 8-10-9 6-3-3z",
  quiet: "M3 5l10 7-10 7 4-7zm10 0 9 7-9 7 4-7z",
  info: "M12 1l10 11-10 11L2 12zm0 4-2 3 2 2 2-2zm-2 7 2 7 2-7z",
};

export function ChronicleBadge({ kind, line }: { kind: string; line: string }) {
  const id = useId();
  if (kind === "coin") return <span className="chronicle-badge" aria-hidden="true"><SunCoin /></span>;
  let emblem = emblems[kind] ?? emblems.info;
  if (/must choose an influence/i.test(line)) emblem = emblems.choose;
  else if (/proves the /i.test(line)) emblem = emblems.proof;

  return (
    <span className="chronicle-badge" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24">
        <defs>
          <linearGradient id={id} x2="35%" y2="100%">
            <stop stopColor="#fff5d6" />
            <stop offset=".42" stopColor="currentColor" />
            <stop offset=".55" stopColor="var(--log-color)" />
            <stop offset=".85" stopColor="currentColor" />
            <stop offset="1" stopColor="var(--log-color)" />
          </linearGradient>
        </defs>
        <path d={emblem} fillRule="evenodd" fill={`url(#${id})`} />
      </svg>
    </span>
  );
}
