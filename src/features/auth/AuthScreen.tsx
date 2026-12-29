import { useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { signIn, signUp } from '../../lib/sync';
import { Barbell } from '../../components/Barbell';
import { Segmented } from '../../components/ui';
import { isNetworkError, useOnline } from '../../lib/online';
import { greetSir } from '../../utils/dates';

type Errors = { email?: string; password?: string };

const checkEmail = (v: string) => (!v.trim() ? 'Enter your email.' : /^\S+@\S+\.\S+$/.test(v.trim()) ? undefined : 'That email looks incomplete. It should look like name@example.com.');
const checkPassword = (v: string) => (!v ? 'Enter your password.' : v.length < 6 ? 'Passwords have at least 6 characters.' : undefined);

/** First screen when not signed in. The login is then remembered on this device. */
export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const online = useOnline();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (busy) return;
    const found: Errors = { email: checkEmail(email), password: checkPassword(password) };
    setErrors(found);
    setError(null);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();
    setBusy(true);
    setInfo(null);
    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password);
      } else {
        const r = await signUp(email.trim(), password);
        if (r.needsConfirmation) {
          setInfo('Check your inbox to confirm your email, then sign in here.');
          setMode('signin');
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setError(
        /invalid login/i.test(msg) ? 'Wrong email or password.'
        : isNetworkError(msg) ? "Couldn't reach the server. Check your connection and try again."
        : msg || "That didn't work. Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!online) {
    return (
      <div className="screen auth">
        <main className="auth__inner" role="status">
          <Barbell />
          <h1 className="auth__title">No internet</h1>
          <p className="auth__subtitle">Signing in needs a connection. Turn on wifi or mobile data and this page continues by itself. After that, LiftLog works offline.</p>
        </main>
      </div>
    );
  }

  return (
    <div className="screen auth">
      <div className="screen__scroll">
        <main className="auth__inner">
          <h1 className="auth__title">{greetSir()}</h1>
          <p className="auth__subtitle">{mode === 'signin' ? 'Sign in to LiftLog to pick up where you left off.' : 'Create your LiftLog account.'}</p>

          <form
            className="stack form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Segmented
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
                setErrors({});
              }}
              options={[
                { value: 'signin', label: 'Sign in' },
                { value: 'signup', label: 'Create account' },
              ]}
            />
            <div className="field">
              <label className="field__label" htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                ref={emailRef}
                className="input input--lg"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'auth-email-error' : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors({ ...errors, email: checkEmail(e.target.value) });
                }}
                onBlur={() => email && setErrors((x) => ({ ...x, email: checkEmail(email) }))}
              />
              {errors.email && <p id="auth-email-error" className="field__error">{errors.email}</p>}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="auth-password">Password</label>
              <div className="password-field">
                <input
                  id="auth-password"
                  ref={passwordRef}
                  className="input input--lg"
                  type={show ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'auth-password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors({ ...errors, password: checkPassword(e.target.value) });
                  }}
                  onBlur={() => password && setErrors((x) => ({ ...x, password: checkPassword(password) }))}
                />
                <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
              {errors.password && <p id="auth-password-error" className="field__error">{errors.password}</p>}
            </div>
            <div role="status">
              {error && <p className="field__error">{error}</p>}
              {info && <p className="hint">{info}</p>}
            </div>
            <button className="btn btn--primary btn--lg btn--block" aria-disabled={busy}>
              {busy ? (mode === 'signin' ? 'Signing in' : 'Creating your account') : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
          <p className="hint auth__foot">You stay signed in on this device until you sign out.</p>
        </main>
      </div>
    </div>
  );
}
