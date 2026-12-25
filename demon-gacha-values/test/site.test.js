const test = require('node:test');
const assert = require('node:assert');
const V = require('../values.js');
const S = require('../solver.js');
const { readCards } = require('../import.js');

const anchors = { curve: { min: 0.001 }, anchors: [{ rank: 1, value: 23 }, { rank: 25, value: 1 }, { rank: 82, value: 0.2 }, { rank: 1676, value: 0.009 }] };
const tierOf = (r) => (r === 1 ? ['Apex', 10000] : r <= 10 ? ['Mythic', 3500] : r <= 35 ? ['Legendary', 1100] : r <= 100 ? ['Epic', 340] : r <= 260 ? ['Rare', 115] : r <= 640 ? ['Uncommon', 34] : ['Common', 11]);
const cards = Array.from({ length: 1676 }, (_, i) => ({ id: `id-${i + 1}`, gdId: 5000 + i, rank: i + 1, name: `Level ${i + 1}`, tier: tierOf(i + 1)[0], officialValue: tierOf(i + 1)[1] }));
const p = V.pricer(cards, anchors);

test('grading breaks even on average wherever grading is worth doing', () => {
  let checked = 0;
  for (const c of cards) for (const holo of [false, true]) {
    if (p.factor(c, holo) >= 1) continue;
    const avg = S.PROB.reduce((t, q, i) => t + q * p.fair(c, holo, i + 1), 0);
    const cost = p.value(c, holo) + c.officialValue * (holo ? 3 : 1) * p.fuel;
    assert.ok(Math.abs(avg / cost - 1) < 1e-9);
    checked++;
  }
  assert.ok(checked > 1000);
});
test('higher grades are always worth more, and the maths never beats the points multiplier', () => {
  for (const c of cards) for (let g = 1; g <= 10; g++) {
    assert.ok(g === 1 || p.value(c, false, g) > p.value(c, false, g - 1));
    assert.ok(p.fair(c, false, g) <= p.value(c) * S.gradeMult(g, c.tier === 'Apex') + 1e-9);
  }
});
test('feeling lifts 7 to 10, most of all 10, lowers 1, and grows with demand', () => {
  const c = cards[24];
  const lift = (g, demand) => { const k = { ...c, demand }; return p.value(k, false, g) / p.fair(k, false, g); };
  assert.ok(lift(1, 5) < 1 && lift(1, 9) < lift(1, 1));
  for (const g of [2, 3, 4, 5, 6]) assert.equal(lift(g, 9), 1);
  for (const d of [1, 5, 10]) for (const g of [8, 9, 10]) assert.ok(lift(g, d) > lift(g - 1, d) && lift(7, d) > 1);
  assert.ok(lift(10, 9) > lift(10, 5) && lift(10, 5) > lift(10, 1));
  const ratio = p.value({ ...c, demand: 5 }, false, 10) / p.value({ ...c, demand: 5 }, false, 9);
  assert.ok(ratio > 1.5 && ratio < 2, `10 against 9: ${ratio}`);
});
test('Apex gets half the bonus, every other tier the full one', () => {
  assert.equal(S.gradeMult(10, true), 5.5);
  assert.equal(S.gradeMult(10, false), 10);
});
test('hand-set values win, holo is x3 unless set, cards without points have no graded value', () => {
  assert.equal(p.value({ rank: 9, valueOverride: 2 }), 2);
  assert.equal(p.value({ rank: 9, valueOverride: 2 }, true), 6);
  assert.equal(p.value({ rank: 9, valueOverride: 2, holoOverride: 7 }, true), 7);
  assert.equal(p.value({ rank: 9, valueOverride: 2, officialValue: null }, false, 5), null);
});
test('reads several layouts of the game export, ignoring packs and trades', () => {
  const noise = { packOpenings: [{ cards: [{ level: 'id-1' }] }], trades: [{ level: 'id-2' }], profile: { id: 4 } };
  const want = (r) => { const c = r.cards.find((x) => x.id === 'id-3'); return [r.cards.length, c.normal, c.holo, c.graded.map((g) => [g.holo, g.grade, g.n]).join('|')]; };
  const a = readCards({ ...noise, cards: [{ level: 'id-3', holo: false, n: 4 }, { level: 'id-3', holo: true, n: 1 }, { level: 'id-3', holo: false, grade: 7, n: 2 }, { level: 'id-9', n: 1 }] }, cards);
  const b = readCards({ ...noise, collection: { items: [...Array(4).fill({ level_id: 'id-3', holo: 0 }), { level_id: 'id-3', holo: 1 }, ...Array(2).fill({ level_id: 'id-3', holo: 0, grade: 7 }), { level_id: 'id-9', holo: 0 }] } }, cards);
  const c = readCards({ ...noise, cards: [{ name: 'Level 3', total: 5, totalHolo: 1, graded: [{ holo: false, grade: 7, n: 2 }] }, { name: 'Level 9', total: 1, totalHolo: 0 }] }, cards);
  for (const r of [a, b, c]) assert.deepEqual(want(r), [2, 4, 1, 'false|7|2'].map((x, i) => (i === 3 ? 'false,7,2' : x)));
});
test('refuses files it can not read', () => {
  assert.throws(() => readCards({ profile: { id: 1 } }, cards), /couldn't find your cards.*profile/);
  assert.throws(() => readCards({ format: 'demon-gacha-cards', cards: [{ id: 'x', normal: -1 }] }, cards), /no cards/);
});
