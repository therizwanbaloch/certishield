import { ArrowLeft, CheckCircle2, Mail, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest, setAuthToken, validateEmailClient } from '../lib/api';
import type { AuthUser, Organization, PackageTierId } from '../types';

type AuthMode = 'login' | 'register' | 'forgot';

interface AuthPortalProps {
  initialMode?: AuthMode;
  preselectedTier?: PackageTierId;
  onAuthenticated: (payload: {
    token: string;
    user: AuthUser;
    organization: Organization | null;
  }) => void;
}

export function AuthPortal({
  initialMode = 'login',
  preselectedTier = 'Growth 100',
  onAuthenticated,
}: AuthPortalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginEmailErr, setLoginEmailErr] = useState('');

  // Register + OTP state
  const [regStep, setRegStep] = useState<'details' | 'otp'>('details');
  const [orgName, setOrgName] = useState('');
  const [domain, setDomain] = useState('');
  const [country, setCountry] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regEmailErr, setRegEmailErr] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [packageTier, setPackageTier] = useState<PackageTierId>(preselectedTier);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot Password state
  const [forgotStep, setForgotStep] = useState<'email' | 'reset'>('email');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setPackageTier(preselectedTier);
  }, [preselectedTier]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const check = validateEmailClient(loginEmail);
    if (!check.valid) {
      setLoginEmailErr(check.error || 'Invalid email');
      return;
    }
    setLoginEmailErr('');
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
          password: loginPassword,
          portalScope: 'organization',
        },
      });
      setAuthToken(res.token, 'organization');
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestRegisterOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const check = validateEmailClient(regEmail);
    if (!check.valid) {
      setRegEmailErr(check.error || 'Invalid email');
      return;
    }
    setRegEmailErr('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        message: string;
        email: string;
      }>('/auth/register/request-otp', {
        method: 'POST',
        body: {
          organizationName: orgName,
          domain,
          country,
          registrationNumber: regNumber,
          fullName,
          email: check.normalized,
          password: regPassword,
          packageTier,
        },
      });
      setRegStep('otp');
      setResendCooldown(45);
      setSuccessMsg(`A 6-digit verification code has been sent to ${res.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const check = validateEmailClient(regEmail);
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization: Organization | null;
      }>('/auth/register/complete', {
        method: 'POST',
        body: {
          organizationName: orgName,
          domain,
          country,
          registrationNumber: regNumber,
          fullName,
          email: check.normalized,
          password: regPassword,
          packageTier,
          otpCode: otpCode.trim(),
        },
      });
      setAuthToken(res.token, 'organization');
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const check = validateEmailClient(forgotEmail);
    if (!check.valid) {
      setError(check.error || 'Invalid email');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>(
        '/auth/forgot-password/request-otp',
        {
          method: 'POST',
          body: { email: check.normalized },
        }
      );
      setForgotStep('reset');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request reset OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotReset = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const check = validateEmailClient(forgotEmail);
      const res = await apiRequest<{ message: string }>('/auth/forgot-password/reset', {
        method: 'POST',
        body: {
          email: check.normalized,
          otpCode: forgotOtp.trim(),
          newPassword,
        },
      });
      setSuccessMsg(res.message);
      setMode('login');
      setLoginEmail(check.normalized);
      setForgotStep('email');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Context Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Organization Issuer Portal
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-950 [text-wrap:balance]">
              Access for issuing institutions
            </h1>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Sign in to manage certificates and operators, or register your organization to apply
              for issuer access.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" />
              <div>
                <p className="font-semibold text-slate-900">Work Email Confirmation</p>
                <p className="mt-0.5 leading-relaxed">
                  New organization registrations confirm ownership via a verification code sent to
                  your institutional inbox.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 pt-3 border-t border-slate-100">
              <ShieldCheck className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" />
              <div>
                <p className="font-semibold text-slate-900">Institution Approval</p>
                <p className="mt-0.5 leading-relaxed">
                  Newly registered institutions begin in Pending review until verified for live
                  credential issuance.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth Card */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register Organization
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError('');
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'forgot'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Reset Password
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}
          {successMsg && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Organization or Operator Email
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    if (loginEmailErr) {
                      const c = validateEmailClient(e.target.value);
                      setLoginEmailErr(c.valid ? '' : c.error || '');
                    }
                  }}
                  onBlur={() => {
                    if (loginEmail.trim()) {
                      const c = validateEmailClient(loginEmail);
                      setLoginEmailErr(c.valid ? '' : c.error || '');
                    }
                  }}
                  placeholder="registrar@university.edu"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
                {loginEmailErr && (
                  <p className="mt-1 text-xs font-medium text-red-700">{loginEmailErr}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Sign In to Issuer Portal'}
              </button>
            </form>
          )}

          {mode === 'register' && regStep === 'details' && (
            <form onSubmit={handleRequestRegisterOtp} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Horizon Polytechnic"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Domain
                  </label>
                  <input
                    type="text"
                    required
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="horizon.edu"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Country / Jurisdiction
                  </label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Pakistan / United Kingdom"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Accreditation / Reg #
                  </label>
                  <input
                    type="text"
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                    placeholder="REG-2026-9941"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Administrator Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Sana Tariq"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Intended Credit Package
                  </label>
                  <select
                    value={packageTier}
                    onChange={(e) => setPackageTier(e.target.value as PackageTierId)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  >
                    <option value="Starter 20">Starter 20 (20 credits · Free Trial)</option>
                    <option value="Growth 100">Growth 100 (+100 credits · $49)</option>
                    <option value="Scale 500">Scale 500 (+500 credits · $149)</option>
                    <option value="Enterprise Unlimited">
                      Enterprise Unlimited (Unlimited · $399)
                    </option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {packageTier === 'Starter 20'
                      ? 'New organizations start with 20 free pilot certificate credits upon admin approval.'
                      : `Accounts begin on 20 free credits only. You must complete payment after sign-in to unlock ${packageTier} and issue beyond 20 certificates.`}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => {
                    setRegEmail(e.target.value);
                    const c = validateEmailClient(e.target.value);
                    setRegEmailErr(e.target.value.trim() && !c.valid ? c.error || '' : '');
                  }}
                  placeholder="admin@horizon.edu"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
                {regEmailErr && (
                  <p className="mt-1 text-xs font-medium text-red-700">{regEmailErr}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password (min 8 chars, letters + numbers)
                </label>
                <input
                  type="password"
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Sending verification code...' : 'Continue'}
              </button>
            </form>
          )}

          {mode === 'register' && regStep === 'otp' && (
            <form onSubmit={handleCompleteRegister} className="space-y-5">
              <button
                type="button"
                onClick={() => {
                  setRegStep('details');
                  setError('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Edit registration details</span>
              </button>

              <p className="text-xs text-slate-600 leading-relaxed">
                Enter the 6-digit verification code sent to{' '}
                <span className="font-semibold text-slate-900">{regEmail}</span>.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.4em] text-slate-950 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || submitting}
                  onClick={(e) => void handleRequestRegisterOtp(e as unknown as FormEvent)}
                  className="text-xs font-semibold text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline tabular-nums"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend Code'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || otpCode.length !== 6}
                  className="rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Verifying...' : 'Verify & Complete Registration'}
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && forgotStep === 'email' && (
            <form onSubmit={handleForgotRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Registered Account Email
                </label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="user@institution.edu"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Sending code...' : 'Send Reset Code'}
              </button>
            </form>
          )}

          {mode === 'forgot' && forgotStep === 'reset' && (
            <form onSubmit={handleForgotReset} className="space-y-4">
              <p className="text-xs text-slate-600">
                Check your inbox for the 6-digit password reset code sent to{' '}
                <span className="font-semibold text-slate-900">{forgotEmail}</span>.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  6-Digit Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-lg tracking-widest text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars with letters & numbers"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Updating Password...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
