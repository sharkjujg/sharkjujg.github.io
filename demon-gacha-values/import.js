// Reads card files: the grading helper's export, or the game's own "Download my data" file. Nothing is uploaded.
(function (root) {
  'use strict';
  const Store = typeof module !== 'undefined' && module.exports ? require('./store.js') : root.GradeStore;
  const FORMAT = 'demon-gacha-cards';
  const LIKELY = /card|collection|inventor|owned/i;
  const NOT_CARDS = /pack|open|trade|message|pull|history|log|event|duel|deck|friend|badge|offer|request|graded?ing/i;
  const pick = (row, keys) => { for (const k of keys) if (row[k] != null) return row[k]; return null; };
  const yes = (v) => v === true || v === 1 || v === '1' || v === 'true';

  // `known` is the community list's cards. It fills in name, rank, tier and points.
  function readCards(json, known) {
    const byId = new Map(known.map((c) => [String(c.id), c]));
    const byGd = new Map(known.filter((c) => c.gdId).map((c) => [String(c.gdId), c]));
    const byName = new Map();
    for (const c of known) byName.set(c.name.toLowerCase(), byName.has(c.name.toLowerCase()) ? null : c); // null = shared name

    if (json?.format === FORMAT && Array.isArray(json.cards)) {
      const cards = json.cards.filter(valid).map((c) => ({ ...c, name: String(c.name), graded: c.graded.map((g) => ({ ...g })) }));
      if (!cards.length) throw Error('That file has no cards in it.');
      return { cards, source: 'helper' };
    }

    const find = (row) => {
      if (!row || typeof row !== 'object') return null;
      for (const k of ['level_id', 'levelId', 'level', 'card_id', 'cardId', 'card', 'id', 'gdId', 'gd_id']) {
        const v = row[k];
        if (v && typeof v === 'object') { const c = find(v); if (c) return c; } else if (v != null) {
          const c = byId.get(String(v)) ?? (/gd/i.test(k) ? byGd.get(String(v)) : null);
          if (c) return c;
        }
      }
      const name = pick(row, ['levelName', 'level_name', 'cardName', 'name', 'level']);
      return typeof name === 'string' ? byName.get(name.toLowerCase()) ?? null : null;
    };

    // Take the list that looks most like a collection. Pack openings and trades list cards too, so skip those.
    const lists = [];
    (function walk(node, path, depth) {
      if (!node || typeof node !== 'object' || depth > 4) return;
      const last = path.at(-1) ?? '';
      if (NOT_CARDS.test(last)) return;
      if (Array.isArray(node)) {
        const hits = node.reduce((t, r) => t + !!find(r), 0);
        if (hits && hits >= node.length * 0.5) lists.push({ path, rows: node, score: (LIKELY.test(last) ? 1e6 : 0) + hits });
        return;
      }
      for (const [k, v] of Object.entries(node)) walk(v, [...path, k], depth + 1);
    })(json, [], 0);
    lists.sort((a, b) => b.score - a.score);
    if (!lists.length) {
      const keys = json && typeof json === 'object' ? Object.keys(json).slice(0, 12).join(', ') : '';
      throw Error(`I couldn't find your cards in that file.${keys ? ` It contains: ${keys}.` : ''}`);
    }

    const out = new Map();
    for (const row of lists[0].rows) {
      const info = find(row);
      if (!info) continue;
      const value = info.officialValue ?? 0;
      if (row.total != null && ('totalHolo' in row || Array.isArray(row.graded))) {
        out.set(info.id, Store.parseItem({ ...row, id: info.id, name: info.name, rank: info.rank, tier: info.tier, value }));
        continue;
      }
      const c = out.get(info.id) ?? { id: info.id, name: info.name, rank: info.rank, tier: info.tier, value,
        normal: 0, holo: 0, normalFree: 0, holoFree: 0, favNormal: false, favHolo: false, graded: [] };
      out.set(info.id, c);
      const holo = yes(pick(row, ['holo', 'isHolo', 'is_holo']));
      const grade = Number(row.grade) || null;
      const n = Math.max(0, Math.floor(Number(pick(row, ['n', 'count', 'copies', 'quantity', 'qty', 'amount']) ?? 1)) || 0);
      if (yes(pick(row, ['favorite', 'favourite', 'is_favorite', 'fav']))) c[holo ? 'favHolo' : 'favNormal'] = true;
      if (grade >= 1 && grade <= 10) {
        const g = c.graded.find((x) => x.holo === holo && x.grade === grade);
        if (g) { g.n += n; g.free += n; } else if (n) c.graded.push({ holo, grade, n, free: n });
      } else {
        const kind = holo ? 'holo' : 'normal';
        c[kind] += n;
        c[`${kind}Free`] += n;
      }
    }
    const cards = [...out.values()].filter((c) => Store.copies(c) > 0);
    if (!cards.length) throw Error('That file has no cards in it.');
    return { cards, source: 'game', list: lists[0].path.join('.') };
  }

  const whole = (v) => Number.isInteger(v) && v >= 0 && v < 1e6;
  function valid(c) {
    return c && c.id != null && [c.normal, c.holo, c.normalFree, c.holoFree].every(whole) && c.normalFree <= c.normal && c.holoFree <= c.holo
      && Number.isFinite(c.value) && Array.isArray(c.graded) && c.graded.every((g) => g.grade >= 1 && g.grade <= 10 && whole(g.n) && whole(g.free) && g.free <= g.n);
  }

  const api = { readCards, FORMAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardImport = api;
})(globalThis);
