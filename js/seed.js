// Demo data so the office is alive before a backend is connected.
// kind: 'd' = sits at a desk (x,y is the desk), 's' = standing (x,y is the sprite), 'r' = AI agent at a desk.
export const SEED_PEOPLE = [
  ['priya', 'Priya', 'Frontend Dev', 'Engineering', 'Checkout buttons', 'focus', '#2563EB', '#1C1917', 50, 140, 'd'],
  ['rahul', 'Rahul', 'Backend Dev', 'Engineering', 'Payments API', 'focus', '#0EA5E9', '#3F2A1D', 170, 140, 'd'],
  ['claude', 'Claude Code', 'AI agent', 'Engineering', 'Fixing #12 pay button', 'agent', '', '', 290, 140, 'r'],
  ['ananya', 'Ananya', 'QA Engineer', 'Engineering', 'Testing checkout', 'focus', '#14B8A6', '#7C2D12', 410, 140, 'd'],
  ['codex', 'Codex', 'AI agent', 'Engineering', 'Writing tests', 'agent', '', '', 50, 260, 'r'],
  ['kabir', 'Kabir', 'DevOps', 'Engineering', 'Beta deploy', 'away', '#1E40AF', '#1C1917', 410, 260, 'd'],
  ['meera', 'Meera', 'UI/UX Designer', 'Design', 'Checkout mobile', 'focus', '#A855F7', '#1C1917', 590, 140, 'd'],
  ['jay', 'Jay', 'Product Designer', 'Design', 'Onboarding review', 'focus', '#C026D3', '#A16207', 590, 260, 'd'],
  ['sara', 'Sara', 'Content Writer', 'Marketing', 'Launch email', 'focus', '#EA580C', '#7C2D12', 50, 510, 'd'],
  ['vikram', 'Vikram', 'Growth', 'Marketing', 'Ad campaign', 'focus', '#F97316', '#1C1917', 190, 510, 'd'],
  ['neha', 'Neha', 'Account Exec', 'Sales', 'Client demo prep', 'focus', '#059669', '#3F2A1D', 410, 510, 'd'],
  ['tom', 'Tom', 'Sales Ops', 'Sales', 'Back at 14:00', 'away', '#047857', '#D6D3D1', 550, 510, 'd'],
  ['arjun', 'Arjun', 'Product Lead', 'Main Hall', 'Running stand-up', 'meeting', '#B45309', '#1C1917', 866, 150, 's'],
  ['lina', 'Lina', 'Marketing Lead', 'Main Hall', 'In stand-up', 'meeting', '#DB2777', '#78350F', 1046, 150, 's'],
  ['dev', 'Dev', 'Sales Exec', 'Lounge', 'Coffee break', 'away', '#475569', '#1C1917', 720, 470, 's'],
].map(([id, name, role, dept, doing, status, shirt, hair, x, y, kind]) => ({
  id, name, role, dept, doing, status, shirt, hair, kind,
  x: kind === 's' ? x : x + 30,
  y: kind === 's' ? y : y - 40,
}));

export const STATUS = {
  focus: { label: 'Focus', color: '#22C55E' },
  meeting: { label: 'In a meeting', color: '#F59E0B' },
  away: { label: 'Away', color: '#A8A29E' },
  agent: { label: 'Agent working', color: '#818CF8' },
  offline: { label: 'Offline', color: '#57534E' },
};

export const ISSUE_TAGS = {
  frontend: { label: 'FRONTEND', bg: '#BFDBFE', ink: '#1E3A8A' },
  backend: { label: 'BACKEND', bg: '#BBF7D0', ink: '#14532D' },
  uiux: { label: 'UI / UX', bg: '#E9D5FF', ink: '#581C87' },
  content: { label: 'CONTENT', bg: '#FED7AA', ink: '#7C2D12' },
  sales: { label: 'SALES BLOCKER', bg: '#FDE68A', ink: '#78350F' },
};

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

// Where an issue is in the loop: screenshot → issue → agent → PR → review → merged.
export const STAGES = [
  ['open', 'Open'], ['agent', 'Agent'], ['pr', 'PR open'], ['review', 'In review'], ['merged', 'Merged'],
];

export function issueStage(issue, prs, people = []) {
  const pr = prs.find((p) => p.linked === issue.id);
  if (pr?.state === 'merged' || issue.status !== 'open') return 'merged';
  if (pr && (pr.reviewers?.length || pr.review)) return 'review';
  if (pr) return 'pr';
  if (people.find((p) => p.id === issue.assignee)?.kind === 'r') return 'agent';
  return 'open';
}

export function seedState() {
  return {
    version: 1,
    profile: null,
    settings: { repo: '' },
    topic: { text: 'Ship the new checkout flow to beta', meta: 'Stand-up 10:30 · Main Hall' },
    tasks: [
      { id: 't1', title: 'Fix button width on checkout (mobile)', assignee: 'claude', status: 'review', createdAt: ago(300) },
      { id: 't2', title: 'Build address form validation', assignee: 'priya', status: 'progress', createdAt: ago(200) },
      { id: 't3', title: 'Hook up order summary to API', assignee: 'rahul', status: 'todo', createdAt: ago(180) },
      { id: 't4', title: 'Beta launch email', assignee: 'sara', status: 'progress', createdAt: ago(120) },
    ],
    issues: [
      { id: 'i1', title: 'Pay button overflows on small screens', tag: 'frontend', sev: 'High', desc: 'On iPhone SE the Pay button runs off the screen.', screenshot: '', reporter: 'Sara', reporterDept: 'Marketing', status: 'open', assignee: 'claude', createdAt: ago(40),
        log: [{ at: ago(40), text: 'Sara reported it with a screenshot' }, { at: ago(36), text: 'Claude Code took it' }, { at: ago(15), text: 'PR opened' }, { at: ago(13), text: 'CI passed' }, { at: ago(12), text: 'Review asked from you' }] },
      { id: 'i2', title: 'Order total takes 6s to load', tag: 'backend', sev: 'Medium', desc: 'Checkout summary spinner shows for ~6 seconds.', screenshot: '', reporter: 'Priya', reporterDept: 'Engineering', status: 'open', assignee: 'me', createdAt: ago(60) },
      { id: 'i3', title: 'Coupon field is hard to find', tag: 'uiux', sev: 'Low', desc: 'Two clients asked where to enter a coupon.', screenshot: '', reporter: 'Neha', reporterDept: 'Sales', status: 'open', assignee: '', createdAt: ago(120) },
    ],
    prs: [
      { id: 'p1', number: 0, title: 'Fix pay button overflow on small screens', head: 'fix/pay-button-width', base: 'main', author: 'Claude Code', url: '', state: 'open', linked: 'i1', createdAt: ago(15), source: 'demo', ci: 'pass', review: 'requested', reviewers: ['me'] },
      { id: 'p2', number: 0, title: 'Address form validation', head: 'feat/address-validation', base: 'main', author: 'Priya', url: '', state: 'draft', linked: 't2', createdAt: ago(30), source: 'demo', ci: 'fail' },
    ],
    // Agents asking a human before doing something.
    approvals: [
      { id: 'a1', agent: 'codex', question: 'Run the test suite against the staging database?', status: 'pending', createdAt: ago(3) },
    ],
  };
}
