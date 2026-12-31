import { Link } from "react-router-dom";
import { Formik, Form } from "formik";

import Brand from "../../components/Brand.jsx";
import Button from "../../components/ui/Button.jsx";
import FormikTextField from "../../components/ui/FormikTextField.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import { useI18n } from "../../i18n/i18n.js";
import { requestPasswordReset } from "../../api/services/auth.js";
import LanguageSwitch from "./LanguageSwitch.jsx";
import { forgotPasswordSchema } from "./validationSchemas.js";
import "./auth.css";

export default function ForgetPasswordPage() {
  const { t } = useI18n();
  useDocumentTitle(t("Forgot password"));

  return (
    <main className="auth-page">
      <LanguageSwitch />
      <Brand />

      <Formik
        initialValues={{ email: "" }}
        validationSchema={forgotPasswordSchema}
        onSubmit={async (values, { setFieldError, setStatus }) => {
          setStatus({ formError: "", message: "" });
          try {
            const response = await requestPasswordReset({ email: values.email.trim() });
            setStatus({ message: response.message, sent: true });
          } catch (error) {
            if (error.fieldErrors?.email) setFieldError("email", error.fieldErrors.email);
            setStatus({ formError: error.message });
          }
        }}
      >
        {({ isSubmitting, status, setStatus, resetForm }) => (
      <Form className="auth-card" noValidate>
        <div className="auth-card__intro">
          <h1 className="auth-card__title">{t("Forgot your password?")}</h1>
          <p className="auth-card__subtitle">{t("Enter your email and we’ll send you a password reset link.")}</p>
        </div>

        {status?.formError && (
          <p className="auth-card__alert" role="alert">
            {status.formError}
          </p>
        )}
        {/* Sent: the confirmation stays and the form is put away, so the link isn't asked for
            twice by mistake (FE-28). "Use another email" brings the form back. */}
        {status?.sent ? (
          <>
            <p className="auth-card__alert auth-card__alert--info" role="status">
              {status.message}
            </p>
            <p className="auth-card__subtitle">
              {t("Check your inbox and open the link in the email to choose a new password.")}
            </p>
            <Button
              fullWidth
              onClick={() => {
                resetForm();
                setStatus({});
              }}
            >
              {t("Use another email")}
            </Button>
          </>
        ) : (
          <>
            <FormikTextField
              label={t("Email")}
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              required
            />

            <Button type="submit" variant="primary" fullWidth className="auth-card__submit" disabled={isSubmitting}>
              {isSubmitting ? t("Sending…") : t("Send reset link")}
            </Button>
          </>
        )}

        <p className="auth-card__switch">
          {t("Remember your password?")} <Link to="/login">{t("Sign in")}</Link>
        </p>
      </Form>
        )}
      </Formik>
    </main>
  );
}
