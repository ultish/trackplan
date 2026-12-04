/* Screens: Events (assetConfigurationEvents) and Resource types (read-only, spec-defined) */
(function () {
  const { h } = UI;

  const E = (APP.views.events = { f: { assetId: '', strategyId: '', kind: '' } });
  APP.showEvents = (f) => { E.f = { assetId: '', strategyId: '', kind: '', ...f }; APP.go('events'); };
  E.init = () => { E.root = document.getElementById('screen-events'); E.refresh(); };
  E.onShow = () => E.refresh();
  E.refresh = () => {
    const f = E.f, evs = TP.events.filter((e) => (!f.assetId || e.assetId === f.assetId) && (!f.strategyId || e.strategyId === f.strategyId) && (!f.kind || e.kind === f.kind)).slice().reverse();
    const sel = (key, label, opts) => h('select', { style: { width: 'auto' }, 'aria-label': label, onchange: (e) => { f[key] = e.target.value; E.refresh(); } }, h('option', { value: '' }, 'All ' + label), opts.map(([v, t]) => h('option', { value: v, selected: f[key] === v }, t)));
    E.root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'page-in' },
      h('div', { class: 'toolbar' }, h('h2', {}, 'Configuration events'), h('span', { class: 'sub' }, `${evs.length} events · written by trackplan, append-only`), h('span', { class: 'grow' }),
        sel('assetId', 'assets', [...new Set(TP.events.map((e) => e.assetId))].sort().map((id) => [id, UI.assetLabel(id)])),
        sel('strategyId', 'strategies', TP.strategies.map((s) => [s.id, s.name])), sel('kind', 'kinds', ['CONFIGURE', 'RELEASE'].map((k) => [k, k]))),
      h('div', { class: 'callout small', style: { marginBottom: '12px' } }, 'Each event carries the ', h('code', {}, 'liveConfiguration'), ' trackplan generated after the asset accepted a step’s tasking configuration: the object used to configure the device. The UI only reads these.'),
      h('div', { class: 'card' }, evs.length ? evs.map((e) => h('div', { class: 'evt' },
        h('div', {}, h('div', { class: 'mono small' }, UI.time(e.ts)), h('div', { class: 'sub small' }, e.id)),
        h('div', { class: 'kind ' + e.kind }, e.kind),
        h('div', {}, h('div', { class: 'row' }, UI.assetLink(e.assetId), h('span', { class: 'sub' }, 'for'), h('button', { class: 'link', onclick: () => APP.openStrategy(e.strategyId) }, TP.strategy(e.strategyId)?.name || e.strategyId), e.stepIndex != null ? h('span', { class: 'tag' }, 'step ' + (e.stepIndex + 1)) : h('span', { class: 'tag' }, 'switch route')),
          e.liveConfiguration ? h('details', { open: false }, h('summary', {}, h('code', {}, JSON.stringify(e.liveConfiguration))), UI.json({ assetId: e.assetId, kind: e.kind, liveConfiguration: e.liveConfiguration })) : h('div', { class: 'sub small' }, 'configuration released')))) : h('div', { class: 'empty' }, 'No events match.')),
    )));
  };

  const T = (APP.views.types = {});
  T.init = () => { T.root = document.getElementById('screen-types'); T.refresh(); };
  T.onShow = () => T.refresh();
  T.refresh = () => T.root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'page-in' },
    h('div', { class: 'toolbar' }, h('h2', {}, 'Resource types'), h('span', { class: 'sub' }, 'defined by the spec · read-only')),
    h('div', { class: 'callout small', style: { marginBottom: '14px' } }, 'A resource type decides an asset’s ports and the schema of its tasking configuration / liveConfiguration. Strategy steps and asset forms are generated from these.'),
    h('div', { class: 'grid' }, TP.resourceTypes.map((rt) => h('div', { class: 'card rtcard' },
      h('div', { class: 'row' }, h('span', { class: 'sw-type', style: { background: TP.typeColor(rt), width: '14px', height: '14px' } }), h('b', { style: { fontSize: '15px' } }, rt.name), rt.isSwitch && h('span', { class: 'chip' }, 'switch · transparent')),
      h('div', { class: 'sub small' }, rt.description),
      h('div', { class: 'portviz' }, ['in', 'out'].map((d) => h('div', {}, h('b', { class: 'small sub' }, d === 'in' ? 'INPUTS' : 'OUTPUTS'), rt.ports[d].length ? rt.ports[d].map((g) => h('span', {}, `${g.name} × ${g.count}`)) : h('span', { class: 'sub' }, 'none')))),
      h('div', { class: 'row', style: { flexWrap: 'wrap' } }, h('span', { class: 'tag' }, 'fan: ' + rt.fanRule), h('span', { class: 'tag' }, 'sharing: ' + rt.sharing), h('span', { class: 'tag' }, 'max tasks: ' + rt.maxTasks), h('span', { class: 'sub small' }, TP.assets.filter((a) => a.typeId === rt.id).length + ' assets')),
      rt.schema.length ? h('div', {}, h('div', { class: 'lbl' }, 'Tasking configuration'), h('table', { class: 't', style: { marginTop: '6px' } }, h('tbody', {}, rt.schema.map((f) => h('tr', {}, h('td', { class: 'mono small' }, f.key), h('td', { class: 'small' }, f.type + (f.options ? ` (${f.options.join(' | ')})` : '') + (f.unit ? ` · ${f.unit}` : '')), h('td', { class: 'small sub' }, 'default ' + JSON.stringify(f.default))))))) : null,
    ))),
  )));
})();
