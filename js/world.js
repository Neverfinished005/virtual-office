// Static office layout: rooms, walls, desks and collision.
export const MAP_W = 1120;
export const MAP_H = 720;
const WALL = 8;
const DOOR = 60;

export const DEPARTMENTS = ['Engineering', 'Design', 'Marketing', 'Sales'];

export const DEPT_COLORS = {
  Engineering: '#2563EB', Design: '#A855F7', Marketing: '#EA580C', Sales: '#059669', Leadership: '#B45309',
};

// door: 'b' = doorway in the bottom wall, 't' = top wall. dx = doorway offset from the room's left edge.
export const ROOMS = [
  { name: 'Engineering', x: 20, y: 20, w: 520, h: 300, door: 'b', dx: 280, a: '#C7D2FE', b: '#B4C0F5', ink: '#312E81', note: 'Engineering chat joined' },
  { name: 'Design', x: 560, y: 20, w: 260, h: 300, door: 'b', dx: 150, a: '#E9D5FF', b: '#DCC3F7', ink: '#581C87', note: 'Design chat joined' },
  { name: 'Main Hall', x: 840, y: 20, w: 260, h: 300, door: 'b', dx: 40, a: '#FDE68A', b: '#F8DA70', ink: '#78350F', note: 'Stand-up room · voice call at stand-up time' },
  { name: 'Marketing', x: 20, y: 390, w: 340, h: 310, door: 't', dx: 140, a: '#FED7AA', b: '#FBC894', ink: '#7C2D12', note: 'Marketing chat joined' },
  { name: 'Sales', x: 380, y: 390, w: 300, h: 310, door: 't', dx: 120, a: '#A7F3D0', b: '#93E9C1', ink: '#064E3B', note: 'Sales chat joined' },
  { name: 'Lounge', x: 700, y: 390, w: 150, h: 310, door: 't', dx: 45, a: '#E7E5E4', b: '#D6D3D1', ink: '#292524', note: 'Casual chat · no work talk' },
  { name: 'Issues & PRs', x: 870, y: 390, w: 230, h: 310, door: 't', dx: 85, a: '#FECACA', b: '#FCB8B8', ink: '#7F1D1D', note: 'Click a note on a board to open it' },
];

export const DESKS = [
  [50, 140], [170, 140], [290, 140], [410, 140], [50, 260], [170, 260], [410, 260],
  [590, 140], [700, 140], [590, 260],
  [50, 510], [190, 510], [410, 510], [550, 510],
].map(([x, y]) => ({ x, y }));

export const FURNITURE = {
  hallTable: { x: 905, y: 130, w: 128, h: 80 },
  sofa: { x: 712, y: 630, w: 120, h: 44 },
  coffeeTable: { x: 735, y: 560, w: 64, h: 36 },
  issueBoard: { x: 880, y: 500, w: 104, h: 190 },
  prBoard: { x: 990, y: 500, w: 102, h: 190 },
};

export const SPAWN = { x: 400, y: 334 };

export function walls() {
  const out = [];
  for (const r of ROOMS) {
    const top = { x: r.x, y: r.y, w: r.w, h: WALL };
    const bot = { x: r.x, y: r.y + r.h - WALL, w: r.w, h: WALL };
    const split = (s) => [
      { x: s.x, y: s.y, w: r.dx, h: WALL },
      { x: s.x + r.dx + DOOR, y: s.y, w: r.w - r.dx - DOOR, h: WALL },
    ];
    out.push(...(r.door === 't' ? split(top) : [top]));
    out.push(...(r.door === 'b' ? split(bot) : [bot]));
    out.push({ x: r.x, y: r.y, w: WALL, h: r.h }, { x: r.x + r.w - WALL, y: r.y, w: WALL, h: r.h });
  }
  return out;
}

const SOLIDS = [
  ...walls(),
  ...DESKS.map((d) => ({ x: d.x, y: d.y, w: 92, h: 34 })),
  ...Object.values(FURNITURE),
];

// The avatar collides with its feet only, so heads can overlap walls (top-down look).
export function blocked(x, y) {
  const f = { x: x + 4, y: y + 32, w: 24, h: 16 };
  if (f.x < 0 || f.y < 0 || f.x + f.w > MAP_W || f.y + f.h > MAP_H) return true;
  return SOLIDS.some((s) => f.x < s.x + s.w && f.x + f.w > s.x && f.y < s.y + s.h && f.y + f.h > s.y);
}

export function roomAt(x, y) {
  const fx = x + 16, fy = y + 40;
  return ROOMS.find((r) => fx > r.x && fx < r.x + r.w && fy > r.y && fy < r.y + r.h) || null;
}

// Walking route between two points: out through the current room's door, along the hallway,
// in through the target room's door. Good enough for this layout (rooms open onto one hallway).
const HALL_Y = 334;
const doorX = (r) => r.x + r.dx + DOOR / 2 - 16;
export function route(from, to) {
  const a = roomAt(from.x, from.y), b = roomAt(to.x, to.y);
  if (a === b) return [to];
  const pts = [];
  if (a) pts.push({ x: doorX(a), y: a.door === 'b' ? a.y + a.h - 70 : a.y + 20 }, { x: doorX(a), y: HALL_Y });
  else pts.push({ x: from.x, y: HALL_Y });
  if (b) pts.push({ x: doorX(b), y: HALL_Y }, { x: doorX(b), y: b.door === 'b' ? b.y + b.h - 70 : b.y + 20 });
  pts.push(to);
  return pts;
}

// Spots to walk to by name.
export const SPOTS = { prBoard: { x: 1010, y: 440 }, issueBoard: { x: 900, y: 440 } };
