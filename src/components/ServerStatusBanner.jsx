import { retryServer, useServerStatus } from "../api/serverStatus.js";
import { useI18n } from "../i18n/i18n.js";
import "./server-status.css";

/*
  A small banner at the top of every page while the backend is asleep or unreachable
  (see src/api/serverStatus.js). Nothing shows while the server answers normally.
*/
export default function ServerStatusBanner() {
  const status = useServerStatus();
  const { t } = useI18n();

  if (status === "waking") {
    return (
      <div className="server-status" role="status">
        <span className="server-status__spinner" aria-hidden="true" />
        <span>{t("Starting the server, this can take up to a minute…")}</span>
      </div>
    );
  }

  // No internet connection: not the server starting (FE-29).
  if (status === "offline") {
    return (
      <div className="server-status server-status--down" role="status">
        <span>{t("You’re offline. Check your internet connection.")}</span>
      </div>
    );
  }

  if (status === "down") {
    return (
      <div className="server-status server-status--down" role="alert">
        <span>{t("The server can't be reached right now.")}</span>
        <button type="button" className="server-status__retry" onClick={retryServer}>
          {t("Retry")}
        </button>
      </div>
    );
  }

  return null;
}
