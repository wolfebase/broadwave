import assert from "node:assert/strict";
import { test } from "node:test";
import { tuneStepId } from "./src/features/player/tuneSteps.ts";

test("a slow start alone never claims the room is syncing", () => {
  assert.equal(tuneStepId(0), "player.tuneAntenna");
  assert.equal(tuneStepId(3500), "player.tunePicture");
  assert.equal(tuneStepId(8000), "player.tuneAlmost");
  assert.equal(tuneStepId(20000), "player.tuneWeak");
});
