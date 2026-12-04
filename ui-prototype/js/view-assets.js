/* Assets: facets + table grouped by resource type, and the full-page asset editor */
(function () {
  const { h, ic } = UI;
  const L = { view: 'notready', q: '', f: { status: new Set(), type: new Set(), site: new Set(), tasking: new Set() }, group: 'type', collapsed: new Set(), open: new Set(), checked: new Set() };
  const VIEWS = [['notready', 'Not ready', (a) => a.status !== 'ready'], ['idle', 'Idle and ready', (a) => a.status === 'ready' && !TP.tasksOf(a.id).length], ['unwired', 'Unconnected', (a) => !TP.connsOf(a.id).length], ['all', 'All', () => true]];
  const tasking = (a) => (TP.tasksOf(a.id).length ? 'Tasked' : 'Idle');
  const faultOf = (a) => TP.faults.find((f) => f.assetId === a.id && f.state !== 'resolved');
  const note = (a) => faultOf(a)?.title || a.note || '';
  const used = (a, dir) => { const ps = TP.portsOf(a, dir); return ps.length ? `${ps.filter((p) => TP.portConns(a.id, p.key).length).length}/${ps.length}` : '—'; };
  const taskedBy = (a) => {
    const ts = TP.tasksOf(a.id); if (!ts.length) return h('span', { class: 'muted' }, 'idle');
    if (TP.rt(a.typeId).isSwitch) return `${ts.length} route${ts.length > 1 ? 's' : ''}`;
    return ts.length === 1 ? UI.slink(ts[0].strategyId) : `${ts.length} strategies`;
  };

  APP.assetFilter = (o) => { L.view = 'all'; Object.values(L.f).forEach((x) => x.clear()); if (o.type) L.f.type.add(o.type); };
  APP.newAsset = (typeId) => {
    const f = { typeId: typeId || 'wave-digital', site: 'DC1', name: '' };
    const body = h('div', { class: 'col', style: { gap: '14px' } },
      h('div', { class: 'f' }, h('label', { for: 'na-t' }, 'Resource type'), h('select', { id: 'na-t', class: 'in', onchange: (e) => (f.typeId = e.target.value) }, TP.resourceTypes.map((t) => h('option', { value: t.id, selected: t.id === f.typeId }, t.name)))),
      h('div', { class: 'grid2' }, h('div', { class: 'f' }, h('label', { for: 'na-n' }, 'Name'), h('input', { id: 'na-n', class: 'in', placeholder: 'Generated if empty', oninput: (e) => (f.name = e.target.value) })),
        h('div', { class: 'f' }, h('label', { for: 'na-s' }, 'Site'), h('select', { id: 'na-s', class: 'in', onchange: (e) => (f.site = e.target.value) }, TP.SITES.map((s) => h('option', {}, s))))),
      h('div', { class: 'muted', style: { fontSize: '12.5px' } }, 'Ports come from the resource type. Connect it from its Ports or Neighbourhood tab.'));
    UI.modal({ title: 'New asset', body, footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn pri', onclick: (e) => {
      const rt = TP.rt(f.typeId), n = TP.assets.filter((a) => a.typeId === rt.id).length + 1;
      const id = f.name.trim() || `${rt.code}-${String(n + 900).padStart(4, '0')}`;
      UI.act(e.currentTarget, 'Create asset', () => TP.addAsset({ id, name: id, typeId: rt.id, attrs: { site: f.site } }), `${id} created`).then((a) => { if (a) { close(); location.hash = `#/assets/${a.id}/ports`; } });
    } }, 'Create')] });
  };

  /* ============================================================ list */
  APP.views.assets = (r) => {
    if (r.id) return editor(r);
    const q = L.q.toLowerCase();
    const vf = VIEWS.find((v) => v[0] === L.view)[2];
    const base = TP.assets.filter(vf).filter((a) => !q || matches(a, q));
    const pass = (a, skip) => (skip === 'status' || !L.f.status.size || L.f.status.has(a.status)) && (skip === 'type' || !L.f.type.size || L.f.type.has(a.typeId)) && (skip === 'site' || !L.f.site.size || L.f.site.has(a.attrs.site)) && (skip === 'tasking' || !L.f.tasking.size || L.f.tasking.has(tasking(a)));
    const list = base.filter((a) => pass(a));
    const facet = (key, label, values, valOf, show) => [h('h3', {}, label), values.map((v) => { const n = base.filter((a) => pass(a, key) && valOf(a) === v).length; const on = L.f[key].has(v); return h('button', { class: 'facet' + (on ? ' on' : ''), onclick: () => { on ? L.f[key].delete(v) : L.f[key].add(v); APP.render(); } }, show(v), h('span', { class: 'n' }, UI.n(n))); })];
    const facets = h('aside', { class: 'facets', 'data-scroll': 'afacets' },
      facet('status', 'State', TP.STATES, (a) => a.status, (v) => UI.st(UI.cap(v), UI.AK[v])),
      facet('type', 'Resource type', TP.resourceTypes.map((t) => t.id), (a) => a.typeId, (v) => UI.tp(TP.rt(v))),
      facet('site', 'Site', TP.SITES, (a) => a.attrs.site, (v) => v),
      facet('tasking', 'Tasking', ['Idle', 'Tasked'], tasking, (v) => v));
    // groups
    const key = (a) => (L.group === 'type' ? a.typeId : L.group === 'site' ? a.attrs.site : 'all');
    const groups = new Map();
    const rank = { degraded: 0, offline: 1, maintenance: 2, ready: 3 };
    for (const a of list.sort((x, y) => rank[x.status] - rank[y.status] || y.changedAt - x.changedAt)) (groups.get(key(a)) || groups.set(key(a), []).get(key(a))).push(a);
    const rows = [];
    for (const g of [...groups.keys()].sort()) {
      const items = groups.get(g), shut = L.collapsed.has(g), whole = L.group === 'type' ? TP.assets.filter((a) => a.typeId === g) : L.group === 'site' ? TP.assets.filter((a) => a.attrs.site === g) : TP.assets;
      const pct = (s) => (100 * whole.filter((a) => a.status === s).length) / whole.length;
      const tasked = Math.round((100 * whole.filter((a) => TP.tasksOf(a.id).length).length) / whole.length);
      if (L.group !== 'none') rows.push(h('tr', { class: 'grp', onclick: () => { shut ? L.collapsed.delete(g) : L.collapsed.add(g); APP.render(); } },
        h('td', {}, ic(shut ? 'chevr' : 'chev', 12)),
        h('td', { colspan: 3 }, h('div', { class: 'row' }, L.group === 'type' ? UI.tp(TP.rt(g)) : h('b', {}, g), h('span', { class: 'count' }, `${UI.n(items.length)} of ${UI.n(whole.length)}`))),
        h('td', { colspan: 3 }, h('div', { class: 'row' }, h('span', { class: 'bar-h' }, h('i', { style: { width: pct('ready') + '%', background: 'var(--ok)' } }), h('i', { style: { width: pct('degraded') + '%', background: 'var(--bad)' } }), h('i', { style: { width: pct('maintenance') + '%', background: 'var(--warn)' } }), h('i', { style: { width: pct('offline') + '%', background: 'var(--none)' } })),
          h('span', { class: 'muted', style: { fontSize: '12px' } }, `${Math.round(pct('degraded'))}% degraded · ${Math.round(pct('maintenance'))}% maintenance`))),
        h('td', { colspan: 2, class: 'muted' }, `${tasked}% tasked`), h('td')));
      if (shut) continue;
      const lim = L.open.has(g) ? items.length : 25;
      for (const a of items.slice(0, lim)) rows.push(h('tr', { class: 'click' + (L.checked.has(a.id) ? ' sel' : ''), onclick: () => (location.hash = `#/assets/${a.id}`) },
        h('td', { style: { width: '40px' } }, UI.cbx(L.checked.has(a.id), (on) => { on ? L.checked.add(a.id) : L.checked.delete(a.id); APP.render(); }, 'Select ' + a.name)),
        h('td', {}, h('span', { class: 'row' }, L.group !== 'type' && UI.sq(TP.rt(a.typeId)), h('span', { class: 'id', style: { fontWeight: 500 } }, a.name))),
        h('td', { class: 'muted' }, a.attrs.site), h('td', {}, UI.ast(a)), h('td', { class: 'muted' }, note(a)),
        h('td', { class: 'r id' }, used(a, 'in')), h('td', { class: 'r id' }, used(a, 'out')), h('td', {}, taskedBy(a)), h('td', { class: 'r muted' }, UI.when(a.changedAt))));
      if (items.length > lim) rows.push(h('tr', { class: 'more' }, h('td'), h('td', { colspan: 8 }, h('button', { class: 'link', onclick: () => { L.open.add(g); APP.render(); } }, `Show ${items.length - lim} more`))));
    }
    const checked = [...L.checked].map(TP.asset).filter(Boolean);
    const bulk = checked.length > 0 && h('div', { class: 'bulk' }, `${checked.length} selected`, h('span', { class: 'sep' }),
      h('button', { class: 'btn sm', onclick: (e) => setStateMenu(e.currentTarget, checked) }, 'Set state…'),
      h('button', { class: 'btn sm', onclick: () => affectedModal(checked) }, 'Show affected strategies'),
      h('button', { class: 'btn sm', onclick: () => UI.confirm({ title: `Delete ${checked.length} assets?`, body: 'Their dataflows are removed and strategies using them become stale. This cannot be undone.', onConfirm: () => UI.act(null, 'Delete', () => { checked.forEach((a) => TP.removeAsset(a.id)); L.checked.clear(); }, `${checked.length} deleted`) }) }, 'Delete'),
      h('button', { class: 'btn sm icon', 'aria-label': 'Clear selection', onclick: () => { L.checked.clear(); APP.render(); } }, ic('x', 12)));
    const tokens = Object.entries(L.f).flatMap(([k, set]) => (set.size ? [h('span', { class: 'tok' }, h('span', { class: 'k' }, { status: 'State', type: 'Type', site: 'Site', tasking: 'Tasking' }[k]), h('span', {}, [...set].map((v) => (k === 'type' ? TP.rt(v).short : UI.cap(v))).join(', ')), h('button', { class: 'x', 'aria-label': 'Remove filter', onclick: () => { set.clear(); APP.render(); } }, ic('x', 12)))] : []));
    return {
      crumbs: ['Assets'],
      actions: [h('button', { class: 'btn pri', onclick: () => APP.newAsset() }, ic('plus', 13), 'New asset')],
      body: h('div', { class: 'page' },
        h('div', { class: 'views' }, VIEWS.map(([k, label, f]) => { const n = TP.assets.filter(f).length; return h('button', { class: 'view' + (L.view === k ? ' on' : ''), onclick: () => { L.view = k; APP.render(); } }, label, h('span', { class: k === 'notready' && n ? 'bad' : '' }, UI.n(n))); })),
        h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } }, facets,
          h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', position: 'relative', minHeight: 0 } },
            h('div', { class: 'tools' }, h('label', { class: 'search', style: { width: '300px', background: 'var(--bg)' } }, ic('search', 14), h('input', { type: 'text', placeholder: 'Name, room, attribute, e.g. 100G', 'aria-label': 'Filter assets', value: L.q, oninput: (e) => { L.q = e.target.value; APP.render({ keepFocus: true }); } })), tokens, h('span', { class: 'grow' }),
              h('label', { class: 'inline' }, 'Group', h('select', { onchange: (e) => { L.group = e.target.value; APP.render(); } }, [['type', 'Resource type'], ['site', 'Site'], ['none', 'None']].map(([v, t]) => h('option', { value: v, selected: L.group === v }, t)))),
              h('span', { class: 'inline' }, 'Sort ', h('b', {}, 'State, then changed'))),
            h('div', { class: 'scroll grow', 'data-scroll': 'alist' }, list.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'Asset'), h('th', {}, 'Site'), h('th', {}, 'State'), h('th', {}, 'Note'), h('th', { class: 'r' }, 'In used'), h('th', { class: 'r' }, 'Out used'), h('th', {}, 'Tasked by'), h('th', { class: 'r' }, 'Changed'))), h('tbody', {}, rows)) : h('div', { class: 'empty' }, 'No assets match.')),
            h('div', { class: 'foot' }, `${UI.n(list.length)} of ${UI.n(TP.assets.length)} · group bars show the whole type`, h('span', { class: 'grow' }), h('button', { class: 'btn sm', onclick: () => { [...groups.keys()].forEach((g) => L.collapsed.add(g)); APP.render(); } }, 'Collapse all')),
            bulk))),
    };
  };
  const matches = (a, q) => (a.name + ' ' + Object.values(a.attrs).join(' ') + ' ' + (a.note || '') + ' ' + TP.rt(a.typeId).name).toLowerCase().includes(q);

  function setStateMenu(anchor, assets) {
    UI.popover(anchor, [h('header', {}, `Set state of ${assets.length}`), h('div', { class: 'list' }, TP.STATES.map((s) => h('button', { onclick: () => { document.querySelector('.pop')?.remove(); const n = assets.reduce((k, a) => k + TP.affectedBy(a.id).length, 0); UI.act(null, 'Set state', () => assets.forEach((a) => TP.updateAsset(a.id, { status: s, note: s === 'ready' ? '' : a.note })), `${assets.length} set to ${s}` + (n && s !== 'ready' ? ` · ${n} strategies now stale` : '')); } }, UI.st(UI.cap(s), UI.AK[s]))))]);
  }
  function affectedModal(assets) {
    const ss = [...new Set(assets.flatMap((a) => TP.affectedBy(a.id)))];
    UI.modal({ title: `${ss.length} strategies use these assets`, body: ss.length ? h('table', { class: 't compact' }, h('tbody', {}, ss.map((s) => h('tr', {}, h('td', {}, UI.slink(s.id)), h('td', {}, UI.sst(s)))))) : h('p', { class: 'muted' }, 'None.'), footer: (close) => [ss.length && h('button', { class: 'btn', onclick: (e) => { APP.retask(ss, e.currentTarget).then(close); } }, ic('play', 12), `Re-task ${ss.length}`), h('button', { class: 'btn pri', onclick: close }, 'Done')] });
  }

  /* ============================================================ editor */
  function editor(r) {
    const a = TP.asset(r.id);
    if (!a) return { crumbs: [['Assets', '#/assets'], 'Not found'], body: h('div', { class: 'empty' }, 'This asset no longer exists. ', h('a', { class: 'link', href: '#/assets' }, 'Back to assets')) };
    const rt = TP.rt(a.typeId), tab = r.tab || 'config';
    const nports = TP.portsOf(a, 'in').length + TP.portsOf(a, 'out').length, ntask = TP.tasksOf(a.id).length, nev = TP.events.filter((e) => e.assetId === a.id).length, nf = TP.faults.filter((f) => f.assetId === a.id && f.state !== 'resolved').length;
    const tabs = [['config', 'Configuration'], ['ports', 'Ports', nports], ['neighbourhood', 'Neighbourhood'], ['tasks', 'Tasks', ntask], ['events', 'Events', nev], ['faults', 'Faults', nf]];
    const head = h('div', { class: 'ph' }, h('i', { class: 'sq', style: { width: '12px', height: '12px', background: TP.typeColor(rt) } }), h('h1', { class: 'id', style: { fontSize: '18px', fontWeight: 600 } }, a.name), h('span', { class: 'muted' }, `${rt.name} · ${a.attrs.site}`), UI.ast(a), rt.isSwitch && h('span', { class: 'tag' }, 'transparent switch'), h('span', { class: 'grow' }),
      h('a', { class: 'btn ghost', href: `#/network?scope=asset&id=${a.id}` }, 'Show in Network'),
      h('button', { class: 'btn ghost danger', onclick: () => { const n = TP.affectedBy(a.id).length; UI.confirm({ title: `Delete ${a.name}?`, body: `Its ${TP.connsOf(a.id).length} dataflows are removed` + (n ? ` and ${n} strategies become stale.` : '.') + ' This cannot be undone.', onConfirm: () => UI.act(null, 'Delete', () => TP.removeAsset(a.id), `${a.name} deleted`).then(() => (location.hash = '#/assets')) }); } }, ic('trash', 13), 'Delete'));
    const nav = h('div', { class: 'views' }, tabs.map(([t, label, c]) => h('a', { class: 'view' + (tab === t ? ' on' : ''), href: `#/assets/${a.id}/${t}` }, label, c !== undefined ? h('span', { class: t === 'faults' && c ? 'bad' : '' }, c) : null)));
    const body = tab === 'ports' ? portsTab(a) : tab === 'neighbourhood' ? hoodTab(a) : tab === 'tasks' ? tasksTab(a) : tab === 'events' ? eventsTab(a) : tab === 'faults' ? faultsTab(a) : configTab(a);
    return { crumbs: [['Assets', '#/assets'], [rt.name, '#/assets'], a.name], body: h('div', { class: 'page' }, head, nav, body) };
  }

  /* --- Configuration: settings layout + read-only live config */
  const drafts = new Map();
  function configTab(a) {
    const rt = TP.rt(a.typeId);
    const d = drafts.get(a.id) || drafts.set(a.id, { name: a.name, site: a.attrs.site, status: a.status, note: a.note || '', attrs: { ...a.attrs } }).get(a.id);
    const dirty = d.name !== a.name || d.site !== a.attrs.site || d.status !== a.status || d.note !== (a.note || '') || rt.attrs.some((f) => (d.attrs[f.key] || '') !== (a.attrs[f.key] || ''));
    const upd = () => APP.render();
    const inp = (label, val, set, o = {}) => h('div', { class: 'f' }, h('label', {}, label), h('input', { class: 'in' + (o.changed ? ' diff' : ''), value: val, onchange: (e) => { set(e.target.value); upd(); } }), o.hint && h('span', { class: 'hint' }, o.hint));
    const affected = TP.affectedBy(a.id);
    const tasks = TP.tasksOf(a.id);
    const main = h('div', { class: 'grow scroll', 'data-scroll': 'acfg' },
      dirty && h('div', { class: 'strip', style: { background: 'var(--chg-bg)', color: 'var(--chg-ink)', position: 'sticky', top: 0, zIndex: 2 } }, 'Unsaved changes', d.status !== a.status && d.status !== 'ready' && affected.length ? ` · ${affected.length} strategies will become stale` : '', h('span', { class: 'grow' }),
        h('button', { class: 'btn sm ghost', onclick: () => { drafts.delete(a.id); upd(); } }, 'Discard'),
        h('button', { class: 'btn sm pri', onclick: (e) => UI.act(e.currentTarget, 'Save asset', () => { const attrs = { ...a.attrs, ...d.attrs, site: d.site }; TP.updateAsset(a.id, { name: d.name, status: d.status, note: d.note, attrs }); drafts.delete(a.id); }, `${d.name} saved`) }, 'Save')),
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'Identity'), h('p', {}, 'The name is what strategies, events and the network show.')), h('div', { class: 'grid2', style: { maxWidth: '620px' } },
        inp('Name', d.name, (v) => (d.name = v), { changed: d.name !== a.name }),
        h('div', { class: 'f' }, h('label', {}, 'Site'), h('select', { class: 'in' + (d.site !== a.attrs.site ? ' diff' : ''), onchange: (e) => { d.site = e.target.value; upd(); } }, TP.SITES.map((s) => h('option', { selected: s === d.site }, s)))),
        h('div', { class: 'f' }, h('label', {}, 'Resource type'), h('div', { class: 'in', style: { display: 'flex', alignItems: 'center', background: 'var(--bg2)' } }, UI.tp(rt)), h('span', { class: 'hint' }, 'Fixed. Delete and re-create to change it.')))),
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'State'), h('p', {}, 'Only ready assets are allocated. Changing it marks strategies that use this asset stale.')), h('div', { class: 'col', style: { maxWidth: '620px', gap: '12px' } },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'State' }, TP.STATES.map((s) => h('button', { class: d.status === s ? 'on' : '', onclick: () => { d.status = s; upd(); } }, UI.cap(s)))),
        d.status !== 'ready' && inp('Note', d.note, (v) => (d.note = v), { hint: 'Shown in the asset list, e.g. "Until 14:00"' }),
        affected.length ? h('div', { class: 'muted', style: { fontSize: '12.5px' } }, `Used by ${affected.length} strateg${affected.length > 1 ? 'ies' : 'y'}: `, affected.slice(0, 4).map((s, i) => [i ? ', ' : '', UI.slink(s.id)]), affected.length > 4 ? ` and ${affected.length - 4} more` : '') : null)),
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'Attributes'), h('p', {}, `Defined by the ${rt.name} resource type. Trackplan reads them when it asks this asset whether it can take a configuration.`)), h('div', { class: 'grid2', style: { maxWidth: '620px' } },
        rt.attrs.map((f) => inp(f.label, d.attrs[f.key] || '', (v) => (d.attrs[f.key] = v), { hint: f.hint, changed: (d.attrs[f.key] || '') !== (a.attrs[f.key] || '') })))),
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'Tasking schema'), h('p', {}, 'What a strategy step may ask of this type. Read only, from the spec.')), h('div', {}, rt.schema.length ? h('table', { class: 't compact', style: { maxWidth: '620px', border: '1px solid var(--line)', borderRadius: '6px' } }, h('thead', {}, h('tr', {}, h('th', {}, 'Field'), h('th', {}, 'Type'), h('th', {}, 'Default'))), h('tbody', {}, rt.schema.map((f) => h('tr', {}, h('td', {}, f.label, f.required && h('span', { class: 'req' }, '*')), h('td', { class: 'muted' }, f.type === 'enum' ? f.options.join(' | ') : f.type), h('td', { class: 'id' }, String(f.default)))))) : h('span', { class: 'muted' }, 'None. Switches take routes, which trackplan sets.'))));
    const pane = h('div', { class: 'pane', style: { width: '340px' } },
      h('div', { class: 'sec' }, h('h3', {}, 'Live configuration', h('span', { style: { fontWeight: 400 } }, '· read only')), tasks.length ? tasks.map((t) => h('div', { style: { marginBottom: '12px' } }, h('div', { class: 'row', style: { marginBottom: '6px' } }, UI.slink(t.strategyId), h('span', { class: 'tag' }, t.stepIndex != null ? `step ${t.stepIndex + 1}` : 'route'), h('span', { class: 'grow' }), h('span', { class: 'id muted' }, UI.time(t.ts))), h('pre', { class: 'code' }, JSON.stringify(t.liveConfiguration, null, 2))))
        : h('span', { class: 'muted' }, rt.isSwitch ? 'No routes through this switch.' : 'Idle. No strategy has allocated this asset.')),
      h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, 'Written by trackplan'), h('p', { class: 'muted', style: { fontSize: '12.5px' } }, 'Live configuration comes from assetConfigurationEvents. Change it by editing the strategy and re-tasking.')));
    return h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } }, main, pane);
  }

  /* --- Ports: table, connect picker, disconnect */
  APP.connect = (from, to, btn) => {
    const c = TP.addConnection({ from, to, pending: true });
    return TP.api('Connect').then(() => { c.pending = false; TP.emit('connections'); UI.toast(`Connected ${TP.asset(from.assetId).name} → ${TP.asset(to.assetId).name}`, { action: { label: 'Undo', fn: () => APP.disconnect(c.id, true) } }); return c; })
      .catch((e) => { TP.connections = TP.connections.filter((x) => x !== c); TP.emit('connections'); UI.toast(e.message, { kind: 'bad' }); });
  };
  APP.disconnect = (id, quiet) => {
    const c = TP.connections.find((x) => x.id === id); if (!c) return Promise.resolve();
    const copy = { from: c.from, to: c.to }; c.pending = true; TP.emit('connections');
    return TP.api('Disconnect').then(() => { TP.removeConnection(id); if (!quiet) UI.toast('Dataflow removed', { action: { label: 'Undo', fn: () => APP.connect(copy.from, copy.to) } }); })
      .catch((e) => { c.pending = false; TP.emit('connections'); UI.toast(e.message, { kind: 'bad' }); });
  };
  const compatible = (a, p) => {
    const out = [];
    for (const b of TP.assets) { if (b.id === a.id) continue; for (const q of TP.portsOf(b, p.dir === 'out' ? 'in' : 'out')) if (q.name === p.name && !TP.portConns(b.id, q.key).length) out.push({ b, q }); }
    return out.sort((x, y) => (y.b.attrs.site === a.attrs.site) - (x.b.attrs.site === a.attrs.site) || x.b.name.localeCompare(y.b.name));
  };
  function connectPicker(anchor, a, p) {
    let q = '';
    const all = compatible(a, p);
    const list = h('div', { class: 'list' });
    const draw = () => list.replaceChildren(...all.filter(({ b }) => !q || b.name.includes(q) || b.attrs.site.toLowerCase().includes(q)).slice(0, 60).map(({ b, q: port }) => h('button', { onclick: () => { close(); const from = p.dir === 'out' ? { assetId: a.id, port: p.key } : { assetId: b.id, port: port.key }, to = p.dir === 'out' ? { assetId: b.id, port: port.key } : { assetId: a.id, port: p.key }; APP.connect(from, to); } }, UI.sq(TP.rt(b.typeId)), h('span', { class: 'id' }, b.name), h('span', { class: 'muted' }, `${p.dir === 'out' ? 'in' : 'out'} ${port.label}`), h('span', { class: 'grow' }), h('span', { class: 'muted', style: { fontSize: '12px' } }, b.attrs.site), UI.adot(b))));
    draw();
    const close = UI.popover(anchor, [h('header', {}, `Connect ${p.dir} ${p.label}`, h('span', { class: 'grow' }), h('span', { class: 'muted', style: { fontWeight: 400, fontSize: '12px' } }, `${all.length} free ${p.name} ${p.dir === 'out' ? 'inputs' : 'outputs'}`)),
      h('div', { style: { padding: '8px' } }, h('input', { class: 'in', placeholder: 'Filter by name or site', 'aria-label': 'Filter ports', oninput: (e) => { q = e.target.value.toLowerCase(); draw(); } })), list,
      h('div', { class: 'muted', style: { padding: '8px 12px', fontSize: '12px', borderTop: '1px solid var(--line)' } }, 'Only free ports of the same kind are listed. Same site first.')]);
    setTimeout(() => document.querySelector('.pop input')?.focus());
  }
  function portsTab(a) {
    const sect = (dir) => {
      const ps = TP.portsOf(a, dir); if (!ps.length) return null;
      return [h('tr', { class: 'grp' }, h('td', { colspan: 6 }, h('b', {}, dir === 'in' ? 'Inputs' : 'Outputs'), h('span', { class: 'count', style: { marginLeft: '8px' } }, `${ps.filter((p) => TP.portConns(a.id, p.key).length).length} of ${ps.length} connected`))),
        ps.map((p) => {
          const c = TP.portConns(a.id, p.key)[0], o = c && (dir === 'out' ? c.to : c.from), oa = o && TP.asset(o.assetId);
          const users = c ? TP.strategies.filter((s) => s.result && s.result.connectionIds.includes(c.id)) : [];
          return h('tr', {}, h('td', { style: { width: '40px' } }, h('i', { class: 'dot', style: { width: '9px', height: '9px', background: c ? TP.typeColor(TP.rt(a.typeId), 50) : 'transparent', border: '2px solid ' + TP.typeColor(TP.rt(a.typeId), 50) } })),
            h('td', { class: 'id' }, `${dir} ${p.label}`),
            h('td', {}, c ? h('span', { class: 'row' }, h('span', { class: 'muted' }, dir === 'out' ? '→' : '←'), UI.sq(TP.rt(oa.typeId)), UI.alink(oa.id), h('span', { class: 'muted' }, `${dir === 'out' ? 'in' : 'out'} ${TP.portLabel(oa, o.port)}`), c.pending && h('span', { class: 'pill warn' }, 'saving…')) : h('span', { class: 'muted' }, 'free')),
            h('td', { class: 'muted' }, oa ? oa.attrs.site : ''),
            h('td', {}, users.length ? users.map((s, i) => [i ? ', ' : '', UI.slink(s.id)]) : h('span', { class: 'muted' }, c ? 'no strategy routes here' : '')),
            h('td', { class: 'r' }, c ? h('button', { class: 'btn sm ghost danger', onclick: () => users.length ? UI.confirm({ title: 'Remove this dataflow?', body: `${users.map((s) => s.name).join(', ')} route${users.length === 1 ? 's' : ''} over it and will become stale.`, confirm: 'Remove', onConfirm: () => APP.disconnect(c.id) }) : APP.disconnect(c.id) }, ic('unlink', 13), 'Disconnect')
              : h('button', { class: 'btn sm', onclick: (e) => connectPicker(e.currentTarget, a, { ...p }) }, ic('link', 13), 'Connect…')));
        })];
    };
    return h('div', { class: 'grow scroll', 'data-scroll': 'aports' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'Port'), h('th', {}, 'Connected to'), h('th', {}, 'Site'), h('th', {}, 'Used by'), h('th'))), h('tbody', {}, sect('in'), sect('out'))),
      h('div', { class: 'foot', style: { borderTop: 0 } }, 'Prefer drawing it? The Neighbourhood tab lets you drag from port to port.'));
  }

  /* --- Neighbourhood: live canvas-graph, drag to connect, confirm in the pane */
  const N = { hops: 2, pending: null };
  function hoodTab(a) {
    const ids = N.hops === 'site' ? new Set(TP.assets.filter((x) => x.attrs.site === a.attrs.site).map((x) => x.id)) : TP.neighbours([a.id], N.hops);
    // unconnected assets of the same site are always shown, so new ones can be wired in
    TP.assets.filter((x) => x.attrs.site === a.attrs.site && !TP.connsOf(x.id).length).forEach((x) => ids.add(x.id));
    // and same-site assets with a free port this one could connect to
    const mine = ['in', 'out'].flatMap((d) => TP.portsOf(a, d).filter((p) => !TP.portConns(a.id, p.key).length));
    if (mine.length && N.hops !== 'site') TP.assets.filter((x) => x.attrs.site === a.attrs.site && x.id !== a.id && mine.some((p) => TP.portsOf(x, p.dir === 'out' ? 'in' : 'out').some((q) => q.name === p.name && !TP.portConns(x.id, q.key).length))).slice(0, 12).forEach((x) => ids.add(x.id));
    const T = APP.topo('hood', {
      onConnectRequest: (req) => { N.pending = req; APP.render(); },
      onSelect: (sel) => { if (sel && sel.kind === 'asset' && sel.id !== a.id) location.hash = `#/assets/${sel.id}/neighbourhood`; },
    });
    T.show([...ids], { key: a.id + N.hops, focus: a.id, select: { kind: 'asset', id: a.id } });
    T.huds([h('div', { class: 'hud', style: { left: '16px', top: '16px' } }, h('span', { class: 'row' }, ic('link', 14), 'Drag from a port to a free port of the same kind. Nothing is saved until you confirm.')), T.zoomHud()]);
    const p = N.pending, pa = p && TP.asset(p.from.assetId), pb = p && TP.asset(p.to.assetId);
    const okI = () => { const i = ic('check', 14); i.style.color = 'var(--ok)'; return i; };
    const pane = h('div', { class: 'pane', style: { width: '300px' } },
      p ? h('div', { class: 'sec' }, h('h3', {}, 'New dataflow'), h('dl', { class: 'kv', style: { gridTemplateColumns: '52px 1fr' } }, h('dt', {}, 'From'), h('dd', {}, h('span', { class: 'row' }, UI.sq(TP.rt(pa.typeId)), h('span', { class: 'id' }, pa.name), h('span', { class: 'muted' }, `out ${TP.portLabel(pa, p.from.port)}`))), h('dt', {}, 'To'), h('dd', {}, h('span', { class: 'row' }, UI.sq(TP.rt(pb.typeId)), h('span', { class: 'id' }, pb.name), h('span', { class: 'muted' }, `in ${TP.portLabel(pb, p.to.port)}`)))),
        h('div', { style: { marginTop: '14px' } }, h('div', { class: 'check' }, okI(), `Port kinds match: ${p.from.port.split(':')[1]}`), h('div', { class: 'check' }, okI(), `${pb.name} input is free`), h('div', { class: 'check' }, pa.attrs.site === pb.attrs.site ? okI() : ic('alert', 14), pa.attrs.site === pb.attrs.site ? `Same site: ${pa.attrs.site}` : `Crosses sites: ${pa.attrs.site} → ${pb.attrs.site}`), h('div', { class: 'check muted' }, ic('clock', 14), 'No strategies affected')),
        h('div', { class: 'row', style: { marginTop: '14px' } }, h('button', { class: 'btn pri', onclick: (e) => { const q = N.pending; N.pending = null; APP.connect(q.from, q.to, e.currentTarget); } }, 'Create dataflow'), h('button', { class: 'btn ghost', onclick: () => { N.pending = null; APP.render(); } }, 'Cancel')))
        : h('div', { class: 'sec' }, h('h3', {}, 'Connections'), h('table', { class: 't compact', style: { margin: '0 -20px', width: 'calc(100% + 40px)' } }, h('tbody', {}, TP.connsOf(a.id).map((c) => { const o = c.from.assetId === a.id ? c.to : c.from; return h('tr', {}, h('td', { class: 'muted' }, c.from.assetId === a.id ? '→' : '←'), h('td', {}, UI.alink(o.assetId)), h('td', { class: 'muted' }, TP.portLabel(TP.asset(o.assetId), o.port))); }))), !TP.connsOf(a.id).length && h('span', { class: 'muted' }, 'Not connected. Drag from one of its ports.')),
      h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, 'Show'), h('div', { class: 'seg' }, [[1, '1 hop'], [2, '2 hops'], ['site', 'Site']].map(([v, t]) => h('button', { class: N.hops === v ? 'on' : '', onclick: () => { N.hops = v; APP.render(); } }, t))), h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '10px' } }, 'Unconnected assets at the same site are always shown, so new ones can be wired in. The Ports tab does the same job with a picker.')));
    return h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } }, T.el, pane);
  }

  /* --- Tasks, Events, Faults */
  function tasksTab(a) {
    const ts = TP.tasksOf(a.id);
    return h('div', { class: 'grow scroll' }, ts.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Strategy'), h('th', {}, 'State'), h('th', {}, 'Role'), h('th', {}, 'Live configuration'), h('th', { class: 'r' }, 'Since'))), h('tbody', {}, ts.map((t) => { const s = TP.strategy(t.strategyId); return h('tr', {}, h('td', {}, UI.slink(t.strategyId)), h('td', {}, s ? UI.sst(s) : ''), h('td', { class: 'muted' }, t.stepIndex != null ? `step ${t.stepIndex + 1}` : 'route through switch'), h('td', { class: 'muted' }, Object.entries(t.liveConfiguration || {}).map(([k, v]) => `${k} ${v}`).join(' · ')), h('td', { class: 'r muted' }, UI.when(t.ts))); }))) : h('div', { class: 'empty' }, 'Idle. No strategy holds this asset.'));
  }
  function eventsTab(a) {
    const evs = TP.events.filter((e) => e.assetId === a.id).slice().reverse();
    return h('div', { class: 'grow scroll' }, evs.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Time'), h('th', {}, 'Kind'), h('th', {}, 'Strategy'), h('th', {}, 'Live configuration'))), h('tbody', {}, evs.map((e) => h('tr', {}, h('td', { class: 'id muted' }, UI.time(e.ts)), h('td', {}, UI.st(UI.cap(e.kind.toLowerCase()), e.kind === 'RELEASE' ? 'none' : 'ok')), h('td', {}, UI.slink(e.strategyId)), h('td', { class: 'muted' }, e.liveConfiguration ? Object.entries(e.liveConfiguration).map(([k, v]) => `${k} ${v}`).join(' · ') : '—'))))) : h('div', { class: 'empty' }, 'No configuration events.'));
  }
  function faultsTab(a) {
    const fs = TP.faults.filter((f) => f.assetId === a.id);
    return h('div', { class: 'grow scroll' }, fs.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Fault'), h('th', {}, 'State'), h('th', {}, 'Raised'), h('th'))), h('tbody', {}, fs.map((f) => h('tr', {}, h('td', {}, h('b', { style: { fontWeight: 500 } }, f.title), ' ', h('span', { class: 'id muted' }, f.id)), h('td', {}, UI.st(UI.cap(f.state), f.state === 'open' ? 'bad' : f.state === 'acknowledged' ? 'warn' : 'none')), h('td', { class: 'muted' }, UI.when(f.raisedAt)), h('td', { class: 'r' }, h('a', { class: 'btn sm', href: `#/faults/${f.id}` }, 'Open in Faults')))))) : h('div', { class: 'empty' }, 'No faults.'));
  }
})();
