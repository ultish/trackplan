/* Shell: sidebar, routing (#/strategies/:id/:tab etc.), global search, theme, simulation controls. Loaded last. */
(function () {
  const { h, ic } = UI;
  const $ = (id) => document.getElementById(id);

  /* ---- theme: dark by default, remembered */
  const setTheme = (t) => { document.documentElement.dataset.theme = t; try { localStorage.setItem('tp-theme', t); } catch (e) {} APP.topoInvalidate && APP.topoInvalidate(); };
  let saved = null; try { saved = localStorage.getItem('tp-theme'); } catch (e) {}
  document.documentElement.dataset.theme = saved || 'dark';

  /* ---- routing */
  const parse = () => {
    const [path, qs] = (location.hash.slice(1) || '/strategies').split('?');
    const [, name = 'strategies', id, tab] = path.split('/');
    return { name, id: id ? decodeURIComponent(id) : null, tab, q: Object.fromEntries(new URLSearchParams(qs || '')) };
  };
  const NAV = [['strategies', 'layers', 'Strategies', () => UI.n(TP.strategies.length)], ['assets', 'cube', 'Assets', () => UI.n(TP.assets.length)], ['faults', 'alert', 'Faults', () => TP.faults.filter((f) => f.state === 'open').length, true], ['activity', 'clock', 'Activity']];
  const NAV2 = [['network', 'share', 'Network'], ['wall', 'tv', 'Wallboard'], ['types', 'book', 'Resource types']];

  function sidebar(cur) {
    const item = ([k, icon, label, n, bad]) => h('a', { class: 'nav' + (cur === k ? ' on' : ''), href: `#/${k}` }, ic(icon), label, n && h('span', { class: 'n' + (bad && n() ? ' bad' : '') }, n()));
    const theme = document.documentElement.dataset.theme;
    return [h('div', { class: 'ws' }, h('span', { class: 'logo' }, h('b')), 'Trackplan'), NAV.map(item), h('div', { class: 'navh' }, 'Explore'), NAV2.map(item),
      h('div', { class: 'sim' },
        h('div', { class: 'seg', style: { height: '26px', alignSelf: 'flex-start' }, role: 'group', 'aria-label': 'Theme' }, h('button', { class: theme === 'light' ? 'on' : '', onclick: () => { setTheme('light'); APP.render(); } }, ic('sun', 13), h('span', { style: { marginLeft: '5px' } }, 'Light')), h('button', { class: theme === 'dark' ? 'on' : '', onclick: () => { setTheme('dark'); APP.render(); } }, ic('moon', 13), h('span', { style: { marginLeft: '5px' } }, 'Dark'))),
        h('div', { style: { fontWeight: 600, marginTop: '6px' } }, 'Mock backend'),
        h('label', { title: 'Write latency' }, 'Latency', h('select', { onchange: (e) => (TP.sim.latency = +e.target.value) }, [['0', 'instant'], ['600', '0.6 s'], ['2000', '2 s']].map(([v, t]) => h('option', { value: v, selected: +v === TP.sim.latency }, t)))),
        h('label', { title: 'Make every write fail, to see the error states' }, h('input', { type: 'checkbox', checked: TP.sim.failWrites, onchange: (e) => (TP.sim.failWrites = e.target.checked) }), 'Fail writes'),
        h('button', { class: 'btn sm', style: { alignSelf: 'flex-start' }, onclick: () => UI.confirm({ title: 'Reset mock data?', body: 'Reloads the seed network, strategies, faults and events. Unsaved edits are lost.', confirm: 'Reset', danger: false, onConfirm: () => { TP.seed(); location.hash = '#/strategies'; APP.render(); } }) }, 'Reset data'))];
  }

  /* ---- global search (⌘K) */
  const search = $('gsearch'), results = h('div', { class: 'results', hidden: true });
  search.parentElement.append(results);
  let hits = [], hi = 0;
  const runSearch = () => {
    const q = search.value.trim().toLowerCase();
    if (!q) { results.hidden = true; return; }
    hits = [...TP.strategies.filter((s) => (s.name + ' ' + s.code).toLowerCase().includes(q)).slice(0, 6).map((s) => ({ href: `#/strategies/${s.id}`, el: [ic('layers', 13), h('b', { style: { fontWeight: 500 } }, s.name), h('span', { class: 'id muted' }, s.code), h('span', { class: 'grow' }), UI.sst(s)] })),
      ...TP.assets.filter((a) => (a.name + ' ' + (a.attrs.room || '')).toLowerCase().includes(q)).slice(0, 8).map((a) => ({ href: `#/assets/${a.id}`, el: [UI.sq(TP.rt(a.typeId)), h('span', { class: 'id' }, a.name), h('span', { class: 'muted' }, a.attrs.site), h('span', { class: 'grow' }), UI.ast(a)] }))];
    hi = 0; draw();
  };
  const draw = () => { results.hidden = false; results.replaceChildren(...(hits.length ? hits.map((x, i) => h('button', { class: i === hi ? 'on' : '', onmousedown: () => go(x) }, x.el)) : [h('div', { class: 'muted', style: { padding: '8px' } }, 'No match')])); };
  const go = (x) => { location.hash = x.href; search.value = ''; results.hidden = true; search.blur(); };
  search.addEventListener('input', runSearch);
  search.addEventListener('blur', () => setTimeout(() => (results.hidden = true), 120));
  search.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { hi = Math.min(hits.length - 1, hi + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter' && hits[hi]) go(hits[hi]); else if (e.key === 'Escape') search.blur(); });
  addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); search.focus(); search.select(); } });

  /* ---- render */
  let raf = 0, lastName = null;
  APP.render = (o = {}) => {
    if (o.now) return paint(o);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => paint(o));
  };
  function paint(o) {
    const r = parse();
    const view = APP.views[r.name] || APP.views.strategies;
    // keep scroll positions and the focused filter box across re-renders
    const scrolls = {}; document.querySelectorAll('[data-scroll]').forEach((el) => (scrolls[el.dataset.scroll] = el.scrollTop));
    const act = document.activeElement, focusKey = act && act.getAttribute && act.getAttribute('aria-label'), caret = act && act.selectionStart;
    const out = view(r);
    $('app').classList.toggle('bare', !!out.bare);
    $('side').replaceChildren(...sidebar(r.name).flat(3).filter(Boolean));
    $('crumbs').replaceChildren(...(out.crumbs || []).flatMap((c, i, all) => { const last = i === all.length - 1, [label, href] = Array.isArray(c) ? c : [c, null]; return [i ? h('i', {}, '/') : '', last ? h('b', {}, label) : href ? h('a', { href }, label) : h('span', {}, label)].filter(Boolean); }));
    $('actions').replaceChildren(...(out.actions || []).filter(Boolean));
    $('page').replaceChildren(out.body);
    document.title = `${(out.crumbs || []).map((c) => (Array.isArray(c) ? c[0] : c)).slice(-1)[0] || 'Wallboard'} · Trackplan`;
    document.querySelectorAll('[data-scroll]').forEach((el) => { if (scrolls[el.dataset.scroll] != null && lastName === r.name) el.scrollTop = scrolls[el.dataset.scroll]; });
    if (o.keepFocus && focusKey) { const el = document.querySelector(`[aria-label="${CSS.escape(focusKey)}"]`); if (el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch (e) {} } }
    lastName = r.name;
  }
  APP.routeSeq = 0;
  addEventListener('hashchange', () => { APP.routeSeq++; document.querySelectorAll('.pop').forEach((p) => p.remove()); APP.render({ now: true }); });
  TP.on(() => APP.render());
  APP.render({ now: true });
})();
