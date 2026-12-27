import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./router.jsx";
import { apiClient } from "../api/client.js";
import { watchServer } from "../api/serverStatus.js";
import ServerStatusBanner from "../components/ServerStatusBanner.jsx";
import AuthProvider from "../features/auth/AuthProvider.jsx";
import I18nProvider from "../i18n/I18nProvider.jsx";
import ThemeProvider from "../theme/ThemeProvider.jsx";

/* The root component. Routing (which screen shows for which URL) lives in router.jsx. */
export default function App() {
  // Wake the backend early: it may be asleep (see src/api/serverStatus.js).
  useEffect(() => {
    watchServer(apiClient);
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <I18nProvider>
          <ServerStatusBanner />
          <RouterProvider router={router} />
        </I18nProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
