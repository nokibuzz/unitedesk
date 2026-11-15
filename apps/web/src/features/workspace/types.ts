import type { Snapshot } from '../sprint/types';
import type { ReviewSnapshot } from '../reviews/types';
import type { RetroAction } from '../retro/types';
import type { UsefulLink } from '../useful-links/types';

export interface DocumentRef { id: string; title: string; url: string; source?: string; kind?: 'page' | 'folder' }
export interface Incident { key: string; summary: string; status: string; assignee: string | null; createdAt: string | null; updatedAt: string | null; description: string; url: string; timeline: Array<{ at: string; status: string }> }
export interface IncidentSnapshot { configured: boolean; source: 'jira' | 'none' | 'mock'; fetchedAt: string; items: Incident[] }
export interface WorkspaceData { sprint: Snapshot | null; reviews: ReviewSnapshot | null; documents: DocumentRef[]; actions: RetroAction[]; links: UsefulLink[]; incidents: IncidentSnapshot | null; errors: string[] }
