/* Shell: nav, routing (#topology etc.), theme, simulation toggles. Loaded last. */
(function () {
  const { h } = UI;
  const order = ['topology', 'assets', 'dataflows', 'strategies', 'events', 'types'];
  const labels = { topology: 'Topology', assets: 'Assets', dataflows: 'Dataflows', strategies: 'Strategies', events: 'Events', types: 'Resource types' };
  const counts = { assets: () => TP.assets.length, dataflows: () => TP.connections.length, strategies: () => TP.strategies.length, events: () => TP.events.length };
  let cur = null; const inited = new Set();

  APP.go = (name) => { if (location.hash !== '#' + name) location.hash = name; else show(name); };
  APP.showOnTopology = (assetId) => { APP.go('topology'); setTimeout(() => assetId && APP.views.topology.focusAsset(assetId), 30); };

  function show(name) {
    if (!order.includes(name)) name = 'topology';
    cur = name;
    for (const n of order) document.getElementById('screen-' + n).classList.toggle('on', n === name);
    const v = APP.views[name];
    if (!inited.has(name)) { inited.add(name); v.init(); } else v.onShow && v.onShow();
    renderNav();
  }
  function renderNav() {
    const nav = document.getElementById('nav');
    nav.replaceChildren(...order.map((n) => h('button', { class: n === cur ? 'on' : '', onclick: () => APP.go(n) }, labels[n], counts[n] && h('span', { class: 'n' }, counts[n]()))));
  }

  // anything in the store changed -> refresh whichever screens have been built
  let raf;
  TP.on(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { renderNav(); if (cur) { const v = APP.views[cur]; v.refresh && v.refresh(); } if (cur !== 'topology' && inited.has('topology')) APP.views.topology.gc.setData(TP.assets, TP.connections); }); });

  addEventListener('hashchange', () => show(location.hash.slice(1)));
  addEventListener('keydown', (e) => { if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || document.querySelector('.scrim')) return; if (cur === 'topology') APP.views.topology.onKey(e); });

  /* header controls */
  document.getElementById('tools').append(
    h('label', { class: 'sw', title: 'Make every write (connect, save, delete, resolve) fail, to design the error states' }, h('input', { type: 'checkbox', onchange: (e) => (TP.sim.failWrites = e.target.checked) }), 'Simulate write failures'),
    h('label', { class: 'sw', title: 'Network latency for writes' }, 'Latency', h('select', { style: { width: 'auto', padding: '2px 6px' }, onchange: (e) => (TP.sim.latency = +e.target.value) }, [['0', 'instant'], ['700', '0.7s'], ['2000', '2s']].map(([v, t]) => h('option', { value: v, selected: v === '700' }, t)))),
    h('button', { class: 'btn sm', onclick: () => UI.confirm({ title: 'Reset mock data?', body: 'Reloads the seed network, strategies and events.', confirm: 'Reset', danger: false, onConfirm: () => { TP.seed(); if (cur) { inited.delete(cur); } show(cur); APP.views.topology.refresh && inited.has('topology') && APP.views.topology.refresh(); } }) }, 'Reset'),
    h('button', { class: 'btn sm', 'aria-label': 'Toggle theme', onclick: () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; APP.views.topology.gc && APP.views.topology.gc.invalidate(); if (APP.views.topology.gc) APP.views.topology.applyOverlay(); } }, '◐'));
  if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';

  show(location.hash.slice(1) || 'topology');
})();
