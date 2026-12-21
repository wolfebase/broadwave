/** What the player says while a channel starts, by how long it has run (ms). */
const tuneSteps = [
  { at: 0, id: "player.tuneAntenna" },
  { at: 3000, id: "player.tunePicture" },
  { at: 7000, id: "player.tuneAlmost" },
  { at: 18000, id: "player.tuneWeak" },
] as const;

/** Alignment is a measured player state. Elapsed time alone says nothing about it. */
export function tuneStepId(elapsed: number) {
  return ([...tuneSteps].reverse().find((s) => elapsed >= s.at) ?? tuneSteps[0]).id;
}
