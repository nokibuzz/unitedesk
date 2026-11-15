export interface AuthConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  baseUrl: string;
  domains: string[];
  adminSubjects: Set<string>;
  allowedSubjects: Set<string>;
}

export function authConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig | null {
  const issuer = env.AUTH_OIDC_ISSUER?.trim();
  const clientId = env.AUTH_OIDC_CLIENT_ID?.trim();
  const clientSecret = env.AUTH_OIDC_CLIENT_SECRET?.trim();
  const baseUrl = env.AUTH_BASE_URL?.trim();
  const domains = (env.AUTH_ALLOWED_DOMAINS ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
  if (!issuer || !clientId || !clientSecret || !baseUrl || !domains.length) return null;
  const issuerUrl = new URL(issuer);
  const appUrl = new URL(baseUrl);
  if (issuerUrl.protocol !== 'https:' || issuerUrl.username || issuerUrl.password || issuerUrl.search || issuerUrl.hash || issuerUrl.pathname.includes('/.well-known/')) throw new Error('AUTH_OIDC_ISSUER must be an HTTPS issuer URL');
  if (appUrl.username || appUrl.password || appUrl.search || appUrl.hash || appUrl.pathname !== '/' || (appUrl.protocol !== 'https:' && !(appUrl.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(appUrl.hostname)))) {
    throw new Error('AUTH_BASE_URL must be an HTTPS origin, or HTTP on loopback for local testing');
  }
  if (domains.some((domain) => !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$/.test(domain) || !domain.includes('.'))) throw new Error('AUTH_ALLOWED_DOMAINS must contain valid email domains');
  return { issuer: issuerUrl.pathname === '/' ? issuerUrl.origin : issuerUrl.href, clientId, clientSecret, baseUrl: appUrl.origin,
    domains,
    adminSubjects: new Set((env.AUTH_ADMIN_SUBJECTS ?? '').split(',').map((value) => value.trim()).filter(Boolean)),
    allowedSubjects: new Set((env.AUTH_ALLOWED_SUBJECTS ?? '').split(',').map((value) => value.trim()).filter(Boolean)) };
}

export interface Identity { subject: string; email: string; name: string; role: 'member' | 'admin' }

export function identityFromClaims(claims: Record<string, unknown>, config: AuthConfig): Identity {
  const subject = claims.sub;
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  const name = typeof claims.name === 'string' ? claims.name.trim().slice(0, 100) : '';
  const domain = email.split('@')[1];
  if (typeof subject !== 'string' || !subject || subject.length > 512 || !email || !domain || !config.domains.includes(domain) || (config.allowedSubjects.size > 0 && !config.allowedSubjects.has(subject))) throw new Error('This account is not allowed in this workspace');
  const google = config.issuer === 'https://accounts.google.com' || config.issuer === 'accounts.google.com';
  if (claims.email_verified !== true || (google && claims.hd !== domain)) throw new Error('A verified company account is required');
  return { subject, email, name: name || email.split('@')[0], role: config.adminSubjects.has(subject) ? 'admin' : 'member' };
}
