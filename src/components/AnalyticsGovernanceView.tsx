import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { CohortAnalyticsResponse, SafeUser } from '../types';

interface AnalyticsGovernanceViewProps {
  user: SafeUser;
}

interface AuditLogItem {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  actor_id: string;
  actor_name: string | null;
  actor_role: string | null;
  diff_json: string;
  request_id: string;
  created_at: string;
}

interface InvariantCheck {
  id: string;
  name: string;
  status: string;
  detail: string;
}

export const AnalyticsGovernanceView: React.FC<AnalyticsGovernanceViewProps> = ({ user }) => {
  const [analytics, setAnalytics] = useState<CohortAnalyticsResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [invariants, setInvariants] = useState<InvariantCheck[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest<CohortAnalyticsResponse>('/v1/analytics/cohorts'),
      apiRequest<{ logs: AuditLogItem[] }>('/v1/governance/audit-logs'),
    ])
      .then(([cohortData, logData]) => {
        setAnalytics(cohortData);
        setAuditLogs(logData.logs);
      })
      .finally(() => setLoading(false));
  }, [user.id]);

  const runInvariantCheck = async () => {
    try {
      const res = await apiRequest<{ checks: InvariantCheck[] }>('/v1/incidents/verify', { method: 'POST' });
      setInvariants(res.checks);
    } catch {
      setInvariants([]);
    }
  };

  if (loading || !analytics) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
        Loading cohort analytics and audit trail...
      </div>
    );
  }

  const allAtRisk = analytics.cohorts.flatMap((c) =>
    c.atRiskLearners.map((l) => ({ ...l, courseTitle: c.courseTitle }))
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Cohort Analytics &amp; Governance
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Transparent rule-based learner risk detection, course change history, and security invariant checks.
          </p>
        </div>

        {['administrator', 'instructor'].includes(user.role) && (
          <button
            type="button"
            onClick={runInvariantCheck}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Verify Security Invariants
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Learners</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">
            {analytics.totals.totalLearners}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Enrollments</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">
            {analytics.totals.totalEnrollments}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Completion</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">
            {analytics.totals.avgCompletionRatePct}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Certificates Issued</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">
            {analytics.totals.certificatesIssued}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">At-Risk Learners</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {analytics.totals.atRiskCount}
          </div>
        </div>
      </div>

      {invariants.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Server-Side Security Invariant Report
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {invariants.map((inv) => (
              <div
                key={inv.id}
                className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-semibold text-emerald-800 dark:text-emerald-300">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {inv.name}
                  </span>
                  <span className="font-mono">{inv.status}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">{inv.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cohort Breakdown Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Course Cohort Performance
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-6 py-3 font-medium">Course</th>
                <th className="px-4 py-3 font-medium text-right">Enrolled</th>
                <th className="px-4 py-3 font-medium text-right">Completed</th>
                <th className="px-4 py-3 font-medium text-right">Completion Rate</th>
                <th className="px-4 py-3 font-medium text-right">Avg Quiz Score</th>
                <th className="px-6 py-3 font-medium text-right">Certificates</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.cohorts.map((c) => (
                <tr key={c.courseId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">{c.courseTitle}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.enrolledCount}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.completedCount}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.completionRatePct}%</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.averageQuizScorePct}%</td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums">{c.certificatesIssued}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* At-Risk Learners */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Transparent At-Risk Learner Indicators
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Flagged when lesson progress is below 40% or best quiz score falls below the course pass threshold.
            </p>
          </div>
        </div>

        {allAtRisk.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">All enrolled learners are on track.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3 font-medium">Learner</th>
                  <th className="px-4 py-3 font-medium">Course</th>
                  <th className="px-4 py-3 font-medium text-right">Progress</th>
                  <th className="px-4 py-3 font-medium text-right">Best Quiz</th>
                  <th className="px-4 py-3 font-medium">Risk Tier</th>
                  <th className="px-6 py-3 font-medium">Transparent Rules Triggered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {allAtRisk.map((r, i) => (
                  <tr key={`${r.userId}-${i}`}>
                    <td className="px-6 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{r.courseTitle}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.progressPct}%</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {r.bestQuizScorePct !== null ? `${r.bestQuizScorePct}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-semibold ${
                          r.riskLevel === 'HIGH'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {r.riskLevel === 'HIGH' ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {r.riskLevel}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-slate-600 dark:text-slate-400">{r.reasons.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Governance Audit Trail */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Course &amp; Assessment Change Governance Log
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-6 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entity</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Request ID</th>
                <th className="px-6 py-3 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-6 py-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                    {log.entity_type}:{log.entity_id}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                    {log.actor_name || log.actor_id} ({log.actor_role || 'system'})
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400">{log.request_id}</td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
