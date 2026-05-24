import React from 'react';
import { toast } from 'sonner';
import { Lock, User, Loader2, ArrowRight, Terminal } from 'lucide-react';
import { authApi } from '../services/index.js';
import { cn } from '../lib/cn.js';

// Full-screen Ubuntu-style login. Backgrounded by the same dot-grid + radial
// glow as the rest of the app for consistency.
export function LoginPage({ onSuccess, prefillUsername }) {
  const [username, setUsername] = React.useState(prefillUsername || '');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [shake, setShake] = React.useState(0);
  const passwordRef = React.useRef(null);

  React.useEffect(() => {
    // If the username is already known, jump straight to the password.
    if (prefillUsername) setTimeout(() => passwordRef.current?.focus(), 100);
  }, [prefillUsername]);

  const submit = async (e) => {
    e?.preventDefault();
    if (busy) return;
    if (!username || !password) {
      toast.error('username + password required');
      return;
    }
    setBusy(true);
    try {
      const result = await authApi.login(username, password);
      authApi.setToken(result.token);
      toast.success(`welcome back, ${result.username}`);
      onSuccess?.();
    } catch (err) {
      setShake((s) => s + 1);
      setPassword('');
      passwordRef.current?.focus();
      toast.error(err.message || 'login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid place-items-center bg-bg relative overflow-hidden">
      {/* ambient glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute top-[-20%] left-1/2 -translate-x-1/2 h-[60vh] w-[80vw] rounded-full bg-info/[0.08] blur-[120px]" />
        <div className="absolute bottom-[-30%] right-[-10%] h-[50vh] w-[60vw] rounded-full bg-up/[0.05] blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-sm px-6">
        {/* logo */}
        <div className="mb-10 flex flex-col items-center text-center">
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-border bg-surface mb-4 shadow-[0_0_40px_rgba(127,184,255,0.1)]">
            <Terminal size={24} className="text-up" strokeWidth={2} />
          </div>
          <div className="font-mono text-lg text-text-bright tracking-tight">
            home<span className="text-up">.</span>lab
          </div>
          <div className="mt-1 font-mono text-[11px] tracking-[0.18em] uppercase text-text-dimmer">
            authentication required
          </div>
        </div>

        {/* Browsers offer to save credentials only when they see a *real*
            login form: <form> with method=post, an input with name=username
            + autocomplete=username, and an input with name=password,
            type=password, autocomplete=current-password, both wired to a
            submit button. action="#" + onSubmit handles the SPA submission
            while still satisfying the heuristic. */}
        <form
          onSubmit={submit}
          method="post"
          action="#"
          key={shake}
          className={cn(
            'space-y-3 rounded-2xl border border-border bg-surface/60 backdrop-blur p-6',
            'shadow-[0_0_80px_rgba(0,0,0,0.6)]',
            shake > 0 && 'animate-[shake_0.4s_ease-in-out]',
          )}
        >
          <FormField label="username" icon={User} htmlFor="login-username">
            <input
              id="login-username"
              name="username"
              type="text"
              autoFocus={!prefillUsername}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="mohak"
              className="w-full bg-transparent font-mono text-sm text-text outline-none placeholder:text-text-dimmer"
            />
          </FormField>

          <FormField label="password" icon={Lock} htmlFor="login-password">
            <input
              ref={passwordRef}
              id="login-password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              className="w-full bg-transparent font-mono text-sm text-text outline-none placeholder:text-text-dimmer"
            />
          </FormField>

          <button
            type="submit"
            disabled={busy || !username || !password}
            className={cn(
              'mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg border',
              'border-info/40 bg-info/10 text-info hover:bg-info/15 transition-all',
              'py-2.5 font-mono text-[13px] tracking-wide disabled:opacity-40 disabled:cursor-not-allowed',
            )}
          >
            {busy
              ? <><Loader2 size={14} className="animate-spin" /> signing in…</>
              : <>sign in <ArrowRight size={14} /></>}
          </button>
        </form>

        <p className="mt-6 text-center font-mono text-[10.5px] tracking-[0.06em] text-text-dimmer">
          $ session persists for 30 days · backend restart clears all sessions
        </p>
      </div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25%      { transform: translateX(-8px); }
          75%      { transform: translateX(8px); }
        }
      `}</style>
    </div>
  );
}

function FormField({ label, icon: Icon, htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} className="block">
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-text-dimmer mb-1.5">
        {label}
      </div>
      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-bg px-3 py-2 focus-within:border-info focus-within:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all">
        <Icon size={13} className="text-text-dimmer shrink-0" />
        {children}
      </div>
    </label>
  );
}
