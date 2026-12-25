import { m } from "../../../paraglide/messages";
import { Eye, Globe, Lock } from "lucide-react";
import { ChoicePill } from "../../components/ChoicePill";
import { useAppView } from "../../app/appView";

export function CreateModeFields() {
  const { setupTab, createPublic, setCreatePublic, createBotDifficulty, setCreateBotDifficulty, t } = useAppView();
  return (
    <div className="mode-fields__set" aria-hidden={setupTab !== "create"} inert={setupTab !== "create"}>
      <div className="mode-fields__set--note" style={{ marginBottom: 12 }}>
        <p><Eye size={18} /><span>{t("hostNote")}</span></p>
      </div>
      <div className="form-row solo-ai-row">
        <div className="field-group">
          <span id="room-visibility-label" className="field-label">{m["app.room_visibility"]()}</span>
          <div className="choice-pills" role="group" aria-labelledby="room-visibility-label">
            <ChoicePill selected={!createPublic} onClick={() => setCreatePublic(false)}>
              <Lock size={13} /> {m["app.private"]()}
            </ChoicePill>
            <ChoicePill selected={createPublic} onClick={() => setCreatePublic(true)}>
              <Globe size={13} /> {m["app.public"]()}
            </ChoicePill>
          </div>
        </div>
        <div className="field-group">
          <span id="create-bot-ai-label" className="field-label">{m["app.bot_ai"]()}</span>
          <div className="choice-pills" role="group" aria-labelledby="create-bot-ai-label">
            <ChoicePill selected={createBotDifficulty === "normal"} onClick={() => setCreateBotDifficulty("normal")}>
              {m["app.bot_standard"]()}
            </ChoicePill>
            <ChoicePill selected={createBotDifficulty === "hard"} onClick={() => setCreateBotDifficulty("hard")}>
              {m["app.bot_hard_smart"]()}
            </ChoicePill>
          </div>
        </div>
      </div>
    </div>
  );
}
