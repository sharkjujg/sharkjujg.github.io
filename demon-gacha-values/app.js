(() => {
  'use strict';
  const LIST = 'https://pinterittejeden-gif.github.io/EDG-value-list/data/';
  const TIERS = ['Apex', 'Mythic', 'Legendary', 'Epic', 'Rare', 'Uncommon', 'Common', 'Limited'];
  const PAGE = 100;
  const { format } = Values;
  const { MULT, PROB, gradeMult } = GradeSolver;
  const $ = (id) => document.getElementById(id);
  const n = (x) => Math.round(x).toLocaleString('en-US');
  function el(tag, props = {}, ...kids) {
    const { data, aria, ...rest } = props;
    const node = Object.assign(document.createElement(tag), rest);
    for (const [k, v] of Object.entries(data ?? {})) node.dataset[k] = v;
    for (const [k, v] of Object.entries(aria ?? {})) node.setAttribute(`aria-${k}`, v);
    node.append(...kids.filter((k) => k != null && k !== false));
    return node;
  }
  const tierTag = (tier) => { const s = el('span', { className: 'tier', textContent: tier }); s.style.setProperty('--c', `var(--${tier}, var(--muted))`); return s; };

  let cards = [];
  let pricer = null;
  let labels = {};
  let grade = null;
  let shown = PAGE;

  // ---- tabs ----
  function route(moved) {
    const tab = location.hash === '#grading' ? 'grading' : 'values';
    for (const t of ['values', 'grading']) $(`tab-${t}`).hidden = t !== tab;
    document.querySelectorAll('[data-tab]').forEach((a) => { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (moved === true) { scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  }
  addEventListener('hashchange', () => { if (['', '#values', '#grading'].includes(location.hash)) route(true); });

  // ---- trade values ----
  const demandOf = (c) => (c.demand == null ? null : Number(c.demand));
  const demandText = (d) => (d == null ? '–' : `${labels[String(Math.round(d))] ?? ''} ${Math.round(d)}/10`.trim());
  function matches() {
    const q = $('q').value.trim().toLowerCase();
    const tier = $('tier').value;
    const rank = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : null;
    const found = cards.filter((c) => (!tier || c.tier === tier) && (!q || c.rank === rank || c.name.toLowerCase().includes(q)));
    const by = {
      rank: (a, b) => a.rank - b.rank,
      name: (a, b) => a.name.localeCompare(b.name),
      demand: (a, b) => (demandOf(b) ?? -1) - (demandOf(a) ?? -1) || a.rank - b.rank,
    }[$('sort').value];
    if (by) return found.sort(by);
    const holo = $('sort').value === 'holo';
    const worth = new Map(found.map((c) => [c, pricer.value(c, holo, grade) ?? -1]));
    return found.sort((a, b) => worth.get(b) - worth.get(a) || a.rank - b.rank);
  }
  const thumb = (c) => el('img', { src: /^https:\/\/(i\.ytimg|img\.youtube)\.com\//.test(c.thumb) ? c.thumb : 'data:,', alt: '', loading: 'lazy', width: 72, height: 40 });
  function drawList() {
    if (!pricer) return;
    const all = matches();
    $('valueHead').textContent = grade ? `Grade ${grade}` : 'Value';
    $('holoHead').textContent = grade ? `Holo grade ${grade}` : 'Holo';
    $('list').hidden = !all.length;
    $('list').tBodies[0].replaceChildren(...all.slice(0, shown).map((c) => {
      const row = el('tr', {},
        el('td', { className: 'num', textContent: c.rank }),
        el('td', {}, el('div', { className: 'who' }, thumb(c), el('button', { type: 'button', textContent: c.name, aria: { haspopup: 'dialog' } }))),
        el('td', { className: 'wide' }, tierTag(c.tier)),
        el('td', { className: 'wide', textContent: demandText(demandOf(c)) }),
        el('td', { className: 'num', textContent: format(pricer.value(c, false, grade)) }),
        el('td', { className: 'num', textContent: format(pricer.value(c, true, grade)) }));
      row.onclick = () => openCard(c);
      return row;
    }));
    $('listInfo').textContent = all.length ? `${n(all.length)} card${all.length === 1 ? '' : 's'}` : 'No cards match. Try a different name or tier.';
    $('more').hidden = all.length <= shown;
  }
  function openCard(c) {
    const dlg = $('card');
    const close = el('button', { type: 'button', textContent: 'Close' });
    close.onclick = () => dlg.close();
    const line = (g) => el('tr', {}, el('th', { scope: 'row', textContent: g ? `Grade ${g}` : 'Ungraded' }),
      ...[false, true].map((h) => el('td', { className: 'num', textContent: format(pricer.value(c, h, g)) })),
      el('td', { className: 'num', textContent: c.officialValue ? n(c.officialValue * (g ? gradeMult(g, c.tier === 'Apex') : 1)) : '–' }));
    dlg.replaceChildren(
      el('div', { className: 'dlg-head' }, el('div', {}, el('h2', { id: 'cardTitle', textContent: `#${c.rank} ${c.name}` }), el('div', {}, tierTag(c.tier), ` · Demand ${demandText(demandOf(c))}`)), close),
      el('table', {}, el('thead', {}, el('tr', {}, ...['', 'Value', 'Holo value', 'Points'].map((t, i) => el('th', { scope: 'col', className: i ? 'num' : '', textContent: t })))),
        el('tbody', {}, ...[null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(line))),
      ...(c.note ? [el('p', { className: 'muted', textContent: `Community note: ${c.note}` })] : []));
    dlg.showModal();
  }
  $('card').addEventListener('click', (e) => { if (e.target === $('card')) $('card').close(); });

  const feel = (g) => { const f = Values.FEELING[g]; return f ? `${f > 0 ? '+' : '−'}${Math.round(Math.abs(f) * 100)}%` : '–'; };
  function setUpList() {
    $('gradePick').append(...[null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((g) => {
      const input = el('input', { type: 'radio', name: 'grade', className: 'sr', checked: g === grade });
      input.onchange = () => { grade = g; drawList(); };
      return el('label', {}, input, el('span', { textContent: g ?? 'Ungraded', aria: g ? { label: `Grade ${g}` } : {} }));
    }));
    $('tier').append(...TIERS.map((t) => el('option', { value: t, textContent: t })));
    for (const id of ['q', 'tier', 'sort']) $(id).addEventListener('input', () => { shown = PAGE; drawList(); });
    $('more').onclick = () => { const at = shown; shown += PAGE; drawList(); $('list').tBodies[0].rows[at]?.querySelector('button').focus(); };
    $('odds').tBodies[0].append(...MULT.map((m, i) => el('tr', {}, el('th', { scope: 'row', textContent: i + 1 }),
      ...[`${Math.round(PROB[i] * 100)}%`, `×${m}`, `×${gradeMult(i + 1, true)}`, feel(i + 1)].map((t) => el('td', { className: 'num', textContent: t })))));
  }

  async function load() {
    $('listInfo').textContent = 'Loading values…';
    try {
      const get = async (f) => { const r = await fetch(LIST + f, { cache: 'no-cache' }); if (!r.ok) throw Error(r.status); return r.json(); };
      const [list, anchors, meta] = await Promise.all([get('cards.json'), get('anchors.json'), get('meta.json').catch(() => null)]);
      cards = list.cards.filter((c) => c.active !== false);
      labels = anchors.demand?.labels ?? {};
      pricer = Values.pricer(cards, anchors);
      if (meta?.generatedAt) $('updated').textContent = ` (updated ${new Date(meta.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })})`;
      drawList();
      if (mine) refresh();
    } catch (e) {
      console.error(e);
      const again = el('button', { type: 'button', textContent: 'Try again' });
      again.onclick = load;
      $('listInfo').replaceChildren('Couldn\'t load the community value list. ', again);
    }
  }

  // ---- grading planner ----
  const KEY = 'my-cards';
  const DEFAULTS = { maxGrade: 30, maxBurnKinds: 60, keepGrade: 7, protectTop: true };
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, v) => { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage is off or full: this visit still works */ } };
  const settings = { ...DEFAULTS, ...read('grading-settings') };
  let mine = read(KEY); // { cards: [...], source }
  let plan = null;
  let score = 0;
  let failed = '';
  let entering = false;
  let job = 0;
  const worker = new Worker('worker.js');
  worker.onmessage = ({ data }) => { if (data.id !== job) return; plan = data.plan ?? null; score = data.score ?? score; failed = data.error ?? ''; drawPlanner(); };
  worker.onerror = () => { plan = null; failed = 'the planner stopped working'; drawPlanner(); };

  function refresh() {
    plan = null; failed = ''; entering = false;
    drawPlanner();
    worker.postMessage({ id: ++job, cards: mine.cards, options: settings });
  }
  const message = (text, bad) => { $('importMsg').className = bad ? 'bad' : ''; $('importMsg').textContent = text; };
  async function importFile(file) {
    if (!file) return;
    message('Reading your cards…');
    try {
      let json;
      const text = await file.text();
      try { json = JSON.parse(text); } catch { throw Error('That isn\'t a JSON file. Use the file from "Download my data".'); }
      if (!cards.length) throw Error('The card list hasn\'t loaded yet. Wait a moment and choose the file again.');
      const got = CardImport.readCards(json, cards);
      mine = { cards: got.cards, source: got.source };
      write(KEY, mine);
      const copies = got.cards.reduce((t, c) => t + GradeStore.copies(c), 0);
      message(`Imported ${n(copies)} cards from ${n(got.cards.length)} levels.${got.source === 'game' ? ' Check that this matches your collection. Copies that are in trades may not be marked in this file, so skip any card the game won\'t let you use.' : ''}`);
      refresh();
    } catch (e) { message(e.message, true); }
    $('file').value = '';
  }
  $('file').onchange = (e) => importFile(e.target.files[0]);
  const drop = $('drop');
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); importFile(e.dataTransfer.files[0]); });

  const setting = (label, key, options) => {
    const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: String(v), textContent: t, selected: v === settings[key] })));
    s.onchange = () => { settings[key] = options.find(([v]) => String(v) === s.value)[0]; write('grading-settings', settings); refresh(); };
    return el('label', {}, label, s);
  };
  const nameOf = (x) => `#${x.rank} ${x.name}${x.holo ? ' (holo)' : ''}${x.grade ? `, grade ${x.grade}` : ''}`;

  function tradeWorth(list) {
    const by = new Map(cards.map((c) => [String(c.id), c]));
    return list.reduce((t, x) => { const c = by.get(String(x.id)); return t + (c ? (pricer.value(c, x.holo, x.grade) ?? 0) * x.n : 0); }, 0);
  }
  function side(title, cls, list, points, withResults) {
    return el('section', { className: `side ${cls}`, aria: { label: title } },
      el('header', {}, el('span', { textContent: `${title} ${n(list.reduce((t, x) => t + x.n, 0))}` }), el('span', { textContent: `${n(points)} points` })),
      el('ul', {}, ...list.map((x) => el('li', {}, el('span', { textContent: nameOf(x) }),
        ...(withResults ? Array.from({ length: x.n }, () => el('select', { data: { key: x.key }, aria: { label: `Grade you got for ${nameOf(x)}` } },
          el('option', { value: '', textContent: 'Grade' }), ...MULT.map((_, i) => el('option', { value: i + 1, textContent: i + 1 })))) : [el('b', { textContent: `×${x.n}` })])))));
  }
  function drawPlanner() {
    const box = $('planner');
    box.hidden = !mine;
    if (!mine) return box.replaceChildren();
    const out = [
      el('dl', { className: 'facts' }, ...[['Your points', plan ? n(score) : '…'], ['Levels', n(mine.cards.length)], ['Cards', n(mine.cards.reduce((t, c) => t + GradeStore.copies(c), 0))]]
        .map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))),
      el('div', { className: 'sets' },
        setting('Cards to grade', 'maxGrade', [[10, 'Up to 10'], [30, 'Up to 30'], [100, 'Up to 100'], [500, 'Up to 500']]),
        setting('Different cards to burn', 'maxBurnKinds', [[20, 'Up to 20'], [60, 'Up to 60'], [150, 'Up to 150'], [500, 'Up to 500']]),
        setting('Never burn grades', 'keepGrade', [4, 5, 6, 7, 8, 9].map((g) => [g, `${g} and up`])),
        setting('Mythic and Apex', 'protectTop', [[true, 'Never burn'], [false, 'Can be burned']])),
    ];
    if (failed) out.push(el('p', { className: 'bad', textContent: `Couldn't make a plan: ${failed}. Reload the page to try again.` }));
    else if (!plan) out.push(el('p', { role: 'status', textContent: 'Finding your best round…' }));
    else if (!plan.grade.length) out.push(el('p', { textContent: 'Nothing is worth grading right now. Get more duplicates to burn, then import again.' }));
    else {
      const up = plan.expected >= 0;
      out.push(el('p', { className: 'gain' }, 'Average result: ', el('b', { textContent: `${up ? '+' : '−'}${n(Math.abs(plan.expected))} points` })));
      out.push(el('p', { className: 'muted', textContent: `Rolls are luck, so one round can still lose points. ${plan.wasted >= 0.5 ? `${n(plan.wasted)} burned points are wasted. ` : ''}${pricer ? `The burned cards are worth about ${format(tradeWorth(plan.burn))} in trades.` : ''}` }));
      out.push(el('div', { className: 'row' }, ...actions()));
      out.push(el('div', { className: 'cols' }, side('Grade', 'up', plan.grade, plan.needed, entering), side('Burn', 'down', plan.burn, plan.burned)));
    }
    const forget = el('button', { type: 'button', textContent: 'Remove my cards from this browser' });
    forget.onclick = () => { mine = null; plan = null; job++; write(KEY, null); drawPlanner(); message('Your cards were removed.'); };
    out.push(el('p', {}, forget));
    box.replaceChildren(...out);
  }
  function actions() {
    const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
    if (!entering) return [button('I graded these: enter my results', () => { entering = true; drawPlanner(); $('planner').querySelector('.up select')?.focus(); }, 'main')];
    return [button('Save results and plan next round', saveResults, 'main'), button('Cancel', () => { entering = false; drawPlanner(); })];
  }
  function saveResults() {
    const picks = [...$('planner').querySelectorAll('.up select')];
    const empty = picks.find((s) => !s.value);
    if (empty) { message('Choose a grade for every card first.', true); empty.focus(); return; }
    const byKey = new Map(plan.grade.map((x) => [x.key, x]));
    const got = picks.map((s) => ({ id: byKey.get(s.dataset.key).id, holo: byKey.get(s.dataset.key).holo, grade: Number(s.value) }));
    const all = Object.fromEntries(mine.cards.map((c) => [c.id, c]));
    const send = (x) => ({ level: x.id, holo: x.holo, ...(x.grade && { grade: x.grade }), n: x.n });
    GradeStore.applyGrading(all, { upgrade: plan.grade.map(send), burn: plan.burn.map(send) }, got);
    mine.cards = Object.values(all);
    write(KEY, mine);
    message('Results saved. Here is your next round.');
    refresh();
  }

  setUpList();
  route();
  load();
})();
