import { createBrowserRouter, Navigate } from "react-router-dom";

import HomePage from "../features/home/HomePage.jsx";
import SignInPage from "../features/auth/SignInPage.jsx";
import CreateAccountPage from "../features/auth/CreateAccountPage.jsx";
import ForgetPasswordPage from "../features/auth/ForgetPasswordPage.jsx";
import ResetPasswordPage from "../features/auth/ResetPasswordPage.jsx";
import { GuestOnly, RequireAuth, RequireTeacher } from "../features/auth/RouteGuards.jsx";
import WorkspaceLayout from "../features/workspace/WorkspaceLayout.jsx";
import ChatPage from "../features/workspace/pages/ChatPage.jsx";
import ExamPage from "../features/workspace/pages/ExamPage.jsx";
import ProjectPage from "../features/workspace/pages/ProjectPage.jsx";
import ProjectsPage from "../features/workspace/pages/ProjectsPage.jsx";
import MyProfilePage from "../features/profile/MyProfilePage.jsx";
import AccountSettingsPage from "../features/profile/AccountSettingsPage.jsx";
import StatisticsPage from "../features/statistics/StatisticsPage.jsx";
import TeacherPage from "../features/teacher/TeacherPage.jsx";
import CoursePage from "../features/teacher/CoursePage.jsx";

/*
  All screens of the app and their URLs.

  Guests only (signed-in users are sent on to a new chat in the workspace):
  /                    Public start page: what LECTRA is
  /login               Sign in
  /create-account      Create account
  /forget-password     Request a password reset link
  /reset-password      Choose a new password

  Signed-in users only (guests are sent to sign-in):
  /workspace           Study workspace with the chat in the centre (notebook and viewer beside it);
                       without ?chat= it is a new chat, where sign-in lands
  /workspace/exam      Study workspace with the Exam view in place of the chat
                       (?project=<id>: the project's materials preselected)
  /workspace/projects  All projects (?page=2: 30 per page)
  /workspace/projects/<id>  A project: its materials and chats, and a box that starts a chat in it
  /profile             My profile
  /settings            Account settings
  /statistics          Statistics

  Teachers only (students are sent to the workspace):
  /teacher             The teacher's area: their courses
  /teacher/courses/:courseId   One course: its join code, lectures and students
*/
export const routes = [
  {
    element: <GuestOnly />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/login", element: <SignInPage /> },
      { path: "/create-account", element: <CreateAccountPage /> },
      { path: "/forget-password", element: <ForgetPasswordPage /> },
    ],
  },
  // Reset links must work even when a user still has an authenticated session.
  { path: "/reset-password", element: <ResetPasswordPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: "/workspace",
        element: <WorkspaceLayout />,
        // The child route is rendered in the centre of WorkspaceLayout (<Outlet />).
        children: [
          { index: true, element: <ChatPage /> },
          { path: "exam", element: <ExamPage /> },
          { path: "projects", element: <ProjectsPage /> },
          { path: "projects/:projectId", element: <ProjectPage /> },
        ],
      },
      { path: "/profile", element: <MyProfilePage /> },
      { path: "/settings", element: <AccountSettingsPage /> },
      { path: "/statistics", element: <StatisticsPage /> },
      {
        element: <RequireTeacher />,
        children: [
          { path: "/teacher", element: <TeacherPage /> },
          { path: "/teacher/courses/:courseId", element: <CoursePage /> },
        ],
      },
    ],
  },
  // Unknown URLs go back to the start page.
  { path: "*", element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
