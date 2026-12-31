import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import WorkspaceHeader from "../workspace/components/WorkspaceHeader.jsx";
import Button from "../../components/ui/Button.jsx";
import Icon from "../../components/ui/Icon.jsx";
import IconButton from "../../components/ui/IconButton.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import {
  addCourseLectures,
  deleteCourse,
  getCourse,
  listCourseStudents,
  newJoinCode,
  orderCourseLectures,
  removeCourseLecture,
  removeCourseStudent,
  updateCourse,
} from "../../api/services/courses.js";
import { copyText } from "../../services/clipboard.js";
import { useI18n } from "../../i18n/i18n.js";
import { AddLecturesDialog, ConfirmActionDialog, CourseDialog } from "./CourseDialogs.jsx";
import { joinedDateText, lectureCountText, lectureSizeText, studentCountText } from "./courseText.js";
import "../../components/page-shell.css";
import "../workspace/workspace.css"; // header styles
import "../workspace/projects.css"; // tabs, notes, dialogs
import "./teacher.css";

const TABS = ["lectures", "students"];
// How long "Copied" shows on the copy button.
const COPIED_MS = 2000;

/*
  One of the teacher's courses (/teacher/courses/:courseId), LECTRA-Project/TaskGeneration#207.

  - Head: back to the courses, the title and description, "Edit" and "Delete" (asks first).
  - Join code: big and easy to read, "Copy" and "New code" (warns that the old code stops
    working; the students who joined stay).
  - Tab Lectures: the course's lectures in order, with Move up / Move down and Remove (asks
    first: its tasks published to the course are taken back). "Add lectures" picks from the
    teacher's uploads; uploading itself is in the workspace.
  - Tab Students: who joined and when; Remove asks first.
  A course that isn't the teacher's (or doesn't exist) shows "Course not found".
*/
export default function CoursePage() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [course, setCourse] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [tab, setTab] = useState("lectures");
  const [students, setStudents] = useState(null); // loaded when the tab first opens
  const [studentsError, setStudentsError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [moving, setMoving] = useState(false);
  const [dialog, setDialog] = useState(null); // { kind, item }
  const tabRefs = useRef({});
  const copiedTimer = useRef(null);
  useDocumentTitle(course?.title || (loadError ? t("Course not found") : t("Teacher")));

  useEffect(() => {
    const controller = new AbortController();
    getCourse(courseId, { signal: controller.signal })
      .then(setCourse)
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "CanceledError") return;
        setLoadError(err.message || t("The course could not be loaded."));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  useEffect(() => {
    if (tab !== "students" || students) return undefined;
    const controller = new AbortController();
    listCourseStudents(courseId, { signal: controller.signal })
      .then((found) => {
        setStudents(found);
        setStudentsError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "CanceledError") return;
        setStudentsError(err.message || t("The students could not be loaded."));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, students, courseId]);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  async function copyCode() {
    setCopyFailed(false);
    if (await copyText(course.join_code)) {
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } else {
      setCopyFailed(true);
    }
  }

  async function move(index, step) {
    const ids = course.lectures.map((lecture) => lecture.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + step, 0, moved);
    setMoving(true);
    setActionError(null);
    try {
      setCourse(await orderCourseLectures(course.id, ids));
    } catch (err) {
      setActionError(err.message || t("The order could not be saved."));
    } finally {
      setMoving(false);
    }
  }

  function handleTabKeyDown(event) {
    const index = TABS.indexOf(tab);
    let next = null;
    if (event.key === "ArrowRight") next = TABS[(index + 1) % TABS.length];
    else if (event.key === "ArrowLeft") next = TABS[(index - 1 + TABS.length) % TABS.length];
    else if (event.key === "Home") next = TABS[0];
    else if (event.key === "End") next = TABS.at(-1);
    if (!next) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const close = () => setDialog(null);

  return (
    <div className="page-shell">
      <WorkspaceHeader />
      <main className="page-shell__main">
        <Link to="/teacher" className="page-shell__back">
          <Icon name="arrowLeft" size={16} />
          {t("All courses")}
        </Link>

        {loadError ? (
          <div className="card teacher__empty">
            <h1 className="card__title">{t("Course not found")}</h1>
            <p className="card__subtitle" role="alert">
              {loadError}
            </p>
          </div>
        ) : !course ? (
          <p className="project__note" role="status">
            {t("Loading the course…")}
          </p>
        ) : (
          <>
            <div className="teacher-course__head">
              <div>
                <h1 className="page-shell__title">{course.title}</h1>
                <p className="page-shell__subtitle">
                  {course.description || t("No description")} · {lectureCountText(course.lecture_count)} ·{" "}
                  {studentCountText(course.student_count)}
                </p>
              </div>
              <div className="teacher-course__actions">
                <Button size="sm" icon="edit" onClick={() => setDialog({ kind: "edit" })}>
                  {t("Edit")}
                </Button>
                <Button size="sm" variant="danger" icon="trash" onClick={() => setDialog({ kind: "delete" })}>
                  {t("Delete")}
                </Button>
              </div>
            </div>

            <section className="card teacher-code" aria-labelledby="join-code-title">
              <div>
                <h2 id="join-code-title" className="card__title">
                  {t("Join code")}
                </h2>
                <p className="card__subtitle">{t("Your students enter this code to join the course.")}</p>
              </div>
              <code className="teacher__code" aria-label={t("Join code {code}", { code: course.join_code })}>
                {course.join_code}
              </code>
              <div className="teacher-code__actions">
                <Button size="sm" icon={copied ? "check" : "copy"} onClick={copyCode}>
                  {copied ? t("Copied") : t("Copy")}
                </Button>
                <Button size="sm" icon="refresh" onClick={() => setDialog({ kind: "code" })}>
                  {t("New code")}
                </Button>
              </div>
              {copyFailed && (
                <p className="field__error teacher-code__fallback" role="alert">
                  {t("The code could not be copied. Select it and copy it by hand.")}
                </p>
              )}
            </section>

            {actionError && (
              <p className="project__error" role="alert">
                {actionError}
              </p>
            )}

            <div className="project-tabs teacher-course__tabs" role="tablist" aria-label={t("Course content")} onKeyDown={handleTabKeyDown}>
              {TABS.map((id) => (
                <button
                  key={id}
                  ref={(element) => (tabRefs.current[id] = element)}
                  type="button"
                  role="tab"
                  id={`course-tab-${id}`}
                  className={`project-tabs__tab ${tab === id ? "project-tabs__tab--selected" : ""}`}
                  aria-selected={tab === id}
                  aria-controls={`course-panel-${id}`}
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => setTab(id)}
                >
                  {id === "lectures" ? t("Lectures") : t("Students")}
                </button>
              ))}
            </div>

            {tab === "lectures" ? (
              <section id="course-panel-lectures" role="tabpanel" aria-labelledby="course-tab-lectures" className="teacher-panel">
                <div className="teacher-panel__head">
                  <p className="teacher-panel__hint">{t("Your students see the lectures in this order.")}</p>
                  <Button size="sm" variant="primary" icon="plus" onClick={() => setDialog({ kind: "add" })}>
                    {t("Add lectures")}
                  </Button>
                </div>
                {course.lectures.length === 0 ? (
                  <div className="teacher__empty teacher-panel__empty">
                    <p className="card__title">{t("No lectures yet")}</p>
                    <p className="card__subtitle">
                      {t("Add some of your uploaded lectures. New ones are uploaded in the workspace.")}
                    </p>
                  </div>
                ) : (
                  <ol className="teacher-list" aria-label={t("Lectures")}>
                    {course.lectures.map((lecture, index) => (
                      <li key={lecture.id} className="teacher-list__item">
                        <span className="teacher-list__number" aria-hidden="true">
                          {index + 1}
                        </span>
                        <span className="teacher-list__text">
                          <span className="teacher-list__title">{lecture.title}</span>
                          <span className="teacher-list__meta">{lectureSizeText(lecture)}</span>
                        </span>
                        <span className="teacher-list__actions">
                          <IconButton
                            icon="arrowUp"
                            label={t("Move {name} up", { name: lecture.title })}
                            disabled={moving || index === 0}
                            onClick={() => move(index, -1)}
                          />
                          <IconButton
                            icon="arrowDown"
                            label={t("Move {name} down", { name: lecture.title })}
                            disabled={moving || index === course.lectures.length - 1}
                            onClick={() => move(index, 1)}
                          />
                          <IconButton
                            icon="trash"
                            label={t("Remove {name} from the course", { name: lecture.title })}
                            onClick={() => setDialog({ kind: "removeLecture", item: lecture })}
                          />
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ) : (
              <section id="course-panel-students" role="tabpanel" aria-labelledby="course-tab-students" className="teacher-panel">
                {studentsError ? (
                  <p className="project__error" role="alert">
                    {studentsError}
                  </p>
                ) : !students ? (
                  <p className="project__note" role="status">
                    {t("Loading the students…")}
                  </p>
                ) : students.length === 0 ? (
                  <div className="teacher__empty teacher-panel__empty">
                    <p className="card__title">{t("No students yet")}</p>
                    <p className="card__subtitle">{t("Give your students the join code above.")}</p>
                  </div>
                ) : (
                  <ul className="teacher-list" aria-label={t("Students")}>
                    {students.map((student) => (
                      <li key={student.id} className="teacher-list__item">
                        <span className="teacher-list__text">
                          <span className="teacher-list__title">{student.full_name}</span>
                          <span className="teacher-list__meta">
                            {student.email} · {t("joined {date}", { date: joinedDateText(student.joined_at) })}
                          </span>
                        </span>
                        <span className="teacher-list__actions">
                          <IconButton
                            icon="trash"
                            label={t("Remove {name} from the course", { name: student.full_name })}
                            onClick={() => setDialog({ kind: "removeStudent", item: student })}
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {dialog?.kind === "edit" && (
        <CourseDialog
          course={course}
          onSave={async (values) => {
            setCourse(await updateCourse(course.id, values));
            close();
          }}
          onCancel={close}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmActionDialog
          title={t("Delete course?")}
          confirmLabel={t("Delete course")}
          busyLabel={t("Deleting…")}
          onConfirm={async () => {
            await deleteCourse(course.id);
            navigate("/teacher");
          }}
          onCancel={close}
        >
          <p>{t("“{name}” will be deleted.", { name: course.title })}</p>
          <ul className="project-delete__list">
            <li>{t("Its students leave it and its code stops working.")}</li>
            <li>{t("Its lectures stay in your library, and your tasks and their answers stay.")}</li>
          </ul>
        </ConfirmActionDialog>
      )}
      {dialog?.kind === "code" && (
        <ConfirmActionDialog
          title={t("Make a new code?")}
          confirmLabel={t("Make a new code")}
          busyLabel={t("Making…")}
          danger={false}
          onConfirm={async () => {
            setCourse(await newJoinCode(course.id));
            close();
          }}
          onCancel={close}
        >
          <p>{t("The code {code} stops working at once: nobody new can join with it.", { code: course.join_code })}</p>
          <p>{t("Students who already joined stay in the course.")}</p>
        </ConfirmActionDialog>
      )}
      {dialog?.kind === "add" && (
        <AddLecturesDialog
          inCourse={course.lectures.map((lecture) => lecture.id)}
          onAdd={async (ids) => {
            setCourse(await addCourseLectures(course.id, ids));
            close();
          }}
          onCancel={close}
        />
      )}
      {dialog?.kind === "removeLecture" && (
        <ConfirmActionDialog
          title={t("Remove lecture?")}
          confirmLabel={t("Remove lecture")}
          busyLabel={t("Removing…")}
          onConfirm={async () => {
            setCourse(await removeCourseLecture(course.id, dialog.item.id));
            close();
          }}
          onCancel={close}
        >
          <p>{t("“{name}” will be removed from this course.", { name: dialog.item.title })}</p>
          <ul className="project-delete__list">
            <li>{t("It stays in your library.")}</li>
            <li>{t("Its tasks published to this course are taken back; the answers stay.")}</li>
          </ul>
        </ConfirmActionDialog>
      )}
      {dialog?.kind === "removeStudent" && (
        <ConfirmActionDialog
          title={t("Remove student?")}
          confirmLabel={t("Remove student")}
          busyLabel={t("Removing…")}
          onConfirm={async () => {
            await removeCourseStudent(course.id, dialog.item.id);
            setStudents((current) => current.filter((student) => student.id !== dialog.item.id));
            setCourse((current) => ({ ...current, student_count: Math.max(0, current.student_count - 1) }));
            close();
          }}
          onCancel={close}
        >
          <p>{t("{name} will leave this course. Their answers stay.", { name: dialog.item.full_name })}</p>
          <p>{t("With the code they could join again: make a new code to keep them out.")}</p>
        </ConfirmActionDialog>
      )}
    </div>
  );
}
