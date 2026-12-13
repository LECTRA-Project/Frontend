import { createContext, useContext } from "react";

/*
  Auth state shared by the whole app (provided by AuthProvider.jsx).

  status          "loading" (checking a saved token) | "authenticated" | "guest"
  user            { id, email, full_name, role, … } from GET /api/users/me, or null
                  (role: "student" or "teacher")
  signOutReason   why the session ended: "expired" (the token ran out), "password-changed",
                  "signed-out" (the Sign out button), else null
  login, register, logout, updateUser
*/
export const AuthContext = createContext(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth() must be used inside <AuthProvider>.");
  return auth;
}

/* Whether the account has the teacher role (the server gives it; every new account is a student). */
export function isTeacher(user) {
  return user?.role === "teacher";
}

/* "Ada Lovelace" → "AL", "ada" → "AD". Falls back to the email when there's no name. */
export function getInitials(user) {
  const source = (user?.full_name || user?.email || "").trim();
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}
