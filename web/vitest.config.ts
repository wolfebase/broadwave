import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: [
      "hook.test.tsx",
      "prime.test.ts",
      "dialogHook.test.tsx",
      "framesHook.test.tsx",
      "layoutHook.test.tsx",
      "screensApi.test.ts",
      "captionsCue.test.ts",
      "captionsFollow.test.ts",
      "startLine.test.ts",
      "glass.test.ts",
      "passLabel.test.ts",
      "scoreLine.test.ts",
      "livePill.test.ts",
      "tvRemote.test.ts",
      "diagnosticsHook.test.tsx",
      "playerShell.test.tsx",
      "screenName.test.ts",
      "snapshotStore.test.ts",
      "liveLoader.test.ts",
      "scoreFetch.test.ts",
      "screenMoves.test.tsx",
      "movePanel.test.tsx",
      "moveFile.test.tsx",
      "stage.test.tsx",
      "playerChrome.test.ts",
      "cloudflareCard.test.tsx",
      "remotePairing.test.tsx",
      "pageBoundary.test.tsx",
    ],
  },
});
