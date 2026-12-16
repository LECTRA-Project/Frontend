import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

import PageShell from "../../components/PageShell.jsx";
import useDocumentTitle from "../../components/useDocumentTitle.js";
import OverviewCards from "./OverviewCards.jsx";
import ExamPerformance, { ExamConceptsAndHistory } from "./ExamPerformance.jsx";
import useExamPerformance from "./useExamPerformance.js";
import CourseCompletion from "./CourseCompletion.jsx";
import ProjectPicker from "./ProjectPicker.jsx";
import { useI18n } from "../../i18n/i18n.js";
import "./statisticsLayout.css";

/*
  Statistics: only the student's own numbers, from the backend.
    - Project (ProjectPicker.jsx): all projects, or one project; kept in the URL
      (?project=<id>), so a reload or a shared link keeps it. Every section below then
      loads that project's numbers.
    - Overall (OverviewCards.jsx, GET /api/stats/overview): exams, average score, pages read,
      study streak and questions asked.
    - Exam performance (ExamPerformance.jsx, GET /api/stats/exams): the average per week
      (PerformanceChart.jsx), per lecture and question type. It comes right after the overall
      cards, whose first two cards (exams taken, average score) it explains in detail.
    - Course completion (CourseCompletion.jsx, GET /api/stats/completion): per lecture.
    - Weakest concepts with "Practice this", and the history (ExamConceptsAndHistory): the
      same exam stats, for the period chosen in Exam performance.

  Layout (statisticsLayout.css): two columns on a wide screen, the overall cards and exam
  performance on the left; course completion, the weakest concepts and the history on the
  right. One column, in that order, on a narrower screen.
*/
export default function StatisticsPage() {
  const { t } = useI18n();
  useDocumentTitle(t("Statistics"));
  const [params, setParams] = useSearchParams();
  const projectId = params.get("project") || null;

  const chooseProject = useCallback(
    (id, { replace = false, dropped = false } = {}) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id) next.set("project", id);
          else next.delete("project");
          return next;
        },
        { replace, state: dropped ? { droppedProject: true } : null }
      );
    },
    [setParams]
  );

  // A new project loads every section again.
  const key = projectId ?? "all";
  return (
    <PageShell wide title={t("Statistics")} subtitle={t("How you are doing across your lectures and exams.")}>
      <ProjectPicker projectId={projectId} onChange={chooseProject} />
      <StatisticsSections key={key} projectId={projectId} />
    </PageShell>
  );
}

/* The sections of one project (or all); the exam stats feed both columns. */
function StatisticsSections({ projectId }) {
  const exam = useExamPerformance(projectId);
  return (
    <div className="stats-layout">
      <div className="stats-layout__column">
        <OverviewCards projectId={projectId} />
        <ExamPerformance exam={exam} />
      </div>
      <div className="stats-layout__column">
        <CourseCompletion projectId={projectId} />
        <ExamConceptsAndHistory exam={exam} />
      </div>
    </div>
  );
}
