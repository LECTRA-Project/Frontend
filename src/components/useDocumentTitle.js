import { useEffect } from "react";

import { useI18n } from "../i18n/i18n.js";

/* The tab title without a page title: the one in index.html. */
export const APP_TITLE = "LECTRA — Study Workspace";

/*
  Sets the browser tab title to "<pageTitle> · LECTRA" (or APP_TITLE without a page title)
  while the page is shown, and puts the previous title back when it goes. Pass the title
  already translated (t("Statistics")); it is set again when it or the language changes.
*/
export default function useDocumentTitle(pageTitle) {
  const { language } = useI18n();
  useEffect(() => {
    const previous = document.title;
    document.title = pageTitle ? `${pageTitle} · LECTRA` : APP_TITLE;
    return () => {
      document.title = previous;
    };
  }, [pageTitle, language]);
}
