import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { loginOfficer, setupOfficerAccount } from '../utils/api';

interface OfficerLoginPanelProps {
  needsSetup: boolean;
  envConfigured: boolean;
  onAuthenticated: (payload: {
    token: string;
    email: string;
    officerAuth?: { needs_setup: boolean; env_configured: boolean };
  }) => void;
  onBackToCitizen: () => void;
}

export function OfficerLoginPanel({
  needsSetup,
  envConfigured,
  onAuthenticated,
  onBackToCitizen,
}: OfficerLoginPanelProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        const res = await setupOfficerAccount({ email: email.trim(), password });
        onAuthenticated({
          token: res.token,
          email: res.email,
          officerAuth: res.officer_auth,
        });
      } else {
        const res = await loginOfficer({ email: email.trim(), password });
        onAuthenticated({ token: res.token, email: res.email });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6 sm:py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-900 text-white">
            {needsSetup ? (
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Lock className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              {needsSetup ? 'Set Up Officer Login' : 'Officer Sign In'}
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              {needsSetup
                ? 'No officer account has been created yet. Set an email and password to lock the triage queue, incident clusters, and demo controls.'
                : 'Sign in to access submitted complaints, sensitive cases, and officer actions.'}
            </p>
          </div>
        </div>

        {needsSetup && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
            This first-time setup locks permanently once submitted. In production you can also override it with{' '}
            <span className="font-mono font-semibold">OFFICER_ADMIN_PASSWORD</span> in your server environment settings.
          </div>
        )}

        {error && (
          <div
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            role="alert"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="officer-email" className="block text-xs font-medium text-slate-700 mb-1">
              Officer Email
            </label>
            <input
              id="officer-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="officer@jansetu.local"
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label htmlFor="officer-password" className="block text-xs font-medium text-slate-700 mb-1">
              Password
            </label>
            <input
              id="officer-password"
              type="password"
              required
              minLength={needsSetup ? 8 : 1}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsSetup ? 'At least 8 characters' : 'Enter officer password'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="officer-password-confirm"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Confirm Password
              </label>
              <input
                id="officer-password-confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {submitting
                ? needsSetup
                  ? 'Saving Account…'
                  : 'Signing In…'
                : needsSetup
                  ? 'Create Officer Account'
                  : 'Sign In'}
            </span>
          </button>
        </form>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <button
            type="button"
            onClick={onBackToCitizen}
            className="font-medium text-slate-600 hover:text-slate-900"
          >
            ← Back to Citizen Portal
          </button>
          {envConfigured && (
            <span className="text-slate-400">Managed by server secrets</span>
          )}
        </div>
      </div>
    </div>
  );
}
