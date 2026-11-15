import { useEffect, useState } from 'react';
import { apiFetch, setAuthUserId, setCsrfToken } from './api';
import './auth.css';

export interface SignedInUser { id: string; subject: string; email: string; name: string; role: 'member' | 'admin' }
interface SessionResponse { configured: boolean; authenticated: boolean; domains: string[]; user?: SignedInUser; csrf?: string }

export default function AuthGate({ children }: { children: (user: SignedInUser, logout: () => Promise<void>) => React.ReactNode }) {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch('/api/auth/session', { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Could not check your sign-in status');
      return response.json() as Promise<SessionResponse>;
    }).then((value) => { setCsrfToken(value.authenticated ? value.csrf ?? null : null); setAuthUserId(value.authenticated ? value.user?.id ?? null : null); setSession(value); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Sign-in is unavailable'); });
    const unauthorized = () => { setCsrfToken(null); setAuthUserId(null); setSession((current) => current ? { ...current, authenticated: false, user: undefined, csrf: undefined } : null); };
    window.addEventListener('unitedesk:unauthorized', unauthorized);
    return () => { controller.abort(); window.removeEventListener('unitedesk:unauthorized', unauthorized); };
  }, []);

  async function logout() {
    const response = await apiFetch('/api/auth/logout', { method: 'POST' });
    if (!response.ok) { setError('Could not sign out. Please try again.'); return; }
    setCsrfToken(null);
    setAuthUserId(null);
    setSession((current) => current ? { ...current, authenticated: false, user: undefined, csrf: undefined } : null);
  }

  if (session?.authenticated && session.user) return <>{children(session.user, logout)}</>;
  return <main className="auth-page"><div className="auth-panel"><div className="eyebrow">UniteDesk / Company workspace</div><h1>Work together,<br />securely<span className="title-period">.</span></h1>
    {error ? <p className="auth-alert" role="alert">{error}</p> : null}
    {!session && !error ? <p>Checking your session…</p> : session?.configured ? <><p>Sign in with your organization's account to open this workspace.</p><p className="auth-domains">Allowed domains: {session.domains.join(', ')}</p><a className="auth-button" href="/api/auth/login">Sign in with company account ↗</a>{window.location.hash.includes('error=denied') ? <p className="auth-alert" role="alert">Sign-in was not completed or this account is not allowed.</p> : null}</> : session ? <><p>Company sign-in has not been configured for this server.</p><p className="auth-domains">An administrator needs to set the OIDC issuer, client credentials, app URL, and allowed domains in the private server configuration.</p></> : null}
    <a className="auth-demo" href="https://nokibuzz.github.io/unitedesk/">Explore the public sample demo ↗</a>
  </div></main>;
}
