import { useEffect, useId, useRef, useState } from "react";

import Icon from "../../components/ui/Icon.jsx";
import IconButton from "../../components/ui/IconButton.jsx";
import FeedbackDialog from "./FeedbackDialog.jsx";
import { loadPromptState, markAsked, markDone, recordActiveDay, shouldAsk } from "./feedbackPrompt.js";
import { useI18n } from "../../i18n/i18n.js";
import "./feedback.css";

/*
  The feedback card (#112): from a student's 3rd active day, a small card in the
  bottom-right corner asks "How is Lectra working for you?" (the rules are in
  feedbackPrompt.js).

  - It shows SHOW_AFTER_MS after the page opened, and only at a calm moment: not while
    `busy` (an exam, an upload, an answer still coming in) and not while a dialog is open.
    Until then it checks again every CHECK_EVERY_MS.
  - It doesn't take the focus or block the page; Esc or × closes it ("Not now").
  - A star opens the "Send feedback" dialog with the type Feedback and that rating chosen.
    Sending it there counts as answered; cancelling it counts as "Not now".
  - "Don't ask again": the card never comes back. The profile menu's "Send feedback" stays.

  Props:
    userId   the signed-in student (nothing happens without one)
    busy     true while the card must wait
*/
export const SHOW_AFTER_MS = 30_000;
export const CHECK_EVERY_MS = 2_000;
const RATINGS = [1, 2, 3, 4, 5];

export default function FeedbackPrompt({ userId, busy = false }) {
  const { t } = useI18n();
  const [phase, setPhase] = useState("waiting"); // waiting | card | dialog | closed
  const [rating, setRating] = useState(null);
  const [hovered, setHovered] = useState(null);
  const titleId = useId();
  const busyRef = useRef(busy);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    if (!userId) return undefined;
    if (!recordActiveDay(userId) || !shouldAsk(loadPromptState(userId))) return undefined;
    let interval = null;
    function tryShow() {
      if (busyRef.current || document.querySelector('[aria-modal="true"]')) return;
      clearInterval(interval);
      // Asked meanwhile (e.g. in another tab): not again.
      if (!shouldAsk(loadPromptState(userId)) || !markAsked(userId)) return;
      setPhase("card");
    }
    const timer = setTimeout(() => {
      interval = setInterval(tryShow, CHECK_EVERY_MS);
      tryShow();
    }, SHOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [userId]);

  function rate(value) {
    setRating(value);
    setPhase("dialog");
  }

  function never() {
    markDone(userId, "never");
    setPhase("closed");
  }

  if (phase === "dialog") {
    return <FeedbackDialog initialTag="feedback" initialRating={rating} onSent={() => markDone(userId, "sent")} onClose={() => setPhase("closed")} />;
  }

  const lit = hovered ?? 0;
  return (
    // Present from the start, so screen readers announce the card when it appears.
    <div className="feedback-prompt__live" aria-live="polite">
      {phase === "card" && (
        <aside
          className="feedback-prompt"
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key === "Escape") setPhase("closed");
          }}
        >
          <div className="feedback-prompt__head">
            <p className="feedback-prompt__title" id={titleId}>
              {t("How is Lectra working for you?")}
            </p>
            <IconButton icon="close" label={t("Close")} className="feedback-prompt__close" onClick={() => setPhase("closed")} />
          </div>
          <div className="feedback-prompt__stars" role="group" aria-label={t("Rate Lectra")} onMouseLeave={() => setHovered(null)}>
            {RATINGS.map((value) => (
              <button
                key={value}
                type="button"
                className={`feedback-prompt__star ${value <= lit ? "feedback-prompt__star--on" : ""}`}
                aria-label={value === 1 ? t("1 star") : t("{count} stars", { count: value })}
                onMouseEnter={() => setHovered(value)}
                onFocus={() => setHovered(value)}
                onBlur={() => setHovered(null)}
                onClick={() => rate(value)}
              >
                <Icon name="star" size={24} />
              </button>
            ))}
          </div>
          <div className="feedback-prompt__actions">
            <button type="button" className="feedback-prompt__link" onClick={() => setPhase("closed")}>
              {t("Not now")}
            </button>
            <button type="button" className="feedback-prompt__link" onClick={never}>
              {t("Don’t ask again")}
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
