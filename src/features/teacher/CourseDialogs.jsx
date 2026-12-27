import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";

import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import TextField from "../../components/ui/TextField.jsx";
import { listAllLectures } from "../../api/services/lectures.js";
import { useI18n } from "../../i18n/i18n.js";

/*
  Dialogs of the teacher's courses (LECTRA-Project/TaskGeneration#203, #207).

  CourseDialog        make a course, or change its title and description
  ConfirmActionDialog asks before something that can't be undone (delete a course, remove a
                      lecture or a student, make a new code); shows the error if it fails
  AddLecturesDialog   picks some of the teacher's uploads to add to a course
*/

const MAX_DESCRIPTION = 5000;

/*
  Props:
    course    the course to edit; none: a new course
    onSave    async ({ title, description }) => void — rejects with the error to show
    onCancel
*/
export function CourseDialog({ course = null, onSave, onCancel }) {
  const { t } = useI18n();
  const descriptionId = useId();
  const [title, setTitle] = useState(course?.title ?? "");
  const [description, setDescription] = useState(course?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const trimmed = title.trim();

  async function handleSubmit(event) {
    event.preventDefault();
    if (!trimmed) return;
    const values = { title: trimmed, description: description.trim() };
    if (course && values.title === course.title && values.description === (course.description ?? "")) {
      onCancel();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(values);
    } catch (err) {
      setError(err.message || t("The course could not be saved."));
      setSaving(false);
    }
  }

  return (
    <Modal title={course ? t("Edit course") : t("New course")} width={480} onClose={onCancel} closable={!saving}>
      <form className="project-form" onSubmit={handleSubmit} noValidate>
        <TextField
          label={t("Course title")}
          value={title}
          maxLength={255}
          autoFocus
          placeholder={course ? undefined : t("e.g. Machine Learning")}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className="field">
          <label className="field__label" htmlFor={descriptionId}>
            {t("Description (optional)")}
          </label>
          <textarea
            id={descriptionId}
            className="field__input teacher-form__description"
            rows={3}
            maxLength={MAX_DESCRIPTION}
            value={description}
            placeholder={t("What the course covers, shown to your students")}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        {!course && (
          <p className="project-form__hint">
            {t("Your students join the course with its code and then read, chat about and practise its lectures.")}
          </p>
        )}
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
        <div className="project-form__actions">
          <Button onClick={onCancel} disabled={saving}>
            {t("Cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={saving || !trimmed}>
            {saving ? t("Saving…") : course ? t("Save") : t("Create course")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/*
  Props:
    title         dialog title
    children      what will happen
    confirmLabel  the confirm button; busyLabel while it runs
    danger        a red confirm button
    onConfirm     async () => void — rejects with the error to show
    onCancel
*/
export function ConfirmActionDialog({ title, children, confirmLabel, busyLabel, danger = true, onConfirm, onCancel }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message || t("Something went wrong. Please try again."));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} width={460} onClose={onCancel} closable={!busy}>
      <div className="confirm">
        <div className="confirm__text">
          {children}
          {error && (
            <p className="field__error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="confirm__actions">
          <Button onClick={onCancel} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={confirm} disabled={busy}>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/*
  The teacher's uploads that aren't in the course yet, as a checklist. Uploading stays where it
  is (the workspace), so the dialog links there when there is nothing to add.

  Props:
    inCourse  ids of the lectures already in the course
    onAdd     async (lectureIds) => void — rejects with the error to show
    onCancel
*/
export function AddLecturesDialog({ inCourse, onAdd, onCancel }) {
  const { t } = useI18n();
  const [lectures, setLectures] = useState(null); // null: loading
  const [uploadedAny, setUploadedAny] = useState(false); // for the empty text (FE-22)
  const [loadError, setLoadError] = useState(null);
  const [chosen, setChosen] = useState([]); // in the order they were ticked
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    listAllLectures({ signal: controller.signal })
      .then((found) => {
        setUploadedAny(found.length > 0);
        setLectures(found.filter((lecture) => !inCourse.includes(lecture.id)));
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "CanceledError") return;
        setLoadError(err.message || t("Your lectures could not be loaded."));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(id) {
    setChosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function add() {
    setAdding(true);
    setError(null);
    try {
      await onAdd(chosen);
    } catch (err) {
      setError(err.message || t("The lectures could not be added."));
      setAdding(false);
    }
  }

  return (
    <Modal title={t("Add lectures")} width={520} onClose={onCancel} closable={!adding}>
      <div className="teacher-add">
        {loadError ? (
          <p className="field__error" role="alert">
            {loadError}
          </p>
        ) : !lectures ? (
          <p className="project__note" role="status">
            {t("Loading your lectures…")}
          </p>
        ) : lectures.length === 0 ? (
          <p className="project__note">
            {uploadedAny ? t("All your lectures are in this course.") : t("You haven’t uploaded any lectures yet.")}{" "}
            <Link to="/workspace">{t("Upload a lecture in the workspace")}</Link>
          </p>
        ) : (
          <ul className="teacher-add__list" aria-label={t("Your lectures")}>
            {lectures.map((lecture) => (
              <li key={lecture.id}>
                <label className="teacher-add__item">
                  <input type="checkbox" checked={chosen.includes(lecture.id)} onChange={() => toggle(lecture.id)} />
                  <span className="teacher-add__title">{lecture.title}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
        <div className="project-form__actions">
          <Button onClick={onCancel} disabled={adding}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={add} disabled={adding || chosen.length === 0}>
            {adding
              ? t("Adding…")
              : chosen.length === 0
                ? t("Add lectures")
                : chosen.length === 1
                ? t("Add 1 lecture")
                : t("Add {count} lectures", { count: chosen.length })}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
