/* Screens: Assets (CRUD) and Dataflows (CRUD) */
(function () {
  const { h } = UI;

  /* ================================================================= asset form (create / edit) */
  APP.openAssetForm = (asset, presetType) => {
    const editing = !!asset;
    const d = { name: asset ? asset.name : '', typeId: asset ? asset.typeId : presetType || 'wave-source', status: asset ? asset.status : 'ready', count: 1, attrs: asset ? Object.entries(asset.attrs).map(([k, v]) => [k, v]) : [] };
    const body = h('div'); let err = {}, saving = false;
    const render = () => {
      const rt = TP.rt(d.typeId), nameTaken = (n) => TP.assets.some((a) => a.name === n && (!asset || a.id !== asset.id));
      body.replaceChildren(
        h('div', { class: 'field' }, h('label', {}, 'Resource type'),
          h('select', { disabled: editing, onchange: (e) => { d.typeId = e.target.value; render(); } }, TP.resourceTypes.map((t) => h('option', { value: t.id, selected: t.id === d.typeId }, t.name + (t.isSwitch ? ' (switch)' : '')))),
          h('div', { class: 'hint' }, editing ? 'The type is fixed once created: it owns the ports and the liveConfiguration schema.' : rt.description)),
        h('div', { class: 'field' }, h('label', {}, editing ? 'Name' : d.count > 1 ? 'Name prefix' : 'Name'), h('input', { type: 'text', value: d.name, placeholder: 'e.g. src-09', oninput: (e) => { d.name = e.target.value; err.name = ''; } }), err.name && h('div', { class: 'err' }, err.name),
          !editing && d.count > 1 && h('div', { class: 'hint' }, `Creates ${d.name || 'name'}-01 … ${d.name || 'name'}-${String(d.count).padStart(2, '0')}`)),
        !editing && h('div', { class: 'field' }, h('label', {}, 'How many'), h('input', { type: 'number', value: d.count, min: 1, max: 200, oninput: (e) => { d.count = Math.max(1, Math.min(200, +e.target.value || 1)); }, onchange: render })),
        h('div', { class: 'field' }, h('label', {}, 'Status'), h('select', { onchange: (e) => (d.status = e.target.value) }, ['ready', 'degraded', 'offline'].map((s) => h('option', { value: s, selected: s === d.status }, s))),
          h('div', { class: 'hint' }, 'Only ready assets are offered to strategies.')),
        h('div', { class: 'field' }, h('label', {}, 'Attributes'),
          d.attrs.map((kv, i) => h('div', { class: 'row', style: { marginBottom: '4px' } }, h('input', { type: 'text', value: kv[0], placeholder: 'key', oninput: (e) => (kv[0] = e.target.value) }), h('input', { type: 'text', value: kv[1], placeholder: 'value', oninput: (e) => (kv[1] = e.target.value) }), h('button', { class: 'btn ghost icon', 'aria-label': 'Remove attribute', onclick: () => { d.attrs.splice(i, 1); render(); } }, '✕'))),
          h('div', {}, h('button', { class: 'btn sm', onclick: () => { d.attrs.push(['', '']); render(); } }, '+ Attribute')),
          h('div', { class: 'hint' }, 'Free-form capabilities the type’s acceptance check can read, e.g. supportedRates="10G, 25G".')),
        h('div', { class: 'field' }, h('label', {}, 'Ports (from resource type)'),
          h('div', { class: 'portviz card', style: { padding: '10px 12px', boxShadow: 'none' } },
            ['in', 'out'].map((dir) => h('div', {}, h('b', { class: 'small sub' }, dir === 'in' ? 'INPUTS' : 'OUTPUTS'), rt.ports[dir].length ? rt.ports[dir].map((g) => h('span', {}, `${g.name} × ${g.count}`)) : h('span', { class: 'sub' }, 'none'))))),
        h('div', { class: 'field' }, h('label', {}, 'Tasking configuration schema'), rt.schema.length ? h('div', { class: 'row', style: { flexWrap: 'wrap' } }, rt.schema.map((f) => h('span', { class: 'tag' }, `${f.key}: ${f.type}`))) : h('span', { class: 'sub small' }, 'none (transparent type)')),
      );
    };
    render();
    UI.drawer({
      title: editing ? `Edit ${asset.name}` : 'New asset', body,
      footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: (ev) => {
          const nm = d.name.trim(); err = {};
          const names = !editing && d.count > 1 ? Array.from({ length: d.count }, (_, i) => `${nm}-${String(i + 1).padStart(2, '0')}`) : [nm];
          if (!nm) err.name = 'Name is required'; else if (names.some((n) => TP.assets.some((a) => a.name === n && (!asset || a.id !== asset.id)))) err.name = 'An asset with this name already exists';
          if (err.name) return render();
          const attrs = Object.fromEntries(d.attrs.filter((x) => x[0].trim()).map((x) => [x[0].trim(), x[1]]));
          ev.target.disabled = true; ev.target.textContent = 'Saving…';
          TP.api('Save asset').then(() => {
            if (editing) TP.updateAsset(asset.id, { name: nm, status: d.status, attrs });
            else names.forEach((n) => TP.addAsset({ id: n, name: n, typeId: d.typeId, status: d.status, attrs: { ...attrs } }));
            close(); UI.toast(editing ? `Saved ${nm}` : `Created ${names.length} asset${names.length > 1 ? 's' : ''}`, !editing && names.length === 1 ? { action: { label: 'Show on canvas', fn: () => APP.showOnTopology(names[0]) } } : {});
          }).catch((e) => { ev.target.disabled = false; ev.target.textContent = 'Save'; UI.toast(e.message, { kind: 'bad' }); });
        } }, editing ? 'Save' : 'Create')],
    });
  };

  APP.confirmDeleteAsset = (id) => {
    const a = TP.asset(id), conns = TP.connsOf(id), tasks = TP.tasksOf(id);
    const strats = TP.strategies.filter((s) => s.result && (s.result.steps.some((x) => x.assetId === id) || s.result.hops.some((x) => x.assetId === id)));
    UI.confirm({
      title: `Delete ${a.name}?`,
      body: h('div', { class: 'col' },
        h('div', {}, 'This removes the asset from the network.'),
        h('ul', { style: { margin: 0 } }, h('li', {}, `${conns.length} dataflow${conns.length === 1 ? '' : 's'} will be removed`), h('li', {}, `${tasks.length} live task${tasks.length === 1 ? '' : 's'} on it`)),
        strats.length ? h('div', { class: 'callout warn' }, h('b', {}, 'In use by: '), strats.map((s) => s.name).join(', '), '. They become STALE and need a re-resolve; trackplan will release its configuration (a RELEASE event is recorded).') : h('div', { class: 'callout ok' }, 'Not used by any strategy.')),
      confirm: 'Delete asset',
      onConfirm: () => TP.api('Delete asset').then(() => {
        tasks.forEach((t) => TP.addEvent({ assetId: id, strategyId: t.strategyId, stepIndex: t.stepIndex, kind: 'RELEASE', liveConfiguration: null, hop: t.hop }));
        TP.removeAsset(id); UI.toast(`Deleted ${a.name}`);
      }).catch((e) => UI.toast(e.message, { kind: 'bad' })),
    });
  };

  /* ================================================================= Assets screen */
  const A = (APP.views.assets = { q: '', type: null, status: null });
  A.init = () => { A.root = document.getElementById('screen-assets'); A.refresh(); };
  A.onShow = () => A.refresh();
  A.refresh = () => {
    const rows = TP.assets.filter((a) => (!A.type || a.typeId === A.type) && (!A.status || a.status === A.status) && (!A.q || a.name.toLowerCase().includes(A.q.toLowerCase())));
    const portUse = (a, dir) => { const ps = TP.portsOf(a, dir); return ps.length ? `${ps.filter((p) => TP.portConns(a.id, p.key).length).length}/${ps.length}` : '—'; };
    const search = A.root.querySelector('.search');
    A.root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'page-in' },
      h('div', { class: 'toolbar' }, h('h2', {}, 'Assets'), h('span', { class: 'sub' }, `${rows.length} of ${TP.assets.length}`), h('span', { class: 'grow' }),
        h('input', { class: 'search', type: 'text', placeholder: 'Search assets…', value: A.q, oninput: (e) => { A.q = e.target.value; const pos = e.target.selectionStart; A.refresh(); const i = A.root.querySelector('.search'); i.focus(); i.setSelectionRange(pos, pos); } }),
        h('button', { class: 'btn primary', onclick: () => APP.openAssetForm() }, '+ New asset')),
      h('div', { class: 'filters', style: { marginBottom: '12px' } },
        TP.resourceTypes.map((rt) => h('button', { class: 'fchip' + (A.type === rt.id ? ' on' : ''), onclick: () => { A.type = A.type === rt.id ? null : rt.id; A.refresh(); } }, UI.swatch(rt), rt.name)),
        h('span', { class: 'grow' }), ['ready', 'degraded', 'offline'].map((s) => h('button', { class: 'fchip' + (A.status === s ? ' on' : ''), onclick: () => { A.status = A.status === s ? null : s; A.refresh(); } }, s))),
      rows.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Name', 'Resource type', 'Status', 'In', 'Out', 'Live configuration', 'Strategies', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, rows.map((a) => {
          const rt = TP.rt(a.typeId), tasks = TP.tasksOf(a.id), ss = [...new Set(tasks.map((t) => t.strategyId))];
          return h('tr', {},
            h('td', {}, h('div', { class: 'name-cell' }, UI.swatch(rt), h('button', { class: 'link', onclick: () => APP.showOnTopology(a.id) }, a.name))),
            h('td', {}, rt.name), h('td', {}, UI.statusChip(a.status)), h('td', { class: 'mono small' }, portUse(a, 'in')), h('td', { class: 'mono small' }, portUse(a, 'out')),
            h('td', { class: 'small' }, tasks.length ? tasks.slice(0, 2).map((t) => h('div', { class: 'mono' }, rt.isSwitch ? `${t.liveConfiguration.route.in} → ${t.liveConfiguration.route.out}` : UI.cfgSummary(Object.fromEntries(Object.entries(t.liveConfiguration).filter(([k]) => !/Port$/.test(k)))))) : h('span', { class: 'sub' }, 'idle'), tasks.length > 2 && h('span', { class: 'sub' }, `+${tasks.length - 2} more`)),
            h('td', {}, ss.length ? ss.map((id) => h('button', { class: 'chip acc', style: { border: 0, cursor: 'pointer', marginRight: '3px' }, onclick: () => APP.openStrategy(id) }, TP.strategy(id)?.name || id)) : h('span', { class: 'sub' }, '—')),
            h('td', { class: 'act' }, h('button', { class: 'btn ghost sm', onclick: () => APP.openAssetForm(a) }, 'Edit'), h('button', { class: 'btn ghost sm danger', onclick: () => APP.confirmDeleteAsset(a.id) }, 'Delete')));
        }))) : h('div', { class: 'empty card' }, 'No assets match.'),
    )));
    if (search === document.activeElement) A.root.querySelector('.search').focus();
  };

  /* ================================================================= Dataflows screen */
  const D = (APP.views.dataflows = { q: '' });
  D.init = () => { D.root = document.getElementById('screen-dataflows'); D.refresh(); };
  D.onShow = () => D.refresh();
  D.refresh = () => {
    const rows = TP.connections.filter((c) => !D.q || (UI.assetLabel(c.from.assetId) + UI.assetLabel(c.to.assetId)).toLowerCase().includes(D.q.toLowerCase()));
    D.root.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'page-in' },
      h('div', { class: 'toolbar' }, h('h2', {}, 'Dataflows'), h('span', { class: 'sub' }, `${rows.length} of ${TP.connections.length} · connections between asset ports`), h('span', { class: 'grow' }),
        h('input', { class: 'search', type: 'text', placeholder: 'Search by asset…', value: D.q, oninput: (e) => { D.q = e.target.value; const p = e.target.selectionStart; D.refresh(); const i = D.root.querySelector('.search'); i.focus(); i.setSelectionRange(p, p); } }),
        h('button', { class: 'btn primary', onclick: () => dataflowForm() }, '+ New dataflow')),
      rows.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['From', '', 'To', 'Signal', 'State', 'Routed by', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, rows.map((c) => {
          const a = TP.asset(c.from.assetId), b = TP.asset(c.to.assetId), used = TP.strategies.filter((s) => s.result && s.result.connectionIds.includes(c.id));
          return h('tr', {},
            h('td', {}, UI.assetLink(a.id), h('span', { class: 'sub small' }, ' · out ' + TP.portLabel(a, c.from.port))), h('td', { class: 'sub' }, '→'),
            h('td', {}, UI.assetLink(b.id), h('span', { class: 'sub small' }, ' · in ' + TP.portLabel(b, c.to.port))),
            h('td', {}, h('span', { class: 'chip' }, TP.portName(c.from.port))),
            h('td', {}, c.pending ? h('span', { class: 'chip warn' }, 'saving…') : h('label', { class: 'row small', style: { cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: c.enabled, onchange: () => APP.api_toggle(c.id) }), c.enabled ? 'enabled' : 'disabled')),
            h('td', {}, used.length ? used.map((s) => h('button', { class: 'chip acc', style: { border: 0, cursor: 'pointer', marginRight: '3px' }, onclick: () => APP.openStrategy(s.id) }, s.name)) : h('span', { class: 'sub' }, '—')),
            h('td', { class: 'act' }, h('button', { class: 'btn ghost sm', onclick: () => { APP.showOnTopology(null); APP.views.topology.select({ kind: 'conn', id: c.id }); } }, 'Show'), h('button', { class: 'btn ghost sm danger', onclick: () => APP.requestDisconnect(c.id) }, 'Delete')));
        }))) : h('div', { class: 'empty card' }, 'No dataflows.'),
    )));
  };

  function dataflowForm() {
    const d = { fa: '', fp: '', ta: '', tp: '' };
    const body = h('div'); const free = (a, dir) => TP.portsOf(a, dir);
    const render = () => {
      const outs = TP.assets.filter((a) => free(a, 'out').length), fromA = TP.asset(d.fa), fromP = fromA && TP.portByKey(fromA, d.fp);
      const ins = TP.assets.filter((a) => a.id !== d.fa && free(a, 'in').some((p) => !fromP || p.name === fromP.name));
      const toA = TP.asset(d.ta);
      const opt = (v, t, sel, dis) => h('option', { value: v, selected: sel, disabled: dis }, t);
      body.replaceChildren(
        h('div', { class: 'field' }, h('label', {}, 'From asset'), h('select', { onchange: (e) => { d.fa = e.target.value; d.fp = ''; d.ta = ''; d.tp = ''; render(); } }, opt('', 'Choose…', !d.fa), outs.map((a) => opt(a.id, `${a.name} · ${TP.rt(a.typeId).name}`, a.id === d.fa)))),
        fromA && h('div', { class: 'field' }, h('label', {}, 'Output port'), h('select', { onchange: (e) => { d.fp = e.target.value; d.ta = ''; d.tp = ''; render(); } }, opt('', 'Choose…', !d.fp), free(fromA, 'out').map((p) => { const u = TP.portConns(fromA.id, p.key).length; return opt(p.key, `${p.label}${u ? ' — in use' : ''}`, p.key === d.fp, !!u); }))),
        fromP && h('div', { class: 'field' }, h('label', {}, 'To asset'), h('select', { onchange: (e) => { d.ta = e.target.value; d.tp = ''; render(); } }, opt('', 'Choose…', !d.ta), ins.map((a) => opt(a.id, `${a.name} · ${TP.rt(a.typeId).name}`, a.id === d.ta))), h('div', { class: 'hint' }, `Only assets with a free “${fromP.name}” input are listed.`)),
        toA && h('div', { class: 'field' }, h('label', {}, 'Input port'), h('select', { onchange: (e) => { d.tp = e.target.value; render(); } }, opt('', 'Choose…', !d.tp), free(toA, 'in').filter((p) => p.name === fromP.name).map((p) => { const u = TP.portConns(toA.id, p.key).length; return opt(p.key, `${p.label}${u ? ' — in use' : ''}`, p.key === d.tp, !!u); }))),
      );
    };
    render();
    UI.drawer({ title: 'New dataflow', body, footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => { if (!d.tp) return UI.toast('Choose both ports first', { kind: 'bad' }); close(); APP.requestConnect({ from: { assetId: d.fa, port: d.fp }, to: { assetId: d.ta, port: d.tp } }); } }, 'Create')] });
  }
})();
