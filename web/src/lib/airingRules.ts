import type { Airing, Pass, PlannedAiring } from "../types";

type Slot = Pick<Airing, "channelId" | "start" | "title">;

// A series rule can omit repeats or be limited to certain times. Only the
// scheduler can tell us whether it actually picked this particular airing.
export function airingRules(a: Slot, passes: Pass[], planned: PlannedAiring[]) {
  const title = a.title.trim().toLowerCase();
  const start = Date.parse(a.start);
  const series = passes.find((p) =>
    (!p.kind || p.kind === "series") && (!p.channelId || p.channelId === a.channelId) &&
    !["category", "contains", "team"].includes(p.matchKind?.trim().toLowerCase() ?? "") &&
    p.title.trim().toLowerCase() === title,
  );
  const once = passes.find((p) =>
    p.kind === "once" && p.channelId === a.channelId && p.airingStart && Date.parse(p.airingStart) === start,
  );
  const slot = planned.find((p) => p.airing.channelId === a.channelId && Date.parse(p.airing.start) === start);
  const scheduled = !!slot && !slot.skipped && !slot.conflict && !slot.waiting;
  return { series, once, scheduled, slot, conflict: !!slot?.conflict, waiting: !!slot?.waiting };
}
