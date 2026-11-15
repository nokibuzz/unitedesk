import type { MergeRequest, ReviewSnapshot } from '../reviews/types';
import type { Snapshot, Ticket } from '../sprint/types';

export function relatedReviews(key: string, items: MergeRequest[]): MergeRequest[] {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`, 'i');
  return items.filter((item) => pattern.test(item.title) || pattern.test(item.sourceBranch));
}

export interface Attention { id: string; title: string; reason: string; href: string; kind: 'ticket' | 'review' }
export function attentionItems(sprint: Snapshot | null, reviews: ReviewSnapshot | null): Attention[] {
  const result: Attention[] = [];
  for (const ticket of sprint?.tickets ?? []) {
    if (ticket.statusRole === 'blocked') result.push({ id: `blocked:${ticket.key}`, title: `${ticket.key} · ${ticket.summary}`, reason: 'Blocked ticket', href: `#/work/${encodeURIComponent(ticket.key)}`, kind: 'ticket' });
    if (ticket.statusRole === 'ready_for_testing' && (ticket.testingWaitingAgeMs ?? 0) >= 24 * 3_600_000) result.push({ id: `testing:${ticket.key}`, title: `${ticket.key} · ${ticket.summary}`, reason: 'Waiting for testing for at least 24 hours', href: `#/work/${encodeURIComponent(ticket.key)}`, kind: 'ticket' });
  }
  for (const item of reviews?.items ?? []) if (item.aging && !item.draft) result.push({ id: `review:${item.id}`, title: item.title, reason: 'Review exceeds the configured aging threshold', href: item.url, kind: 'review' });
  return result;
}

export function localDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function ticketsForPerson(tickets: Ticket[], name: string): Ticket[] {
  const selected = name.trim().toLocaleLowerCase();
  return selected ? tickets.filter((ticket) => ticket.assignee?.trim().toLocaleLowerCase() === selected && ticket.statusRole !== 'done') : [];
}

export function reviewsForPerson(items: MergeRequest[], name: string): MergeRequest[] {
  const selected = name.trim().toLocaleLowerCase();
  return selected ? items.filter((item) => item.reviewers.some((person) => person.name.trim().toLocaleLowerCase() === selected)
    && item.author.name.trim().toLocaleLowerCase() !== selected && !item.draft
    && !item.approvedBy.some((person) => person.name.trim().toLocaleLowerCase() === selected)) : [];
}
