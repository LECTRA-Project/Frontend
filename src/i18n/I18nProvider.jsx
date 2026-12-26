import { useCallback, useEffect, useMemo, useState } from "react";

import { useAuth } from "../features/auth/authContext.js";
import { I18nContext, isLanguage, setCurrentLanguage, translate } from "./i18n.js";

/*
  Provides the interface language. It is a per-user preference kept in this browser
  (like the notebook: localStorage keyed by the user's id), restored on the next visit.
  The last language chosen in this browser (by anyone, signed in or not) is also kept
  apart: the signed-out pages use it, and so does a user who hasn't chosen one yet. A
  user's own saved language always wins. Without either it is English.
*/
const KEY_PREFIX = "lectra:language:v1:";
const LAST_KEY = `${KEY_PREFIX}last`;

function storageKey(userKey) {
  return `${KEY_PREFIX}${userKey}`;
}

function readStored(key) {
  try {
    const saved = localStorage.getItem(key);
    return isLanguage(saved) ? saved : null;
  } catch {
    return null; // storage blocked (e.g. private mode)
  }
}

function readLanguage(userKey) {
  return (userKey && readStored(storageKey(userKey))) || readStored(LAST_KEY) || "en";
}

function writeLanguage(userKey, language) {
  try {
    if (userKey) localStorage.setItem(storageKey(userKey), language);
    localStorage.setItem(LAST_KEY, language);
  } catch {
    // Storage blocked or full: the choice still applies until the page is reloaded.
  }
}

export default function I18nProvider({ children }) {
  const { user } = useAuth();
  const userKey = user?.id ?? null;
  const [choice, setChoice] = useState(() => ({ userKey, language: readLanguage(userKey) }));

  // Another user signed in (or out): use their saved language.
  let language = choice.language;
  if (choice.userKey !== userKey) {
    language = readLanguage(userKey);
    setChoice({ userKey, language });
  }
  // Plain modules translate with this, so it is set before the children render.
  setCurrentLanguage(language);

  const setLanguage = useCallback(
    (code) => {
      if (!isLanguage(code)) return;
      writeLanguage(userKey, code);
      setChoice({ userKey, language: code });
    },
    [userKey]
  );

  // Changed in another tab: follow it (signed out: the last chosen language).
  useEffect(() => {
    const key = userKey ? storageKey(userKey) : LAST_KEY;
    const onStorage = (event) => {
      if (event.key === key) setChoice({ userKey, language: readLanguage(userKey) });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userKey]);

  const value = useMemo(
    () => ({ language, setLanguage, t: (text, vars) => translate(text, vars, language) }),
    [language, setLanguage]
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
