# LECTRA Frontend

LECTRA is a React study-workspace frontend. It provides account flows, a course-materials panel, a Jupyter-style Python notebook and exam workspace, file previews, profile settings, and statistics (overall numbers, exam performance and history, and the course completion of each lecture, all from the backend). The frontend is built with React, React Router, Vite, Axios, Formik, and Yup; the notebook uses CodeMirror 6, Pyodide (Python in WebAssembly, run in a Web Worker), marked, DOMPurify and KaTeX.

## Quick start

Requirements: Node.js 20.19+ or 22.12+, npm, and (for API-backed features) the LECTRA backend and PostgreSQL.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite uses the fixed port `5173` because password-reset emails link to that address by default; it exits with an error if the port is occupied instead of choosing another port.

The development server forwards `/api/*` to `http://127.0.0.1:8000`. Start the backend separately; setup instructions are in [`../Backend/TaskGeneration/INSTRUCTIONS.md`](../Backend/TaskGeneration/INSTRUCTIONS.md). The full local development, environment, test, and troubleshooting guide is in [`INSTRUCTIONS.md`](INSTRUCTIONS.md).

## Common commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 5173 |
| `npm run build` | Create the production bundle in `dist/` |
| `npm run preview` | Preview the production bundle locally |
| `npm run lint` | Run Oxlint |
| `npm test` | Run the frontend test suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:live` | Run opt-in auth tests against `http://127.0.0.1:8000/api` |

## Project map

```text
src/
├── api/                 Axios client, error handling, and API services
├── app/                 App shell and React Router routes
├── components/          Shared layout and UI components
├── features/
│   ├── auth/            Sign-in, registration, reset-password, auth state and schemas
│   ├── exam/            Exam setup, generating progress, questions, review, submitting, results and asking about an answer
│   ├── home/            Public start page
│   ├── files/           Upload dialog and the PDF / notes viewers
│   ├── notebook/        Notebook cells, editor, outputs, toolbar, notebook state and kernel hooks
│   ├── profile/         Profile and account settings
│   ├── statistics/      Overview cards, exam performance (weekly chart, history, weakest concepts) and course completion
│   └── workspace/       Chat-first workspace: chats, materials menu, viewer and notebook panels, exam
├── services/
│   ├── exam/            Exam answers kept on the device (localStorage)
│   ├── materials/       Supported material types (one list for the whole app)
│   ├── notebook/        .ipynb import/export, browser storage, Markdown rendering
│   └── python/          Python kernel: Pyodide Web Worker and its main-thread client
├── styles/              Global styles and design tokens
└── test/                Shared test setup and helpers
```

The app entry point is `src/main.jsx`. Routes and access guards live in `src/app/router.jsx` and `src/features/auth/RouteGuards.jsx`. Forms use Formik with Yup schemas; shared form bindings are in `src/components/ui/FormikTextField.jsx`. New passwords must be 8–14 characters and include uppercase and lowercase letters, a number, and a special character. The password checklist updates as the user types.

The notebook (an optional panel, opened with the header's Notebook button) runs real Python 3.14 in the browser through Pyodide, inside a Web Worker, with one shared namespace per kernel (variables persist across cells until Restart). It supports code and Markdown cells, Run / Run all / Stop / Restart, rich outputs (text, errors with tracebacks, pandas tables, matplotlib figures), and .ipynb import and download. Packages from the Pyodide distribution load automatically on import, and `%pip install name` (or `!pip install name`) installs compatible packages — this is a LECTRA convenience backed by Pyodide/micropip, not a system shell, and packages that need native code without a Pyodide build (such as `torch`) are reported as unavailable. Cells can be dragged by their grip into the chat as context for the next question; this never runs them. Python is downloaded from the jsDelivr CDN the first time the notebook opens, so it needs internet access (or a self-hosted copy via `VITE_PYODIDE_INDEX_URL`). **Notebooks are saved in the browser's local storage only, per signed-in user — not on the server.** See [`INSTRUCTIONS.md`](INSTRUCTIONS.md#9-python-notebook) for details and limitations.

The workspace is chat-first: the chat is always in the centre, the left menu lists the chats and the materials of the open chat, and a material opens in a viewer docked at the right edge. Every chat has its own materials (`/student_profile/chat/sessions` with several lectures each); answers cite them as page / slide / cell chips, and answers from general knowledge are marked "Not from your materials". Lectures are uploaded as PDF, PPTX, IPYNB or an image (PNG, JPG, JPEG, GIF, WEBP) — exactly the types the backend accepts. Each material's ⋯ menu renames it (only the title is stored) or deletes it from the library. The open chat and material are in the URL (`/workspace?chat=<id>&lecture=<id>`), so links can be shared and survive a reload. When the backend runs AI lecture processing, materials also show their processing status (with retry), and slides and notebooks show their extracted text; against a backend without it (e.g. the current Render deployment) PDFs open from S3 and slides open in the Office Online viewer. On that backend the viewer also reports the pages the student reads, for the course completion: a page (slide, notebook cell, image) counts after 2 seconds on screen, the pages are sent in batches every 10 s (and with a keepalive request when the tab is hidden or closed), and the viewer header shows "Read 12 of 65". Each material in the menu has a small **completion ring** (the lecture's `completion_percent`, read out as "58% complete"; no ring when the backend doesn't send it) that follows the reading: when a batch counts new pages, the save's answer carries the lecture's new `completion_percent` (an older backend without it: that one lecture is read again, `GET /student_profile/lectures/{id}`), and the library is reloaded after an exam is graded. The **Statistics** page shows only real numbers. At the top, five cards (`GET /api/stats/overview`): exams taken (with the questions answered), average score (with the share of correct answers; *—* without a graded exam), pages read ("214" *of 340 pages in your materials*), the study streak ("5 days", *Last activity today / yesterday / on 12 Nov*, in UTC days like the backend's streak) and questions asked (*in 14 chats*); a new student without lectures or activity sees three steps to start (upload a lecture, read it, take an exam) instead of zeros. Next comes **Exam performance** (`GET /api/stats/exams`, *All time* or *Last 4 weeks*): the average score per week as a line chart with the values written on it (and a table), the average and best score per lecture, correct answers and points per question type, the weakest concepts ("2 of 6 correct") with *Practice this*, which opens the exam setup with that concept's lectures chosen, and the history of submitted exams (a row opens its results; *Waiting for a grade* while an answer isn't graded). Below, it lists the course completion of every lecture, least complete first (`GET /api/stats/completion`): pages read ("52 of 65 pages", slides, cells, or opened / not opened for an image), reading %, best exam % and a completion bar, the overall % in the header, and *How is completion calculated?* with the backend's weights (e.g. 70% pages read + 30% best exam score).

The header's *Exam* opens an exam generated from the student's own materials (`/workspace/exam`, Exams API). The setup step preselects the open chat's materials (or offers the library when the chat has none), and takes the number of questions (3, 5, 7 or 10) and the question types; it also lists unfinished exams to continue or discard. While the questions are written the page shows "2 of 5 questions ready" (polling `GET /api/exams/{id}` every 2 s); as soon as the first one is written, *Start with the first questions* lets the student answer while the rest arrive (the others show as "being written" in the question map, new ones are announced politely, and *Finish* waits until the exam is ready; a reload keeps this state, a generation that fails afterwards keeps the answers read-only with *Retry*). Multiple-choice questions take any number of choices; short answers up to 4000 characters. The exam id is in the URL (`?exam=<id>`, next to `?chat=` / `?lecture=`). **Answers are kept in the browser's local storage, per user and exam, until the exam is submitted.** *Finish* opens a review; *Submit and check* asks first (naming the unanswered questions, which get 0 points), shows "Checking your answers…" while the backend grades, and then the results: the score, and per question the verdict, points, the student's answer next to the correct one, the feedback, the points per criterion, any lecturer correction and the pages it came from (each opens beside the exam). Answers the backend couldn't grade yet can be graded again, and *New exam on the same materials* opens the setup with that exam's materials and settings. *Ask about this* on a wrong, partly correct or unanswered question opens a chat (the open chat if it has the exam's lectures, else a new chat with them) and asks the assistant a prepared question about it (the question, choices, the student's answer and the feedback, within the chat's 2000-character limit); the chat keeps `?exam=` and offers *Back to exam results*. See [`INSTRUCTIONS.md`](INSTRUCTIONS.md#the-exam).

*Account settings* hold the student's own **AI provider API keys** (Anthropic Claude, Google Gemini, OpenAI GPT): each key is checked by the provider and stored encrypted by the backend (`/users/me/api-keys`), never shown again in full (only its last 4 characters), and can be replaced or removed from the *API key* dropdown. A separate *Chat model* dropdown chooses the model. The **model button** beside the chat input lists Lectra and the models those keys unlock (`GET /users/me/models`); the chosen model is sent with each question (`model`), with no fallback to another model when it fails. The **interface language** is English or German (`src/i18n/`: the English text is the key, German texts are in `src/i18n/de/`); it translates the interface only, never chat messages, file contents or provider and model names. The chosen language and model are kept per user in the browser; the last chosen language is also used on the sign-in pages (which have an EN / DE switch) and by a user who hasn't chosen one yet. Each page has its own tab title (e.g. "Statistics · LECTRA", a chat's title in the workspace), in the interface language. The **theme** is System (follows the device), Light or Dark (`src/theme/`, dark colours in `src/styles/tokens.css`); it is kept in the browser and also applies to the sign-in pages.

While the assistant answers, the chat shows a bubble with animated dots; a new answer is then typed out word by word (at most about 6 seconds, `src/features/workspace/useTypewriter.js`) and its sources and Copy button fade in. The backend sends the whole answer at once — this is only an animation. Answers loaded from the history, and everything with "reduce motion" on, show at once.

The study assistant only works when the backend provides it (see above); the Statistics page shows only the student's real numbers. Profile details and password changes use the backend user endpoints; changing a password signs the user out and returns them to sign-in. Uploaded PDFs fit the viewer's width until the user changes the zoom. Success and action-confirmation messages dismiss after three seconds; validation and error messages remain visible.

## Backend

The backend is deployed at https://taskgeneration.onrender.com. The browser calls it directly at `VITE_API_PROXY_TARGET` + `VITE_API_BASE_URL` (e.g. `https://taskgeneration.onrender.com/api`), so the backend's `CORS_ORIGINS` must include the site's origin. With `VITE_API_PROXY_TARGET` empty, requests stay relative (`/api`) and the Vite proxy in `vite.config.js` forwards them to `http://127.0.0.1:8000`.

The backend's `FRONTEND_URL` must match the address where this frontend is reachable (default `http://localhost:5173`) for email reset links to open the app. The reset token is captured from the emailed link and the query string is immediately removed from the browser address bar. See the [backend instructions](../Backend/TaskGeneration/INSTRUCTIONS.md) for database, email, LLM configuration, and endpoint details.

## Keeping docs current

When a code, API, dependency, configuration, or workflow change affects setup or user-visible behavior, update this README and [`INSTRUCTIONS.md`](INSTRUCTIONS.md) in the same change. The repository Copilot instructions in `.github/copilot-instructions.md` remind coding agents to do this.
