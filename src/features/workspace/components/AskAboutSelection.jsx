import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import Icon from "../../../components/ui/Icon.jsx";
import { cleanQuote, selectionText } from "../../../services/chat/quoteContext.js";
import { useI18n } from "../../../i18n/i18n.js";

/*
  "Ask about this" (#77): selecting text in an answer shows a small button just above the
  selection; it calls onAsk(quote) with the selected text (cleanQuote, selectionText).

  - Only for the assistant's answers: the text of `.chat-answer .chat-msg__md` inside
    `scrollRef`, not while it is still being typed. A selection that runs past the answer
    text (into its sources) counts up to the end of the text; one that spans two messages
    doesn't count.
  - It shows when the mouse button is released, or once a keyboard or touch (long-press)
    selection has settled; a click elsewhere (the selection goes) or Escape hides it.
  - The button lives in the answer's `.chat-answer__ask-slot`, right after its text, so it
    moves with the answer when the chat scrolls and Tab reaches it after the selected text.
    Pressing it keeps the selection until the click is done (normal copying is untouched).

  Props:
    scrollRef  the chat's scrolling element
    enabled    false: never shown (e.g. the chat assistant isn't available)
    onAsk      called with the cleaned quote
*/
const SETTLE_MS = 300;
const EDGE = 72; // the button's half width and a margin: kept inside the answer

function readSelection(scroll) {
  const selection = window.getSelection?.();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  const answer = element?.closest(".chat-answer");
  if (!answer || !scroll?.contains(answer)) return null;
  const body = answer.querySelector(".chat-msg__md");
  const slot = answer.querySelector(".chat-answer__ask-slot");
  if (!body || !slot || body.classList.contains("chat-msg__md--typing") || !range.intersectsNode(body)) return null;

  // Only the answer's text counts (not its sources or buttons below it).
  const part = range.cloneRange();
  if (!body.contains(part.startContainer) && body !== part.startContainer) part.setStart(body, 0);
  if (!body.contains(part.endContainer) && body !== part.endContainer) part.setEnd(body, body.childNodes.length);
  const quote = cleanQuote(selectionText(part));
  if (!quote) return null;

  // Above the selection, centred on it, within the answer (jsdom has no layout: 0, centre).
  const host = slot.closest(".chat-msg--assistant") ?? answer;
  const box = host.getBoundingClientRect();
  const rect = typeof part.getBoundingClientRect === "function" ? part.getBoundingClientRect() : null;
  const top = rect && rect.height ? rect.top - box.top : 0;
  const centre = rect && rect.width ? rect.left + rect.width / 2 - box.left : box.width / 2;
  const left = box.width > 2 * EDGE ? Math.min(Math.max(centre, EDGE), box.width - EDGE) : box.width / 2;
  return { slot, quote, top, left };
}

export default function AskAboutSelection({ scrollRef, enabled = true, onAsk }) {
  const { t } = useI18n();
  const [target, setTarget] = useState(null); // { slot, quote, top, left }
  const pressing = useRef(false);
  // Separate timers: a selection change right after the mouse is released must not cancel
  // the check that release started.
  const upTimer = useRef(null);
  const settleTimer = useRef(null);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!enabled || !scroll) {
      setTarget(null);
      return undefined;
    }
    const show = () => setTarget(readSelection(scrollRef.current));
    const onDown = (event) => {
      if (event.target.closest?.(".ask-selection")) return;
      pressing.current = true;
      setTarget(null);
    };
    const onUp = () => {
      if (!pressing.current) return;
      pressing.current = false;
      clearTimeout(upTimer.current);
      upTimer.current = setTimeout(show, 0); // once the selection is final
    };
    const onSelectionChange = () => {
      clearTimeout(settleTimer.current);
      const selection = window.getSelection?.();
      if (!selection || selection.isCollapsed) {
        clearTimeout(upTimer.current);
        setTarget(null);
        return;
      }
      // Keyboard (Shift + arrows) and touch selections: once they stop changing.
      if (!pressing.current) settleTimer.current = setTimeout(show, SETTLE_MS);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setTarget(null);
    };
    scroll.addEventListener("mousedown", onDown);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(upTimer.current);
      clearTimeout(settleTimer.current);
      scroll.removeEventListener("mousedown", onDown);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [enabled, scrollRef]);

  // The answer was replaced or left (another chat): nothing to point at.
  if (!target || !target.slot.isConnected) return null;

  function ask() {
    onAsk(target.quote);
    window.getSelection?.()?.removeAllRanges();
    setTarget(null);
  }

  return createPortal(
    <div className="ask-selection" style={{ top: `${target.top}px`, left: `${target.left}px` }}>
      <button
        type="button"
        className="ask-selection__button"
        // Keeps the selection while the button is pressed (it is read on click).
        onMouseDown={(event) => event.preventDefault()}
        onClick={ask}
      >
        <Icon name="quote" size={14} />
        {t("Ask about this")}
      </button>
    </div>,
    target.slot
  );
}
