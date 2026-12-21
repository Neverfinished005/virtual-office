// Minimal GitHub REST client, called straight from the browser (api.github.com allows CORS).
// The token is either a personal access token pasted in Settings or, in the shared office, the
// token from "Sign in with GitHub". It never leaves the browser except in requests to api.github.com.
const API = 'https://api.github.com';
const TOKEN_KEY = 'virtual-office:gh-token';
const OAUTH_KEY = 'virtual-office:gh-oauth';

export const getPat = () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
export const getOAuthToken = () => localStorage.getItem(OAUTH_KEY) || '';
export const getToken = () => getPat() || getOAuthToken();

export function setOAuthToken(token) {
  if (token) localStorage.setItem(OAUTH_KEY, token);
  else localStorage.removeItem(OAUTH_KEY);
}

export function setToken(token, remember) {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token.trim());
}

export const isRepo = (repo) => /^[\w.-]+\/[\w.-]+$/.test(repo || '');

async function gh(path, { method = 'GET', body } = {}) {
  const token = getToken();
  if (!token) throw new Error('Add a GitHub token in Settings first.');
  const res = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.errors?.map((e) => e.message || e.code).filter(Boolean).join('; ');
    throw new Error(`${data?.message || res.statusText}${detail ? ` — ${detail}` : ''} (HTTP ${res.status})`);
  }
  return data;
}

export const getViewer = () => gh('/user');
export const getRepo = (repo) => gh(`/repos/${repo}`);
export const listBranches = (repo) => gh(`/repos/${repo}/branches?per_page=100`);
export const listOpenPulls = (repo) => gh(`/repos/${repo}/pulls?state=open&per_page=30`);

export const createPull = (repo, { title, head, base, body, draft }) =>
  gh(`/repos/${repo}/pulls`, { method: 'POST', body: { title, head, base, body, draft } });

export const requestReviewers = (repo, number, reviewers) =>
  gh(`/repos/${repo}/pulls/${number}/requested_reviewers`, { method: 'POST', body: { reviewers } });

export const createIssue = (repo, { title, body, labels }) =>
  gh(`/repos/${repo}/issues`, { method: 'POST', body: { title, body, labels } });

// Shape a GitHub pull request into the app's PR record.
export const toPr = (p) => ({
  id: `gh-${p.id}`, number: p.number, title: p.title, head: p.head?.ref, base: p.base?.ref,
  author: p.user?.login, url: p.html_url, state: p.draft ? 'draft' : p.state, linked: '',
  reviewers: (p.requested_reviewers || []).map((r) => r.login), createdAt: p.created_at, source: 'github',
});

// A sync replaces the GitHub PRs. The list from GitHub has no office link, review or CI status,
// so carry those over from the copy we already have.
export const mergePulls = (fresh, current) => [
  ...fresh.map((f) => {
    const old = current.find((p) => p.id === f.id);
    return old ? { ...f, linked: old.linked || '', review: old.review, ci: old.ci } : f;
  }),
  ...current.filter((p) => p.source !== 'github'),
];
