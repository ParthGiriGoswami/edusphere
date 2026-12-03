import React, { useEffect, useState } from 'react';
import { Award, Printer, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { CertificateRecord, SafeUser } from '../types';

interface CertificatesViewProps {
  user: SafeUser | null;
  onRequestAuth: () => void;
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({ user, onRequestAuth }) => {
  const [certs, setCerts] = useState<CertificateRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [verifyCode, setVerifyCode] = useState('EDU-2026-FS01');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    certificate: CertificateRecord;
  } | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setCerts([]);
      return;
    }
    setLoading(true);
    apiRequest<{ certificates: CertificateRecord[] }>('/v1/certificates/mine')
      .then((res) => setCerts(res.certificates))
      .catch(() => setCerts([]))
      .finally(() => setLoading(false));
  }, [user?.id]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    setVerifyResult(null);
    try {
      const res = await apiRequest<{ valid: boolean; certificate: CertificateRecord }>(
        `/v1/certificates/verify/${encodeURIComponent(verifyCode.trim())}`
      );
      setVerifyResult(res);
    } catch (err) {
      setVerifyError(err instanceof ApiError ? err.message : 'Verification failed.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Verified Certificates
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Server-authorized completion credentials signed with HMAC verification hashes.
          </p>
        </div>
        {certs.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print Credential
          </button>
        )}
      </div>

      {/* Earned Certificates */}
      {!user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in to view certificates earned under your learner profile.
          </p>
          <button
            type="button"
            onClick={onRequestAuth}
            className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 px-4 py-2 text-xs font-medium"
          >
            Sign In
          </button>
        </div>
      ) : loading ? (
        <div className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : certs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No certificates issued yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Complete all required lessons, passing assessments, and graded assignments in any enrolled course to earn your certificate.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {certs.map((cert) => (
            <div
              key={cert.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center border border-sky-200 dark:border-sky-900">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      EduSphere Official Credential · {cert.category}
                    </div>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                      {cert.course_title}
                    </h2>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Final Verified Score</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {cert.final_score_pct}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-6 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Recipient</div>
                  <div className="mt-1 font-medium text-sm text-slate-900 dark:text-slate-100">
                    {cert.learner_name || user.name}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Credential Code</div>
                  <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {cert.certificate_code}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Issued Date</div>
                  <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {new Date(cert.issued_at).toLocaleDateString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Verification Hash</div>
                  <div className="mt-1 font-mono text-slate-700 dark:text-slate-300 truncate">
                    {cert.verification_hash}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Public Verification Lookup */}
      <section className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Public Certificate Verification Registry
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify any issued EduSphere credential code against the server ledger.
          </p>
        </div>

        <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Enter credential code (e.g. EDU-2026-FS01)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-5 py-2 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap"
          >
            Verify Credential
          </button>
        </form>

        {verifyError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {verifyError}
          </div>
        )}

        {verifyResult && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              {verifyResult.valid ? 'Verified Authentic Credential' : 'Credential Revoked'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-slate-700 dark:text-slate-300">
              <div>Recipient: {verifyResult.certificate.learner_name}</div>
              <div>Course: {verifyResult.certificate.course_title}</div>
              <div className="font-mono tabular-nums">Score: {verifyResult.certificate.final_score_pct}%</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
