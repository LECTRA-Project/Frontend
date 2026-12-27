import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Formik, Form } from "formik";

import Brand from "../../components/Brand.jsx";
import Button from "../../components/ui/Button.jsx";
import FormikTextField from "../../components/ui/FormikTextField.jsx";
import PasswordRequirements from "../../components/ui/PasswordRequirements.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import { useServerStatus } from "../../api/serverStatus.js";
import { useI18n } from "../../i18n/i18n.js";
import { useAuth } from "./authContext.js";
import LanguageSwitch from "./LanguageSwitch.jsx";
import { createAccountSchema } from "./validationSchemas.js";
import "./auth.css";

/*
  Create-account screen.
  Sends the form to POST /api/auth/register. The backend returns no token on register,
  so on success we sign in with the same credentials; GuestOnly (RouteGuards.jsx) then
  opens a new chat in the workspace.
*/
export default function CreateAccountPage() {
  const navigate = useNavigate();
  const { register, login } = useAuth();
  const [formError, setFormError] = useState("");
  const { t } = useI18n();
  // While the backend wakes up, the button waits instead of sending a request that times out.
  const serverWaking = useServerStatus() === "waking";
  useDocumentTitle(t("Create account"));

  return (
    <main className="auth-page">
      <LanguageSwitch />
      <Brand />

      <Formik
        initialValues={{ fullName: "", email: "", password: "", confirmPassword: "" }}
        validationSchema={createAccountSchema}
        onSubmit={async (values, { setFieldError }) => {
          setFormError("");
          const credentials = { email: values.email.trim(), password: values.password };
          try {
            await register({ ...credentials, fullName: values.fullName.trim() });
          } catch (error) {
            const { full_name: fullNameError, ...fieldErrors } = error.fieldErrors ?? {};
            for (const [field, message] of Object.entries(fieldErrors)) {
              if (["email", "password"].includes(field)) setFieldError(field, message);
            }
            if (fullNameError) setFieldError("fullName", fullNameError);
            setFormError(error.message);
            return;
          }

          try {
            await login(credentials);
          } catch {
            // The account exists; only the automatic sign-in failed. Say so on the sign-in page.
            navigate("/login", { state: { accountCreated: true } });
          }
        }}
      >
        {({ isSubmitting }) => (
      <Form className="auth-card" noValidate>
        <div className="auth-card__intro">
          <h1 className="auth-card__title">{t("Create an account")}</h1>
          <p className="auth-card__subtitle">{t("Set up your LECTRA study workspace.")}</p>
        </div>

        {formError && (
          <p className="auth-card__alert" role="alert">
            {formError}
          </p>
        )}

        <FormikTextField
          label={t("Full name")}
          name="fullName"
          placeholder={t("Your full name")}
          autoComplete="name"
          maxLength={255}
          required
        />
        <FormikTextField
          label={t("Email")}
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          required
        />
        <FormikTextField
          label={t("Password")}
          name="password"
          type="password"
          placeholder={t("Create a password")}
          autoComplete="new-password"
          required
        />
        <PasswordRequirements name="password" />
        <FormikTextField
          label={t("Confirm password")}
          name="confirmPassword"
          type="password"
          placeholder={t("Repeat your password")}
          autoComplete="new-password"
          required
        />

        <Button type="submit" variant="primary" fullWidth disabled={isSubmitting || serverWaking}>
          {isSubmitting ? t("Creating account…") : serverWaking ? t("Waiting for the server…") : t("Create account")}
        </Button>

        <p className="auth-card__switch">
          {t("Already have an account?")} <Link to="/login">{t("Sign in")}</Link>
        </p>
      </Form>
        )}
      </Formik>
    </main>
  );
}
