import type { Message } from "../runtime";

export const mvMessages = {
  "mv.edit": "Edit lineup",
  "mv.closeEditor": "Close lineup",
  "mv.build": "Choose two to four channels. Use the arrows to arrange them and the speaker to pick the sound.",
  "mv.playSound": "Sound from {label}",
  "mv.earlier": "Move {label} up",
  "mv.later": "Move {label} down",
  "mv.drop": "Remove {label}",
  "mv.start": "Watch multiview",
  "mv.search": "Find a channel or show",
  "mv.full": "Remove a channel to add another.",
  "mv.changed": "A game left the lineup. Check your picks before watching.",
  "mv.notFound": "No other channels match.",
  "mv.picked": "{count} of 4",
  "mv.side": "Side by side",
  "mv.oneTwo": "One big and two",
  "mv.oneThree": "One big and three",
  "mv.quad": "Quad",
  "mv.pip": "Small over big",
} as const satisfies Record<string, Message>;
