import { useEffect, useLayoutEffect, useRef, useState } from "react";

import Icon from "../../../components/ui/Icon.jsx";
import IconButton from "../../../components/ui/IconButton.jsx";
import Menu from "../../../components/ui/Menu.jsx";
import { groupOf } from "../../../services/materials/materialTypes.js";
import ModelPicker from "./ModelPicker.jsx";
import { cellContextLabel, lineCount } from "../../../services/notebook/cellContext.js";
import { useI18n } from "../../../i18n/i18n.js";
import { useSpeechInput } from "../useSpeechInput.js";

const CELL_ICONS = { code: "code", markdown: "text", raw: "fileText" };

/*
  The message box under the chat, as wide as the conversation.
  The text area is on top; below it + uploads a material into this chat, the scope chip
  names the chat's materials (a click opens the material in the viewer; with several it lists
  them to choose from), and Send (or Enter) calls
  onSend(text). Shift+Enter adds a new line; the box grows with its text (up to a few lines).

  Notebook cells dropped on the chat (which handles the drop) are listed above the input
  as removable context. `cellDragActive` / `dropOver` highlight the composer as the drop
  target. Dropping a cell never runs it or sends anything; only Send does.
  `note` is shown above the input (e.g. why sending is blocked). onSend may return false
  to keep the typed text.

  `quote` is a part of an answer the student chose to ask about ("Ask about this", #77): it
  shows as a card above the input with × (onRemoveQuote), and the input gets the focus so
  the question can be typed. With a quote, Send works with an empty input too (the chat
  then asks a default question).

  The microphone button (#62, only in browsers with speech recognition) fills the input with
  what the student says, live while they speak, after any text already typed. It stops after a
  pause, on a second click or with Escape. Nothing is sent until the student presses Send.

  Props:
    scope   { label, materials, onOpen(material) } for the materials chip, or null
    model   what useChatModel() returns: the model button beside the chip (none: no button)
*/
export default function ChatComposer({
  cellContext = [],
  cellDragActive = false,
  onSend,
  onAttachClick,
  dropOver = false,
  onRemoveCell,
  quote = null,
  onRemoveQuote = () => {},
  disabled = false,
  attachDisabled = false,
  dropHint: dropHintProp,
  note = null,
  placeholder: placeholderProp,
  scope = null,
  model = null,
}) {
  const { t, language } = useI18n();
  const dropHint = dropHintProp ?? t("Drop to add this cell to your question");
  const placeholder = placeholderProp ?? t("Ask about this chat's materials…");
  const [text, setText] = useState("");
  const inputRef = useRef(null);
  // Voice input: the text typed before the microphone started, which the spoken words follow.
  const typedBefore = useRef("");
  const voice = useSpeechInput({
    language,
    onText: (words) => {
      const before = typedBefore.current;
      setText(before && words ? `${before}${/\s$/.test(before) ? "" : " "}${words}` : before || words);
    },
  });
  const wasListening = useRef(false);

  // When listening stops, the cursor goes to the input so the text can be checked and edited.
  useEffect(() => {
    if (wasListening.current && !voice.listening) {
      const input = inputRef.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    }
    wasListening.current = voice.listening;
  }, [voice.listening]);

  // Escape stops listening, wherever the focus is.
  useEffect(() => {
    if (!voice.listening) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") voice.stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voice]);

  function toggleVoice() {
    if (voice.listening) {
      voice.stop();
      return;
    }
    typedBefore.current = text;
    voice.start();
  }

  // Grow the box with its text (CSS max-height caps it, then it scrolls).
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [text]);
  const canSend = (text.trim().length > 0 || Boolean(quote)) && !disabled;

  // A new quote: the cursor goes to the input, ready for the question about it.
  useEffect(() => {
    if (quote) inputRef.current?.focus();
  }, [quote]);

  function submit() {
    if (!canSend) return;
    if (voice.listening) voice.stop();
    // onSend may return false to keep the text (e.g. the question is too long to send).
    if (onSend(text.trim()) !== false) setText("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    submit();
  }

  // Enter sends; Shift+Enter (or Enter while composing with an IME) adds a new line.
  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  const dropClass = dropOver ? "composer--drop-over" : cellDragActive ? "composer--drop-ready" : "";

  return (
    <form className={`composer ${dropClass}`} onSubmit={handleSubmit}>
      {(cellDragActive || dropOver) && (
        <p className="composer__drop-hint" aria-hidden="true">
          <Icon name="plus" size={14} />
          {dropHint}
        </p>
      )}

      {cellContext.length > 0 && (
        <div className="composer__section">
          <p className="composer__section-title" id="composer-cells-title">
            {t("Notebook cells")}
          </p>
          <ul className="composer__cells" aria-labelledby="composer-cells-title">
            {cellContext.map((item) => {
              const label = cellContextLabel(item);
              const lines = lineCount(item.source);
              return (
                <li key={item.id} className="composer__cell">
                  <div className="composer__cell-head">
                    <Icon name={CELL_ICONS[item.cellType]} size={14} />
                    <span className="composer__cell-label">{label}</span>
                    <span className="composer__cell-meta">{lines === 1 ? t("1 line") : t("{count} lines", { count: lines })}</span>
                    <button
                      type="button"
                      className="composer__remove"
                      aria-label={t("Remove {label} from your message", { label })}
                      onClick={() => onRemoveCell(item.id)}
                    >
                      ×
                    </button>
                  </div>
                  {/* The full source, scrollable — never cut off. */}
                  <pre className="composer__cell-source" tabIndex={0} aria-label={t("Source of {label}", { label })}>
                    {item.source || t("(empty cell)")}
                  </pre>
                  {item.result && (
                    <div className={`composer__cell-result composer__cell-result--${item.result.kind}`}>
                      <span className="composer__cell-result-label">
                        {item.result.kind === "error" ? t("Error when run") : t("Output when run")}
                      </span>
                      <pre>{item.result.text}</pre>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {quote && (
        <div className="composer__quote">
          <Icon name="quote" size={14} />
          <p className="composer__quote-text" title={quote}>
            <span className="visually-hidden">{t("Asking about:")} </span>
            {quote}
          </p>
          <button type="button" className="composer__remove" aria-label={t("Remove the quoted text")} onClick={onRemoveQuote}>
            ×
          </button>
        </div>
      )}

      {note && (
        <p className="composer__note" role="status">
          {note}
        </p>
      )}

      {voice.error && (
        <p className="composer__voice-error" role="alert">
          <Icon name="alert" size={14} />
          {voice.error}
        </p>
      )}

      <div className="composer__box">
        <label className="visually-hidden" htmlFor="composer-input">
          {t("Message to the study assistant")}
        </label>
        <textarea
          ref={inputRef}
          id="composer-input"
          className="composer__input"
          placeholder={quote ? t("Ask about the quoted part…") : placeholder}
          value={text}
          rows={2}
          onChange={(event) => {
            setText(event.target.value);
            if (voice.error) voice.clearError();
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          maxLength={2000}
        />
        <div className="composer__row">
          <IconButton
            icon="plus"
            label={t("Upload a material to this chat")}
            outlined
            className="composer__attach"
            onClick={onAttachClick}
            disabled={attachDisabled}
          />
          {scope && scope.materials.length === 1 && (
            <button
              type="button"
              className="composer__scope"
              onClick={() => scope.onOpen(scope.materials[0])}
              title={
                scope.materials[0].type === "notebook"
                  ? t("Open {name} in the notebook", { name: scope.materials[0].name })
                  : t("Open {name} beside the chat", { name: scope.materials[0].name })
              }
            >
              <Icon name="fileText" size={15} />
              <span>{scope.label}</span>
            </button>
          )}
          {scope && scope.materials.length > 1 && (
            <Menu
              label={t("Materials in this chat")}
              icon="fileText"
              text={scope.label}
              align="start"
              className="composer__scope-menu"
              items={scope.materials.map((material) => ({
                key: material.id,
                label: material.name,
                icon: material.type === "notebook" ? "code" : (groupOf(material.type)?.icon ?? "fileText"),
                onSelect: () => scope.onOpen(material),
              }))}
            />
          )}
          {model && <ModelPicker model={model} disabled={attachDisabled} />}
          <span className="composer__spacer" />
          {voice.listening && (
            <span className="composer__listening" role="status">
              {t("Listening…")}
            </span>
          )}
          {voice.supported && (
            <button
              type="button"
              className={`composer__mic ${voice.listening ? "composer__mic--listening" : ""}`}
              aria-label={voice.listening ? t("Stop listening") : t("Ask by voice")}
              title={voice.listening ? t("Stop listening") : t("Ask by voice")}
              aria-pressed={voice.listening}
              onClick={toggleVoice}
            >
              <Icon name="mic" />
            </button>
          )}
          <button type="submit" className="composer__send" aria-label={t("Send message")} disabled={!canSend}>
            <Icon name="arrowUp" />
          </button>
        </div>
      </div>
    </form>
  );
}
