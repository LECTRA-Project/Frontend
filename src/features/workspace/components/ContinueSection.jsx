import Icon from "../../../components/ui/Icon.jsx";
import { useI18n } from "../../../i18n/i18n.js";
import { displayChatTitle } from "../../../services/notebook/cellContext.js";
import { useUnfinishedExams } from "../../exam/useUnfinishedExams.js";
import { relativeActivity } from "../projectText.js";

const MAX_EXAMS = 2;

/*
  "Continue where you left off" (#131), on a new chat, where sign-in lands. One click opens:
  - the last chat (the menu's first chat: most recently active first)
  - unfinished exams (being generated or ready to answer), at most two
  - the lecture last opened in the viewer, in its chat (lastMaterial.js)
  It uses data the app already loads, and shows nothing for a new student or while loading.

  Props:
    lastChat      the most recent chat session, or null
    lastMaterial  { lectureId, chatId, title } of a lecture that still exists, or null
    onOpenChat(id), onOpenLecture(chatId, lectureId), onOpenExam(id)
*/
export default function ContinueSection({ lastChat, lastMaterial, onOpenChat, onOpenLecture, onOpenExam }) {
  const { t } = useI18n();
  const { exams, loading } = useUnfinishedExams();

  const items = [];
  if (lastChat) {
    const when = relativeActivity(lastChat.updated_at ?? lastChat.created_at);
    items.push({
      key: `chat:${lastChat.id}`,
      icon: "chat",
      label: t("Last chat"),
      title: displayChatTitle(lastChat.title) ?? t("New chat"),
      detail: when ? t("Active {when}", { when }) : "",
      open: () => onOpenChat(lastChat.id),
    });
  }
  if (!loading) {
    for (const exam of exams.slice(0, MAX_EXAMS)) {
      items.push({
        key: `exam:${exam.id}`,
        icon: "graduation",
        label: t("Unfinished exam"),
        title: exam.title || t("Exam"),
        detail: exam.status === "generating" ? t("Being prepared") : t("Ready to continue"),
        open: () => onOpenExam(exam.id),
      });
    }
  }
  if (lastMaterial) {
    items.push({
      key: `lecture:${lastMaterial.lectureId}`,
      icon: "book",
      label: t("Last opened lecture"),
      title: lastMaterial.title || t("Lecture"),
      detail: "",
      open: () => onOpenLecture(lastMaterial.chatId, lastMaterial.lectureId),
    });
  }

  if (items.length === 0) return null;

  return (
    <section className="continue" aria-labelledby="continue-title">
      <h3 id="continue-title" className="continue__title">
        {t("Continue where you left off")}
      </h3>
      <ul className="continue__list">
        {items.map((item) => (
          <li key={item.key}>
            <button type="button" className="continue__card" onClick={item.open}>
              <span className="continue__icon" aria-hidden="true">
                <Icon name={item.icon} size={16} />
              </span>
              <span className="continue__text">
                <span className="continue__label">{item.label}</span>
                <span className="continue__name">{item.title}</span>
                {item.detail && <span className="continue__detail">{item.detail}</span>}
              </span>
              <Icon name="arrowRight" size={16} className="continue__arrow" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
