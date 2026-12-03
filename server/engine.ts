import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';
import type { RubricCriterion } from './types.ts';

export class DomainError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface GradeMcqInput {
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
    correct_option_index: number;
    points: number;
    explanation: string;
  }>;
  answers: Record<string, number>;
}

export interface GradeMcqResult {
  pointsEarned: number;
  pointsPossible: number;
  scorePct: number;
  breakdown: Array<{
    questionId: string;
    selectedIndex: number | null;
    correctIndex: number;
    isCorrect: boolean;
    pointsAwarded: number;
    explanation: string;
  }>;
  engineSource: 'fastapi' | 'node-deterministic';
}

export async function gradeMcqWithFallback(input: GradeMcqInput): Promise<GradeMcqResult> {
  if (config.analyticsServiceUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${config.analyticsServiceUrl}/v1/grade/mcq`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: input.questions.map((q) => ({
            id: q.id,
            correct_option_index: q.correct_option_index,
            points: q.points,
            explanation: q.explanation,
          })),
          answers: input.answers,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as Omit<GradeMcqResult, 'engineSource'>;
        return { ...data, engineSource: 'fastapi' };
      }
    } catch {
      // Fallback safely to deterministic local engine if Python service is unreachable
    }
  }

  let pointsEarned = 0;
  let pointsPossible = 0;
  const breakdown = input.questions.map((q) => {
    pointsPossible += q.points;
    const rawSelected = input.answers[q.id];
    const selectedIndex = typeof rawSelected === 'number' && Number.isInteger(rawSelected) ? rawSelected : null;
    const isCorrect = selectedIndex !== null && selectedIndex === q.correct_option_index;
    const pointsAwarded = isCorrect ? q.points : 0;
    pointsEarned += pointsAwarded;
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correct_option_index,
      isCorrect,
      pointsAwarded,
      explanation: q.explanation,
    };
  });

  const scorePct = pointsPossible > 0 ? Math.round((pointsEarned / pointsPossible) * 10000) / 100 : 0;
  return {
    pointsEarned,
    pointsPossible,
    scorePct,
    breakdown,
    engineSource: 'node-deterministic',
  };
}

export function aggregateRubricScores(
  rubric: RubricCriterion[],
  criterionScores: Record<string, number>
): { totalPoints: number; maxPoints: number; percentage: number } {
  let totalPoints = 0;
  let maxPoints = 0;

  for (const criterion of rubric) {
    maxPoints += criterion.maxPoints;
    const awarded = criterionScores[criterion.id];
    if (typeof awarded !== 'number' || Number.isNaN(awarded)) {
      throw new DomainError(400, 'INVALID_RUBRIC_SCORE', `Missing numeric score for rubric criterion '${criterion.label}'.`);
    }
    if (awarded < 0 || awarded > criterion.maxPoints) {
      throw new DomainError(
        400,
        'RUBRIC_SCORE_OUT_OF_RANGE',
        `Score for '${criterion.label}' must be between 0 and ${criterion.maxPoints}.`
      );
    }
    totalPoints += awarded;
  }

  const percentage = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 10000) / 100 : 0;
  return { totalPoints, maxPoints, percentage };
}

export function checkCoursePrerequisites(
  db: DatabaseSync,
  userId: string,
  courseId: string
): { satisfied: boolean; missing: Array<{ id: string; title: string }> } {
  const prereqs = db
    .prepare(
      `SELECT c.id, c.title
       FROM course_prerequisites cp
       JOIN courses c ON c.id = cp.prerequisite_course_id
       WHERE cp.course_id = ?`
    )
    .all(courseId) as Array<{ id: string; title: string }>;

  if (prereqs.length === 0) {
    return { satisfied: true, missing: [] };
  }

  const missing: Array<{ id: string; title: string }> = [];
  for (const prereq of prereqs) {
    const enrollment = db
      .prepare(`SELECT status FROM enrollments WHERE user_id = ? AND course_id = ?`)
      .get(userId, prereq.id) as { status: string } | undefined;
    const cert = db
      .prepare(`SELECT id FROM certificates WHERE user_id = ? AND course_id = ? AND revoked_at IS NULL`)
      .get(userId, prereq.id) as { id: string } | undefined;

    if (!cert && enrollment?.status !== 'completed') {
      missing.push(prereq);
    }
  }

  return { satisfied: missing.length === 0, missing };
}

export interface LessonWithState {
  id: string;
  topic_id: string;
  course_id: string;
  title: string;
  content_type: 'video' | 'article' | 'lab';
  duration_minutes: number;
  body_markdown: string;
  video_asset_id: string | null;
  sort_order: number;
  is_required: number;
  status: 'not_started' | 'in_progress' | 'completed';
  locked: boolean;
  lockReason: string | null;
  completed_at: string | null;
}

export function getCourseLessonsWithState(
  db: DatabaseSync,
  userId: string | null,
  courseId: string,
  bypassSequentialLocks = false
): LessonWithState[] {
  const lessons = db
    .prepare(
      `SELECT l.*
       FROM lessons l
       JOIN topics t ON t.id = l.topic_id
       WHERE l.course_id = ?
       ORDER BY t.sort_order ASC, l.sort_order ASC`
    )
    .all(courseId) as Array<{
    id: string;
    topic_id: string;
    course_id: string;
    title: string;
    content_type: 'video' | 'article' | 'lab';
    duration_minutes: number;
    body_markdown: string;
    video_asset_id: string | null;
    sort_order: number;
    is_required: number;
  }>;

  const progressMap = new Map<string, { status: string; completed_at: string | null }>();
  if (userId) {
    const rows = db
      .prepare(`SELECT lesson_id, status, completed_at FROM lesson_progress WHERE user_id = ? AND course_id = ?`)
      .all(userId, courseId) as Array<{ lesson_id: string; status: string; completed_at: string | null }>;
    for (const r of rows) {
      progressMap.set(r.lesson_id, { status: r.status, completed_at: r.completed_at });
    }
  }

  let priorRequiredIncompleteTitle: string | null = null;

  return lessons.map((lesson) => {
    const prog = progressMap.get(lesson.id);
    const status = (prog?.status as 'not_started' | 'in_progress' | 'completed') || 'not_started';
    const locked = !bypassSequentialLocks && priorRequiredIncompleteTitle !== null;
    const lockReason = locked
      ? `Complete required lesson "${priorRequiredIncompleteTitle}" first.`
      : null;

    if (lesson.is_required === 1 && status !== 'completed' && priorRequiredIncompleteTitle === null) {
      priorRequiredIncompleteTitle = lesson.title;
    }

    return {
      ...lesson,
      status,
      locked,
      lockReason,
      completed_at: prog?.completed_at ?? null,
    };
  });
}

export interface CertificateEligibility {
  eligible: boolean;
  reasons: string[];
  requiredLessonsTotal: number;
  requiredLessonsCompleted: number;
  assessmentsTotal: number;
  assessmentsPassed: number;
  assignmentsTotal: number;
  assignmentsPassed: number;
  finalScorePct: number;
}

export function evaluateCertificateEligibility(
  db: DatabaseSync,
  userId: string,
  courseId: string
): CertificateEligibility {
  const course = db
    .prepare(`SELECT id, title, pass_threshold_pct FROM courses WHERE id = ?`)
    .get(courseId) as { id: string; title: string; pass_threshold_pct: number } | undefined;

  if (!course) {
    throw new DomainError(404, 'COURSE_NOT_FOUND', 'Course does not exist.');
  }

  const enrollment = db
    .prepare(`SELECT id, status, payment_status FROM enrollments WHERE user_id = ? AND course_id = ?`)
    .get(userId, courseId) as { id: string; status: string; payment_status: string } | undefined;

  const reasons: string[] = [];
  if (!enrollment || enrollment.status === 'dropped' || enrollment.payment_status === 'pending') {
    reasons.push('Active paid/confirmed enrollment in this course is required.');
  }

  const requiredLessons = db
    .prepare(`SELECT id FROM lessons WHERE course_id = ? AND is_required = 1`)
    .all(courseId) as Array<{ id: string }>;

  const completedRows = db
    .prepare(
      `SELECT lesson_id FROM lesson_progress
       WHERE user_id = ? AND course_id = ? AND status = 'completed'`
    )
    .all(userId, courseId) as Array<{ lesson_id: string }>;
  const completedSet = new Set(completedRows.map((r) => r.lesson_id));
  const requiredLessonsCompleted = requiredLessons.filter((l) => completedSet.has(l.id)).length;

  if (requiredLessonsCompleted < requiredLessons.length) {
    reasons.push(
      `Complete all required lessons (${requiredLessonsCompleted}/${requiredLessons.length} completed).`
    );
  }

  const assessments = db
    .prepare(`SELECT id, title, pass_score_pct FROM assessments WHERE course_id = ?`)
    .all(courseId) as Array<{ id: string; title: string; pass_score_pct: number }>;

  let assessmentsPassed = 0;
  const scoreComponents: number[] = [];

  for (const a of assessments) {
    const bestAttempt = db
      .prepare(
        `SELECT MAX(score_pct) as best_score
         FROM assessment_attempts
         WHERE user_id = ? AND assessment_id = ? AND status IN ('graded', 're_evaluated')`
      )
      .get(userId, a.id) as { best_score: number | null } | undefined;

    const best = bestAttempt?.best_score ?? null;
    if (best !== null && best >= a.pass_score_pct) {
      assessmentsPassed += 1;
      scoreComponents.push(best);
    } else {
      reasons.push(
        `Pass assessment "${a.title}" (minimum ${a.pass_score_pct}%, current best: ${best !== null ? `${best}%` : 'no graded attempt'}).`
      );
    }
  }

  const assignments = db
    .prepare(`SELECT id, title, max_points FROM assignments WHERE course_id = ?`)
    .all(courseId) as Array<{ id: string; title: string; max_points: number }>;

  let assignmentsPassed = 0;
  for (const asg of assignments) {
    const latestGraded = db
      .prepare(
        `SELECT score_points
         FROM submissions
         WHERE user_id = ? AND assignment_id = ? AND status = 'graded'
         ORDER BY graded_at DESC LIMIT 1`
      )
      .get(userId, asg.id) as { score_points: number | null } | undefined;

    const pct =
      latestGraded && latestGraded.score_points !== null
        ? Math.round((latestGraded.score_points / asg.max_points) * 10000) / 100
        : null;

    if (pct !== null && pct >= course.pass_threshold_pct) {
      assignmentsPassed += 1;
      scoreComponents.push(pct);
    } else {
      reasons.push(
        `Earn at least ${course.pass_threshold_pct}% on assignment "${asg.title}" (current: ${pct !== null ? `${pct}%` : 'not graded'}).`
      );
    }
  }

  const finalScorePct =
    scoreComponents.length > 0
      ? Math.round((scoreComponents.reduce((acc, v) => acc + v, 0) / scoreComponents.length) * 100) / 100
      : requiredLessons.length > 0 && requiredLessonsCompleted === requiredLessons.length
      ? 100
      : 0;

  return {
    eligible: reasons.length === 0,
    reasons,
    requiredLessonsTotal: requiredLessons.length,
    requiredLessonsCompleted,
    assessmentsTotal: assessments.length,
    assessmentsPassed,
    assignmentsTotal: assignments.length,
    assignmentsPassed,
    finalScorePct,
  };
}

export function generateVerificationHash(payload: {
  certificateCode: string;
  userId: string;
  courseId: string;
  finalScorePct: number;
  issuedAt: string;
}): string {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(
      `${payload.certificateCode}|${payload.userId}|${payload.courseId}|${payload.finalScorePct}|${payload.issuedAt}`
    )
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
}

export function parseCsvQuestions(csvText: string): Array<{
  prompt: string;
  options: string[];
  correct_option_index: number;
  points: number;
  explanation: string;
}> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new DomainError(400, 'INVALID_CSV', 'CSV must include a header row and at least one question row.');
  }

  const splitCsvRow = (row: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        if (inQuotes && row[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const parsed: Array<{
    prompt: string;
    options: string[];
    correct_option_index: number;
    points: number;
    explanation: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]);
    if (cols.length < 8) {
      throw new DomainError(
        400,
        'INVALID_CSV_ROW',
        `Row ${i + 1} expected 8 columns (prompt,option_a,option_b,option_c,option_d,correct_index,points,explanation).`
      );
    }
    const [prompt, optA, optB, optC, optD, correctIdxRaw, pointsRaw, explanation] = cols;
    const options = [optA, optB, optC, optD].filter((o) => o.length > 0);
    const correctIndex = Number(correctIdxRaw);
    const points = Number(pointsRaw);
    if (!prompt || options.length < 2) {
      throw new DomainError(400, 'INVALID_CSV_ROW', `Row ${i + 1} requires a prompt and at least 2 options.`);
    }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      throw new DomainError(400, 'INVALID_CSV_ROW', `Row ${i + 1} has out-of-range correct_index '${correctIdxRaw}'.`);
    }
    if (!Number.isFinite(points) || points <= 0) {
      throw new DomainError(400, 'INVALID_CSV_ROW', `Row ${i + 1} has invalid points '${pointsRaw}'.`);
    }
    parsed.push({
      prompt,
      options,
      correct_option_index: correctIndex,
      points,
      explanation: explanation || 'Verified against course material.',
    });
  }

  return parsed;
}

export interface CohortAnalyticsSummary {
  courseId: string;
  courseTitle: string;
  enrolledCount: number;
  completedCount: number;
  completionRatePct: number;
  averageQuizScorePct: number;
  certificatesIssued: number;
  atRiskLearners: Array<{
    userId: string;
    name: string;
    email: string;
    progressPct: number;
    bestQuizScorePct: number | null;
    riskLevel: 'HIGH' | 'MEDIUM';
    reasons: string[];
  }>;
}

export function computeCohortAnalytics(db: DatabaseSync): {
  totals: {
    totalLearners: number;
    totalEnrollments: number;
    avgCompletionRatePct: number;
    certificatesIssued: number;
    atRiskCount: number;
  };
  cohorts: CohortAnalyticsSummary[];
} {
  const courses = db
    .prepare(`SELECT id, title, pass_threshold_pct FROM courses WHERE status = 'published' ORDER BY created_at ASC`)
    .all() as Array<{ id: string; title: string; pass_threshold_pct: number }>;

  const totalLearnersRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'learner'`)
    .get() as { cnt: number };

  const totalCertsRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM certificates WHERE revoked_at IS NULL`)
    .get() as { cnt: number };

  let totalEnrollments = 0;
  let totalAtRisk = 0;
  const cohorts: CohortAnalyticsSummary[] = [];

  for (const course of courses) {
    const enrolled = db
      .prepare(
        `SELECT e.user_id, e.status, u.name, u.email
         FROM enrollments e
         JOIN users u ON u.id = e.user_id
         WHERE e.course_id = ? AND e.payment_status <> 'pending'`
      )
      .all(course.id) as Array<{ user_id: string; status: string; name: string; email: string }>;

    totalEnrollments += enrolled.length;
    const reqLessonsRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM lessons WHERE course_id = ? AND is_required = 1`)
      .get(course.id) as { cnt: number };
    const totalLessons = reqLessonsRow.cnt || 1;

    const certsRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM certificates WHERE course_id = ? AND revoked_at IS NULL`)
      .get(course.id) as { cnt: number };

    const avgQuizRow = db
      .prepare(
        `SELECT AVG(aa.score_pct) as avg_score
         FROM assessment_attempts aa
         JOIN assessments a ON a.id = aa.assessment_id
         WHERE a.course_id = ? AND aa.status IN ('graded', 're_evaluated')`
      )
      .get(course.id) as { avg_score: number | null };

    let completedCount = 0;
    const atRiskLearners: CohortAnalyticsSummary['atRiskLearners'] = [];

    for (const learner of enrolled) {
      const doneRow = db
        .prepare(
          `SELECT COUNT(*) as cnt FROM lesson_progress
           WHERE user_id = ? AND course_id = ? AND status = 'completed'`
        )
        .get(learner.user_id, course.id) as { cnt: number };
      const progressPct = Math.min(100, Math.round((doneRow.cnt / totalLessons) * 100));

      if (learner.status === 'completed' || progressPct === 100) {
        completedCount += 1;
      }

      const quizBestRow = db
        .prepare(
          `SELECT MAX(aa.score_pct) as best_score
           FROM assessment_attempts aa
           JOIN assessments a ON a.id = aa.assessment_id
           WHERE a.course_id = ? AND aa.user_id = ? AND aa.status IN ('graded', 're_evaluated')`
        )
        .get(course.id, learner.user_id) as { best_score: number | null };
      const bestQuiz = quizBestRow?.best_score ?? null;

      const reasons: string[] = [];
      if (progressPct < 40) {
        reasons.push(`Low lesson progression (${progressPct}%)`);
      }
      if (bestQuiz !== null && bestQuiz < course.pass_threshold_pct) {
        reasons.push(`Below passing score (${bestQuiz}% < ${course.pass_threshold_pct}%)`);
      }

      if (reasons.length > 0) {
        const riskLevel = reasons.length >= 2 || (bestQuiz !== null && bestQuiz < 50) ? 'HIGH' : 'MEDIUM';
        atRiskLearners.push({
          userId: learner.user_id,
          name: learner.name,
          email: learner.email,
          progressPct,
          bestQuizScorePct: bestQuiz,
          riskLevel,
          reasons,
        });
      }
    }

    totalAtRisk += atRiskLearners.length;
    cohorts.push({
      courseId: course.id,
      courseTitle: course.title,
      enrolledCount: enrolled.length,
      completedCount,
      completionRatePct: enrolled.length > 0 ? Math.round((completedCount / enrolled.length) * 100) : 0,
      averageQuizScorePct: avgQuizRow?.avg_score ? Math.round(avgQuizRow.avg_score * 10) / 10 : 0,
      certificatesIssued: certsRow.cnt,
      atRiskLearners,
    });
  }

  const avgCompletionRatePct =
    cohorts.length > 0
      ? Math.round(cohorts.reduce((sum, c) => sum + c.completionRatePct, 0) / cohorts.length)
      : 0;

  return {
    totals: {
      totalLearners: totalLearnersRow.cnt,
      totalEnrollments,
      avgCompletionRatePct,
      certificatesIssued: totalCertsRow.cnt,
      atRiskCount: totalAtRisk,
    },
    cohorts,
  };
}
