import assert from 'node:assert/strict';
import test from 'node:test';
import { attentionItems, localDay, relatedReviews, reviewsForPerson, ticketsForPerson } from '../src/features/workspace/logic.js';
import type { MergeRequest, ReviewSnapshot } from '../src/features/reviews/types.js';
import type { Snapshot, Ticket } from '../src/features/sprint/types.js';

const review = (title: string, branch: string): MergeRequest => ({ id: title, iid: 1, projectId: 1, project: 'team/api', title, sourceBranch: branch, targetBranch: 'main', url: 'https://example.test/review',
  author: { username: 'sam', name: 'Sam' }, reviewers: [], approvedBy: [], createdAt: '', updatedAt: '', draft: false, pipelineStatus: null, pipelineKnown: false,
  approval: { approved: null, required: null, left: null, userCanApprove: null, userHasApproved: null }, mine: false, waitingForMe: false, aging: false });

test('ticket context links only an exact key in title or branch', () => {
  const items = [review('DEMO-101 Search', 'feature/search'), review('Other change', 'feature/DEMO-101'), review('DEMO-1010 unrelated', 'feature/else'), review('A-DEMO-101B unrelated', 'feature/else')];
  assert.deepEqual(relatedReviews('DEMO-101', items).map((item) => item.title), ['DEMO-101 Search', 'Other change']);
});

test('team attention excludes ordinary work and personal selection uses exact assignee', () => {
  const base: Ticket = { key: 'DEMO-1', type: 'Story', summary: 'Blocked task', description: '', status: 'Blocked', statusCategory: '', statusRole: 'blocked', statusEnteredAt: null, statusAgeMs: null, createdAt: null, addedToSprintAt: null, doneAt: null,
    assignee: 'Alex Morgan', tester: null, testing: 'none', testingAgeMs: null, testingWaitingAgeMs: null, testingTask: null, subtasks: [], linkedIssues: [], storyPoints: null, originalEstimateSeconds: null, timeSpentSeconds: 0, updatedAt: null, url: 'https://example.test/DEMO-1' };
  const sprint: Snapshot = { source: 'mock', fetchedAt: '', statusMappingConfirmed: true, sprint: null, tickets: [base, { ...base, key: 'DEMO-2', statusRole: 'ready_for_testing', testingWaitingAgeMs: 25 * 3_600_000, assignee: 'Sam' }, { ...base, key: 'DEMO-3', statusRole: 'done' }], daily: { timeZone: 'UTC', windowStart: '', ticketSeconds: 180 } };
  const aging = { ...review('Review', 'feature/else'), aging: true };
  const reviews: ReviewSnapshot = { source: 'mock', fetchedAt: '', group: '', viewer: { username: 'alex', name: 'Alex Morgan' }, staleAfterDays: 2, items: [aging] };
  assert.equal(attentionItems(sprint, reviews).length, 3);
  assert.deepEqual(ticketsForPerson(sprint.tickets, 'alex morgan').map((item) => item.key), ['DEMO-1']);
  assert.equal(localDay(new Date(2026, 10, 14)), '2026-11-14');
});

test('My Day reviews use the signed-in display name rather than a shared provider token owner', () => {
  const mine = { ...review('For Alex', 'feature/one'), reviewers: [{ username: 'alex', name: 'Alex Morgan' }], waitingForMe: false };
  const other = { ...review('For Sam', 'feature/two'), reviewers: [{ username: 'sam', name: 'Sam Taylor' }], waitingForMe: true };
  assert.deepEqual(reviewsForPerson([mine, other], 'Alex Morgan').map((item) => item.title), ['For Alex']);
  assert.deepEqual(reviewsForPerson([{ ...mine, approvedBy: [{ username: 'alex', name: 'Alex Morgan' }] }], 'Alex Morgan'), []);
});
