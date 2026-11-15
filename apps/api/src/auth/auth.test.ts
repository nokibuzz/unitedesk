import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { authConfig, identityFromClaims } from './config.js';
import { createAuth } from './routes.js';
import { cookieName, SessionStore } from './session.js';
import { upsertUser, type User } from './users.js';

const env = { AUTH_OIDC_ISSUER: 'https://accounts.google.com', AUTH_OIDC_CLIENT_ID: 'sample-client', AUTH_OIDC_CLIENT_SECRET: 'sample-secret', AUTH_BASE_URL: 'http://127.0.0.1:3001', AUTH_ALLOWED_DOMAINS: 'example.com', AUTH_ADMIN_SUBJECTS: 'admin-subject' };

test('company identity requires a verified email and Google hosted-domain claim', () => {
  const config = authConfig(env)!;
  assert.equal(identityFromClaims({ sub: 'admin-subject', email: 'Admin@Example.com', email_verified: true, hd: 'example.com' }, config).role, 'admin');
  assert.throws(() => identityFromClaims({ sub: 'person', email: 'person@example.com', email_verified: true }, config), /verified company/);
  assert.throws(() => identityFromClaims({ sub: 'person', email: 'person@other.com', email_verified: true, hd: 'other.com' }, config), /not allowed/);
  assert.throws(() => identityFromClaims({ sub: 'person', email: 'person@example.com', email_verified: false, hd: 'example.com' }, config), /verified company/);
  assert.throws(() => identityFromClaims({ sub: 'person', email: 'person@example.com', email_verified: true, hd: 'other.com' }, config), /verified company/);
  const allowlist = authConfig({ ...env, AUTH_ALLOWED_SUBJECTS: 'admin-subject' })!;
  assert.throws(() => identityFromClaims({ sub: 'person', email: 'person@example.com', email_verified: true, hd: 'example.com' }, allowlist), /not allowed/);
});

test('authentication configuration fails closed without required values or HTTPS for remote URLs', () => {
  assert.equal(authConfig({}), null);
  assert.throws(() => authConfig({ ...env, AUTH_BASE_URL: 'http://team.example.com' }), /HTTPS origin/);
  assert.throws(() => authConfig({ ...env, AUTH_OIDC_ISSUER: 'http://issuer.example.com' }), /HTTPS issuer/);
  assert.throws(() => authConfig({ ...env, AUTH_OIDC_ISSUER: 'https://issuer.example.com/.well-known/openid-configuration' }), /HTTPS issuer/);
});

test('session and flow tokens are opaque and one-time', () => {
  const store = new SessionStore();
  const flow = store.createFlow('state', 'nonce', 'verifier');
  assert.equal(store.consumeFlow(flow.cookie, 'wrong'), null);
  assert.equal(store.consumeFlow(flow.cookie, 'state'), null);
  const valid = store.createFlow('another-state', 'nonce', 'verifier');
  assert.equal(store.consumeFlow(valid.cookie, 'another-state')?.verifier, 'verifier');
  assert.equal(store.consumeFlow(valid.cookie, 'another-state'), null);
  const user: User = { id: 'issuer|member', subject: 'member', email: 'member@example.com', name: 'Member', role: 'member', createdAt: '', lastSeenAt: '' };
  const session = store.createSession(user);
  assert.equal(store.getSession(session.cookie)?.user.id, user.id);
  store.deleteSession(session.cookie);
  assert.equal(store.getSession(session.cookie), null);
});

test('first sign-in creates a private local account and concurrent sign-ins keep both accounts', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'unitedesk-auth-'));
  try {
    const make = (subject: string) => upsertUser(root, { subject, email: `${subject}@example.com`, name: subject, role: 'member' }, 'https://issuer.example.com');
    await Promise.all([make('alex'), make('sam')]);
    const file = path.join(root, 'data', 'auth-users.json');
    const users = JSON.parse(await readFile(file, 'utf8')) as User[];
    assert.equal(users.length, 2);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('API middleware requires a session, CSRF proof, and admin role for management', async () => {
  const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  const store = new SessionStore();
  const auth = createAuth('.', store);
  const app = express();
  app.use('/api/auth', auth.router);
  app.use('/api', auth.requireAuth, auth.requireCsrf);
  app.get('/api/work', (_request, response) => response.json({ ok: true }));
  app.post('/api/work', (_request, response) => response.json({ ok: true }));
  app.put('/api/manage', auth.requireAdmin, (_request, response) => response.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not start');
    const base = `http://127.0.0.1:${address.port}`;
    const denied = await fetch(`${base}/api/work`);
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('X-UniteDesk-Auth'), 'required');
    const user: User = { id: 'issuer|member', subject: 'member', email: 'member@example.com', name: 'Member', role: 'member', createdAt: '', lastSeenAt: '' };
    const member = store.createSession(user);
    const cookie = `${cookieName(authConfig(env)!, 'session')}=${member.cookie}`;
    assert.equal((await fetch(`${base}/api/work`, { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await fetch(`${base}/api/work`, { method: 'POST', headers: { Cookie: cookie } })).status, 403);
    assert.equal((await fetch(`${base}/api/work`, { method: 'POST', headers: { Cookie: cookie, 'X-UniteDesk-CSRF': member.session.csrf, Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await fetch(`${base}/api/work`, { method: 'POST', headers: { Cookie: cookie, 'X-UniteDesk-CSRF': member.session.csrf, Origin: env.AUTH_BASE_URL } })).status, 200);
    assert.equal((await fetch(`${base}/api/manage`, { method: 'PUT', headers: { Cookie: cookie, 'X-UniteDesk-CSRF': member.session.csrf } })).status, 403);
    const admin = store.createSession({ ...user, id: 'issuer|admin', subject: 'admin', role: 'admin' });
    assert.equal((await fetch(`${base}/api/manage`, { method: 'PUT', headers: { Cookie: `${cookieName(authConfig(env)!, 'session')}=${admin.cookie}`, 'X-UniteDesk-CSRF': admin.session.csrf } })).status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
});
