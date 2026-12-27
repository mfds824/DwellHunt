// The floor plate: four homes around a lift core, in metres.
// Each home is described from its own outer corner: u runs inward along the long face, v runs inward from it.
export const W = 36, D = 24, TERR = 3.4;
export const units = {
  A: { sx: -1, sz: 1, U: 19 }, B: { sx: 1, sz: 1, U: 17 },
  C: { sx: -1, sz: -1, U: 19 }, D: { sx: 1, sz: -1, U: 17 },
};
export const toXZ = (id, u, v) => { const q = units[id]; return [q.sx * (W / 2 - u), q.sz * (D / 2 - v)]; };

export function layout(id) {
  const { U } = units[id], K = U - 5, four = id === 'C', three = id === 'C' || id === 'D';
  const w = (U - 7) / 3, b = [7, 7 + w, 7 + 2 * w, U];
  const beds = [0, 1, 2].map(i => ({ u0: b[i], v0: 0, u1: b[i + 1], v1: 5 }));
  if (four) beds.push({ u0: 0, v0: 8, u1: 4, v1: 12, side: true });
  const s1 = U - 3.5, s2 = U - 7;
  const baths = [{ u0: s1, v0: 6.3, u1: U, v1: 8 }, { u0: s2, v0: 6.3, u1: s1, v1: 8 }];
  if (three) baths.push({ u0: K - 2.8, v0: 9.9, u1: K, v1: 12 });
  const walls = [[7, 0, 7, 5]];                               // living / first bedroom
  for (let i = 0; i < 3; i++) walls.push([b[i] + 1.15, 5, b[i + 1], 5], [b[i + 1], 0, b[i + 1], 5]);
  walls.push([s2, 6.3, s2, 8], [s1, 6.3, s1, 8], [s2 + .9, 6.3, s1, 6.3], [s1 + .9, 6.3, U, 6.3], [s2, 8, K, 8]);
  walls.push([K, 9.2, K, 12], [K, 8, U, 8]);                  // to the lobby, with the front door gap
  if (three) walls.push([K - 2.8, 9.9, K - 2.8, 12], [K - 2.8, 9.9, K - .95, 9.9]);
  if (four) walls.push([0, 8, 2.9, 8], [4, 8, 4, 12]);
  walls.push([0, 12, K, 12]);
  return { U, K, beds, baths, walls, four };
}

export const rooms = {
  Living: { eye: [6.6, 7.35], look: [1.7, 1.5], fov: 66 },
  Dining: { eye: [8.7, 7.4], look: [3.6, 10.4], fov: 64 },
  Bedroom: { bed: 2 },
  Terrace: { eye: [2.9, 2.9], look: [-3, -3], fov: 68 },
};
export function roomView(id, name) {
  const r = rooms[name];
  if (r.bed === undefined) return r;
  const b = layout(id).beds[r.bed];
  return { eye: [b.u0 + .45, 4.1], look: [b.u1 - .5, .9], fov: 70 };
}

// Line drawing of the floor, used by the small map and the enquiry sheet.
export function planSVG(sel) {
  const line = [], fill = [];
  for (const id in units) {
    const { walls, U } = layout(id), p = (u, v) => toXZ(id, u, v).map(n => n.toFixed(2)).join(' ');
    const K = U - 5;
    const edge = `M${p(TERR, 0)}L${p(U, 0)}L${p(U, 8)}L${p(K, 8)}L${p(K, 12)}L${p(0, 12)}L${p(0, TERR)}`;
    fill.push(`<path class="home${id === sel ? ' on' : ''}" d="${edge}L${p(TERR, TERR)}Z"/>`);
    line.push(`<path class="terrace" d="M${p(TERR, 0)}L${p(0, 0)}L${p(0, TERR)}"/>`);
    line.push(`<path class="wall" d="${walls.map(w => `M${p(w[0], w[1])}L${p(w[2], w[3])}`).join('')}${edge}L${p(TERR, TERR)}Z"/>`);
  }
  return `<svg viewBox="-19 -13 38 26" aria-hidden="true">${fill.join('')}${line.join('')}<circle class="you" r=".9"/></svg>`;
}
