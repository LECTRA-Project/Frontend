/* German interface texts: English text → German. See src/i18n/i18n.js. */
export default {
  // Shared components
  Cancel: "Abbrechen",
  Confirm: "Bestätigen",
  Close: "Schließen",
  "Back to workspace": "Zurück zum Arbeitsbereich",
  "Hide password": "Passwort verbergen",
  "Show password": "Passwort anzeigen",
  "Password requirements": "Passwortanforderungen",
  "{requirement}: met": "{requirement}: erfüllt",
  "{requirement}: not met": "{requirement}: nicht erfüllt",
  "Drag to resize · double-click to reset": "Ziehen zum Ändern der Größe · Doppelklick zum Zurücksetzen",

  // Header and profile menu
  "Close menu": "Menü schließen",
  "Open menu": "Menü öffnen",
  "LECTRA — go to home": "LECTRA – zur Startseite",
  Exam: "Prüfung",
  "Open profile menu": "Profilmenü öffnen",
  "Profile menu": "Profilmenü",
  "My profile": "Mein Profil",
  "Account settings": "Kontoeinstellungen",
  "Sign out": "Abmelden",
  // Sign out (src/features/auth/SignOutDialog.jsx)
  "Sign out?": "Abmelden?",
  "Your notebook, unfinished exams and other study data stay in this browser, so they are here next time. On a shared computer, remove them.":
    "Dein Notebook, nicht abgeschlossene Prüfungen und andere Lerndaten bleiben in diesem Browser, damit sie beim nächsten Mal da sind. Entferne sie an einem gemeinsam genutzten Computer.",
  "Remove my data and sign out": "Meine Daten entfernen und abmelden",
  // No internet connection (src/components/ServerStatusBanner.jsx)
  "You’re offline. Check your internet connection.": "Du bist offline. Prüfe deine Internetverbindung.",

  // Signed-out pages (sign in, create account, forgot and reset password)
  Language: "Sprache",
  "Sign in": "Anmelden",
  "Continue to your study workspace.": "Weiter zu deinem Lernbereich.",
  "Your password has been reset. Please sign in with your new password.":
    "Dein Passwort wurde zurückgesetzt. Bitte melde dich mit deinem neuen Passwort an.",
  "Account created, please sign in.": "Konto erstellt, bitte melde dich an.",
  "Your password has been changed. Please sign in again.": "Dein Passwort wurde geändert. Bitte melde dich erneut an.",
  "Enter your password": "Gib dein Passwort ein",
  "Forgot password?": "Passwort vergessen?",
  "Signing in…": "Anmeldung läuft …",
  "New to LECTRA?": "Neu bei LECTRA?",
  "Create an account": "Konto erstellen",
  "Create account": "Konto erstellen",
  "Set up your LECTRA study workspace.": "Richte deinen LECTRA-Lernbereich ein.",
  "Your full name": "Dein vollständiger Name",
  "Create a password": "Passwort festlegen",
  "Confirm password": "Passwort bestätigen",
  "Repeat your password": "Passwort wiederholen",
  "Creating account…": "Konto wird erstellt …",
  "Already have an account?": "Du hast schon ein Konto?",
  "Forgot password": "Passwort vergessen",
  "Forgot your password?": "Passwort vergessen?",
  "Enter your email and we’ll send you a password reset link.":
    "Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link zum Zurücksetzen deines Passworts.",
  "Check your inbox and open the link in the email to choose a new password.":
    "Sieh in deinem Posteingang nach und öffne den Link in der E-Mail, um ein neues Passwort zu wählen.",
  "Send reset link": "Link zum Zurücksetzen senden",
  "Use another email": "Andere E-Mail-Adresse verwenden",
  "Remember your password?": "Du kennst dein Passwort noch?",
  "Reset password": "Passwort zurücksetzen",
  "Reset your password": "Setze dein Passwort zurück",
  "Choose a new password for your LECTRA account.": "Wähle ein neues Passwort für dein LECTRA-Konto.",
  "This link is missing its reset token.": "Diesem Link fehlt der Code zum Zurücksetzen.",
  "Request a new link": "Neuen Link anfordern",
  "This password reset link is invalid or missing its token. Request a new link to continue.":
    "Dieser Link zum Zurücksetzen ist ungültig oder ihm fehlt der Code. Fordere einen neuen Link an, um fortzufahren.",
  "Resetting password…": "Passwort wird zurückgesetzt …",

  // API fallback messages
  "The request timed out.": "Die Anfrage hat zu lange gedauert.",
  "Can't reach the server. Check your connection.": "Der Server ist nicht erreichbar. Prüfe deine Verbindung.",
  "Something went wrong.": "Etwas ist schiefgelaufen.",
  "Your session has expired. Please sign in again.": "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.",
  "Unable to load your lectures.": "Deine Vorlesungen konnten nicht geladen werden.",
  "Unable to upload the lecture.": "Die Vorlesung konnte nicht hochgeladen werden.",
  "Unable to rename the lecture.": "Die Vorlesung konnte nicht umbenannt werden.",
  "Unable to delete the lecture.": "Die Vorlesung konnte nicht gelöscht werden.",
  "Unable to retry processing.": "Die Verarbeitung konnte nicht erneut gestartet werden.",
  "Unable to load the lecture content.": "Der Inhalt der Vorlesung konnte nicht geladen werden.",
  "Unable to start the exam.": "Die Prüfung konnte nicht gestartet werden.",
  "Unable to load the exam.": "Die Prüfung konnte nicht geladen werden.",
  "Unable to load your exams.": "Deine Prüfungen konnten nicht geladen werden.",
  "Unable to discard the exam.": "Die Prüfung konnte nicht verworfen werden.",
  "Unable to submit the exam.": "Die Prüfung konnte nicht abgegeben werden.",
  "Unable to grade the exam again.": "Die Prüfung konnte nicht erneut bewertet werden.",
  "Multiple choice": "Multiple Choice",
  "Short answer": "Kurzantwort",
  "Unable to load your profile.": "Dein Profil konnte nicht geladen werden.",
  "Unable to update your profile.": "Dein Profil konnte nicht aktualisiert werden.",
  "Unable to change your password.": "Dein Passwort konnte nicht geändert werden.",
  "Unable to send the password reset email.": "Die E-Mail zum Zurücksetzen des Passworts konnte nicht gesendet werden.",
  "Unable to reset the password.": "Das Passwort konnte nicht zurückgesetzt werden.",

  // Server status banner (src/components/ServerStatusBanner.jsx)
  "Starting the server, this can take up to a minute…": "Der Server startet, das kann bis zu einer Minute dauern …",
  "The server can't be reached right now.": "Der Server ist gerade nicht erreichbar.",
  Retry: "Erneut versuchen",
  "Waiting for the server…": "Warte auf den Server …",

  // Field problems the server reports (src/api/client.js, fieldErrorText)
  "Please check the marked fields.": "Bitte prüfe die markierten Felder.",
  "Use at most {count} characters.": "Höchstens {count} Zeichen.",
  "Use at least {count} characters.": "Mindestens {count} Zeichen.",
  "This field can’t be empty.": "Dieses Feld darf nicht leer sein.",
  "This field is required.": "Dieses Feld ist erforderlich.",
  "The password doesn’t meet the password rules.": "Das Passwort erfüllt die Passwortregeln nicht.",
  "This value isn’t accepted.": "Dieser Wert wird nicht akzeptiert.",

  // Start page (src/features/home/HomePage.jsx) and the session loading screen (RouteGuards.jsx)
  Welcome: "Willkommen",
  "Study with your own lecture materials": "Lerne mit deinen eigenen Vorlesungsunterlagen",
  "LECTRA is a university course project that helps students study from the lecture files they upload.":
    "LECTRA ist ein Universitätsprojekt, das Studierenden hilft, mit den hochgeladenen Vorlesungsdateien zu lernen.",
  "Ask questions and get answers that cite the page or slide they came from.":
    "Stelle Fragen und erhalte Antworten, die die Seite oder Folie nennen, aus der sie stammen.",
  "Practise with exams generated from your materials.": "Übe mit Prüfungen, die aus deinen Unterlagen erstellt werden.",
  "Run Python notebooks beside your lectures.": "Führe Python-Notebooks neben deinen Vorlesungen aus.",
  "LECTRA uses its own accounts. Please don’t use your university password here.":
    "LECTRA nutzt eigene Konten. Bitte verwende hier nicht dein Uni-Passwort.",
  "Built by the LECTRA student team": "Entwickelt vom LECTRA-Studierendenteam",
  "Project on GitHub": "Projekt auf GitHub",
  "Loading your workspace…": "Dein Arbeitsbereich wird geladen …",
};
