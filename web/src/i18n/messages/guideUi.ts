import type { Message } from "../runtime.ts";

export const guideUiMessages = {
  "guideUi.atTime": "Guide time",
  "guideUi.today": "Today",
  "guideUi.tomorrow": "Tomorrow",
  "guideUi.guide": "Guide",
  "guideUi.skipToGrid": "Skip to the guide",
  "guideUi.tvGuide": "TV guide",
  "guideUi.reorderHint": "Drag to reorder. Right-click to hide.",
  "guideUi.new": "New",
  "guideUi.libraryChannels": "Library channels",
  "guideUi.now": "Now",
  "guideUi.tonight": "Tonight",
  "guideUi.filter": "Filter",
  "guideUi.all": "All",
  "guideUi.favorites": "Favorites",
  "guideUi.recording": "Recording",
  "guideUi.searchPlaceholder": "Search the guide",
  "guideUi.searchLabel": "Search the guide",
} as const satisfies Record<string, Message>;
