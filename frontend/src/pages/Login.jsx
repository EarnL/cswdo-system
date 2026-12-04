import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';
import ThemeToggle from '../components/ThemeProvider';
import { LoadingSpinner } from '../components/LoadingState';
import { clearStoredSession } from '../utils/authSession';

const REMEMBERED_USERNAME_KEY = 'cswdo_remembered_username';

function Login() {
  const navigate = useNavigate();
  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem(REMEMBERED_USERNAME_KEY) || ''; }
    catch { return ''; }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(() => {
    try { return Boolean(localStorage.getItem(REMEMBERED_USERNAME_KEY)); }
    catch { return false; }
  });
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [error, setError] = useState('');
  const [loginStatus, setLoginStatus] = useState('');

  const redirectBasedOnRole = (role) => {
    const destination = {
      admin: '/admin',
      staff: '/staff',
      cdw: '/cdw',
      cho: '/cho',
      planning: '/planning',
      city_planning: '/planning',
    }[role];
    if (destination) navigate(destination, { replace: true });
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setLoginStatus('Logging in...');

    try {
      clearStoredSession();

      const trimmedUsername = username.trim();
      const res = await api.post('/token/', { username: trimmedUsername, password });
      setLoginStatus('Redirecting...');

      localStorage.setItem('access', res.data.access);
      localStorage.setItem('refresh', res.data.refresh);
      localStorage.setItem('role', res.data.role);
      localStorage.setItem('username', res.data.username || trimmedUsername);

      try {
        if (remember && trimmedUsername) {
          localStorage.setItem(REMEMBERED_USERNAME_KEY, trimmedUsername);
        } else {
          localStorage.removeItem(REMEMBERED_USERNAME_KEY);
        }
      } catch {
        // Ignore storage errors if quota/privacy mode blocks writes.
      }

      if (res.data.role === 'cdw' && res.data.selected_barangay) {
        localStorage.setItem('selected_barangay_id', res.data.selected_barangay.id);
        localStorage.setItem('selected_barangay_name', res.data.selected_barangay.name);
      }

      window.dispatchEvent(new Event('cswdo-account-change'));
      redirectBasedOnRole(res.data.role);
    } catch (err) {
      console.error('Login failed:', err.response?.status, err.response?.data || err.message);
      setLoginStatus('');

      if (!err.response) {
        setError('The app cannot reach the server. Please try again in a moment.');
        return;
      }

      const details = err.response.data;
      const backendMessage =
        details?.detail ||
        details?.non_field_errors?.[0] ||
        details?.username?.[0] ||
        details?.password?.[0];

      setError(backendMessage || `Login failed with server status ${err.response.status}.`);
    }
  };

  const isLoggingIn = Boolean(loginStatus);

  return (
    <div className="login-stage flex min-h-screen flex-col overflow-hidden bg-slate-100">
      <div className="login-office-grid" />
      <div className="login-civic-band" />

      <main className="relative z-10 mx-auto grid min-h-screen w-full max-w-6xl items-center gap-0 px-4 py-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <section className="login-reveal relative overflow-hidden rounded-t-xl border border-[#c8d8e8] bg-brand-navy shadow-[0_28px_90px_-50px_rgba(15,23,42,0.75)] lg:min-h-[540px] lg:rounded-l-xl lg:rounded-r-none">
          <div className="login-panel-grid opacity-30" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(255,255,255,0.18),transparent_36%),linear-gradient(145deg,#143a7a_0%,#0f2a5c_50%,#071850_100%)]" />
          <div className="absolute inset-x-0 top-0 h-1 bg-brand-gold" />

          <div className="relative flex min-h-[320px] flex-col justify-between p-6 text-white sm:p-8 lg:min-h-[540px] lg:p-10">
            <div className="flex items-center gap-3 border-b border-white/15 pb-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white p-1.5 shadow-lg">
                <img src="/cswdo_logo.png" alt="CSWDO Lucena City logo" className="h-full w-full object-contain" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-100">CSWDO Lucena City</p>
                <p className="text-base font-bold text-white">City Government of Lucena</p>
              </div>
            </div>

            <div className="my-6 space-y-4">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-sky-100">
                Early Childhood Care &amp; Development Portal
              </p>
              <h1 className="text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
                Secure welfare records &amp; planning portal
              </h1>
              <p className="max-w-md text-sm leading-relaxed text-sky-100/85">
                Unified workspace for Child Development Workers, CSWDO staff, City Health Office, and City Planning.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {['CDC Records', 'Monitoring Reports', 'Service Planning'].map((item) => (
                <div key={item} className="rounded-lg border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-sky-50 backdrop-blur">
                  {item}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="login-reveal login-reveal-delay flex flex-col justify-center rounded-b-xl border border-[#d8e5f1] bg-white/96 p-5 shadow-[0_28px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur lg:min-h-[540px] lg:rounded-l-none lg:rounded-r-xl sm:p-8">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-5 flex items-center justify-between gap-3">
              <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-brand-navy">
                &larr; Back to Public Map
              </Link>
              <ThemeToggle />
            </div>
            <div className="mb-6 border-b border-slate-200 pb-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-hover">Secure Access</p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Sign in to CSWDO</h2>
                </div>
                <span className="hidden rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-brand-navy sm:inline-flex">
                  Staff Portal
                </span>
              </div>
            </div>

            {error ? <div className="lgu-alert-error mb-5" role="alert">{error}</div> : null}

            <form onSubmit={handleLogin} className="space-y-4">
              <label className="group block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Username or Email</span>
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="Enter username or email"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="login-field"
                  disabled={isLoggingIn}
                  required
                />
              </label>

              <label className="group block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="login-field pr-16"
                    disabled={isLoggingIn}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isLoggingIn}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-navy focus:ring-brand-hover"
                    disabled={isLoggingIn}
                  />
                  Remember my username
                </label>
                <button
                  type="button"
                  onClick={() => setShowResetHelp((prev) => !prev)}
                  aria-expanded={showResetHelp}
                  className="font-semibold text-brand-hover transition hover:text-brand-navy"
                >
                  Forgot password?
                </button>
              </div>

              {showResetHelp ? (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 text-xs leading-5 text-slate-700" role="status">
                  Password resets are managed by the CSWDO System Administrator to protect child welfare records. Please contact your CSWDO Admin office with your username to receive a temporary password.
                </div>
              ) : null}

              <button type="submit" disabled={isLoggingIn} className="login-primary-button w-full disabled:cursor-not-allowed disabled:opacity-70">
                {isLoggingIn ? (
                  <span className="inline-flex items-center gap-2">
                    <LoadingSpinner />
                    {loginStatus}
                  </span>
                ) : (
                  'Log In'
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-500">
              Accounts are issued only for verified LGU staff.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

export default Login;
