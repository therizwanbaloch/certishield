import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest, setAuthToken, validateEmailClient } from '../lib/api';
import type { AuthUser, Organization } from '../types';
import { AdminConsole } from './AdminConsole';
import { BrandLogo } from './BrandLogo';

interface AdminAccessPortalProps {
  user: AuthUser | null;
  onAuthenticated: (payload: {
    token: string;
    user: AuthUser;
    organization: Organization | null;
  }) => void;
  onSignOut: () => void;
  onReturnPublic: () => void;
}

export function AdminAccessPortal({
  user,
  onAuthenticated,
  onSignOut,
  onReturnPublic,
}: AdminAccessPortalProps) {
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [requiresPasscode, setRequiresPasscode] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ needsAdminSetup: boolean; requiresPasscode: boolean }>('/auth/bootstrap-status')
      .then((res) => {
        setNeedsAdminSetup(res.needsAdminSetup);
        setRequiresPasscode(res.requiresPasscode);
      })
      .catch(() => {})
      .finally(() => setCheckingStatus(false));
  }, []);

  const handleAdminSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateEmailClient(email);
    if (!check.valid) {
      setError(check.error || 'Enter a valid administrator email.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization: Organization | null;
      }>('/auth/login', {
        method: 'POST',
        body: {
          email: check.normalized,
          password,
          portalScope: 'admin',
        },
      });
      setAuthToken(res.token, 'admin');
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateEmailClient(email);
    if (!check.valid) {
      setError(check.error || 'Enter a valid administrator email.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization: Organization | null;
      }>('/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          fullName,
          email: check.normalized,
          password,
          passcode,
        },
      });
      setAuthToken(res.token, 'admin');
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim System Administrator seat.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onReturnPublic}
              aria-label="Return to CertiShield homepage"
              className="cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <BrandLogo />
            </button>
            <span className="text-xs font-medium text-slate-500">Governance Access</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onReturnPublic}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Public Registry</span>
            </button>
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">
        {user && user.role === 'System Administrator' ? (
          <AdminConsole user={user} />
        ) : user ? (
          <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
            <Lock className="mx-auto h-10 w-10 text-red-700" />
            <h1 className="text-xl font-bold text-slate-950">Administrator Privileges Required</h1>
            <p className="text-sm text-slate-600">
              You are currently signed in as {user.role}. Sign out before authenticating with a
              System Administrator account.
            </p>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white"
            >
              Sign Out Current Session
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-md px-4 py-16">
            <div className="rounded-2xl border border-slate-200 bg-white p-8 space-y-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  {needsAdminSetup ? (
                    <KeyRound className="h-5 w-5" />
                  ) : (
                    <ShieldCheck className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-950">
                    {needsAdminSetup
                      ? 'Initialize System Administrator'
                      : 'System Administrator Sign In'}
                  </h1>
                  <p className="text-xs text-slate-500">
                    Restricted governance access. Not listed on public navigation.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
                >
                  {error}
                </div>
              )}

              {checkingStatus ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Checking governance status...
                </p>
              ) : needsAdminSetup ? (
                <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Administrator Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Registry Governance Lead"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Administrator Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@certishield.org"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password (min 8 chars, letters + numbers)
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  {requiresPasscode && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Environment Passcode
                      </label>
                      <input
                        type="password"
                        required
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="SYSTEM_ADMIN_PASSCODE"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                      />
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? 'Configuring...' : 'Claim System Administrator Seat'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminSignIn} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Administrator Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@certishield.org"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? 'Authenticating...' : 'Sign In to Admin Console'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
