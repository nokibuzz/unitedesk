import { Router, type NextFunction, type Request, type Response } from 'express';
import * as oidc from 'openid-client';
import { authConfig, identityFromClaims } from './config.js';
import { clearCookie, cookieName, readCookie, SessionStore, setCookie, type Session } from './session.js';
import { upsertUser } from './users.js';

declare global {
  namespace Express {
    interface Request { unitedeskSession?: Session }
  }
}

export function createAuth(root: string, sessions = new SessionStore()) {
  const config = authConfig();
  let clientPromise: Promise<oidc.Configuration> | undefined;
  const client = () => {
    if (!config) throw new Error('Company sign-in is not configured');
    clientPromise ??= oidc.discovery(new URL(config.issuer), config.clientId, config.clientSecret).catch((error: unknown) => { clientPromise = undefined; throw error; });
    return clientPromise;
  };
  const router = Router();

  function requireAuth(request: Request, response: Response, next: NextFunction) {
    response.set('Cache-Control', 'no-store');
    if (!config) { response.status(503).json({ error: 'Company sign-in is not configured' }); return; }
    const session = sessions.getSession(readCookie(request, cookieName(config, 'session')));
    if (!session) { response.set('X-UniteDesk-Auth', 'required'); response.status(401).json({ error: 'Sign in to continue' }); return; }
    request.unitedeskSession = session;
    next();
  }

  function requireAdmin(request: Request, response: Response, next: NextFunction) {
    if (request.unitedeskSession?.user.role !== 'admin') { response.status(403).json({ error: 'Workspace admin access is required' }); return; }
    next();
  }

  function requireCsrf(request: Request, response: Response, next: NextFunction) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) { next(); return; }
    const session = request.unitedeskSession;
    const supplied = request.get('X-UniteDesk-CSRF');
    const origin = request.get('Origin');
    if (!config || !session || supplied !== session.csrf || (origin && origin !== config.baseUrl)) {
      response.status(403).json({ error: 'Request verification failed' }); return;
    }
    next();
  }

  router.get('/session', (request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!config) { response.json({ configured: false, authenticated: false, domains: [] }); return; }
    const session = sessions.getSession(readCookie(request, cookieName(config, 'session')));
    response.json(session ? { configured: true, authenticated: true, domains: config.domains, user: session.user, csrf: session.csrf } : { configured: true, authenticated: false, domains: config.domains });
  });

  router.get('/login', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!config) { response.status(503).send('Company sign-in is not configured'); return; }
    try {
      const provider = await client();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const verifier = oidc.randomPKCECodeVerifier();
      const challenge = await oidc.calculatePKCECodeChallenge(verifier);
      const flow = sessions.createFlow(state, nonce, verifier);
      setCookie(response, config, 'flow', flow.cookie);
      const url = oidc.buildAuthorizationUrl(provider, { redirect_uri: `${config.baseUrl}/api/auth/callback`, response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: challenge, code_challenge_method: 'S256' });
      response.redirect(url.href);
    } catch (error) {
      console.error('OIDC login could not start:', error);
      response.status(503).send('Company sign-in is temporarily unavailable');
    }
  });

  router.get('/callback', async (request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!config) { response.status(503).send('Company sign-in is not configured'); return; }
    const state = typeof request.query.state === 'string' ? request.query.state : '';
    const flow = sessions.consumeFlow(readCookie(request, cookieName(config, 'flow')), state);
    clearCookie(response, config, 'flow');
    if (!flow || request.query.error || typeof request.query.code !== 'string') { response.redirect('/#/signin?error=denied'); return; }
    try {
      const tokens = await oidc.authorizationCodeGrant(await client(), new URL(request.originalUrl, config.baseUrl), {
        pkceCodeVerifier: flow.verifier, expectedState: flow.state, expectedNonce: flow.nonce, idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) throw new Error('The provider did not return an ID token');
      let identityClaims: Record<string, unknown> = claims as Record<string, unknown>;
      if (typeof claims.email !== 'string' || claims.email_verified !== true) {
        const profile = await oidc.fetchUserInfo(await client(), tokens.access_token, claims.sub);
        if (claims.email && profile.email && claims.email !== profile.email) throw new Error('Provider email claims disagree');
        identityClaims = { ...profile, ...claims, email: claims.email ?? profile.email, email_verified: claims.email_verified ?? profile.email_verified };
      }
      const identity = identityFromClaims(identityClaims, config);
      const user = await upsertUser(root, identity, config.issuer);
      sessions.deleteSession(readCookie(request, cookieName(config, 'session')));
      const session = sessions.createSession(user);
      setCookie(response, config, 'session', session.cookie);
      response.redirect('/#/workspace');
    } catch (error) {
      console.error('OIDC callback rejected:', error instanceof Error ? error.message : 'unknown error');
      response.redirect('/#/signin?error=denied');
    }
  });

  router.post('/logout', requireAuth, requireCsrf, (request, response) => {
    sessions.deleteSession(readCookie(request, cookieName(config!, 'session')));
    clearCookie(response, config!, 'session');
    response.set('Cache-Control', 'no-store');
    response.json({ ok: true });
  });

  return { router, requireAuth, requireAdmin, requireCsrf };
}
