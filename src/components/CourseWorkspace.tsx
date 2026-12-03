import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  Play,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '../lib/api';
import type { CourseDetailPayload, LessonItem, SafeUser } from '../types';

interface CourseWorkspaceProps {
  courseId: string;
  user: SafeUser | null;
  onBack: () => void;
  onRequestAuth: () => void;
  onCertificateIssued: () => void;
}

export const CourseWorkspace: React.FC<CourseWorkspaceProps> = ({
  courseId,
  user,
  onBack,
  onRequestAuth,
  onCertificateIssued,
}) => {
  const [detail, setDetail] = useState<CourseDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'lessons' | 'assessments' | 'assignments' | 'certificate'>('lessons');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [streamData, setStreamData] = useState<{
    assetId: string;
    streamProtocol: string;
    durationSeconds: number;
    chapters: Array<{ timestamp: string; label: string }>;
  } | null>(null);
  const [completingLesson, setCompletingLesson] = useState(false);

  // Assessment state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizBreakdown, setQuizBreakdown] = useState<
    Array<{
      questionId: string;
      selectedIndex: number | null;
      correctIndex: number;
      isCorrect: boolean;
      pointsAwarded: number;
      explanation: string;
    }> | null
  >(null);

  // Assignment state
  const [assignmentNotes, setAssignmentNotes] = useState('');
  const [uploadedArtifact, setUploadedArtifact] = useState<{ key: string; filename: string } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [submittingAssignment, setSubmittingAssignment] = useState(false);
  const [issuingCert, setIssuingCert] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<CourseDetailPayload>(`/v1/courses/${courseId}`);
      setDetail(data);
      if (data.lessons.length > 0) {
        setSelectedLessonId((prev) => {
          if (prev && data.lessons.some((l) => l.id === prev)) return prev;
          const firstIncomplete = data.lessons.find((l) => l.status !== 'completed' && !l.locked);
          return (firstIncomplete || data.lessons[0]).id;
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load course workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [courseId, user?.id]);

  const activeLesson: LessonItem | undefined =
    detail?.lessons.find((l) => l.id === selectedLessonId) || detail?.lessons[0];

  useEffect(() => {
    setStreamData(null);
    if (activeLesson?.mediaStreamUrl && !activeLesson.locked) {
      const path = activeLesson.mediaStreamUrl.replace(/^\/api/, '');
      apiRequest<{
        assetId: string;
        streamProtocol: string;
        durationSeconds: number;
        chapters: Array<{ timestamp: string; label: string }>;
      }>(path)
        .then((res) => setStreamData(res))
        .catch(() => setStreamData(null));
    }
  }, [activeLesson?.id, activeLesson?.mediaStreamUrl]);

  const handleCompleteLesson = async (lessonId: string) => {
    if (!user) return onRequestAuth();
    setNotice(null);
    setCompletingLesson(true);
    try {
      await apiRequest(`/v1/lessons/${lessonId}/complete`, { method: 'POST' });
      await loadDetail();
      setNotice({ type: 'success', text: 'Lesson marked complete. Next sequential lesson unlocked.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Cannot complete lesson.',
      });
    } finally {
      setCompletingLesson(false);
    }
  };

  const handleSubmitQuiz = async (assessmentId: string) => {
    if (!user) return onRequestAuth();
    setNotice(null);
    setSubmittingQuiz(true);
    try {
      const res = await apiRequest<{
        attempt: { score_pct: number; attempt_number: number };
        breakdown: NonNullable<typeof quizBreakdown>;
        passed: boolean;
      }>(`/v1/assessments/${assessmentId}/attempts`, {
        method: 'POST',
        body: { answers },
        idempotencyKey: makeIdempotencyKey(`quiz-${assessmentId}`),
      });
      setQuizBreakdown(res.breakdown);
      await loadDetail();
      setNotice({
        type: res.passed ? 'success' : 'error',
        text: `Attempt #${res.attempt.attempt_number} graded: ${res.attempt.score_pct}% (${
          res.passed ? 'Passed' : 'Below passing score'
        }).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to submit assessment.',
      });
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setNotice(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('File read error'));
        reader.readAsDataURL(file);
      });
      const mimeType = (
        ['text/plain', 'text/markdown', 'application/json', 'application/pdf', 'image/png', 'image/jpeg'].includes(
          file.type
        )
          ? file.type
          : 'text/plain'
      ) as 'text/plain';

      const uploaded = await apiRequest<{ key: string; filename: string }>('/v1/storage/upload', {
        method: 'POST',
        body: { filename: file.name, mimeType, contentBase64: base64 },
      });
      setUploadedArtifact(uploaded);
      setNotice({ type: 'success', text: `Uploaded "${uploaded.filename}" to sandbox object storage.` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Artifact upload failed.',
      });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSubmitAssignment = async (assignmentId: string) => {
    if (!user) return onRequestAuth();
    setNotice(null);
    setSubmittingAssignment(true);
    try {
      await apiRequest(`/v1/assignments/${assignmentId}/submissions`, {
        method: 'POST',
        body: {
          notes: assignmentNotes,
          artifactKey: uploadedArtifact?.key,
          artifactFilename: uploadedArtifact?.filename,
        },
        idempotencyKey: makeIdempotencyKey(`sub-${assignmentId}`),
      });
      setAssignmentNotes('');
      setUploadedArtifact(null);
      await loadDetail();
      setNotice({ type: 'success', text: 'Assignment submitted for assessor rubric grading.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Submission failed.',
      });
    } finally {
      setSubmittingAssignment(false);
    }
  };

  const handleIssueCertificate = async () => {
    if (!user) return onRequestAuth();
    setNotice(null);
    setIssuingCert(true);
    try {
      await apiRequest('/v1/certificates/issue', {
        method: 'POST',
        body: { courseId },
      });
      await loadDetail();
      onCertificateIssued();
      setNotice({ type: 'success', text: 'Certificate issued and signed by server.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to issue certificate.',
      });
    } finally {
      setIssuingCert(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
        Loading course workspace...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
        <p className="text-sm text-red-600 dark:text-red-400">{error || 'Course unavailable.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const completedCount = detail.lessons.filter((l) => l.status === 'completed').length;
  const progressPct = detail.lessons.length > 0 ? Math.round((completedCount / detail.lessons.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Courses
          </button>
          <h1 className="text-xl md:text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            {detail.course.title}
          </h1>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
            <span>{detail.course.category}</span>
            <span aria-hidden="true">·</span>
            <span>Version {detail.course.version}</span>
            <span aria-hidden="true">·</span>
            <span>Pass threshold {detail.course.pass_threshold_pct}%</span>
            <span aria-hidden="true">·</span>
            <span>{completedCount}/{detail.lessons.length} lessons ({progressPct}%)</span>
          </div>
        </div>

        {/* Workspace Section Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg self-start overflow-x-auto">
          {(
            [
              { id: 'lessons', label: 'Lessons' },
              { id: 'assessments', label: `Assessments (${detail.assessments.length})` },
              { id: 'assignments', label: `Assignments (${detail.assignments.length})` },
              { id: 'certificate', label: 'Certificate' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.type === 'error'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {!detail.enrollment && user?.role === 'learner' && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-800 dark:text-amber-300 flex items-center justify-between gap-4">
          <span>
            You are previewing this syllabus. Enroll from the catalog to unlock lesson completion, assessments, and certificates.
          </span>
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg bg-amber-700 hover:bg-amber-800 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap"
          >
            Return to Catalog
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Main Interactive Stage */}
        <div className="lg:col-span-8 space-y-6">
          {activeTab === 'lessons' && activeLesson && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeLesson.content_type.toUpperCase()} · {activeLesson.duration_minutes} min
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {activeLesson.title}
                  </h2>
                </div>
                {activeLesson.status === 'completed' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Completed
                  </span>
                ) : activeLesson.locked ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <Lock className="w-4 h-4" />
                    Locked
                  </span>
                ) : null}
              </div>

              {activeLesson.locked ? (
                <div className="p-10 text-center space-y-3">
                  <Lock className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Sequential Prerequisite Required
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    {activeLesson.lockReason || 'Complete the preceding required lesson to unlock this content.'}
                  </p>
                </div>
              ) : (
                <div className="p-6 space-y-6">
                  {activeLesson.content_type === 'video' && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center">
                            <Play className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-sm font-medium">{activeLesson.title}</div>
                            <div className="text-xs text-slate-400 font-mono">
                              {streamData
                                ? `Signed Stream Verified · ${streamData.streamProtocol}`
                                : 'Enroll to verify signed stream access'}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {activeLesson.duration_minutes}:00
                        </span>
                      </div>

                      {streamData && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                          {streamData.chapters.map((ch) => (
                            <div
                              key={ch.timestamp}
                              className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-xs"
                            >
                              <div className="font-mono text-sky-400 tabular-nums">{ch.timestamp}</div>
                              <div className="text-slate-300 mt-0.5">{ch.label}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {activeLesson.body_markdown}
                  </div>

                  {detail.enrollment && activeLesson.status !== 'completed' && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end">
                      <button
                        type="button"
                        disabled={completingLesson}
                        onClick={() => handleCompleteLesson(activeLesson.id)}
                        className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-sm px-5 py-2.5 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {completingLesson ? 'Recording Progress...' : 'Mark Lesson Complete'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'assessments' && (
            <div className="space-y-6">
              {detail.assessments.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  No assessments configured for this course yet.
                </div>
              ) : (
                detail.assessments.map((asmt) => {
                  const attemptsUsed = asmt.attempts.length;
                  const attemptsRemaining = Math.max(0, asmt.max_attempts - attemptsUsed);

                  return (
                    <div
                      key={asmt.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                            {asmt.title}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            Version {asmt.version} · Pass score {asmt.pass_score_pct}% · Attempts used {attemptsUsed}/{asmt.max_attempts}
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {attemptsRemaining} attempt(s) remaining
                        </span>
                      </div>

                      <div className="space-y-5">
                        {asmt.questions.map((q, idx) => {
                          const breakdownItem = quizBreakdown?.find((b) => b.questionId === q.id);
                          return (
                            <div key={q.id} className="space-y-2.5">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {idx + 1}. {q.prompt}{' '}
                                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  ({q.points} pts)
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-2">
                                {q.options.map((opt, optIdx) => {
                                  const selected = answers[q.id] === optIdx;
                                  return (
                                    <label
                                      key={optIdx}
                                      className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm cursor-pointer transition-colors ${
                                        selected
                                          ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 text-slate-900 dark:text-slate-100'
                                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`q-${q.id}`}
                                        checked={selected}
                                        onChange={() =>
                                          setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                        }
                                        className="accent-sky-600"
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              {breakdownItem && (
                                <p
                                  className={`text-xs ${
                                    breakdownItem.isCorrect
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {breakdownItem.isCorrect ? 'Correct' : 'Incorrect'} — {breakdownItem.explanation}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Graded deterministically on the server with atomic attempt locking.
                        </span>
                        <button
                          type="button"
                          disabled={submittingQuiz || attemptsRemaining === 0 || !detail.enrollment}
                          onClick={() => handleSubmitQuiz(asmt.id)}
                          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-sm px-5 py-2 transition-colors disabled:opacity-50"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          {submittingQuiz ? 'Grading...' : 'Submit Attempt'}
                        </button>
                      </div>

                      {asmt.attempts.length > 0 && (
                        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                            Attempt History
                          </h3>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                                <tr>
                                  <th className="py-2 pr-4 font-medium">Attempt</th>
                                  <th className="py-2 pr-4 font-medium">Score</th>
                                  <th className="py-2 pr-4 font-medium">Status</th>
                                  <th className="py-2 font-medium">Feedback</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {asmt.attempts.map((att) => (
                                  <tr key={att.id}>
                                    <td className="py-2 pr-4 font-mono tabular-nums">#{att.attempt_number}</td>
                                    <td className="py-2 pr-4 font-mono tabular-nums font-semibold">
                                      {att.score_pct}% ({att.points_earned}/{att.points_possible})
                                    </td>
                                    <td className="py-2 pr-4 capitalize">{att.status.replace('_', ' ')}</td>
                                    <td className="py-2 text-slate-600 dark:text-slate-400">{att.feedback}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'assignments' && (
            <div className="space-y-6">
              {detail.assignments.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  No assignments in this course.
                </div>
              ) : (
                detail.assignments.map((asgn) => (
                  <div
                    key={asgn.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
                  >
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{asgn.title}</h2>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{asgn.instructions}</p>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        Grading Rubric ({asgn.max_points} pts total)
                      </h3>
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="px-3 py-2 font-medium">Criterion</th>
                              <th className="px-3 py-2 font-medium">Expectation</th>
                              <th className="px-3 py-2 font-medium text-right">Max</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {asgn.rubric.map((crit) => (
                              <tr key={crit.id}>
                                <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                                  {crit.label}
                                </td>
                                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                                  {crit.description}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-right">
                                  {crit.maxPoints}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {detail.enrollment && (
                      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Submission Notes &amp; Architecture Summary
                        </label>
                        <textarea
                          rows={4}
                          value={assignmentNotes}
                          onChange={(e) => setAssignmentNotes(e.target.value)}
                          placeholder="Describe your implementation, transaction boundaries, and trade-offs..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingFile
                                ? 'Uploading...'
                                : uploadedArtifact
                                ? `Attached: ${uploadedArtifact.filename}`
                                : 'Attach Artifact (TXT/MD/PDF/PNG)'}
                            </span>
                            <input
                              type="file"
                              onChange={handleFileUpload}
                              className="hidden"
                              accept=".txt,.md,.json,.pdf,.png,.jpg,.jpeg"
                            />
                          </label>

                          <button
                            type="button"
                            disabled={submittingAssignment || assignmentNotes.trim().length < 10}
                            onClick={() => handleSubmitAssignment(asgn.id)}
                            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-xs px-4 py-2 transition-colors disabled:opacity-50"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {submittingAssignment ? 'Submitting...' : 'Submit Assignment'}
                          </button>
                        </div>
                      </div>
                    )}

                    {asgn.submissions.length > 0 && (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Your Submissions
                        </h3>
                        {asgn.submissions.map((sub) => (
                          <div
                            key={sub.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between font-medium">
                              <span className="capitalize">Status: {sub.status.replace('_', ' ')}</span>
                              <span className="font-mono tabular-nums">
                                {sub.score_points !== null ? `${sub.score_points}/${asgn.max_points} pts` : 'Pending Review'}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">{sub.notes}</p>
                            {sub.feedback && (
                              <p className="text-emerald-700 dark:text-emerald-400 pt-1">
                                Assessor Feedback: {sub.feedback}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'certificate' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Server-Verified Certificate Eligibility
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Certificates are issued exclusively after the backend verifies all required lessons, passing assessments, and graded assignments.
                </p>
              </div>

              {detail.certificate ? (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                    <Award className="w-5 h-5" />
                    Certificate Issued &amp; Active
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-2">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Verification Code</div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {detail.certificate.certificate_code}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Final Score</div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {detail.certificate.final_score_pct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">HMAC Digest</div>
                      <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                        {detail.certificate.verification_hash}
                      </div>
                    </div>
                  </div>
                </div>
              ) : detail.eligibility ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Required Lessons</div>
                      <div className="mt-1 text-lg font-semibold font-mono tabular-nums">
                        {detail.eligibility.requiredLessonsCompleted}/{detail.eligibility.requiredLessonsTotal}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Assessments Passed</div>
                      <div className="mt-1 text-lg font-semibold font-mono tabular-nums">
                        {detail.eligibility.assessmentsPassed}/{detail.eligibility.assessmentsTotal}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Assignments Passed</div>
                      <div className="mt-1 text-lg font-semibold font-mono tabular-nums">
                        {detail.eligibility.assignmentsPassed}/{detail.eligibility.assignmentsTotal}
                      </div>
                    </div>
                  </div>

                  {detail.eligibility.reasons.length > 0 && (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4" />
                        Remaining Requirements
                      </div>
                      <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-400 space-y-1">
                        {detail.eligibility.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={issuingCert || !detail.eligibility.eligible}
                      onClick={handleIssueCertificate}
                      className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-sm px-5 py-2.5 transition-colors disabled:opacity-50"
                    >
                      <Award className="w-4 h-4" />
                      {issuingCert ? 'Verifying & Issuing...' : 'Issue Official Certificate'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Sign in to inspect your certificate eligibility.</p>
              )}
            </div>
          )}
        </div>

        {/* Right Rail: Sequential Course Hierarchy */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Course Syllabus &amp; Locks
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Required lessons unlock sequentially on the server.
            </p>
          </div>

          <div className="space-y-5">
            {detail.topics.map((topic) => {
              const topicLessons = detail.lessons.filter((l) => l.topic_id === topic.id);
              return (
                <div key={topic.id} className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {topic.title}
                  </div>
                  <div className="space-y-1.5">
                    {topicLessons.map((lesson) => {
                      const isActive = activeLesson?.id === lesson.id && activeTab === 'lessons';
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => {
                            setSelectedLessonId(lesson.id);
                            setActiveTab('lessons');
                          }}
                          className={`w-full flex items-center justify-between gap-2 text-left rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                            isActive
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">{lesson.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {lesson.content_type} · {lesson.duration_minutes} min
                            </div>
                          </div>
                          {lesson.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : lesson.locked ? (
                            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
