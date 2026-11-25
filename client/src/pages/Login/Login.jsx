import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Logo } from '../../assets/Logo.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { sendRegistrationCode } from '../../services/authApi.js';
import './Login.css';

export default function LoginPage() {
  const { user, signIn, signUp, signOut } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [accountType, setAccountType] = useState('student');
  const [form, setForm] = useState({ name: '', email: '', password: '', mobileNumber: '', otp: '' });
  const [error, setError] = useState('');
  const [otpMessage, setOtpMessage] = useState('');
  const [otpSentFor, setOtpSentFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (user?.role === 'admin') window.location.replace('/admin.html');
  }, [user]);

  if (user?.role === 'admin') return null;
  if (user) return <Navigate to="/portal/calendar" replace />;

  const requestOtp = async () => {
    setError('');
    setOtpMessage('');
    if (!form.email.trim() || !form.mobileNumber.trim()) {
      setError('Enter your college email and mobile number first.');
      return;
    }
    setOtpBusy(true);
    try {
      const result = await sendRegistrationCode(form.email.trim(), form.mobileNumber.trim());
      setOtpSentFor(form.mobileNumber.trim());
      setForm((current) => ({ ...current, otp: '' }));
      setOtpMessage(result.delivery === 'console'
        ? `Local demo code: ${result.demoCode}. It expires in 5 minutes.`
        : 'Verification code sent by SMS. It expires after 10 minutes.');
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const signedIn = mode === 'register'
        ? await signUp(form.name.trim(), form.email.trim(), form.password, form.mobileNumber.trim(), form.otp.trim())
        : await signIn(form.email.trim(), form.password);
      if (signedIn.role !== accountType) {
        await signOut();
        throw new Error(`This account is registered as ${signedIn.role}. Choose ${signedIn.role} to sign in.`);
      }
      if (signedIn.role === 'admin') window.location.assign('/admin.html');
      else navigate('/portal/calendar', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const chooseAccountType = (type) => {
    setAccountType(type);
    setMode('login');
    setError('');
  };

  return (
    <main className={`oc-login oc-login--${accountType}`}>
      <section className="oc-login__pitch">
        <Logo height={52} onDark />
        <h1>Every round. Every deadline. Before it is too late.</h1>
        <p>
          OnCampus keeps your placement calendar in step with where you actually are in each
          company's process, and reminds you a day and two hours before anything that matters.
        </p>
      </section>

      <section className="oc-login__panel">
        <form className="oc-login__form" onSubmit={submit}>
          <div className="oc-login__role-switch" role="tablist" aria-label="Choose account type">
            <span className={`oc-login__role-thumb oc-login__role-thumb--${accountType}`} aria-hidden="true" />
            <button type="button" role="tab" aria-selected={accountType === 'student'}
              className={accountType === 'student' ? 'is-active' : ''} onClick={() => chooseAccountType('student')}>Student</button>
            <button type="button" role="tab" aria-selected={accountType === 'admin'}
              className={accountType === 'admin' ? 'is-active' : ''} onClick={() => chooseAccountType('admin')}>Admin</button>
          </div>
          <div className="oc-login__heading" key={`${accountType}-${mode}`}>
            <span className="oc-login__eyebrow">{accountType === 'student' ? 'STUDENT PORTAL' : 'PLACEMENT CELL'}</span>
            <h2>{mode === 'login' ? `${accountType === 'student' ? 'Student' : 'Admin'} sign in` : 'Create your account'}</h2>
          </div>
          <p className="oc-login__sub">
            {mode === 'login' ? (accountType === 'student' ? 'Use your college email to continue to your placement portal.' : 'Sign in with your placement administrator account.') : 'Use your college email so the placement cell can match you to drives.'}
          </p>

          {mode === 'register' && (
            <>
              <label htmlFor="name">Full name</label>
              <input id="name" type="text" autoComplete="name" required value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </>
          )}

          <label htmlFor="email">College email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />

          {mode === 'register' && <>
            <label htmlFor="mobileNumber">Mobile number</label>
            <div className="oc-login__otp-row">
              <input id="mobileNumber" type="tel" autoComplete="tel" inputMode="tel" required
                placeholder="+919876543210" value={form.mobileNumber}
                onChange={(e) => {
                  const mobileNumber = e.target.value;
                  setForm({ ...form, mobileNumber, otp: mobileNumber === otpSentFor ? form.otp : '' });
                  if (mobileNumber !== otpSentFor) { setOtpSentFor(''); setOtpMessage(''); }
                }} />
              <button className="oc-login__otp-button" type="button" onClick={requestOtp} disabled={otpBusy || busy}>
                {otpBusy ? 'Sending…' : otpSentFor ? 'Resend code' : 'Send code'}
              </button>
            </div>
            <label htmlFor="otp">SMS verification code</label>
            <input id="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,10}"
              maxLength={10} required value={form.otp}
              onChange={(e) => setForm({ ...form, otp: e.target.value.replace(/\D/g, '') })} />
            {otpMessage && <p className="oc-login__otp-message" role="status">{otpMessage}</p>}
          </>}

          <label htmlFor="password">Password</label>
          <div className="oc-login__password-wrap">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 8 : undefined}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <button type="button" className="oc-login__password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
                <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" stroke="currentColor" strokeWidth="1.7" />
                <circle cx="12" cy="12" r="2.7" stroke="currentColor" strokeWidth="1.7" />
                {showPassword && <path d="m4 4 16 16" stroke="currentColor" strokeWidth="1.7" />}
              </svg>
            </button>
          </div>

          {error && <p className="oc-login__error" role="alert">{error}</p>}

          <button type="submit" className="oc-btn oc-btn--primary oc-login__submit" disabled={busy || otpBusy || (mode === 'register' && otpSentFor !== form.mobileNumber.trim())}>
            {busy ? 'Please wait' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>

          {accountType === 'student' && <p className="oc-login__switch">
            {mode === 'login' ? 'New to OnCampus?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>}

        </form>
      </section>
    </main>
  );
}
