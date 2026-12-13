import PageShell from "../../components/PageShell.jsx";
import { useI18n } from "../../i18n/i18n.js";

/*
  The teacher's area (/teacher), only for accounts with the teacher role (RequireTeacher).
  For now the starting point of teacher mode; the courses follow (LECTRA-Project/TaskGeneration#207).
*/
export default function TeacherPage() {
  const { t } = useI18n();
  return (
    <PageShell title={t("Teacher")} subtitle={t("Your courses, their lectures and students.")}>
      <section className="card" aria-labelledby="teacher-courses-title">
        <h2 id="teacher-courses-title" className="card__title">
          {t("No courses yet")}
        </h2>
        <p className="card__subtitle">
          {t("Soon you can make a course here, add your lectures and give your students its join code.")}
        </p>
      </section>
    </PageShell>
  );
}
