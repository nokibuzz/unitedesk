import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthConfig } from './config.js';
import type { User } from './users.js';

const SESSION_AGE = 8 * 60 * 60 * 1000;
const FLOW_AGE = 10 * 60 * 1000;
export interface Session { user: User; csrf: string; expiresAt: number }
export interface Flow { state: string; nonce: string; verifier: string; expiresAt: number }

export class SessionStore {
  private sessions = new Map<string, Session>();
  private flows = new Map<string, Flow>();

  private digest(value: string) { return createHash('sha256').update(value).digest('hex'); }
  private random() { return randomBytes(32).toString('base64url'); }
  private prune() {
    const now = Date.now();
    for (const [key, value] of this.sessions) if (value.expiresAt <= now) this.sessions.delete(key);
    for (const [key, value] of this.flows) if (value.expiresAt <= now) this.flows.delete(key);
  }

  createFlow(state: string, nonce: string, verifier: string): { cookie: string; flow: Flow } {
    this.prune();
    if (this.flows.size >= 5000) throw new Error('Too many pending sign-ins');
    const cookie = this.random();
    const flow = { state, nonce, verifier, expiresAt: Date.now() + FLOW_AGE };
    this.flows.set(this.digest(cookie), flow);
    return { cookie, flow };
  }

  consumeFlow(cookie: string | null, state: string): Flow | null {
    this.prune();
    if (!cookie) return null;
    const key = this.digest(cookie);
    const flow = this.flows.get(key);
    this.flows.delete(key);
    if (!flow || flow.state.length !== state.length || !timingSafeEqual(Buffer.from(flow.state), Buffer.from(state))) return null;
    return flow;
  }

  createSession(user: User): { cookie: string; session: Session } {
    this.prune();
    const cookie = this.random();
    const session = { user, csrf: this.random(), expiresAt: Date.now() + SESSION_AGE };
    this.sessions.set(this.digest(cookie), session);
    return { cookie, session };
  }

  getSession(cookie: string | null): Session | null {
    this.prune();
    return cookie ? this.sessions.get(this.digest(cookie)) ?? null : null;
  }

  deleteSession(cookie: string | null): void { if (cookie) this.sessions.delete(this.digest(cookie)); }
}

export function cookieName(config: AuthConfig, kind: 'session' | 'flow'): string {
  return `${config.baseUrl.startsWith('https:') ? '__Host-' : ''}unitedesk_${kind}`;
}

export function readCookie(request: Request, name: string): string | null {
  const match = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  const value = match?.slice(name.length + 1) ?? '';
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export function setCookie(response: Response, config: AuthConfig, kind: 'session' | 'flow', value: string): void {
  response.cookie(cookieName(config, kind), value, { httpOnly: true, secure: config.baseUrl.startsWith('https:'), sameSite: 'lax', path: '/', maxAge: kind === 'session' ? SESSION_AGE : FLOW_AGE });
}

export function clearCookie(response: Response, config: AuthConfig, kind: 'session' | 'flow'): void {
  response.clearCookie(cookieName(config, kind), { httpOnly: true, secure: config.baseUrl.startsWith('https:'), sameSite: 'lax', path: '/' });
}
