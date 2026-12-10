import { useEffect, useState } from "react";

import { getExamStats } from "../../api/services/statistics.js";
import { lastWeeksFrom } from "./examStatsText.js";

/* The stats for the period; a newer period or a retry cancels the request before it. */
function useExamStats(range, projectId) {
  const [attempt, setAttempt] = useState(0);
  // The answer to the request `key`; while it doesn't belong to the current key, it is loading.
  const key = `${range}:${attempt}`;
  const [result, setResult] = useState({ key: null, data: null, error: null });
  // Once any exam was seen the period stays offered, also while a new period loads.
  const [hasExams, setHasExams] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getExamStats({ from: range === "4w" ? lastWeeksFrom(4) : undefined, projectId, signal: controller.signal }).then(
      (data) => {
        setResult({ key, data, error: null });
        if (data?.exams_submitted > 0) setHasExams(true);
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ key, data: null, error });
      }
    );
    return () => controller.abort();
  }, [key, range, projectId]);
  const loading = result.key !== key;
  return {
    data: loading ? null : result.data,
    error: loading ? null : result.error,
    loading,
    hasExams,
    retry: () => setAttempt((value) => value + 1),
  };
}

/*
  The period and its stats, for ExamPerformance and ExamConceptsAndHistory.
  `projectId`: only the exams on that project's lectures (the page renders its sections
  with key={projectId}, so a new project starts again from All time).
*/
export default function useExamPerformance(projectId = null) {
  const [range, setRange] = useState("all");
  const stats = useExamStats(range, projectId);
  const empty = !stats.loading && !stats.error && stats.data && !stats.data.exams_submitted;
  return { ...stats, range, setRange, empty };
}
