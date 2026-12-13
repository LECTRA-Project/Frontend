import { ApiError } from "../client.js";
import { t } from "../../i18n/i18n.js";
import { del, get, patch, post } from "../http.js";

/*
  COURSES SERVICE — teacher mode (LECTRA-Project/TaskGeneration#203): a teacher's courses,
  their lectures, the join code and the students who joined. Teachers only (403 for a student);
  another teacher's course is 404.

    POST   /courses                               createCourse
    GET    /courses                               listCourses
    GET    /courses/{id}                          getCourse
    PATCH  /courses/{id}                          updateCourse
    DELETE /courses/{id}                          deleteCourse
    POST   /courses/{id}/lectures                 addCourseLectures
    PATCH  /courses/{id}/lectures                 orderCourseLectures
    DELETE /courses/{id}/lectures/{lectureId}     removeCourseLecture
    POST   /courses/{id}/join-code                newJoinCode
    GET    /courses/{id}/students                 listCourseStudents
    DELETE /courses/{id}/students/{userId}        removeCourseStudent

  Shapes (data of the { status, message, data } envelope):
    course   { id, title, description, join_code, lecture_count, student_count,
               created_at, updated_at, lectures: [lecture] }   (lectures: not in the list)
    lecture  { id, title, file_type, source_type, source_count, position }
             source_type "page" | "slide" | "cell" | null (image); source_count: pages read
    student  { id, full_name, email, joined_at }
  Every change of the lectures and the new code return the whole course.
*/
const BASE = "/courses";

function unwrap(response, fallback) {
  if (response?.status !== true) {
    throw new ApiError({ message: response?.message || fallback, data: response });
  }
  return response.data;
}

export async function createCourse({ title, description = "" }) {
  return unwrap(await post(BASE, { title, description }), t("Unable to create the course."));
}

/* The teacher's courses, last changed first (without their lectures). */
export async function listCourses({ signal } = {}) {
  return unwrap(await get(BASE, { signal }), t("Unable to load your courses."));
}

export async function getCourse(id, { signal } = {}) {
  return unwrap(await get(`${BASE}/${id}`, { signal }), t("Unable to load the course."));
}

/* `changes`: { title } and/or { description }. */
export async function updateCourse(id, changes) {
  return unwrap(await patch(`${BASE}/${id}`, changes), t("Unable to save the course."));
}

export async function deleteCourse(id) {
  return unwrap(await del(`${BASE}/${id}`), t("Unable to delete the course."));
}

/* Adds the teacher's own lectures at the end, in this order. */
export async function addCourseLectures(id, lectureIds) {
  return unwrap(await post(`${BASE}/${id}/lectures`, { lecture_ids: lectureIds }), t("Unable to add the lectures."));
}

/* Every lecture of the course, once, in the new order. */
export async function orderCourseLectures(id, lectureIds) {
  return unwrap(await patch(`${BASE}/${id}/lectures`, { lecture_ids: lectureIds }), t("Unable to save the order."));
}

export async function removeCourseLecture(id, lectureId) {
  return unwrap(await del(`${BASE}/${id}/lectures/${lectureId}`), t("Unable to remove the lecture."));
}

/* A new join code: the old one stops working; the students who joined stay. */
export async function newJoinCode(id) {
  return unwrap(await post(`${BASE}/${id}/join-code`), t("Unable to make a new code."));
}

export async function listCourseStudents(id, { signal } = {}) {
  return unwrap(await get(`${BASE}/${id}/students`, { signal }), t("Unable to load the students."));
}

export async function removeCourseStudent(id, userId) {
  return unwrap(await del(`${BASE}/${id}/students/${userId}`), t("Unable to remove the student."));
}
