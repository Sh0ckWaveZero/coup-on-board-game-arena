import { m } from "../../../paraglide/messages";
import { FastForward } from "lucide-react";
import { ChoicePill } from "../../components/ChoicePill";
import { useAppView } from "../../app/appView";

export function SoloModeFields() {
  const { setupTab } = useAppView();
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "solo"} inert={setupTab !== "solo"}>
      <SoloPlayerSettings />
      <SoloExpansionSettings />
      <SoloBotSettings />
    </div>
  );
}

function SoloPlayerSettings() {
  const { playerCount, setPlayerCount, firstSeat, setFirstSeat, name, t } = useAppView();
  return (
    <div className="solo-pickers">
      <div className="field-group">
        <span id="solo-players-label" className="field-label">{t("players")}</span>
        <div className="choice-pills" role="group" aria-labelledby="solo-players-label">
          {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
            <ChoicePill
              key={n}
              selected={playerCount === n}
              onClick={() => { setPlayerCount(n); setFirstSeat((s) => (s < 0 ? -1 : Math.min(s, n - 1))); }}
            >
              {n}
            </ChoicePill>
          ))}
        </div>
      </div>
      <div className="field-group">
        <span id="solo-first-turn-label" className="field-label">{t("firstTurn")}</span>
        <div className="choice-pills" role="group" aria-labelledby="solo-first-turn-label">
          <ChoicePill selected={firstSeat === -1} onClick={() => { setFirstSeat(-1); }}>
            {m["app.random"]()}
          </ChoicePill>
          {Array.from({ length: playerCount }, (_, idx) => (
            <ChoicePill key={idx} selected={firstSeat === idx} onClick={() => { setFirstSeat(idx); }}>
              {idx === 0 ? (name || m["app.seat_you"]()) : m["app.seat_bot"]({ index: idx })}
            </ChoicePill>
          ))}
        </div>
      </div>
    </div>
  );
}

function SoloExpansionSettings() {
  const { playerCount, soloReformation, setSoloReformation } = useAppView();
  return (
    <div className="field-group expansion-picker">
      <span className="field-label">{m["app.expansion_mode"]()}</span>
      <div className="choice-pills" role="group" aria-label={m["app.choose_game_mode"]()}>
        {[false, true].map((enabled) => (
          <ChoicePill
            key={String(enabled)}
            selected={soloReformation === enabled}
            onClick={() => setSoloReformation(enabled)}
          >
            {enabled ? "Reformation" : "Classic"}
          </ChoicePill>
        ))}
      </div>
      {playerCount > 6 && (
        <p className="field-hint">
          {playerCount <= 8
            ? m["app.deck_size_8_hint"]()
            : m["app.deck_size_10_hint"]()}
        </p>
      )}
      <p className="field-hint">
        {soloReformation
          ? m["app.reformation_mode_hint"]()
          : m["app.classic_mode_hint"]()}
      </p>
    </div>
  );
}

function SoloBotSettings() {
  const { soloBotDifficulty, setSoloBotDifficulty, soloFastBots, setSoloFastBots } = useAppView();
  return (
    <div className="form-row solo-ai-row">
      <div className="field-group">
        <span id="solo-bot-ai-label" className="field-label">{m["app.bot_ai"]()}</span>
        <div className="choice-pills" role="group" aria-labelledby="solo-bot-ai-label">
          <ChoicePill selected={soloBotDifficulty === "normal"} onClick={() => setSoloBotDifficulty("normal")}>
            {m["app.bot_standard"]()}
          </ChoicePill>
          <ChoicePill selected={soloBotDifficulty === "hard"} onClick={() => setSoloBotDifficulty("hard")}>
            {m["app.bot_hard_smart_ai"]()}
          </ChoicePill>
        </div>
      </div>
      <div className="field-group">
        <span id="solo-bot-speed-label" className="field-label">{m["app.bot_speed"]()}</span>
        <div className="choice-pills" role="group" aria-labelledby="solo-bot-speed-label">
          <ChoicePill selected={!soloFastBots} onClick={() => setSoloFastBots(false)}>
            {m["app.bot_speed_normal"]()}
          </ChoicePill>
          <ChoicePill selected={soloFastBots} onClick={() => setSoloFastBots(true)}>
            <FastForward size={13} /> {m["app.bot_speed_fast"]()}
          </ChoicePill>
        </div>
      </div>
    </div>
  );
}
