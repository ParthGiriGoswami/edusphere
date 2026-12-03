import React, { useEffect, useState } from 'react';
import { BookPlus, CheckSquare, FileSpreadsheet, Layers } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { CourseSummary, RubricCriterion, SafeUser } from '../types';

interface StudioViewProps {
  user: SafeUser;
  courses: CourseSummary[];
  onCoursesChanged: () => Promise<void>;
}

interface QueuedSubmission {
  id: string;
  assignment_title: string;
  course_title: string;
  learner_name: string;
  learner_email: string;
  notes: string;
  status: string;
  max_points: number;
  score_points: number | null;
  feedback: string | null;
  rubric: RubricCriterion[];
  rubricScores: Record<string, number> | null;
  submitted_at: string;
}

interface QueuedAttempt {
  id: string;
  assessment_title: string;
  course_title: string;
  learner_name: string;
  learner_email: string;
  attempt_number: number;
  status: string;
  score_pct: number;
  points_earned: number;
  points_possible: number;
  pass_score_pct: number;
  feedback: string;
  submitted_at: string;
}

const SAMPLE_CSV = `prompt,option_a,option_b,option_c,option_d,correct_index,points,explanation
"Which HTTP status code indicates an unfulfilled prerequisite?",200,403,404,500,1,20,"Server-side authorization returns 403 Forbidden when prerequisites are unmet."
"Which SQL pragma enables foreign key enforcement in SQLite?",PRAGMA wal,PRAGMA foreign_keys = ON,PRAGMA cache,PRAGMA vacuum,1,20,"SQLite requires PRAGMA foreign_keys = ON per connection."`;

export const StudioView: React.FC<StudioViewProps> = ({ user, courses, onCoursesChanged }) => {
  const canAuthor = ['instructor', 'course_author', 'administrator'].includes(user.role);
  const canGrade = ['instructor', 'assessor', 'administrator'].includes(user.role);

  const [tab, setTab] = useState<'authoring' | 'grading' | 'csv'>(canGrade && !canAuthor ? 'grading' : 'authoring');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Course creation state
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Systems Engineering');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [priceDollars, setPriceDollars] = useState('0');
  const [passThresholdPct, setPassThresholdPct] = useState('75');
  const [savingCourse, setSavingCourse] = useState(false);

  // Topic & Lesson Builder
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicSummary, setTopicSummary] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState('');
  const [courseTopics, setCourseTopics] = useState<Array<{ id: string; title: string }>>([]);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState<'video' | 'article' | 'lab'>('article');
  const [lessonDuration, setLessonDuration] = useState('15');
  const [lessonMarkdown, setLessonMarkdown] = useState('');

  // Grading Queue
  const [queue, setQueue] = useState<QueuedSubmission[]>([]);
  const [attemptQueue, setAttemptQueue] = useState<QueuedAttempt[]>([]);
  const [rubricInputs, setRubricInputs] = useState<Record<string, Record<string, number>>>({});
  const [feedbackInputs, setFeedbackInputs] = useState<Record<string, string>>({});
  const [attemptScoreInputs, setAttemptScoreInputs] = useState<Record<string, string>>({});
  const [attemptReasonInputs, setAttemptReasonInputs] = useState<Record<string, string>>({});

  // CSV Importer
  const [targetAssessmentId, setTargetAssessmentId] = useState('asmt-ds-1');
  const [csvText, setCsvText] = useState(SAMPLE_CSV);

  const loadTopicsForCourse = async (cId: string) => {
    if (!cId) return;
    try {
      const detail = await apiRequest<{ topics: Array<{ id: string; title: string }> }>(`/v1/courses/${cId}`);
      setCourseTopics(detail.topics);
      if (detail.topics.length > 0) {
        setSelectedTopicId(detail.topics[0].id);
      } else {
        setSelectedTopicId('');
      }
    } catch {
      setCourseTopics([]);
    }
  };

  const loadQueue = async () => {
    if (!canGrade) return;
    try {
      const [subRes, attRes] = await Promise.all([
        apiRequest<{ submissions: QueuedSubmission[] }>('/v1/grading/queue'),
        apiRequest<{ attempts: QueuedAttempt[] }>('/v1/grading/attempts'),
      ]);
      setQueue(subRes.submissions);
      setAttemptQueue(attRes.attempts);
      const initialScores: Record<string, Record<string, number>> = {};
      for (const s of subRes.submissions) {
        initialScores[s.id] =
          s.rubricScores ||
          Object.fromEntries(s.rubric.map((c) => [c.id, Math.round(c.maxPoints * 0.85)]));
      }
      setRubricInputs(initialScores);
      const initialAttemptScores: Record<string, string> = {};
      for (const att of attRes.attempts) {
        initialAttemptScores[att.id] = String(att.score_pct);
      }
      setAttemptScoreInputs(initialAttemptScores);
    } catch {
      setQueue([]);
      setAttemptQueue([]);
    }
  };

  useEffect(() => {
    if (selectedCourseId) loadTopicsForCourse(selectedCourseId);
  }, [selectedCourseId]);

  useEffect(() => {
    loadQueue();
  }, [user.id]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSavingCourse(true);
    try {
      const res = await apiRequest<{ course: { id: string; title: string } }>('/v1/courses', {
        method: 'POST',
        body: {
          title,
          subtitle,
          description,
          category,
          level,
          priceCents: Math.round(Number(priceDollars) * 100),
          passThresholdPct: Number(passThresholdPct),
        },
      });
      await onCoursesChanged();
      setSelectedCourseId(res.course.id);
      setTitle('');
      setSubtitle('');
      setDescription('');
      setNotice({
        type: 'success',
        text: `Draft course "${res.course.title}" created. Add topics and lessons below, then publish.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Failed to create course.' });
    } finally {
      setSavingCourse(false);
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    setNotice(null);
    try {
      await apiRequest(`/v1/courses/${selectedCourseId}/topics`, {
        method: 'POST',
        body: { title: topicTitle, summary: topicSummary },
      });
      setTopicTitle('');
      setTopicSummary('');
      await loadTopicsForCourse(selectedCourseId);
      setNotice({ type: 'success', text: 'Topic added to curriculum.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Failed to add topic.' });
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTopicId) return;
    setNotice(null);
    try {
      await apiRequest(`/v1/topics/${selectedTopicId}/lessons`, {
        method: 'POST',
        body: {
          title: lessonTitle,
          contentType: lessonType,
          durationMinutes: Number(lessonDuration),
          bodyMarkdown: lessonMarkdown,
          isRequired: true,
        },
      });
      setLessonTitle('');
      setLessonMarkdown('');
      await onCoursesChanged();
      setNotice({ type: 'success', text: 'Lesson added to topic.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Failed to add lesson.' });
    }
  };

  const handlePublishCourse = async () => {
    if (!selectedCourseId) return;
    setNotice(null);
    try {
      await apiRequest(`/v1/courses/${selectedCourseId}/publish`, { method: 'POST' });
      await onCoursesChanged();
      setNotice({ type: 'success', text: 'Course published and audit log entry recorded.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Cannot publish course.' });
    }
  };

  const handleGradeSubmission = async (subId: string) => {
    setNotice(null);
    try {
      await apiRequest(`/v1/submissions/${subId}/grade`, {
        method: 'POST',
        body: {
          rubricScores: rubricInputs[subId] || {},
          feedback: feedbackInputs[subId] || 'Graded against rubric criteria.',
        },
      });
      await loadQueue();
      setNotice({ type: 'success', text: 'Submission graded and learner notified.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Grading failed.' });
    }
  };

  const handleReevaluateAttempt = async (attemptId: string) => {
    setNotice(null);
    const score = Number(attemptScoreInputs[attemptId]);
    const reason = (attemptReasonInputs[attemptId] || '').trim();
    if (reason.length < 5) {
      setNotice({ type: 'error', text: 'Provide a re-evaluation reason (at least 5 characters).' });
      return;
    }
    try {
      await apiRequest(`/v1/attempts/${attemptId}/reevaluate`, {
        method: 'POST',
        body: { overrideScorePct: score, reason },
      });
      setAttemptReasonInputs((prev) => ({ ...prev, [attemptId]: '' }));
      await loadQueue();
      setNotice({ type: 'success', text: 'Assessment attempt re-evaluated and logged in audit trail.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'Re-evaluation failed.' });
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await apiRequest<{ importedCount: number }>(`/v1/assessments/${targetAssessmentId}/import-csv`, {
        method: 'POST',
        body: { csv: csvText },
      });
      setNotice({
        type: 'success',
        text: `Imported ${res.importedCount} validated questions and incremented assessment version.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof ApiError ? err.message : 'CSV import failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Authoring &amp; Assessment Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Build versioned courses, bulk-import validated assessments, and grade learner submissions by rubric.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg self-start">
          {canAuthor && (
            <button
              type="button"
              onClick={() => setTab('authoring')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'authoring'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <BookPlus className="w-3.5 h-3.5" />
              Course Builder
            </button>
          )}
          {canGrade && (
            <button
              type="button"
              onClick={() => setTab('grading')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'grading'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Grading Queue ({queue.filter((q) => q.status === 'submitted').length})
            </button>
          )}
          {canAuthor && (
            <button
              type="button"
              onClick={() => setTab('csv')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'csv'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV Question Import
            </button>
          )}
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

      {tab === 'authoring' && canAuthor && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create Course */}
          <form
            onSubmit={handleCreateCourse}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create New Course Draft
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Course Title</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Cloud Observability & Incident Response"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Subtitle</label>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Structured logs, request tracing, and SLA alerting."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Systems Engineering</option>
                    <option>Backend &amp; APIs</option>
                    <option>Data &amp; Analytics</option>
                    <option>Security &amp; DevOps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Level</label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Beginner</option>
                    <option>Intermediate</option>
                    <option>Advanced</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Price (USD)</label>
                  <input
                    type="number"
                    min={0}
                    value={priceDollars}
                    onChange={(e) => setPriceDollars(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Pass Threshold (%)</label>
                  <input
                    type="number"
                    min={40}
                    max={100}
                    value={passThresholdPct}
                    onChange={(e) => setPassThresholdPct(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingCourse}
              className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-xs px-4 py-2.5 disabled:opacity-50"
            >
              {savingCourse ? 'Creating Draft...' : 'Create Course Draft'}
            </button>
          </form>

          {/* Manage Hierarchy & Publish */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Curriculum Hierarchy
              </h2>
              <button
                type="button"
                onClick={handlePublishCourse}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white"
              >
                Publish Selected Course
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Target Course</label>
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.status} · v{c.version})
                  </option>
                ))}
              </select>
            </div>

            <form onSubmit={handleAddTopic} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Topic Module</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  placeholder="03. Distributed Tracing"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={topicSummary}
                  onChange={(e) => setTopicSummary(e.target.value)}
                  placeholder="Correlation IDs and OpenTelemetry"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Add Topic
              </button>
            </form>

            <form onSubmit={handleAddLesson} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add Lesson to Topic</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={selectedTopicId}
                  onChange={(e) => setSelectedTopicId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  {courseTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <select
                  value={lessonType}
                  onChange={(e) => setLessonType(e.target.value as 'video' | 'article' | 'lab')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="article">Article</option>
                  <option value="video">Video</option>
                  <option value="lab">Lab</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={lessonDuration}
                  onChange={(e) => setLessonDuration(e.target.value)}
                  placeholder="Minutes"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                placeholder="Lesson title"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                required
                minLength={10}
                value={lessonMarkdown}
                onChange={(e) => setLessonMarkdown(e.target.value)}
                placeholder="Lesson markdown content..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!selectedTopicId}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Add Lesson
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'grading' && canGrade && (
        <div className="space-y-4">
          {queue.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No assignment submissions in the grading queue.
            </div>
          ) : (
            queue.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {sub.course_title} · {sub.learner_name} ({sub.learner_email})
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {sub.assignment_title}
                    </h3>
                  </div>
                  <div className="text-xs font-mono tabular-nums">
                    {sub.status === 'graded' ? `Graded: ${sub.score_points}/${sub.max_points} pts` : 'Pending Rubric Review'}
                  </div>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 rounded-lg p-3 border border-slate-200 dark:border-slate-800">
                  {sub.notes}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {sub.rubric.map((crit) => (
                    <div key={crit.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{crit.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Max {crit.maxPoints} pts</div>
                      <input
                        type="number"
                        min={0}
                        max={crit.maxPoints}
                        value={rubricInputs[sub.id]?.[crit.id] ?? 0}
                        onChange={(e) =>
                          setRubricInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...prev[sub.id], [crit.id]: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={feedbackInputs[sub.id] ?? sub.feedback ?? ''}
                    onChange={(e) =>
                      setFeedbackInputs((prev) => ({ ...prev, [sub.id]: e.target.value }))
                    }
                    placeholder="Assessor feedback for learner..."
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleGradeSubmission(sub.id)}
                    className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-xs px-4 py-2 whitespace-nowrap"
                  >
                    {sub.status === 'graded' ? 'Update Grade' : 'Publish Rubric Grade'}
                  </button>
                </div>
              </div>
            ))
          )}

          {/* Assessment Attempts Review & Re-evaluation */}
          <div className="pt-4 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Assessment Attempts (Auto-Graded &amp; Instructor Re-evaluation)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Quiz attempts are auto-graded upon submission; instructors or assessors can adjust scores with an audited reason.
              </p>
            </div>

            {attemptQueue.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
                No learner quiz attempts recorded yet.
              </div>
            ) : (
              attemptQueue.map((att) => (
                <div
                  key={att.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {att.course_title} · {att.learner_name} ({att.learner_email})
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {att.assessment_title} · Attempt #{att.attempt_number}
                      </h3>
                    </div>
                    <div className="text-xs font-mono tabular-nums">
                      {att.score_pct}% ({att.points_earned}/{att.points_possible} pts) · {att.status.replace('_', ' ')}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">{att.feedback}</p>

                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        Override %
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={attemptScoreInputs[att.id] ?? String(att.score_pct)}
                        onChange={(e) =>
                          setAttemptScoreInputs((prev) => ({ ...prev, [att.id]: e.target.value }))
                        }
                        className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      value={attemptReasonInputs[att.id] ?? ''}
                      onChange={(e) =>
                        setAttemptReasonInputs((prev) => ({ ...prev, [att.id]: e.target.value }))
                      }
                      placeholder="Audit reason for re-evaluation (min 5 chars)..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReevaluateAttempt(att.id)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium text-xs px-4 py-1.5 whitespace-nowrap"
                    >
                      Re-evaluate Attempt
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'csv' && canAuthor && (
        <form
          onSubmit={handleCsvImport}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                CSV Assessment Question Bulk Importer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Validates 8-column question rows, increments assessment version, and logs audit history.
              </p>
            </div>
            <select
              value={targetAssessmentId}
              onChange={(e) => setTargetAssessmentId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="asmt-ds-1">Distributed Systems Quiz (asmt-ds-1)</option>
              <option value="asmt-fs-1">TypeScript &amp; RBAC Quiz (asmt-fs-1)</option>
              <option value="asmt-an-1">Learning Analytics Quiz (asmt-an-1)</option>
              <option value="asmt-sec-1">Security &amp; RCA Quiz (asmt-sec-1)</option>
            </select>
          </div>

          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-xs px-4 py-2"
            >
              Validate &amp; Import Questions
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
