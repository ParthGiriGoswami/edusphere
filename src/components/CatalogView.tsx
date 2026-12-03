import React, { useState } from 'react';
import { ArrowRight, BookOpen, CreditCard, Lock, Search, ShieldCheck, X } from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '../lib/api';
import type { CourseSummary, SafeUser } from '../types';

interface CatalogViewProps {
  courses: CourseSummary[];
  user: SafeUser | null;
  loading: boolean;
  onOpenCourse: (courseId: string) => void;
  onRefresh: () => Promise<void>;
  onRequestAuth: () => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  courses,
  user,
  loading,
  onOpenCourse,
  onRefresh,
  onRequestAuth,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [actionCourseId, setActionCourseId] = useState<string | null>(null);
  const [checkoutCourse, setCheckoutCourse] = useState<CourseSummary | null>(null);
  const [cardLast4, setCardLast4] = useState('4242');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const categories = ['All', ...Array.from(new Set(courses.map((c) => c.category)))];

  const filtered = courses.filter((c) => {
    const matchesCategory = selectedCategory === 'All' || c.category === selectedCategory;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.subtitle.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handleEnrollFree = async (course: CourseSummary) => {
    if (!user) {
      onRequestAuth();
      return;
    }
    setFeedback(null);
    setActionCourseId(course.id);
    try {
      await apiRequest('/v1/enrollments', {
        method: 'POST',
        body: { courseId: course.id },
      });
      await onRefresh();
      setFeedback({ type: 'success', text: `Enrolled in "${course.title}".` });
      onOpenCourse(course.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to enroll in course.',
      });
    } finally {
      setActionCourseId(null);
    }
  };

  const handlePaidCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutCourse) return;
    setFeedback(null);
    setActionCourseId(checkoutCourse.id);
    try {
      const res = await apiRequest<{ transactionId: string; webhookVerified: boolean }>('/v1/payments/checkout', {
        method: 'POST',
        body: { courseId: checkoutCourse.id, cardLast4 },
        idempotencyKey: makeIdempotencyKey(`pay-${checkoutCourse.id}`),
      });
      await onRefresh();
      setFeedback({
        type: 'success',
        text: `Sandbox payment ${res.transactionId} verified. Course unlocked.`,
      });
      const targetId = checkoutCourse.id;
      setCheckoutCourse(null);
      onOpenCourse(targetId);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Checkout failed.',
      });
    } finally {
      setActionCourseId(null);
    }
  };

  const enrolledCount = courses.filter((c) => c.enrollment).length;
  const completedCount = courses.filter((c) => c.enrollment?.status === 'completed').length;

  return (
    <div className="space-y-8">
      {/* Editorial Hero */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 md:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
              Engineering &amp; Technical Cohort Curriculum
            </p>
            <h1 className="text-2xl md:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Master distributed systems, typed APIs, and verified production delivery.
            </h1>
            <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Sequential topic progression, deterministic assessments, rubric-scored assignments, and cryptographically verified completion certificates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  const active = courses.find((c) => c.enrollment?.status === 'active') || courses[0];
                  if (active) onOpenCourse(active.id);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-sm px-5 py-2.5 transition-colors whitespace-nowrap"
              >
                Resume Learning
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestAuth}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-medium text-sm px-5 py-2.5 transition-colors whitespace-nowrap"
              >
                Sign In to Enroll
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 4-column metric bar */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Published Courses</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {courses.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Your Enrollments</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {user ? enrolledCount : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Completed Tracks</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {user ? completedCount : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Assessment Policy</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              70–80%
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm flex items-center justify-between ${
            feedback.type === 'error'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Category Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter courses by title or topic..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </div>

      {/* Course Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No courses match your filter.</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Clear the search query or switch category.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedCategory('All');
            }}
            className="mt-4 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((course) => {
            const isEnrolled = Boolean(course.enrollment);
            const missingPrereqs = user && !isEnrolled && !course.prerequisiteStatus.satisfied;
            const isPaid = course.price_cents > 0;

            return (
              <article
                key={course.id}
                className="group flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors hover:border-slate-300 dark:hover:border-slate-700"
              >
                <div className="aspect-[16/9] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
                  <img
                    src={course.thumbnail_url}
                    alt={course.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
                      {course.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{course.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.level}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.lessonCount} lessons ({course.totalMinutes} min)</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {isPaid ? `$${(course.price_cents / 100).toFixed(0)}` : 'Free'}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {course.subtitle}
                    </p>

                    {course.prerequisites.length > 0 && (
                      <p className="mt-3 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Prerequisite: {course.prerequisites.map((p) => p.title).join(', ')}
                          {user && !missingPrereqs ? ' (Satisfied)' : ''}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                    {isEnrolled && (
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-slate-600 dark:text-slate-400">
                            {course.enrollment?.status === 'completed' ? 'Completed' : 'In Progress'}
                          </span>
                          <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {course.progressPct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-300"
                            style={{ width: `${course.progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Lead: {course.author_name}
                      </span>

                      {isEnrolled || (user && ['instructor', 'course_author', 'assessor', 'administrator'].includes(user.role)) ? (
                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-medium px-4 py-2 transition-colors whitespace-nowrap shrink-0"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Open Workspace
                        </button>
                      ) : missingPrereqs ? (
                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium px-4 py-2 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Preview Syllabus
                        </button>
                      ) : isPaid ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) return onRequestAuth();
                            setCheckoutCourse(course);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-medium px-4 py-2 transition-colors whitespace-nowrap shrink-0"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Checkout ${(course.price_cents / 100).toFixed(0)}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={actionCourseId === course.id}
                          onClick={() => handleEnrollFree(course)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-medium px-4 py-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {actionCourseId === course.id ? 'Enrolling...' : 'Enroll Free'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Sandbox Payment Modal */}
      {checkoutCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sandbox Enrollment Checkout
              </h3>
              <button
                type="button"
                onClick={() => setCheckoutCourse(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm">
              <div className="font-medium text-slate-900 dark:text-slate-100">{checkoutCourse.title}</div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>One-time cohort seat (Sandbox)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  ${(checkoutCourse.price_cents / 100).toFixed(2)} USD
                </span>
              </div>
            </div>

            <form onSubmit={handlePaidCheckout} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Test Card Last 4 Digits (Sandbox)
                </label>
                <input
                  type="text"
                  maxLength={4}
                  pattern="\d{4}"
                  required
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Verified with server-side Idempotency-Key &amp; HMAC-SHA256 webhook signature.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCheckoutCourse(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionCourseId === checkoutCourse.id}
                  className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 px-4 py-2 text-xs font-medium disabled:opacity-50"
                >
                  {actionCourseId === checkoutCourse.id
                    ? 'Processing...'
                    : `Authorize $${(checkoutCourse.price_cents / 100).toFixed(2)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
