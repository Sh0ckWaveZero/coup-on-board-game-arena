import { houseCrests } from "../cardArt";

import { Crown } from "lucide-react";
import { m } from "../../paraglide/messages";

// Two rows of five shields, ordered by seat color.
export function HouseCrest({ seat, damaged, winner }: { seat: number; damaged: boolean; winner: boolean }) {
  const column = seat % 5;
  const row = Math.floor(seat / 5);
  return (
    <>
      <svg className="house-crest" viewBox="0 0 40 44" aria-hidden="true" overflow="hidden">
        <image href={houseCrests} x={-2 - column * 44} y={-row * 44} width="220" height="88" />
        {damaged && <path d="M36 7 24 20 29 19 17 36 32 17 27 18Z" fill="#070607" stroke="#080708" strokeWidth="1" />}
      </svg>
      {winner && <Crown className="crest-crown" size={17} aria-hidden="true" />}
    </>
  );
}

const crestStories = [
  [m["crests.lion"], m["crests.lion_story"]],
  [m["crests.eagle"], m["crests.eagle_story"]],
  [m["crests.cobra"], m["crests.cobra_story"]],
  [m["crests.wolf"], m["crests.wolf_story"]],
  [m["crests.lily"], m["crests.lily_story"]],
  [m["crests.sun"], m["crests.sun_story"]],
  [m["crests.anchor"], m["crests.anchor_story"]],
  [m["crests.oak"], m["crests.oak_story"]],
  [m["crests.tower"], m["crests.tower_story"]],
  [m["crests.star"], m["crests.star_story"]],
] as const;

export function CrestStory({ seat }: { seat: number }) {
  const [name, story] = crestStories[seat];
  return (
    <div className="crest-story">
      <HouseCrest seat={seat} damaged={false} winner={false} />
      <div><strong>{name()}</strong><p>{story()}</p></div>
    </div>
  );
}

/** Every house crest with its story, for the main menu. */
export function CrestGallery() {
  return (
    <section className="crest-gallery" aria-labelledby="crest-gallery-title">
      <h2 id="crest-gallery-title">{m["crests.all"]()}</h2>
      <p>{m["crests.note"]()}</p>
      <div className="crest-gallery__grid">
        {crestStories.map((_, seat) => <CrestStory key={seat} seat={seat} />)}
      </div>
    </section>
  );
}
