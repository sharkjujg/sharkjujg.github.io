// Turns the site's own collection answers into cards the solver can use. No browser code here either.
(function (root) {
  'use strict';

  const count = (list, holo, field) => (list ?? []).reduce((t, x) => t + (!!x.holo === holo && (!field || x[field]) ? x.n : 0), 0);

  // `item` is one entry of the site's /api/collection answer. total / totalHolo count ungraded copies only.
  function parseItem(item) {
    const holo = item.totalHolo ?? 0;
    const normal = (item.total ?? 0) - holo;
    const favorite = !!item.favorite;
    return {
      id: item.id, name: item.name, rank: item.rank, tier: item.tier, value: item.value ?? 0,
      normal, holo,
      normalFree: Math.max(0, normal - count(item.claimed, false, 'locked')),
      holoFree: Math.max(0, holo - count(item.claimed, true, 'locked')),
      favNormal: item.favoriteNormal ?? favorite, favHolo: item.favoriteHolo ?? favorite,
      graded: (item.graded ?? []).map((g) => ({
        holo: !!g.holo, grade: g.grade, n: g.n, free: Math.max(0, g.n - (g.held ?? []).filter((h) => h.locked).length),
      })),
    };
  }
  const copies = (c) => c.normal + c.holo + c.graded.reduce((t, g) => t + g.n, 0);

  // Apply a finished grading (what you sent and what came back) to the saved cards.
  function applyGrading(cards, request, graded) {
    const take = ({ level, holo, grade, n }) => {
      const c = cards[level];
      if (!c) return;
      if (grade) {
        const g = c.graded.find((x) => x.grade === grade && x.holo === !!holo);
        if (g) { g.n -= n; g.free = Math.max(0, g.free - n); }
        c.graded = c.graded.filter((x) => x.n > 0);
      } else {
        const kind = holo ? 'holo' : 'normal';
        c[kind] = Math.max(0, c[kind] - n);
        c[`${kind}Free`] = Math.max(0, c[`${kind}Free`] - n);
      }
    };
    [...(request.upgrade ?? []), ...(request.burn ?? [])].forEach(take);
    for (const r of graded ?? []) {
      const c = cards[r.id ?? r.level];
      if (!c) continue;
      const g = c.graded.find((x) => x.grade === r.grade && x.holo === !!r.holo);
      if (g) { g.n++; g.free++; } else c.graded.push({ holo: !!r.holo, grade: r.grade, n: 1, free: 1 });
    }
    for (const [id, c] of Object.entries(cards)) if (!copies(c)) delete cards[id];
  }

  const api = { parseItem, copies, applyGrading };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GradeStore = api;
})(globalThis);
