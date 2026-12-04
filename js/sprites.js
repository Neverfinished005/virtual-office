// Pixel sprites drawn with CSS box-shadow: each character in a row is one 4x4 pixel.
const PX = 4;
const cache = new Map();

export function sprite(rows, palette) {
  const key = rows.join('|') + JSON.stringify(palette);
  if (cache.has(key)) return cache.get(key);
  const out = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = palette[row[x]];
      if (c) out.push(`${x * PX}px ${y * PX}px 0 0 ${c}`);
    }
  });
  const value = out.join(',');
  cache.set(key, value);
  return value;
}

const HUMAN_TOP = ['..HHHH..', '.HHHHHH.', '.HSSSSH.', '.SESSES.', '..SSSS..', '.TTTTTT.', 'STTTTTTS', 'S.TTTT.S', '..PPPP..'];
const LEGS = [
  ['..P..P..', '..P..P..', '.BB..BB.'],
  ['..P..P..', '.P....P.', 'BB....BB'],
];

export function human(shirt, hair, frame = 0, skin = '#F2C9A0') {
  return sprite(HUMAN_TOP.concat(LEGS[frame % 2]), { H: hair, S: skin, E: '#1C1917', T: shirt, P: '#334155', B: '#1C1917' });
}

export function robot() {
  return sprite(
    ['...AA...', '...AA...', '.GGGGGG.', '.GCGGCG.', '.GGGGGG.', '.GMMMMG.', '..GGGG..', '.TTTTTT.', 'GTTTTTTG', '..TTTT..', '..G..G..', '.GG..GG.'],
    { A: '#F43F5E', G: '#94A3B8', C: '#22D3EE', M: '#1E293B', T: '#6366F1' },
  );
}

export const PLANT = sprite(
  ['..GG.G..', '.GGLGGG.', 'GGLGGLGG', '.GGGGGG.', '..GGGG..', '..PPPP..', '..PPPP..', '...PP...'],
  { G: '#15803D', L: '#4ADE80', P: '#9A3412' },
);

export const COFFEE = sprite(
  ['KKKKKK..', 'KRRRRK..', 'KKKKKK..', 'K....KWW', 'K.WW.K.W', 'KKKKKKWW', 'KKKKKK..'],
  { K: '#292524', R: '#EF4444', W: '#F5F5F4' },
);
