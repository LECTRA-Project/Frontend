import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { useI18n } from "../../i18n/i18n.js";
import { useAuth } from "./authContext.js";
import { localUserKey, removeLocalUserData } from "./localUserData.js";

/*
  Sign out, keeping or removing the study data kept in this browser (FE-30). Keeping it is the
  default (it is back at the next sign-in); on a shared computer the student can remove it.
  Clearing the session makes RequireAuth send the user to the sign-in screen.

  Props:
    onCancel   closes the dialog without signing out
*/
export default function SignOutDialog({ onCancel }) {
  const { t } = useI18n();
  const { user, logout } = useAuth();

  function signOut({ removeData }) {
    if (removeData) removeLocalUserData(localUserKey(user));
    logout("signed-out");
  }

  return (
    <Modal title={t("Sign out?")} width={460} onClose={onCancel}>
      <div className="confirm">
        <div className="confirm__text">
          <p>
            {t(
              "Your notebook, unfinished exams and other study data stay in this browser, so they are here next time. On a shared computer, remove them."
            )}
          </p>
        </div>
        <div className="confirm__actions">
          <Button onClick={() => signOut({ removeData: true })}>{t("Remove my data and sign out")}</Button>
          <Button variant="primary" autoFocus onClick={() => signOut({ removeData: false })}>
            {t("Sign out")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
