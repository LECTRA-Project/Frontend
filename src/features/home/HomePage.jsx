import { Link } from "react-router-dom";

import Brand from "../../components/Brand.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import { useI18n } from "../../i18n/i18n.js";
import LanguageSwitch from "../auth/LanguageSwitch.jsx";
import "../auth/auth.css";
import "./home.css";

/*
  Public start page (/). Says what LECTRA is and who makes it before anyone is asked for
  a password: a bare sign-in form on the first page looks like phishing to Chrome's Safe
  Browsing. Signed-in users never see it (GuestOnly sends them to the workspace).
*/
export default function HomePage() {
  const { t } = useI18n();
  useDocumentTitle(t("Welcome"));
  return (
    <main className="auth-page">
      <LanguageSwitch />
      <Brand />

      <div className="home">
        <h1 className="home__title">{t("Study with your own lecture materials")}</h1>
        <p className="home__lead">
          {t("LECTRA is a university course project that helps students study from the lecture files they upload.")}
        </p>

        <ul className="home__features">
          <li>{t("Ask questions and get answers that cite the page or slide they came from.")}</li>
          <li>{t("Practise with exams generated from your materials.")}</li>
          <li>{t("Run Python notebooks beside your lectures.")}</li>
        </ul>

        <div className="home__actions">
          <Link className="btn btn--primary" to="/login">
            {t("Sign in")}
          </Link>
          <Link className="btn btn--secondary" to="/create-account">
            {t("Create an account")}
          </Link>
        </div>

        <p className="home__note">
          {t("LECTRA uses its own accounts. Please don’t use your university password here.")}
        </p>
      </div>

      <footer className="home__footer">
        {t("Built by the LECTRA student team")} ·{" "}
        <a href="https://github.com/LECTRA-Project" target="_blank" rel="noreferrer">
          {t("Project on GitHub")}
        </a>
      </footer>
    </main>
  );
}
