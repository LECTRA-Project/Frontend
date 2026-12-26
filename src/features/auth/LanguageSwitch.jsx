import Button from "../../components/ui/Button.jsx";
import { LANGUAGES, useI18n } from "../../i18n/i18n.js";

/*
  EN / DE on the signed-out pages (sign in, create account, forgot and reset password).
  The choice is kept as the browser's last language (I18nProvider), so it stays after a
  reload and is used after signing in until the user picks a language in Account settings.
*/
export default function LanguageSwitch() {
  const { t, language, setLanguage } = useI18n();
  return (
    <div className="auth-language" role="group" aria-label={t("Language")}>
      {LANGUAGES.map((item) => (
        <Button
          key={item.code}
          variant="ghost"
          size="sm"
          active={language === item.code}
          aria-pressed={language === item.code}
          aria-label={item.name}
          lang={item.code}
          onClick={() => setLanguage(item.code)}
        >
          {item.code.toUpperCase()}
        </Button>
      ))}
    </div>
  );
}
