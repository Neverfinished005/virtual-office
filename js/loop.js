// The loop: screenshot → issue → agent → PR → review → merged, and what is waiting on me.
import { getState, update, isMe } from './store.js';

const lc = (s) => String(s || '').toLowerCase();

// A PR's reviewers are GitHub logins, people ids or 'me' (demo mode).
export function reviewerIsMe(pr, state = getState()) {
  const mine = [state.auth?.login, state.profile?.name].filter(Boolean).map(lc);
  return (pr.reviewers || []).some((r) => isMe(r) || mine.includes(lc(r)));
}

const isOpenPr = (p) => p.state === 'open' || p.state === 'draft';

export function needsMe(state) {
  const reviews = state.prs.filter((p) => isOpenPr(p) && p.review !== 'approved' && reviewerIsMe(p, state));
  const approvals = (state.approvals || []).filter((a) => a.status === 'pending');
  const issues = state.issues.filter((i) => i.status === 'open' && isMe(i.assignee));
  const joins = state.office?.isAdmin ? (state.members || []).filter((m) => m.access === 'pending') : [];
  return { reviews, approvals, issues, joins, count: reviews.length + approvals.length + issues.length + joins.length };
}

export const logLine = (text) => ({ at: new Date().toISOString(), text });

export function logIssue(id, text) {
  update((s) => ({ issues: s.issues.map((i) => (i.id === id ? { ...i, log: [...(i.log || []), logLine(text)] } : i)) }));
}

export function answerApproval(id, status, reply = '') {
  update((s) => ({
    approvals: s.approvals.map((a) => (a.id === id
      ? { ...a, status, reply, answeredBy: s.profile?.name || '', answeredAt: new Date().toISOString() } : a)),
  }));
}
