/*
  Does a message only accept the previous answer's suggestion ("Yes, please", "ok go on",
  "ja bitte")? The same rule and words as the backend's next_steps.accepts
  (TaskGeneration: student_profile/chat/next_steps.py, ACCEPT_WORDS): keep the two in step.
  Used to mark a past suggestion as accepted in the chat.
*/
const ACCEPT_WORDS = new Set(
  `yes yeah yep yup sure ok okay alright please go on ahead continue next do it that one sounds
good great fine let lets us explain show tell me more and
ja jawohl gerne bitte weiter mach klar gut`.split(/\s+/),
);

const words = (text) => (text ?? "").toLocaleLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];

export function acceptsSuggestion(text) {
  const list = words(text);
  return list.length > 0 && list.every((word) => ACCEPT_WORDS.has(word));
}

/* The same words, ignoring case and punctuation: a reply that is one of the options. */
export function sameText(a, b) {
  return Boolean(a) && Boolean(b) && words(a).join(" ") === words(b).join(" ");
}
