import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useI18n } from "../../i18n/i18n.js";
import { isTeacher, useAuth } from "./authContext.js";
import "./auth.css";

/*
  Route guards, used as layout routes in router.jsx.

  RequireAuth  pages for signed-in users only; guests go to sign-in, which sends them
               back to the page they asked for afterwards (or after their session
               expired). After a deliberate sign-out (signing out, changing the password)
               that page is not remembered, so signing in again opens a new chat.
  RequireTeacher  pages for teachers only, inside RequireAuth; a student goes to the workspace.
  GuestOnly    start page / sign-in / create-account; signed-in users go on to a new chat in the
               workspace (or the page they were sent away from).
*/
export function RequireAuth() {
  const { status, signOutReason } = useAuth();
  const location = useLocation();

  if (status === "loading") return <SessionLoading />;
  if (status !== "authenticated") {
    const remember = !signOutReason || signOutReason === "expired";
    return <Navigate to="/login" replace state={remember ? { from: location } : null} />;
  }
  return <Outlet />;
}

export function RequireTeacher() {
  const { user } = useAuth();
  if (!isTeacher(user)) return <Navigate to="/workspace" replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <SessionLoading />;
  if (status === "authenticated") {
    const from = location.state?.from;
    const target = from ? `${from.pathname}${from.search ?? ""}${from.hash ?? ""}` : "/workspace";
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}

function SessionLoading() {
  const { t } = useI18n();
  return (
    <main className="auth-page" aria-busy="true">
      <p className="auth-loading" role="status">
        {t("Loading your workspace…")}
      </p>
    </main>
  );
}
