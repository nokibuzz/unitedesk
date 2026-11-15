import assert from 'node:assert/strict';
import test from 'node:test';
import { getIncident, getIncidents } from './service.js';

test('Incident Center stays disabled until configured', async () => {
  const old = process.env.INCIDENT_JIRA_JQL;
  delete process.env.INCIDENT_JIRA_JQL;
  try { assert.deepEqual((await getIncidents()).items, []); assert.equal((await getIncidents()).configured, false); }
  finally { if (old === undefined) delete process.env.INCIDENT_JIRA_JQL; else process.env.INCIDENT_JIRA_JQL = old; }
});

test('Jira incident query paginates and detail reads status history', async () => {
  const names = ['INCIDENT_JIRA_JQL', 'JIRA_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'] as const;
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  process.env.INCIDENT_JIRA_JQL = 'project = OPS AND issuetype = Incident ORDER BY updated DESC'; process.env.JIRA_URL = 'https://example.atlassian.net'; process.env.JIRA_EMAIL = 'test@example.test'; process.env.JIRA_API_TOKEN = 'synthetic-token';
  const row = { key: 'OPS-42', fields: { summary: 'Search incident', status: { name: 'Investigating' }, assignee: { displayName: 'Alex' }, created: '2026-11-14T01:00:00Z', updated: '2026-11-14T02:00:00Z', description: 'Synthetic issue' } };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)); assert.equal(url.origin, 'https://example.atlassian.net');
    assert.ok(new Headers(init?.headers).get('Authorization')?.startsWith('Basic '));
    if (url.pathname === '/rest/api/3/search/jql') { const body = JSON.parse(String(init?.body)) as { jql: string; nextPageToken?: string }; if (body.jql.includes('AND key =')) { assert.match(body.jql, /^\(project = OPS AND issuetype = Incident\) AND key = "OPS-\d+"$/); return Response.json({ issues: body.jql.endsWith('"OPS-42"') ? [row] : [] }); } assert.equal(body.jql, process.env.INCIDENT_JIRA_JQL); return Response.json(body.nextPageToken ? { issues: [], isLast: true } : { issues: [row], nextPageToken: 'second' }); }
    if (url.pathname.endsWith('/changelog')) return Response.json({ values: [{ created: '2026-11-14T02:00:00Z', items: [{ field: 'status', toString: 'Investigating' }] }] });
    if (url.pathname.endsWith('/OPS-42')) return Response.json(row);
    throw new Error(`Unexpected request ${url}`);
  };
  try { const list = await getIncidents(); assert.equal(list.items.length, 1); assert.equal(list.items[0].url, 'https://example.atlassian.net/browse/OPS-42'); const detail = await getIncident('OPS-42'); assert.deepEqual(detail.timeline.map((item) => item.status), ['Investigating']); await assert.rejects(() => getIncident('OPS-99'), /outside the configured query/); }
  finally { globalThis.fetch = originalFetch; for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; } }
});
