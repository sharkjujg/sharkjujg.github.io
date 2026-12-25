// Grading maths for Extreme Demon Gacha. No browser code here, so it can be tested with Node.
//
// Game facts (read from the site's own public page code, 25 Dec 2026):
//  - A grade is the LOWER of two 1-10 rolls, so grade g has a (21 - 2g)% chance.
//  - The grade multiplies the card's value. Apex cards only get half of the bonus. Holo is x3 and stacks.
//  - Your score from a level = value x (best copy + 2nd best / 2 + 3rd best / 3 + ...).
//  - Burned face value must be at least the graded face value. Extra burned value is lost.
//  - A graded card can't be graded again, but it can be burned, at its graded value.
//
// Method: give burn value ("fuel") a price L, in score points per point of fuel. For a given price every level
// can be solved by itself. L is then set to the price where fuel used and fuel made balance over the collection.
(function (root) {
  'use strict';
  const MULT = [1, 1.1, 1.3, 1.5, 1.7, 2, 3, 5, 7, 10];
  const PROB = MULT.map((_, i) => (19 - 2 * i) / 100);
  const HOLO = 3;
  const MAX_PRICE = 0.9035; // above 0.904 grading never pays
  const TOP_TIERS = ['Mythic', 'Apex'];
  const LIMITS = { grade: 500, burnKinds: 500, burnGraded: 1000 };
  const EPS = 1e-9;

  const gradeMult = (g, apex) => (apex ? (MULT[g - 1] - 1) / 2 + 1 : MULT[g - 1]);
  const mult = (holo, grade, apex) => (holo ? HOLO : 1) * (grade ? gradeMult(grade, apex) : 1);

  // Same total as the site: copies sorted best first, the j-th one counts 1/j.
  function levelScore(mults) {
    return [...mults].sort((a, b) => b - a).reduce((s, m, i) => s + m / (i + 1), 0);
  }

  // Seeded random numbers: the same collection always gives the same plan.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const roll = (r) => 1 + Math.floor(Math.min(r() * 10, r() * 10));

  // How many copies of a level are worth keeping at this price: the j-th copy is kept while 1/j > L.
  const keepCount = (L) => Math.max(1, Math.ceil(1 / L - EPS) - 1);

  // Inside the solver a copy is one whole number: multiplier x 200, plus 1 if holo. Bigger is better.
  const code = (m, holo) => Math.round(m * 100) * 2 + (holo ? 1 : 0);
  const valueOf = (x) => (x >> 1) / 100;
  const NORMAL = code(1, false);
  const HOLO_CODE = code(HOLO, true);
  const desc = (a, b) => b - a;
  const isHolo = (x) => (x & 1) === 1;
  const faceSum = (list) => { let t = 0; for (const x of list) t += valueOf(x); return t; };

  // A state is one level: n / h = ungraded normal / holo copies that may be graded.
  // `loose` = other copies that may be burned, `fixed` = copies that can't be (favourite, in a trade).
  // nFixed / hFixed: the ungraded normal / holo copies can't be burned (favourites can still be graded).
  function makeModel(L, { protectHolo = true, keepGrade = 11 } = {}) {
    const K = keepCount(L);
    const cap = K + 1;
    const rankWorth = (list) => {
      let s = 0;
      for (let i = 0; i < list.length; i++) s += valueOf(list[i]) * (1 / (i + 1) - L);
      return s;
    };

    // Best result if grading stopped now. Everything is credited as burned at price L, then the kept copies
    // get their score back minus that credit. Leaves out L x (sum of all), which the callers add.
    function keepWorth(loose, fixed) {
      loose.sort(desc);
      const spareHolo = protectHolo && !fixed.some(isHolo) ? loose.find(isHolo) : undefined;
      const top = loose.length > K ? loose.slice(0, K) : loose;
      if (!fixed.length && (spareHolo === undefined || top.includes(spareHolo))) return rankWorth(top);
      let lock = fixed;
      let rest = top;
      if (spareHolo !== undefined) {
        lock = [...fixed, spareHolo];
        const at = top.indexOf(spareHolo);
        if (at >= 0) rest = top.filter((_, i) => i !== at);
        // Keeping a holo must not push out a better normal copy.
        if (at !== 0 && !fixed.length) { lock.push(rest[0]); rest = rest.slice(1); }
      }
      let best = -Infinity;
      for (let k = rest.length; k >= 0; k--) best = Math.max(best, rankWorth([...lock, ...rest.slice(0, k)].sort(desc)));
      return best;
    }

    // Trim a state to what decides the next move. Loose copies ranked below K are always fuel.
    function norm(s) {
      if (s.loose.length <= 1) return s;
      const all = [...s.loose].sort(desc);
      const loose = all.slice(0, K);
      if (protectHolo && !loose.some(isHolo)) {
        const h = all.find(isHolo);
        if (h !== undefined) loose.push(h);
      }
      return { ...s, loose };
    }
    const memo = new Map();
    const keyOf = (s) => `${+s.apex}|${s.nFixed ? `f${s.n}` : Math.min(s.n, cap)}|${s.hFixed ? `f${s.h}` : Math.min(s.h, cap)}|${s.loose}|${s.fixed}`;

    function worth(s, n = s.n, h = s.h, extra = 0, extraFixed = false) {
      const loose = s.loose.slice();
      const fixed = s.fixed.length || s.nFixed || s.hFixed ? s.fixed.slice() : [];
      for (let i = s.nFixed ? n : Math.min(n, cap); i > 0; i--) (s.nFixed ? fixed : loose).push(NORMAL);
      for (let i = s.hFixed ? h : Math.min(h, cap); i > 0; i--) (s.hFixed ? fixed : loose).push(HOLO_CODE);
      if (extra) (extraFixed ? fixed : loose).push(extra);
      return keepWorth(loose, fixed);
    }

    // Expected gain, in points per point of level value, from grading one more copy, fuel already paid for.
    function gains(raw) {
      const s = norm(raw);
      const key = keyOf(s);
      let out = memo.get(key);
      if (out) return out;
      const now = worth(s);
      out = [-Infinity, -Infinity];
      for (const holo of [0, 1]) {
        if (!(holo ? s.h : s.n)) continue;
        const base = holo ? HOLO : 1;
        let e = 0;
        for (let g = 1; g <= 10; g++) {
          const m = base * gradeMult(g, s.apex);
          const after = worth(s, s.n - !holo, s.h - holo, code(m, holo), g >= keepGrade || (holo ? s.hFixed : s.nFixed));
          e += PROB[g - 1] * (after + L * (m - base));
        }
        out[holo] = e - now - L * base;
      }
      memo.set(key, out);
      return out;
    }
    // Which kind to grade next: best gain per point of fuel. null = stop.
    function next(s) {
      const [a, b] = gains(s);
      if (a <= EPS && b <= EPS) return null;
      return b / HOLO >= a ? { holo: true, gain: b } : { holo: false, gain: a };
    }
    function graded(s, holo, g) {
      const m = code((holo ? HOLO : 1) * gradeMult(g, s.apex), holo);
      const fix = g >= keepGrade || (holo ? s.hFixed : s.nFixed);
      return {
        ...s, n: s.n - !holo, h: s.h - !!holo,
        loose: fix ? s.loose : [...s.loose, m], fixed: fix ? [...s.fixed, m] : s.fixed,
      };
    }

    // Play one level to the end. Returns score + L x fuel left, and the fuel left.
    function play(start, grades) {
      let s = norm(start);
      let faces = s.n + s.h * HOLO + faceSum(start.loose) + faceSum(start.fixed);
      let paid = 0;
      for (let i = 0; ; i++) {
        const move = next(s);
        if (!move) break;
        const g = grades[i % grades.length];
        const base = move.holo ? HOLO : 1;
        faces += base * (gradeMult(g, s.apex) - 1);
        paid += base;
        s = norm(graded(s, move.holo, g));
      }
      return { value: worth(s) + L * (faces - paid), state: s, faces, paid };
    }

    // Fuel made minus fuel used, from the slope of the best value in L (faces kept are not fuel).
    function netFuel(start, grades) {
      const { state: s, faces, paid } = play(start, grades);
      return faces - paid - keptFace(s);
    }
    function keptFace(s) {
      const list = [...s.loose, ...Array(s.nFixed ? 0 : Math.min(s.n, cap)).fill(NORMAL), ...Array(s.hFixed ? 0 : Math.min(s.h, cap)).fill(HOLO_CODE)].sort(desc);
      const fixed = [...s.fixed, ...Array(s.nFixed ? s.n : 0).fill(NORMAL), ...Array(s.hFixed ? s.h : 0).fill(HOLO_CODE)];
      const kept = list.slice(0, Math.max(0, K - fixed.length) || (fixed.length ? 0 : 1));
      if (protectHolo && !kept.some(isHolo) && !fixed.some(isHolo)) {
        const h = list.find(isHolo);
        if (h !== undefined) kept.push(h);
      }
      return faceSum(kept) + faceSum(fixed);
    }
    return { L, K, gains, next, graded, play, netFuel, worth, norm, keyOf, protectHolo, keepGrade };
  }

  // Turn a stored card into a solver state. See parseItem in store.js for the shape.
  function stateOf(c, keepGrade = 11) {
    const apex = c.tier === 'Apex';
    const tag = (holo, grade) => code(mult(holo, grade, apex), holo);
    const loose = [];
    const fixed = [];
    for (const g of c.graded) {
      const fav = g.holo ? c.favHolo : c.favNormal;
      const free = fav || g.grade >= keepGrade ? 0 : g.free;
      for (let i = 0; i < g.n; i++) (i < free ? loose : fixed).push(tag(g.holo, g.grade));
    }
    for (let i = c.normalFree; i < c.normal; i++) fixed.push(NORMAL);
    for (let i = c.holoFree; i < c.holo; i++) fixed.push(HOLO_CODE);
    return { apex, n: c.normalFree, h: c.holoFree, nFixed: !!c.favNormal, hFixed: !!c.favHolo, loose, fixed };
  }

  const gradeTable = (sims, len, seed = 1) => {
    const r = rng(seed);
    return Array.from({ length: sims }, () => Array.from({ length: len }, () => roll(r)));
  };

  // Price where the whole collection makes as much fuel as it uses.
  function findPrice(cards, opts = {}) {
    // Levels with the same copies behave the same, so solve each shape once.
    const shapes = new Map();
    for (const c of cards) {
      if (!(c.value > 0)) continue;
      const s = stateOf(c, opts.keepGrade);
      const key = `${+s.apex}|${s.n}|${s.h}|${+s.nFixed}${+s.hFixed}|${s.loose.sort(desc)}|${s.fixed.sort(desc)}`;
      const at = shapes.get(key);
      if (at) at.v += c.value; else shapes.set(key, { s, v: c.value });
    }
    const table = gradeTable(opts.sims ?? 24, 61, 7);
    const net = (L) => {
      const model = makeModel(L, opts);
      let total = 0;
      for (const { s, v } of shapes.values()) {
        let t = 0;
        for (const row of table) t += model.netFuel(s, row);
        total += v * t / table.length;
      }
      return total;
    };
    if (!shapes.size || net(MAX_PRICE) <= 0) return MAX_PRICE;
    let lo = 0.02;
    let hi = MAX_PRICE;
    if (net(lo) >= 0) return lo;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (net(mid) > 0) hi = mid; else lo = mid;
    }
    return hi;
  }

  // Cheapest order to burn a level's copies, and what each one really costs (above its price as fuel).
  function burnSteps(card, model, table, cache, reserve) {
    let s = stateOf(card, model.keepGrade);
    const steps = [];
    const apex = s.apex;
    const total = card.normal + card.holo + card.graded.reduce((t, g) => t + g.n, 0);
    let left = total;
    const worthOf = (st) => {
      const key = model.keyOf(model.norm(st)) + `#${st.n}#${st.h}#${faceSum(st.loose)}`;
      let v = cache.get(key);
      if (v == null) {
        v = 0;
        for (const row of table) v += model.play(st, row).value;
        v /= table.length;
        cache.set(key, v);
      }
      return v;
    };
    const spare = card.graded.flatMap((g) => {
      const fav = g.holo ? card.favHolo : card.favNormal;
      return fav || !g.free || g.grade >= model.keepGrade ? [] : [{ holo: g.holo, grade: g.grade, n: g.free }];
    });
    let normal = card.favNormal ? 0 : card.normalFree - (reserve && !reserve.holo ? 1 : 0);
    let holo = card.favHolo ? 0 : card.holoFree - (reserve && reserve.holo ? 1 : 0);
    const holoTotal = () => s.h + s.loose.filter(isHolo).length + s.fixed.filter(isHolo).length;
    // The best copy of a level always stays.
    const isBest = (m) => {
      const at = code(m, false);
      return [...s.loose, ...s.fixed].filter((x) => x >= at).length + (m <= 1 ? s.n : 0) + (m <= HOLO ? s.h : 0) <= 1;
    };
    let now = null;
    while (left > 1) {
      let best = null;
      const options = [];
      // Only the least valuable of each kind can be the best one to burn.
      const g0 = spare.filter((g) => g.n).sort((a, b) => mult(a.holo, a.grade, apex) - mult(b.holo, b.grade, apex));
      const gn = g0.find((g) => !g.holo);
      const gh = g0.find((g) => g.holo);
      if (gn) options.push(gn);
      if (gh) options.push(gh);
      if (normal > 0) options.push({ holo: false, grade: null });
      if (holo > 0) options.push({ holo: true, grade: null });
      now ??= worthOf(s);
      for (const o of options) {
        if (o.holo && model.protectHolo && holoTotal() <= 1) continue;
        const m = mult(o.holo, o.grade, apex);
        if (isBest(m)) continue;
        const after = { ...s, loose: [...s.loose] };
        if (o.grade) after.loose.splice(after.loose.indexOf(code(m, o.holo)), 1);
        else if (o.holo) after.h--; else after.n--;
        const w = worthOf(after);
        const ratio = Math.max(0, (now - w - model.L * m) / m);
        if (!best || ratio < best.ratio - 1e-9 || (ratio < best.ratio + 1e-9 && o.grade && !best.o.grade)) best = { o, m, after, w, ratio };
      }
      if (!best || best.ratio > 1) break;
      steps.push({ card, holo: !!best.o.holo, grade: best.o.grade, face: best.m * card.value, ratio: Math.max(best.ratio, steps.at(-1)?.ratio ?? 0) });
      if (best.o.grade) best.o.n--; else if (best.o.holo) holo--; else normal--;
      s = best.after;
      now = best.w;
      left--;
    }
    return steps;
  }

  // Build the next round: what to grade and what to burn for it.
  function plan(cards, options = {}) {
    const opts = { protectHolo: true, protectTop: true, keepGrade: 7, maxGrade: 30, maxBurnKinds: 60, perLevel: 1, ...options };
    // Many cards tie, so use a fixed order: the same collection always gets the same plan.
    const usable = cards.filter((c) => c.value > 0).sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1))
      // Protected tiers work like favourites: they can be graded but never burned, whatever their grade.
      .map((c) => (opts.protectTop && TOP_TIERS.includes(c.tier) ? { ...c, favNormal: true, favHolo: true } : c));
    const L = opts.price ?? findPrice(usable, opts);
    const model = makeModel(L, opts);

    const wants = [];
    const spread = gradeTable(40, 8, 3);
    const later = new Map();
    for (const c of usable) {
      let s = stateOf(c, opts.keepGrade);
      const move = model.next(s);
      if (!move) continue;
      const base = move.holo ? HOLO : 1;
      wants.push({ card: c, holo: move.holo, face: base * c.value, ratio: move.gain / base, gain: move.gain * c.value, nth: 0 });
      // Extra copies in the same round: average over what the earlier ones could roll.
      for (let k = 1; k < opts.perLevel; k++) {
        if ((move.holo ? s.h : s.n) <= k) break;
        const key = `${model.keyOf(model.norm(s))}#${k}`;
        let g = later.get(key);
        if (g == null) {
          g = 0;
          for (const row of spread) {
            let t = s;
            for (let i = 0; i < k; i++) t = model.graded(t, move.holo, row[i]);
            g += model.gains(t)[+move.holo];
          }
          g /= spread.length;
          later.set(key, g);
        }
        if (g <= EPS) break;
        wants.push({ card: c, holo: move.holo, face: base * c.value, ratio: g / base, gain: g * c.value, nth: k });
      }
    }

    const cache = new Map();
    const table = gradeTable(opts.sims ?? 24, 61, 11);
    const wantsBy = new Map();
    for (const w of wants) if (!w.nth) wantsBy.set(w.card.id, w);
    const fuel = usable.flatMap((c) => burnSteps(c, model, table, cache, wantsBy.get(c.id)));

    // Waiting costs nothing, so burn only (nearly) free copies while there are any: this round's bad grades
    // pay for the next round. Dearer copies are only used to get started.
    const FREE = 0.02;
    const minFace = Math.min(...wants.map((w) => w.face));
    const sum = (list) => list.reduce((t, x) => t + x.face, 0);
    let pool = fuel.filter((f) => f.ratio <= FREE);
    if (sum(pool) < minFace) pool = fuel;
    const bucket = (r) => Math.round(r / FREE);
    pool.sort((a, b) => bucket(a.ratio) - bucket(b.ratio) || !!b.grade - !!a.grade || b.face - a.face);

    // Biggest expected gain first. Under a card limit that is what makes each click count.
    wants.sort((a, b) => b.gain - a.gain || b.face - a.face);
    const maxKinds = Math.min(opts.maxBurnKinds, LIMITS.burnKinds);
    const kindKey = (f) => `${f.card.id}:${+f.holo}:${f.grade ?? ''}`;
    const firstKinds = new Set();
    pool = pool.filter((f) => firstKinds.has(kindKey(f)) || (firstKinds.size < maxKinds && firstKinds.add(kindKey(f))));
    const budget = sum(pool);
    const grade = [];
    const burn = [];
    let need = 0;
    const usedCopies = new Map();
    const copyKey = (x) => `${x.card.id}:${+x.holo}`;
    const freeCopies = (x) => (x.holo ? x.card.holoFree : x.card.normalFree);
    const maxGrade = Math.min(opts.maxGrade, LIMITS.grade);
    for (const w of wants) {
      if (grade.length >= maxGrade) break;
      if (need + w.face > budget + EPS) continue;
      grade.push(w);
      need += w.face;
    }

    const settle = () => {
      burn.length = 0;
      usedCopies.clear();
      for (const g of grade) usedCopies.set(copyKey(g), (usedCopies.get(copyKey(g)) ?? 0) + 1);
      const kinds = new Set();
      let have = 0;
      let gradedBurns = 0;
      const take = (f) => {
        const kind = kindKey(f);
        if (!kinds.has(kind) && kinds.size >= maxKinds) return false;
        if (f.grade && gradedBurns >= LIMITS.burnGraded) return false;
        if (!f.grade) {
          const u = usedCopies.get(copyKey(f)) ?? 0;
          if (u >= freeCopies(f)) return false;
          usedCopies.set(copyKey(f), u + 1);
        } else gradedBurns++;
        kinds.add(kind);
        burn.push(f);
        have += f.face;
        return true;
      };
      // Fill without overshooting, then close the gap with the piece that wastes least.
      const skipped = [];
      for (const f of pool) {
        if (have >= need - EPS) break;
        if (have + f.face > need + EPS || !take(f)) skipped.push(f);
      }
      while (have < need - EPS) {
        const gap = need - have;
        const inPlan = new Set(burn);
        const fit = skipped.filter((f) => !inPlan.has(f) && (f.grade || (usedCopies.get(copyKey(f)) ?? 0) < freeCopies(f)))
          .sort((a, b) => (a.face >= gap - EPS ? a.face - gap : 1e9 - a.face) - (b.face >= gap - EPS ? b.face - gap : 1e9 - b.face));
        if (!fit.length || !take(fit[0])) return false;
      }
      // Drop pieces the last one made unnecessary, then try one swap for a closer match.
      for (const f of [...burn].sort((a, b) => b.face - a.face)) {
        if (have - f.face >= need - EPS) { burn.splice(burn.indexOf(f), 1); have -= f.face; }
      }
      return true;
    };
    while (grade.length && !settle()) need -= grade.pop().face;
    // A last small burn has to be paid for by what it lets you grade.
    if (!grade.length) burn.length = 0;

    const burned = sum(burn);
    const group = (list) => {
      const map = new Map();
      for (const x of list) {
        const key = `${x.card.id}:${+x.holo}${x.grade ? `:${x.grade}` : ''}`;
        const at = map.get(key);
        if (at) at.n++;
        else map.set(key, { key, id: x.card.id, name: x.card.name, rank: x.card.rank, tier: x.card.tier, holo: x.holo, grade: x.grade ?? null, face: x.face, n: 1 });
      }
      return [...map.values()].sort((a, b) => a.rank - b.rank || b.holo - a.holo || (b.grade ?? 0) - (a.grade ?? 0));
    };
    return {
      price: L, keep: model.K, grade: group(grade), burn: group(burn), needed: need, burned, wasted: burned - need,
      waiting: wants.length - grade.length, ...roundOdds(usable, grade, burn),
    };
  }

  // Expected score change of this round by itself (exact site formula, averaged over sampled grades).
  function roundOdds(cards, grade, burn) {
    const by = new Map();
    const at = (c) => by.get(c.id) ?? by.set(c.id, { c, up: [], down: [] }).get(c.id);
    grade.forEach((g) => at(g.card).up.push(g));
    burn.forEach((b) => at(b.card).down.push(b));
    const r = rng(5);
    let expected = 0;
    for (const { c, up, down } of by.values()) {
      const apex = c.tier === 'Apex';
      const list = copiesOf(c);
      const before = levelScore(list);
      const drop = (m) => list.splice(list.findIndex((x) => Math.abs(x - m) < 1e-6), 1);
      down.forEach((d) => drop(mult(d.holo, d.grade, apex)));
      up.forEach((u) => drop(mult(u.holo, null, apex)));
      let after = 0;
      if (up.length === 1) {
        PROB.forEach((p, i) => { after += p * levelScore([...list, mult(up[0].holo, i + 1, apex)]); });
      } else if (up.length) {
        for (let i = 0; i < 300; i++) after += levelScore([...list, ...up.map((u) => mult(u.holo, roll(r), apex))]) / 300;
      } else after = levelScore(list);
      expected += (after - before) * c.value;
    }
    return { expected };
  }
  function copiesOf(c) {
    const apex = c.tier === 'Apex';
    return [...Array(c.normal).fill(1), ...Array(c.holo).fill(HOLO), ...c.graded.flatMap((g) => Array(g.n).fill(mult(g.holo, g.grade, apex)))];
  }
  const score = (cards) => cards.reduce((t, c) => t + (c.value > 0 ? Math.round(c.value * levelScore(copiesOf(c))) : 0), 0);

  const api = { MULT, PROB, HOLO, mult, gradeMult, levelScore, makeModel, stateOf, findPrice, plan, score, copiesOf, rng, roll, keepCount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GradeSolver = api;
})(globalThis);
