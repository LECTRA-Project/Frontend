import { useCallback, useEffect, useRef, useState } from "react";

import { t } from "../../i18n/i18n.js";

/*
  Speech to text for the chat input (#62), with the browser's speech recognition
  (Web Speech API: SpeechRecognition, webkitSpeechRecognition in Chrome, Edge and Safari).
  No backend: the browser does the recognition (Chrome sends the audio to Google for it).

  useSpeechInput({ language, onText }) → { supported, listening, error, start, stop, clearError }
    language  "en" | "de": recognition in English (en-US) or German (de-DE)
    onText    called with the recognised words so far while the student speaks
              (interim results), and with the final words at the end
    start()   starts listening; it stops by itself after a pause, or with stop()
    error     a message for the student (permission denied, no microphone, nothing heard),
              or "" — cleared on the next start() or with clearError()

  Nothing is ever sent: the words only go into the input, and the student presses Send.
*/
export function speechRecognitionClass() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

function errorMessage(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return t("Microphone access is blocked. Allow it for this site in your browser's settings.");
    case "audio-capture":
      return t("No microphone was found.");
    case "no-speech":
      return t("Nothing was heard. Please try again.");
    case "network":
      return t("Speech recognition needs an internet connection.");
    case "aborted":
      return "";
    default:
      return t("Speech recognition stopped. Please try again.");
  }
}

export function useSpeechInput({ language = "en", onText }) {
  const Recognition = speechRecognitionClass();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef(null);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  // Leaving the chat stops the microphone.
  useEffect(() => () => recognitionRef.current?.abort(), []);

  const start = useCallback(() => {
    if (!Recognition || recognitionRef.current) return;
    const recognition = new Recognition();
    recognition.lang = language === "de" ? "de-DE" : "en-US";
    recognition.interimResults = true;
    recognition.continuous = false; // stops after a pause
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let words = "";
      for (let index = 0; index < event.results.length; index += 1) words += event.results[index][0].transcript;
      onTextRef.current?.(words.trim());
    };
    recognition.onerror = (event) => setError(errorMessage(event.error));
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    try {
      recognition.start();
    } catch {
      // Already started elsewhere or blocked: treat it as stopped.
      recognitionRef.current = null;
      setListening(false);
      setError(errorMessage(""));
    }
  }, [Recognition, language]);

  const stop = useCallback(() => recognitionRef.current?.stop(), []);
  const clearError = useCallback(() => setError(""), []);

  return { supported: Boolean(Recognition), listening, error, start, stop, clearError };
}
