import { playerUiMessages } from "../../i18n/messages/playerUi";
import { bind } from "../../i18n/runtime";
import type { SyncStatus } from "../../lib/sync";
import { SyncIcon } from "../../ui/icons";

const t = bind(playerUiMessages);

type Props = {
  adjustment: NonNullable<SyncStatus["adjustment"]>;
  members: number;
  inline?: boolean;
};

/** Stays on the picture when the transport fades. LivePlayer announces the
 * sync state separately, so a screen reader doesn't read every tick. */
export function SyncProgress({ adjustment, members, inline }: Props) {
  const label = members > 1 ? t("player.sync.syncingScreens", members) : t("player.tuneLive");
  const percent = adjustment.kind === "seek" ? undefined : Math.round(adjustment.fraction * 100);
  return (
    <div className={inline ? "sync-progress in-card" : "sync-progress"} data-correction={adjustment.kind}>
      <SyncIcon aria-hidden="true" />
      <span aria-hidden="true">{label}</span>
      <div className="sync-track" role="progressbar" aria-label={label} aria-valuenow={percent}>
        <span style={percent == null ? undefined : { transform: `scaleX(${percent / 100})` }} />
      </div>
    </div>
  );
}
