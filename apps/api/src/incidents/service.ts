import { descriptionFromJira } from '../sprint/daily.js';

export interface Incident {
  key: string; summary: string; status: string; assignee: string | null; createdAt: string | null;
  updatedAt: string | null; description: string; url: string; timeline: Array<{ at: string; status: string }>;
}
type JiraRow = { key: string; fields: { summary?: string; status?: { name?: string }; assignee?: { displayName?: string } | null; created?: string; updated?: string; description?: unknown } };

function configuration(): { base: string; jql: string; authorization: string } | null {
  const jql = process.env.INCIDENT_JIRA_JQL?.trim();
  if (!jql) return null;
  const boardUrl = process.env.JIRA_BOARD_URL?.trim();
  const base = (process.env.JIRA_URL?.trim() || (boardUrl ? new URL(boardUrl).origin : '')).replace(/\/$/, '');
  const email = process.env.JIRA_EMAIL?.trim();
  const token = process.env.JIRA_API_TOKEN?.trim();
  if (!base || !email || !token || !/^https:\/\//.test(base)) throw new Error('Incident Center needs HTTPS JIRA_URL, JIRA_EMAIL and JIRA_API_TOKEN');
  return { base, jql, authorization: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}` };
}

async function jira<T>(config: NonNullable<ReturnType<typeof configuration>>, endpoint: string, body?: unknown): Promise<T> {
  const response = await fetch(`${config.base}${endpoint}`, { method: body ? 'POST' : 'GET', headers: { Authorization: config.authorization, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Jira incident request failed (${response.status})`);
  return response.json() as Promise<T>;
}

function map(row: JiraRow, base: string): Incident {
  return { key: row.key, summary: row.fields.summary ?? row.key, status: row.fields.status?.name ?? 'Unknown',
    assignee: row.fields.assignee?.displayName ?? null, createdAt: row.fields.created ?? null, updatedAt: row.fields.updated ?? null,
    description: descriptionFromJira(row.fields.description), url: `${base}/browse/${encodeURIComponent(row.key)}`, timeline: [] };
}

export async function getIncidents(): Promise<{ configured: boolean; source: 'jira' | 'none'; fetchedAt: string; items: Incident[] }> {
  const config = configuration();
  if (!config) return { configured: false, source: 'none', fetchedAt: new Date().toISOString(), items: [] };
  const items: Incident[] = [];
  let nextPageToken: string | undefined;
  for (let page = 0; page < 2; page++) {
    const result: { issues?: JiraRow[]; nextPageToken?: string; isLast?: boolean } = await jira(config, '/rest/api/3/search/jql', { jql: config.jql, fields: ['summary', 'status', 'assignee', 'created', 'updated', 'description'], maxResults: 50, ...(nextPageToken ? { nextPageToken } : {}) });
    items.push(...(result.issues ?? []).map((row) => map(row, config.base)));
    if (result.isLast || !result.nextPageToken) break;
    nextPageToken = result.nextPageToken;
  }
  return { configured: true, source: 'jira', fetchedAt: new Date().toISOString(), items };
}

export async function getIncident(key: string): Promise<Incident> {
  const config = configuration();
  if (!config) throw new Error('Incident Center is not configured');
  if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(key)) throw new Error('Invalid incident key');
  const scope = await jira<{ issues?: JiraRow[] }>(config, '/rest/api/3/search/jql', {
    jql: `(${config.jql.split(/\s+ORDER\s+BY\s+/i)[0]}) AND key = "${key}"`, fields: ['summary'], maxResults: 1,
  });
  if (!scope.issues?.some((item) => item.key.toUpperCase() === key.toUpperCase())) throw new Error('Incident is outside the configured query');
  const row = await jira<JiraRow>(config, `/rest/api/3/issue/${encodeURIComponent(key)}?fields=summary,status,assignee,created,updated,description`);
  const incident = map(row, config.base);
  for (let startAt = 0; startAt < 1000; startAt += 100) {
    const history = await jira<{ values?: Array<{ created: string; items?: Array<{ field?: string; toString?: string }> }>; total?: number }>(config, `/rest/api/3/issue/${encodeURIComponent(key)}/changelog?startAt=${startAt}&maxResults=100`);
    incident.timeline.push(...(history.values ?? []).flatMap((entry) => (entry.items ?? []).filter((item) => item.field?.toLowerCase() === 'status' && item.toString).map((item) => ({ at: entry.created, status: item.toString! }))));
    if (!history.values?.length || (history.total ?? 0) <= startAt + history.values.length) break;
  }
  incident.timeline.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return incident;
}
