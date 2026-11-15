let csrfToken: string | null = null;
let authUserId: string | null = null;
export function setCsrfToken(value: string | null): void { csrfToken = value; }
export function setAuthUserId(value: string | null): void { authUserId = value; }
export function accountStorageKey(base: string): string { return `${base}:${authUserId ?? 'demo'}`; }

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (import.meta.env.MODE === 'demo') {
    const { demoResponse } = await import('../demo/api');
    return demoResponse(input, init);
  }
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) headers.set('X-UniteDesk-CSRF', csrfToken);
  const response = await fetch(input, { ...init, headers, credentials: 'same-origin' });
  if (response.status === 401 && response.headers.get('X-UniteDesk-Auth') === 'required') window.dispatchEvent(new Event('unitedesk:unauthorized'));
  return response;
}
