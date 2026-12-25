// Trade values. Ungraded values come from the community list; graded ones are worked out here.
(function (root) {
  'use strict';
  const Solver = typeof module !== 'undefined' && module.exports ? require('./solver.js') : root.GradeSolver;
  const { PROB, gradeMult } = Solver;

  // The community list's rule: a hand-set value, or a curve through its anchor cards (straight lines on log-log axes).
  function curve(anchors, rank) {
    const p = [...anchors.anchors].sort((a, b) => a.rank - b.rank);
    if (rank <= p[0].rank) return p[0].value;
    let i = p.findIndex((x) => x.rank >= rank);
    if (i < 0) i = p.length - 1;
    const [a, b] = [p[i - 1], p[i]];
    const t = Math.log(rank / a.rank) / Math.log(b.rank / a.rank);
    return Math.max(anchors.curve?.min ?? 0.001, a.value * (b.value / a.value) ** t);
  }
  function ungraded(card, holo, anchors) {
    if (card.confirmed === false) return null;
    if (holo && card.holoOverride != null) return Number(card.holoOverride);
    const v = card.valueOverride != null ? Number(card.valueOverride) : curve(anchors, card.rank);
    return holo ? v * 3 : v;
  }

  const averageMult = (apex) => PROB.reduce((t, p, i) => t + p * gradeMult(i + 1, apex), 0);
  const median = (list) => { const s = [...list].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };

  // What one point of burn material costs in trade value: the cheapest tier's typical price per point.
  function burnPrice(cards, anchors) {
    const tiers = new Map();
    for (const c of cards) {
      const v = ungraded(c, false, anchors);
      if (!(c.officialValue > 0) || !(v > 0)) continue;
      tiers.set(c.tier, [...(tiers.get(c.tier) ?? []), v / c.officialValue]);
    }
    return Math.min(...[...tiers.values()].filter((l) => l.length >= 5).map(median));
  }

  // Grading costs the card plus burned cards worth the same points, and gives a random grade. A fair price is one where
  // the average result is worth what it cost. That gives: value x grade multiplier x factor.
  // Capped at 1: when burning costs more than grading adds, nobody grades that card, and points alone set the price.
  function gradeFactor(card, holo, base, fuel) {
    const burn = (card.officialValue ?? 0) * (holo ? 3 : 1) * fuel;
    return Math.min(1, (1 + burn / base) / averageMult(card.tier === 'Apex'));
  }

  function pricer(cards, anchors) {
    const fuel = burnPrice(cards, anchors);
    return {
      fuel,
      value(card, holo = false, grade = null) {
        const base = ungraded(card, holo, anchors);
        if (base == null || !grade) return base;
        if (!(card.officialValue > 0)) return null; // cards without points can't be graded
        return base * gradeMult(grade, card.tier === 'Apex') * gradeFactor(card, holo, base, fuel);
      },
      factor: (card, holo = false) => gradeFactor(card, holo, ungraded(card, holo, anchors), fuel),
    };
  }

  const format = (v) => (v == null || !Number.isFinite(v) ? '–' : v >= 100 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v >= 0.1 ? v.toFixed(3) : v.toFixed(4));

  const api = { curve, ungraded, burnPrice, pricer, averageMult, format };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Values = api;
})(globalThis);
