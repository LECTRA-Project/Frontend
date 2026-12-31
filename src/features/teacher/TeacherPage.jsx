import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import PageShell from "../../components/PageShell.jsx";
import Button from "../../components/ui/Button.jsx";
import Icon from "../../components/ui/Icon.jsx";
import Menu from "../../components/ui/Menu.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import { createCourse, deleteCourse, listCourses, updateCourse } from "../../api/services/courses.js";
import { useI18n } from "../../i18n/i18n.js";
import { ConfirmActionDialog, CourseDialog } from "./CourseDialogs.jsx";
import { lectureCountText, studentCountText } from "./courseText.js";
import "../workspace/projects.css"; // notes, dialogs
import "./teacher.css";

/*
  The teacher's area (/teacher), only for accounts with the teacher role (RequireTeacher):
  their courses as cards (title, lectures, students and the join code), "New course", and on
  each card's ⋯ "Edit course" and "Delete course" (with a confirmation). A card opens the
  course (/teacher/courses/:courseId). LECTRA-Project/TaskGeneration#207.
*/
export default function TeacherPage() {
  const { t } = useI18n();
  useDocumentTitle(t("Teacher"));
  const navigate = useNavigate();
  const [courses, setCourses] = useState(null); // null: loading
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0); // "Try again" after a failed load (FE-21)
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    listCourses({ signal: controller.signal })
      .then((found) => {
        setCourses(found);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "CanceledError") return;
        setError(err.message || t("Your courses could not be loaded."));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const newCourseButton = (
    <Button variant="primary" size="sm" icon="plus" onClick={() => setCreating(true)}>
      {t("New course")}
    </Button>
  );

  return (
    <PageShell title={t("Teacher")} subtitle={t("Your courses, their lectures and students.")}>
      <div className="teacher__head">
        <h2 className="teacher__heading">{t("Courses")}</h2>
        {courses?.length > 0 && newCourseButton}
      </div>

      {error && (
        <p className="project__error" role="alert">
          {error}
        </p>
      )}
      {error && !courses && (
        <Button
          size="sm"
          icon="refresh"
          onClick={() => {
            setError(null);
            setAttempt((value) => value + 1);
          }}
        >
          {t("Try again")}
        </Button>
      )}
      {!courses ? (
        !error && (
          <p className="project__note" role="status">
            {t("Loading your courses…")}
          </p>
        )
      ) : courses.length === 0 ? (
        <section className="card teacher__empty" aria-labelledby="teacher-courses-title">
          <h2 id="teacher-courses-title" className="card__title">
            {t("No courses yet")}
          </h2>
          <p className="card__subtitle">
            {t("Make a course, add your lectures and give your students its join code.")}
          </p>
          {newCourseButton}
        </section>
      ) : (
        <ul className="teacher__grid" aria-label={t("Courses")}>
          {courses.map((course) => (
            <li key={course.id} className="teacher__card">
              <Link className="teacher__open" to={`/teacher/courses/${course.id}`}>
                <span className="teacher__icon" aria-hidden="true">
                  <Icon name="graduation" size={18} />
                </span>
                <span className="teacher__text">
                  <span className="teacher__name">{course.title}</span>
                  <span className="teacher__meta">
                    {lectureCountText(course.lecture_count)} · {studentCountText(course.student_count)}
                  </span>
                  <span className="teacher__code-line">
                    {t("Code")} <code className="teacher__code teacher__code--small">{course.join_code}</code>
                  </span>
                </span>
              </Link>
              <Menu
                label={t("More actions for {name}", { name: course.title })}
                className="teacher__more"
                items={[
                  { label: t("Edit course"), icon: "edit", onSelect: () => setEditing(course) },
                  { label: t("Delete course"), icon: "trash", danger: true, onSelect: () => setDeleting(course) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <CourseDialog
          onSave={async (values) => {
            const course = await createCourse(values);
            navigate(`/teacher/courses/${course.id}`);
          }}
          onCancel={() => setCreating(false)}
        />
      )}
      {editing && (
        <CourseDialog
          course={editing}
          onSave={async (values) => {
            const saved = await updateCourse(editing.id, values);
            // The list is last changed first: the edited course moves to the top.
            setCourses((current) => [saved, ...current.filter((course) => course.id !== saved.id)]);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmActionDialog
          title={t("Delete course?")}
          confirmLabel={t("Delete course")}
          busyLabel={t("Deleting…")}
          onConfirm={async () => {
            await deleteCourse(deleting.id);
            setCourses((current) => current.filter((course) => course.id !== deleting.id));
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        >
          <p>{t("“{name}” will be deleted.", { name: deleting.title })}</p>
          <ul className="project-delete__list">
            <li>{t("Its students leave it and its code stops working.")}</li>
            <li>{t("Its lectures stay in your library, and your tasks and their answers stay.")}</li>
          </ul>
        </ConfirmActionDialog>
      )}
    </PageShell>
  );
}
