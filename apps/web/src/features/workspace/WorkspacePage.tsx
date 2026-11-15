import { useEffect, useMemo, useState } from 'react';
import type { Ticket } from '../sprint/types';
import { attentionItems, localDay, relatedReviews, reviewsForPerson, ticketsForPerson } from './logic';
import { loadIncident, loadWorkspace } from './data';
import type { DocumentRef, Incident, WorkspaceData } from './types';
import './workspace.css';

type View = 'today' | 'pulse' | 'incidents';
interface CheckItem { id: string; label: string }
interface Personal { name: string; checklistEnabled: boolean; tasks: CheckItem[]; day: string; done: string[] }
const personalKey = 'unitedesk.personal.workspace.v1';
const documentKey = 'unitedesk.document-links.v1';
const defaults: CheckItem[] = [{ id: 'tickets', label: 'Review my active tickets' }, { id: 'reviews', label: 'Check reviews waiting for me' }, { id: 'actions', label: 'Follow up on retrospective actions' }];
function readPersonal(storageKey: string): Personal {
  const empty = { name: import.meta.env.MODE === 'demo' ? 'Alex Morgan' : '', checklistEnabled: false, tasks: defaults, day: localDay(new Date()), done: [] };
  try { const raw = JSON.parse(localStorage.getItem(storageKey) || 'null') as Partial<Personal> | null; return raw && Array.isArray(raw.tasks) ? { ...empty, ...raw, done: raw.day === empty.day && Array.isArray(raw.done) ? raw.done : [], day: empty.day } : empty; }
  catch { return empty; }
}
function readDocumentLinks(storageKey: string): Record<string, string[]> {
  try { const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, (value as unknown[]).filter((item): item is string => typeof item === 'string')])) : {}; }
  catch { return {}; }
}
function DocumentsForItem({ itemKey, documents, userId }: { itemKey: string; documents: DocumentRef[]; userId: string }) {
  const storageKey = `${documentKey}:${userId}`;
  const [links, setLinks] = useState(() => readDocumentLinks(storageKey));
  const [choice, setChoice] = useState('');
  const selected = (links[itemKey] ?? []).filter((id) => documents.some((doc) => doc.id === id));
  function save(ids: string[]) { const next = { ...links, [itemKey]: ids }; setLinks(next); try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Browser storage is optional. */ } }
  return <section className="workspace-card"><div className="workspace-card-head"><h2>Related documents</h2><span>This browser</span></div>
    {selected.length ? <div className="workspace-list">{selected.map((id) => { const doc = documents.find((item) => item.id === id)!; return <div className="workspace-row" key={id}><a href={`#/documents?id=${encodeURIComponent(id)}`}>{doc.title} ↗</a><span>{doc.url ? <a href={doc.url} target="_blank" rel="noopener noreferrer">Source ↗</a> : null}<button type="button" onClick={() => save(selected.filter((value) => value !== id))} aria-label={`Remove ${doc.title}`}>Remove</button></span></div>; })}</div> : <p className="workspace-muted">No document linked yet. Choose one from Knowledge.</p>}
    {documents.length ? <div className="workspace-add"><select aria-label="Choose a document" value={choice} onChange={(event) => setChoice(event.target.value)}><option value="">Choose a document</option>{documents.filter((doc) => doc.kind !== 'folder').map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}</select><button type="button" disabled={!choice || selected.includes(choice)} onClick={() => { save([...selected, choice]); setChoice(''); }}>Link</button></div> : <p className="workspace-muted">Connect a documentation source to link a runbook or guide.</p>}
  </section>;
}

function useWorkspace(): { data: WorkspaceData | null; loading: boolean; refresh: () => void } {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => { const controller = new AbortController(); setLoading(true); void loadWorkspace(controller.signal).then((next) => { if (!controller.signal.aborted) setData(next); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, [revision]);
  return { data, loading, refresh: () => setRevision((value) => value + 1) };
}

export function WorkContextPage({ ticketKey, userId }: { ticketKey: string; userId: string }) {
  const { data, loading, refresh } = useWorkspace();
  const ticket = data?.sprint?.tickets.find((item) => item.key.toUpperCase() === ticketKey.toUpperCase());
  const reviews = ticket ? relatedReviews(ticket.key, data?.reviews?.items ?? []) : [];
  return <section className="workspace-page"><a href="#/sprint" className="workspace-back">← Active sprint</a><div className="workspace-heading"><div><div className="eyebrow">Workspace / Ticket context</div><h1>{ticketKey}<span className="title-period">.</span></h1><p>Ticket, code review and documentation in one place.</p></div><button type="button" onClick={refresh}>Refresh</button></div>
    {loading ? <p>Loading context…</p> : !ticket ? <p role="status">This ticket is not in the active sprint. Open it in its source tool to see the latest state.</p> : <div className="workspace-grid"><section className="workspace-card"><div className="workspace-card-head"><h2>{ticket.summary}</h2><span>{ticket.status}</span></div><p>{ticket.description || 'No description provided.'}</p><p className="workspace-muted">Owner: {ticket.assignee || 'Unassigned'} · {ticket.type}</p>{data?.sprint?.source !== 'mock' ? <a href={ticket.url} target="_blank" rel="noopener noreferrer">Open source ticket ↗</a> : null}{ticket.linkedIssues.length ? <div className="workspace-list">{ticket.linkedIssues.map((linked) => <a key={linked.key} href={linked.url} target="_blank" rel="noopener noreferrer">{linked.key}: {linked.summary} ↗</a>)}</div> : null}</section>
      <section className="workspace-card"><div className="workspace-card-head"><h2>Code changes</h2><span>{reviews.length}</span></div>{reviews.length ? <div className="workspace-list">{reviews.map((item) => <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer"><strong>{item.title}</strong><small>{item.project} · {item.pipelineStatus || 'Pipeline unknown'} · {item.aging ? 'Review aging' : 'Open review'}</small></a>)}</div> : <p className="workspace-muted">No review has an exact {ticket.key} key in its title or branch.</p>}</section>
      <DocumentsForItem itemKey={ticket.key} documents={data?.documents ?? []} userId={userId} />
    </div>}
    {data?.errors.length ? <p className="workspace-warning" role="status">Some sources are unavailable: {data.errors.join(' · ')}</p> : null}
  </section>;
}

export default function WorkspacePage({ userId, userName }: { userId: string; userName?: string }) {
  const { data, loading, refresh } = useWorkspace();
  const [view, setView] = useState<View>('today');
  const storageKey = `${personalKey}:${userId}`;
  const [personal, setPersonal] = useState<Personal>(() => { const saved = readPersonal(storageKey); return userName && !saved.name ? { ...saved, name: userName } : saved; });
  const [incidentKey, setIncidentKey] = useState('');
  const [incident, setIncident] = useState<Incident | null>(null);
  const [incidentError, setIncidentError] = useState('');
  const current = personal;
  useEffect(() => { const timer = window.setInterval(() => { const day = localDay(new Date()); setPersonal((previous) => previous.day === day ? previous : { ...previous, day, done: [] }); }, 60_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(current)); } catch { /* Browser storage is optional. */ } }, [current, storageKey]);
  useEffect(() => { if (!incidentKey || import.meta.env.MODE === 'demo') { setIncident(data?.incidents?.items.find((item) => item.key === incidentKey) ?? null); return; }
    const controller = new AbortController(); void loadIncident(incidentKey, controller.signal).then((item) => { setIncident(item); setIncidentError(''); }).catch((error: unknown) => { if (!controller.signal.aborted) setIncidentError(error instanceof Error ? error.message : 'Could not load incident'); }); return () => controller.abort();
  }, [incidentKey, data?.incidents]);
  const selectedTickets = ticketsForPerson(data?.sprint?.tickets ?? [], current.name);
  const selectedReviews = reviewsForPerson(data?.reviews?.items ?? [], current.name);
  const myActions = data?.actions.filter((item) => current.name && item.assigneeName?.toLocaleLowerCase() === current.name.trim().toLocaleLowerCase()) ?? [];
  const signals = useMemo(() => attentionItems(data?.sprint ?? null, data?.reviews ?? null), [data]);
  function changePersonal(next: Personal) { setPersonal(next); }
  function finishTaskEdit(id: string) { const task = current.tasks.find((item) => item.id === id); if (!task) return; const label = task.label.trim(); const duplicate = current.tasks.some((item) => item.id !== id && item.label.trim().toLocaleLowerCase() === label.toLocaleLowerCase()); changePersonal({ ...current, tasks: !label || duplicate ? current.tasks.filter((item) => item.id !== id) : current.tasks.map((item) => item.id === id ? { ...item, label } : item), done: !label || duplicate ? current.done.filter((item) => item !== id) : current.done }); }
  return <section className="workspace-page"><div className="workspace-heading"><div><div className="eyebrow">Workspace / Overview</div><h1>One workspace<span className="title-period">.</span></h1><p>Find the next useful step across your team's tools.</p></div><button type="button" onClick={refresh} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button></div>
    <div className="workspace-tabs" role="group" aria-label="Workspace views">{([['today', 'My Day'], ['pulse', 'Team Pulse'], ['incidents', 'Incidents']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
    {!data && loading ? <p role="status">Loading workspace…</p> : null}
    {data?.errors.length ? <p className="workspace-warning" role="status">Some sources are unavailable: {data.errors.join(' · ')}</p> : null}
    {view === 'today' ? <div className="workspace-grid"><section className="workspace-card"><div className="workspace-card-head"><h2>Your work today</h2><span>This browser</span></div><label className="workspace-field">Your ticket assignee name<input value={current.name} onChange={(event) => changePersonal({ ...current, name: event.target.value.slice(0, 100) })} placeholder="Name shown in Jira or Linear" /></label><p className="workspace-muted">{import.meta.env.MODE === 'demo' ? 'This sample starts with Alex Morgan. Change the name to explore other sample work.' : 'This starts with your sign-in name. Adjust it if your ticketing or review tool shows a different name. It stays in this browser for this account.'}</p>
      <h3>Active tickets</h3>{selectedTickets.length ? <div className="workspace-list">{selectedTickets.map((item: Ticket) => <a key={item.key} href={`#/work/${encodeURIComponent(item.key)}`}>{item.key} · {item.summary}<small>{item.status}</small></a>)}</div> : <p className="workspace-muted">Choose your assignee name to see your active tickets.</p>}
      <h3>Reviews assigned to this name</h3>{selectedReviews.length ? <div className="workspace-list">{selectedReviews.map((item) => <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer">{item.title} ↗</a>)}</div> : <p className="workspace-muted">No matching open reviews in the loaded data.</p>}
      <h3>Assigned retrospective actions</h3>{myActions.length ? <div className="workspace-list">{myActions.map((item) => <a key={item.id} href={`#/tools/retro/${item.sessionCode}`}>{item.text}<small>{item.dueDate ? `Due ${item.dueDate}` : 'Open action'}</small></a>)}</div> : <p className="workspace-muted">No matching open actions.</p>}</section>
      <section className="workspace-card"><div className="workspace-card-head"><h2>Daily checklist</h2><span>This browser</span></div><label className="workspace-toggle"><input type="checkbox" checked={current.checklistEnabled} onChange={(event) => changePersonal({ ...current, checklistEnabled: event.target.checked })} /> Enable checklist</label>{current.checklistEnabled ? <><p className="workspace-muted">Resets each day in your browser's time zone.</p><div className="workspace-list">{current.tasks.map((task) => <div className="workspace-task" key={task.id}><input type="checkbox" aria-label={`Complete ${task.label}`} checked={current.done.includes(task.id)} onChange={(event) => changePersonal({ ...current, done: event.target.checked ? [...current.done, task.id] : current.done.filter((id) => id !== task.id) })} /><input aria-label="Checklist item" value={task.label} onChange={(event) => changePersonal({ ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, label: event.target.value.slice(0, 100) } : item) })} onBlur={() => finishTaskEdit(task.id)} /><button type="button" aria-label={`Remove ${task.label}`} onClick={() => changePersonal({ ...current, tasks: current.tasks.filter((item) => item.id !== task.id), done: current.done.filter((id) => id !== task.id) })}>×</button></div>)}</div><button type="button" onClick={() => changePersonal({ ...current, tasks: [...current.tasks, { id: crypto.randomUUID(), label: `New task ${current.tasks.length + 1}` }] })}>+ Add task</button></> : <p className="workspace-muted">Turn this on if a short personal routine helps you start the day.</p>}
      <h3>Useful links</h3><div className="workspace-list">{data?.links.slice(0, 5).map((link) => <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>)}</div></section></div> : null}
    {view === 'pulse' ? <div className="workspace-grid"><section className="workspace-card"><div className="workspace-card-head"><h2>Sprint goal</h2><span>{data?.sprint?.sprint?.name ?? 'No active sprint'}</span></div><p>{data?.sprint?.sprint?.goal || 'No goal has been set in the ticketing source.'}</p><div className="workspace-metrics"><span><strong>{data?.sprint?.tickets.filter((item) => item.statusRole === 'done').length ?? 0}</strong> done</span><span><strong>{data?.sprint?.tickets.filter((item) => item.statusRole === 'in_progress').length ?? 0}</strong> in progress</span><span><strong>{signals.length}</strong> needs attention</span></div></section><section className="workspace-card"><div className="workspace-card-head"><h2>Needs attention</h2><span>Team signals</span></div>{signals.length ? <div className="workspace-list">{signals.map((item) => <a key={item.id} href={item.href} target={item.kind === 'review' ? '_blank' : undefined} rel={item.kind === 'review' ? 'noopener noreferrer' : undefined}><strong>{item.title}</strong><small>{item.reason}</small></a>)}</div> : <p className="workspace-muted">No blocked tickets, long testing waits or aging reviews in the loaded data.</p>}</section><section className="workspace-card"><div className="workspace-card-head"><h2>Open retro actions</h2><span>{data?.actions.length ?? 0}</span></div>{data?.actions.length ? <div className="workspace-list">{data.actions.map((action) => <a key={action.id} href={`#/tools/retro/${action.sessionCode}`}>{action.text}<small>{action.assigneeName || 'Unassigned'}{action.dueDate ? ` · Due ${action.dueDate}` : ''}</small></a>)}</div> : <p className="workspace-muted">No open actions from joined retrospectives.</p>}</section></div> : null}
    {view === 'incidents' ? <div className="workspace-grid"><section className="workspace-card"><div className="workspace-card-head"><h2>Incident Center</h2><span>{data?.incidents?.source === 'mock' ? 'Sample data' : data?.incidents?.configured ? 'Jira' : 'Not configured'}</span></div>{!data?.incidents?.configured ? <p className="workspace-muted">Set <code>INCIDENT_JIRA_JQL</code> and Jira read credentials in your private server configuration to show incidents here.</p> : data.incidents.items.length ? <div className="workspace-list">{data.incidents.items.map((item) => <button key={item.key} type="button" onClick={() => { setIncidentKey(item.key); setIncident(item); }}>{item.key} · {item.summary}<small>{item.status} · {item.assignee || 'Unassigned'}</small></button>)}</div> : <p className="workspace-muted">No incidents match the configured Jira query.</p>}</section>{incidentKey && incident ? <><section className="workspace-card"><div className="workspace-card-head"><h2>{incident.key}</h2><span>{incident.status}</span></div><p>{incident.summary}</p><p className="workspace-muted">{incident.description || 'No description provided.'}</p><p>Owner: {incident.assignee || 'Unassigned'}</p>{data?.incidents?.source !== 'mock' ? <a href={incident.url} target="_blank" rel="noopener noreferrer">Open in Jira ↗</a> : null}<h3>Status timeline</h3>{incident.timeline.length ? <div className="workspace-list">{incident.timeline.map((item, index) => <p key={`${item.at}-${index}`}>{new Date(item.at).toLocaleString()} · {item.status}</p>)}</div> : <p className="workspace-muted">No status history available.</p>}{incidentError ? <p role="alert">{incidentError}</p> : null}</section><DocumentsForItem key={incident.key} itemKey={incident.key} documents={data?.documents ?? []} userId={userId} /></> : null}</div> : null}
  </section>;
}
