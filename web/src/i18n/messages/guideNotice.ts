import type { Message } from "../runtime.ts";

export const guideNoticeMessages = {
  "guideUi.nothingMatches": "Nothing matches",
  "guideUi.nothingHint": "Try another filter or search.",
  "guideUi.noListingsTitle": "No listings yet.",
  "guideUi.noListingsHint": "Channels still play. For the guide, add Schedules Direct or an XMLTV link in Settings › Guide.",
  "guideUi.noListingsAntenna": "Channels still play. Listings from the broadcast arrive within a few minutes, or add Schedules Direct or an XMLTV link in Settings › Guide.",
  "guideUi.guideSettings": "Guide settings",
  "guideUi.noMatchQuery": "Nothing on the guide matches “{query}”",
  "guideUi.queryHint": "The guide searches channel names and the shows on in the next two weeks.",
  "guideUi.noFavorites": "No favorite channels yet. Star one from a show's details.",
  "guideUi.noRecording": "Nothing is recording or set to record.",
  "guideUi.noCategory": "Nothing in {category} for the next 4 hours.",
  "guideUi.clear": "Clear",
  "guideUi.searchEverything": "Search everything",
} as const satisfies Record<string, Message>;
