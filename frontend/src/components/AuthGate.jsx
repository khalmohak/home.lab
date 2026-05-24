import React from 'react';
import { authApi } from '../services/index.js';
import { LoginPage } from '../pages/LoginPage.jsx';
import { Loader2 } from 'lucide-react';

// Decides whether the app or the LoginPage gets rendered. Three states:
//   loading  — first check still in flight
//   open     — auth not configured OR a valid token is in localStorage
//   locked   — auth required and we don't (yet) have a session
export function AuthGate({ children }) {
  const [state, setState] = React.useState('loading');
  const [username, setUsername] = React.useState(null);

  const recheck = React.useCallback(async () => {
    try {
      const status = await authApi.status();
      setUsername(status.username);
      if (!status.required) { setState('open'); return; }
      // Auth required — do we already have a token? If so, try a protected
      // call to verify it; if 401, the client wipes it and dispatches an event.
      if (!authApi.getToken()) { setState('locked'); return; }
      // Probe with a cheap protected endpoint.
      try { await fetchProtectedProbe(); setState('open'); }
      catch { setState('locked'); }
    } catch (err) {
      // Backend totally unreachable — show a minimal error overlay rather
      // than locking the user out.
      setState('error');
    }
  }, []);

  React.useEffect(() => { recheck(); }, [recheck]);

  React.useEffect(() => {
    // The HTTP client wipes the token on 401 and fires this. Boot to login.
    const onUnauth = () => setState('locked');
    window.addEventListener('homelab:unauthorized', onUnauth);
    return () => window.removeEventListener('homelab:unauthorized', onUnauth);
  }, []);

  if (state === 'loading') return <Splash />;
  if (state === 'error')   return <Splash message="backend unreachable — is homelab-backend running?" tone="error" />;
  if (state === 'locked')  return <LoginPage prefillUsername={username} onSuccess={recheck} />;
  return children;
}

function Splash({ message, tone = 'default' }) {
  return (
    <div className="min-h-screen w-full grid place-items-center bg-bg">
      <div className="flex flex-col items-center gap-3">
        <Loader2 size={20} className="text-info animate-spin" />
        {message && (
          <div className={tone === 'error' ? 'font-mono text-xs text-down' : 'font-mono text-xs text-text-dim'}>
            {message}
          </div>
        )}
      </div>
    </div>
  );
}

// Tiny indirection so we can mock in dev later. /system is always safe to
// hit (returns JSON) — used as the "probe" for token validity.
async function fetchProtectedProbe() {
  const { systemApi } = await import('../services/index.js');
  await systemApi.snapshot();
}
