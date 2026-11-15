import { apiFetch } from '../../app/api';
import type { Snapshot } from '../sprint/types';
import type { ReviewSnapshot } from '../reviews/types';
import type { RetroAction } from '../retro/types';
import type { UsefulLink } from '../useful-links/types';
import type { DocumentRef, IncidentSnapshot, WorkspaceData } from './types';

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await apiFetch(path, { signal, credentials: 'same-origin' });
  const body = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(body.error || `${path} is unavailable`);
  return body;
}

export async function loadWorkspace(signal: AbortSignal): Promise<WorkspaceData> {
  const entries = await Promise.allSettled([
    read<Snapshot>('/api/sprint/active', signal),
    read<ReviewSnapshot>('/api/merge-requests', signal),
    read<{ pages: DocumentRef[] }>('/api/documents', signal),
    read<{ actions: RetroAction[] }>('/api/retro/actions', signal),
    read<{ links: UsefulLink[] }>('/api/useful-links', signal),
    read<IncidentSnapshot>('/api/incidents', signal),
  ]);
  const labels = ['Sprint', 'Review Queue', 'Knowledge', 'Retrospective', 'Useful links', 'Incidents'];
  const errors = entries.flatMap((entry, index) => entry.status === 'rejected' ? [`${labels[index]}: ${entry.reason instanceof Error ? entry.reason.message : 'unavailable'}`] : []);
  const value = <T>(index: number): T | null => entries[index].status === 'fulfilled' ? entries[index].value as T : null;
  return { sprint: value<Snapshot>(0), reviews: value<ReviewSnapshot>(1), documents: value<{ pages: DocumentRef[] }>(2)?.pages ?? [],
    actions: value<{ actions: RetroAction[] }>(3)?.actions ?? [], links: value<{ links: UsefulLink[] }>(4)?.links ?? [], incidents: value<IncidentSnapshot>(5), errors };
}

export async function loadIncident(key: string, signal: AbortSignal) {
  return read<import('./types').Incident>(`/api/incidents/${encodeURIComponent(key)}`, signal);
}
