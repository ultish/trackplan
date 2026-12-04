/* Strategies: list + detail (grouped by state), and the strategy editor (Configuration, Plan, Map, Events, Settings) */
(function () {
  const { h, ic } = UI;
  const L = { view: 'attention', q: '', group: 'state', collapsed: new Set(['Tasked']), open: new Set(), sel: null, checked: new Set() };
  const ORDER = ['Unsatisfied', 'Stale', 'Tasked', 'Draft', 'Released'];
  const NOTE = { Unsatisfied: 'scheduling failed', Stale: 'tasked, but something changed', Tasked: '', Draft: 'never tasked', Released: '' };
  const VIEWS = [['attention', 'Needs attention', (s) => ['Stale', 'Unsatisfied'].includes(TP.sstate(s))], ['mine', 'Mine', (s) => s.owner === 'Jimmy H.'], ['tasked', 'Tasked', (s) => TP.sstate(s) === 'Tasked'], ['drafts', 'Drafts', (s) => TP.sstate(s) === 'Draft'], ['all', 'All', () => true]];

  const reason = (s) => {
    const k = TP.sstate(s);
    if (k === 'Unsatisfied') return h('span', { style: { color: 'var(--bad-ink)' } }, s.result.message.replace(/ accept the configuration/, ' accept'));
    if (k === 'Stale') return h('span', { style: { color: 'var(--warn-ink)' } }, s.staleReason || (edited(s) ? 'Edited since last tasked' : ''));
    if (k === 'Draft') return h('span', { class: 'muted' }, `${s.steps.length} step${s.steps.length === 1 ? '' : 's'}`);
    return h('span', { class: 'muted' }, s.result ? `${s.result.steps.length} assets, ${s.result.hops.length} switches` : '');
  };
  const edited = (s) => s.result && s.result.taskedConfig && JSON.stringify(s.result.taskedConfig) !== JSON.stringify(s.steps);
  const site = (s) => s.steps[0]?.site || 'Any';

  APP.retask = (list, btn) => {
    const arr = [].concat(list);
    return UI.act(btn, arr.length > 1 ? `Re-task ${arr.length}` : 'Task', () => arr.map((s) => TP.resolve(s)), (rs) => {
      const ok = rs.filter((r) => r.status === 'ALLOCATED').length;
      return arr.length === 1 ? (ok ? `${arr[0].name} tasked: ${rs[0].steps.length} assets configured` : `${arr[0].name} could not be scheduled`) : `${ok} of ${arr.length} tasked`;
    });
  };
  APP.releaseS = (list, btn) => { const arr = [].concat(list); return UI.act(btn, 'Release', () => arr.forEach(TP.release), arr.length > 1 ? `${arr.length} released` : `${arr[0].name} released`); };
  APP.newStrategy = () => {
    const s = TP.addStrategy({ name: 'Untitled strategy', steps: [{ id: TP.uid('st'), resourceTypeId: 'wave-source', config: UI.defaultCfg(TP.rt('wave-source')) }] });
    location.hash = `#/strategies/${s.id}/config`;
  };

  /* ============================================================ list */
  APP.views.strategies = (r) => {
    if (r.id === 'new') { APP.newStrategy(); return { body: h('div') }; }
    if (r.id) return editor(r);
    const all = TP.strategies;
    const vf = VIEWS.find((v) => v[0] === L.view)[2];
    const q = L.q.toLowerCase();
    const list = all.filter(vf).filter((s) => !q || (s.name + ' ' + s.code + ' ' + (s.staleReason || '')).toLowerCase().includes(q));
    if (!L.sel || !TP.strategy(L.sel)) L.sel = (list.find((s) => TP.sstate(s) !== 'Tasked') || list[0])?.id;
    const groups = new Map();
    const key = (s) => (L.group === 'state' ? TP.sstate(s) : L.group === 'site' ? site(s) : L.group === 'owner' ? s.owner : 'All');
    for (const s of list.sort((a, b) => b.changedAt - a.changedAt)) (groups.get(key(s)) || groups.set(key(s), []).get(key(s))).push(s);
    const gkeys = [...groups.keys()].sort((a, b) => (L.group === 'state' ? ORDER.indexOf(a) - ORDER.indexOf(b) : a.localeCompare(b)));
    const rows = [];
    for (const g of gkeys) {
      const items = groups.get(g), shut = L.collapsed.has(g) && L.group !== 'none';
      if (L.group !== 'none') rows.push(h('tr', { class: 'grp', onclick: () => { L.collapsed.has(g) ? L.collapsed.delete(g) : L.collapsed.add(g); APP.render(); } },
        h('td', {}, ic(shut ? 'chevr' : 'chev', 12)), h('td', { colspan: 5 }, h('div', { class: 'row' }, L.group === 'state' ? UI.st(g, UI.SK[g]) : h('b', { style: { fontWeight: 600 } }, g), h('span', { class: 'count' }, items.length), L.group === 'state' && h('span', { class: 'muted', style: { fontSize: '12px', marginLeft: '6px' } }, NOTE[g])))));
      if (shut) continue;
      const lim = L.open.has(g) ? items.length : 14;
      for (const s of items.slice(0, lim)) rows.push(h('tr', { class: 'click' + (s.id === L.sel ? ' sel' : ''), onclick: () => { L.sel = s.id; APP.render(); }, ondblclick: () => (location.hash = `#/strategies/${s.id}`) },
        h('td', { style: { width: '40px' } }, UI.cbx(L.checked.has(s.id), (on) => { on ? L.checked.add(s.id) : L.checked.delete(s.id); APP.render(); }, 'Select ' + s.name)),
        h('td', {}, h('div', { class: 'row' }, h('b', { style: { fontWeight: s.id === L.sel ? 600 : 500 } }, s.name), h('span', { class: 'id muted' }, s.code))),
        h('td', {}, UI.seq(s.steps)),
        h('td', { class: 'wrap', style: { fontSize: '12.5px', maxWidth: '260px' } }, reason(s)),
        h('td', { class: 'muted' }, site(s)),
        h('td', { class: 'r muted' }, UI.when(s.changedAt))));
      if (items.length > lim) rows.push(h('tr', { class: 'more' }, h('td'), h('td', { colspan: 5 }, h('button', { class: 'link', onclick: () => { L.open.add(g); APP.render(); } }, `Show ${items.length - lim} more`))));
    }
    const checked = [...L.checked].map(TP.strategy).filter(Boolean);
    const bulk = checked.length > 0 && h('div', { class: 'bulk' }, `${checked.length} selected`, h('span', { class: 'sep' }),
      h('button', { class: 'btn sm', onclick: (e) => APP.retask(checked, e.currentTarget) }, ic('play', 12), 'Re-task'),
      h('button', { class: 'btn sm', onclick: (e) => APP.releaseS(checked.filter((s) => s.result), e.currentTarget) }, 'Release'),
      h('button', { class: 'btn sm', onclick: () => UI.confirm({ title: `Delete ${checked.length} strategies?`, body: 'Tasked ones are released first. This cannot be undone.', onConfirm: () => UI.act(null, 'Delete', () => { checked.forEach((s) => TP.removeStrategy(s.id)); L.checked.clear(); }, `${checked.length} deleted`) }) }, 'Delete'),
      h('button', { class: 'btn sm icon', 'aria-label': 'Clear selection', onclick: () => { L.checked.clear(); APP.render(); } }, ic('x', 12)));
    const sel = TP.strategy(L.sel);
    return {
      crumbs: ['Strategies'],
      actions: [h('button', { class: 'btn pri', onclick: APP.newStrategy }, ic('plus', 13), 'New strategy')],
      body: h('div', { class: 'page' },
        h('div', { class: 'views' }, VIEWS.map(([k, label, f]) => { const n = all.filter(f).length; return h('button', { class: 'view' + (L.view === k ? ' on' : ''), onclick: () => { L.view = k; L.sel = null; APP.render(); } }, label, h('span', { class: k === 'attention' && n ? 'bad' : '' }, UI.n(n))); })),
        h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } },
          h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', position: 'relative', minHeight: 0 } },
            h('div', { class: 'tools' },
              h('label', { class: 'search', style: { width: '240px', background: 'var(--bg)' } }, ic('search', 14), h('input', { type: 'text', placeholder: 'Filter by name, ID or reason', 'aria-label': 'Filter strategies', value: L.q, oninput: (e) => { L.q = e.target.value; APP.render({ keepFocus: true }); } })),
              h('span', { class: 'grow' }),
              h('label', { class: 'inline' }, 'Group', h('select', { onchange: (e) => { L.group = e.target.value; APP.render(); } }, [['state', 'State'], ['site', 'Site'], ['owner', 'Owner'], ['none', 'None']].map(([v, t]) => h('option', { value: v, selected: L.group === v }, t)))),
              h('span', { class: 'inline' }, 'Sort ', h('b', {}, 'Changed'))),
            h('div', { class: 'scroll grow', 'data-scroll': 'slist' }, list.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'Strategy'), h('th', {}, 'Sequence'), h('th', {}, 'Reason'), h('th', {}, 'Site'), h('th', { class: 'r' }, 'Changed'))), h('tbody', {}, rows)) : h('div', { class: 'empty' }, 'Nothing here. ', L.view === 'attention' ? 'Every tasked strategy matches its configuration.' : '')),
            h('div', { class: 'foot' }, `${UI.n(list.length)} in ${VIEWS.find((v) => v[0] === L.view)[1]}`, h('span', { class: 'grow' }), 'Double-click a row to open the editor'),
            bulk),
          sel ? detail(sel) : null)),
    };
  };

  /* detail pane */
  function pathRows(s) {
    const r = s.result, rows = [];
    s.steps.forEach((st, i) => {
      const rt = TP.rt(st.resourceTypeId), al = r && r.status === 'ALLOCATED' ? r.steps[i] : null;
      if (al) for (const v of al.via || []) { const a = TP.asset(v.assetId); rows.push(h('tr', {}, h('td', { class: 'muted' }), h('td', { class: 'muted' }, UI.tp(TP.rt(a?.typeId || 'wave-switch'))), h('td', { class: 'muted' }, `route ${v.in.split(':').slice(1).join(' ')} → ${v.out.split(':').slice(1).join(' ')}`), h('td', {}, a ? h('span', { class: 'row' }, UI.adot(a), UI.alink(a.id)) : '—'))); }
      const was = r && r.taskedConfig && r.taskedConfig[i] ? r.taskedConfig[i].config : null;
      const ch = was && JSON.stringify(was) !== JSON.stringify(st.config);
      const a = al && TP.asset(al.assetId);
      rows.push(h('tr', {}, h('td', { class: 'muted', style: { width: '36px' } }, i + 1), h('td', {}, UI.tp(rt)), h('td', {}, UI.cfgText(rt, st.config), ch && [' ', h('span', { class: 'chg' }, 'edited')]), h('td', {}, a ? h('span', { class: 'row' }, UI.adot(a), UI.alink(a.id)) : h('span', { class: 'muted' }, r && r.status === 'UNSAT' && r.stepIndex === i ? 'none found' : '—'))));
    });
    return rows;
  }
  function whatIf(s) {
    if (!s.result || s.result.status !== 'ALLOCATED' || !s.stale && !edited(s)) return null;
    const p = TP.plan(s);
    if (p.status !== 'ALLOCATED') return h('div', { class: 'sec' }, h('h3', {}, 'If re-tasked now'), h('span', { style: { color: 'var(--bad-ink)' } }, p.message));
    const now = new Set([...s.result.steps.map((x) => x.assetId), ...s.result.hops.map((x) => x.assetId)]);
    const next = [...p.steps.map((x) => x.assetId), ...p.hops.map((x) => x.assetId)];
    const kept = next.filter((x) => now.has(x)), added = next.filter((x) => !now.has(x)), dropped = [...now].filter((x) => !next.includes(x));
    const reconf = p.steps.filter((x, i) => now.has(x.assetId) && JSON.stringify(s.result.steps[i]?.liveConfiguration) !== JSON.stringify(x.liveConfiguration)).map((x) => x.assetId);
    const list = (ids) => ids.length ? ids.map((id, i) => [i ? ', ' : '', UI.alink(id)]) : h('span', { class: 'muted' }, 'none');
    return h('div', { class: 'sec' }, h('h3', {}, 'If re-tasked now'), h('dl', { class: 'kv' },
      h('dt', {}, 'Reconfigure'), h('dd', {}, list(reconf)), h('dt', {}, 'New'), h('dd', {}, list(added)), h('dt', {}, 'Released'), h('dd', {}, list(dropped)), h('dt', {}, 'Unchanged'), h('dd', {}, list(kept.filter((x) => !reconf.includes(x))))));
  }
  function detail(s) {
    const k = TP.sstate(s), evs = TP.events.filter((e) => e.strategyId === s.id).slice(-4).reverse();
    return h('div', { class: 'pane', style: { width: '500px' }, 'data-scroll': 'sdetail' },
      h('div', { class: 'sec', style: { paddingBottom: '14px' } },
        h('div', { class: 'row' }, h('h2', { style: { fontSize: '17px', fontWeight: 600 } }, s.name), h('span', { class: 'id muted' }, s.code), h('span', { class: 'grow' }),
          h('a', { class: 'btn', href: `#/strategies/${s.id}` }, 'Open editor', ic('ext', 13)),
          k === 'Tasked' ? h('button', { class: 'btn', onclick: (e) => APP.releaseS(s, e.currentTarget) }, 'Release') : h('button', { class: 'btn pri', onclick: (e) => APP.retask(s, e.currentTarget) }, ic('play', 12), k === 'Draft' || k === 'Released' ? 'Task' : 'Re-task')),
        h('div', { class: 'row', style: { marginTop: '8px', gap: '14px' } }, UI.sst(s), h('span', { class: 'muted' }, `owner ${s.owner}`, s.result ? ` · tasked ${UI.when(s.result.at)}` : ''))),
      k === 'Stale' && h('div', { class: 'strip warn' }, ic('alert', 14), h('span', {}, s.staleReason || 'Edited since last tasked', edited(s) && s.staleReason ? '. Steps were also edited.' : '')),
      k === 'Unsatisfied' && h('div', { class: 'strip bad' }, ic('alert', 14), h('span', {}, s.result.message, ' ', h('a', { href: `#/strategies/${s.id}/plan`, style: { textDecoration: 'underline' } }, 'Open plan'))),
      h('div', { class: 'sec', style: { padding: '12px 0 4px' } }, h('h3', { style: { padding: '0 20px' } }, 'Sequence and allocation'), h('table', { class: 't compact' }, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Resource type'), h('th', {}, 'Tasking configuration'), h('th', {}, 'Asset'))), h('tbody', {}, pathRows(s)))),
      whatIf(s),
      h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, 'Recent configuration events', h('span', { class: 'grow' }), h('a', { class: 'muted', href: `#/strategies/${s.id}/events`, style: { fontWeight: 500 } }, 'All')),
        evs.length ? h('table', { class: 't compact', style: { margin: '0 -20px', width: 'calc(100% + 40px)' } }, h('tbody', {}, evs.map(evRow))) : h('span', { class: 'muted' }, 'None yet.')));
  }
  const evRow = (e) => h('tr', {}, h('td', { class: 'id muted' }, UI.time(e.ts)), h('td', {}, UI.cap(e.kind.toLowerCase())), h('td', {}, e.assetId ? UI.alink(e.assetId) : '—'), h('td', { class: 'muted', style: { whiteSpace: 'normal' } }, e.message || (e.liveConfiguration ? Object.entries(e.liveConfiguration).map(([k, v]) => `${k} ${v}`).join(' · ') : '')));

  /* ============================================================ editor */
  const drafts = new Map(); // sid -> { steps, sel }
  const D = (s) => drafts.get(s.id) || drafts.set(s.id, { steps: JSON.parse(JSON.stringify(s.steps)), sel: 0 }).get(s.id);
  const changes = (s) => { const d = drafts.get(s.id); if (!d) return 0; let n = 0; const a = d.steps, b = s.steps; if (a.length !== b.length) n++; a.forEach((st, i) => { const o = b.find((x) => x.id === st.id); if (!o) return n++; if (o.resourceTypeId !== st.resourceTypeId || o.site !== st.site || JSON.stringify(o.exclude || []) !== JSON.stringify(st.exclude || [])) n++; for (const k in st.config) if (String(st.config[k]) !== String(o.config[k])) n++; if (b.indexOf(o) !== i) n++; }); return n; };
  const save = (s, btn, task) => UI.act(btn, task ? 'Save and task' : 'Save', () => { s.steps = JSON.parse(JSON.stringify(D(s).steps)); s.changedAt = TP.clock; drafts.delete(s.id); if (task) return TP.resolve(s); if (s.result && edited(s) && !s.stale) { s.stale = true; s.staleReason = 'Edited since last tasked'; } }, (r) => task ? (r.status === 'ALLOCATED' ? `${s.name} saved and tasked` : `Saved. Scheduling failed: ${r.message}`) : `${s.name} saved`);

  function editor(r) {
    const s = TP.strategy(r.id);
    if (!s) return { crumbs: ['Strategies', 'Not found'], body: h('div', { class: 'empty' }, 'This strategy no longer exists. ', h('a', { class: 'link', href: '#/strategies' }, 'Back to strategies')) };
    const tab = r.tab || 'config', n = changes(s), k = TP.sstate(s);
    const tabs = [['config', 'Configuration'], ['plan', 'Plan', s.result ? (s.result.status === 'UNSAT' ? 'failed' : `${s.result.hops.length + s.result.steps.length} hops`) : ''], ['map', 'Map'], ['events', 'Events', TP.events.filter((e) => e.strategyId === s.id).length || ''], ['settings', 'Settings']];
    const head = h('div', { class: 'ph' }, h('h1', {}, s.name), h('span', { class: 'id muted' }, s.code), UI.sst(s), n ? h('span', { class: 'chg' }, `${n} unsaved change${n > 1 ? 's' : ''}`) : null, h('span', { class: 'grow' }),
      n ? [h('button', { class: 'btn ghost', onclick: () => { drafts.delete(s.id); APP.render(); } }, 'Discard'), h('button', { class: 'btn', onclick: (e) => save(s, e.currentTarget) }, 'Save'), h('button', { class: 'btn pri', onclick: (e) => save(s, e.currentTarget, true) }, ic('play', 12), 'Save and task')]
        : [h('a', { class: 'btn', href: `#/network?scope=strategy&id=${s.id}` }, 'Open in Network', ic('ext', 13)), s.result && h('button', { class: 'btn', onclick: (e) => APP.releaseS(s, e.currentTarget) }, 'Release'), h('button', { class: 'btn pri', onclick: (e) => APP.retask(s, e.currentTarget) }, ic('play', 12), k === 'Tasked' || k === 'Stale' ? 'Re-task' : 'Task')]);
    const nav = h('div', { class: 'views', style: { gap: '22px' } }, tabs.map(([t, label, c]) => h('a', { class: 'view' + (tab === t ? ' on' : ''), href: `#/strategies/${s.id}/${t}` }, label, c ? h('span', { class: c === 'failed' ? 'bad' : '' }, c) : null)));
    const body = tab === 'plan' ? planTab(s) : tab === 'map' ? mapTab(s, r) : tab === 'events' ? eventsTab(s) : tab === 'settings' ? settingsTab(s) : configTab(s);
    return { crumbs: [['Strategies', '#/strategies'], s.name], body: h('div', { class: 'page' }, head, nav, body) };
  }

  /* --- Configuration */
  function routeStrip(s) {
    const r = s.result; if (!r || r.status !== 'ALLOCATED') return null;
    const live = new Set(TP.connections.map((c) => c.id)), parts = [];
    const d = D(s);
    r.steps.forEach((st, i) => {
      if (i) { const brokenHere = (st.via || []).length ? false : false; parts.push(h('span', { class: 'link-ln' + (brokenHere ? ' bad' : '') })); }
      for (const v of st.via || []) parts.push(h('span', { class: 'hop via' }, h('span', { class: 'id' }, TP.asset(v.assetId)?.name || v.assetId), h('span', { class: 'muted' }, `${v.in.split(':').slice(2)[0] * 1 + 1} → ${v.out.split(':').slice(2)[0] * 1 + 1}`)), h('span', { class: 'link-ln' }));
      const ch = d.steps[i] && JSON.stringify(d.steps[i].config) !== JSON.stringify(r.taskedConfig?.[i]?.config);
      parts.push(h('span', { class: 'hop' + (ch ? ' chg' : '') }, h('span', { class: 'badge' }, i + 1), h('span', { class: 'id' }, TP.asset(st.assetId)?.name || st.assetId), ch && h('span', { class: 'chg' }, 'edited')));
    });
    const broken = r.connectionIds.filter((c) => !live.has(c)).length;
    return h('div', { class: 'strip', style: { background: 'var(--bg2)', flexWrap: 'wrap', gap: '12px' } }, h('span', { class: 'muted' }, 'Route from last plan'), h('div', { class: 'route' }, parts),
      broken ? h('span', { class: 'pill bad' }, `${broken} dataflow on the route removed`) : null, h('span', { class: 'grow' }), h('a', { class: 'muted', href: `#/strategies/${s.id}/plan` }, 'Open Plan tab'));
  }
  function configTab(s) {
    const d = D(s), sel = Math.min(d.sel, d.steps.length - 1), st = d.steps[sel], rt = st && TP.rt(st.resourceTypeId);
    const orig = st && s.steps.find((x) => x.id === st.id);
    const r = s.result && s.result.status === 'ALLOCATED' ? s.result : null;
    const alloc = r && orig ? r.steps[s.steps.indexOf(orig)] : null;
    const upd = () => APP.render();
    const addStep = (e) => UI.popover(e.currentTarget, [h('header', {}, 'Add a step'), h('div', { class: 'list' }, TP.resourceTypes.filter((t) => !t.isSwitch).map((t) => h('button', { onclick: () => { d.steps.push({ id: TP.uid('st'), resourceTypeId: t.id, site: d.steps[0]?.site, config: UI.defaultCfg(t) }); d.sel = d.steps.length - 1; document.querySelector('.pop')?.remove(); upd(); } }, UI.tp(t), h('span', { class: 'muted', style: { fontSize: '12px', marginLeft: 'auto' } }, t.schema.map((f) => f.label.toLowerCase()).join(', '))))),
      h('div', { class: 'muted', style: { padding: '8px 12px 10px', fontSize: '12px' } }, 'Switches are not steps. Trackplan inserts them when it finds a route.')]);
    const move = (i, dir) => { const j = i + dir; if (j < 0 || j >= d.steps.length) return; [d.steps[i], d.steps[j]] = [d.steps[j], d.steps[i]]; d.sel = j; upd(); };
    const rail = h('div', { class: 'rail' }, h('h4', {}, 'Sequence'),
      d.steps.map((x, i) => { const t = TP.rt(x.resourceTypeId), al = r && r.steps[s.steps.findIndex((o) => o.id === x.id)]; return h('button', { class: 'stepbtn' + (i === sel ? ' on' : ''), onclick: () => { d.sel = i; upd(); } }, h('span', { class: 'n' }, i + 1), h('span', { class: 'col', style: { gap: '2px', minWidth: 0 } }, h('span', { class: 'row', style: { fontWeight: 500 } }, UI.sq(t), t.name), h('span', { class: 'muted', style: { fontSize: '12px' } }, UI.cfgText(t, x.config) || 'no configuration', al ? [' → ', h('span', { class: 'id' }, TP.asset(al.assetId)?.name)] : null))); }),
      h('button', { class: 'stepbtn', onclick: addStep }, h('span', { class: 'n', style: { background: 'none', color: 'var(--muted)', border: '1.5px dashed var(--ctl)' } }, '+'), h('span', { class: 'muted' }, 'Add step')),
      h('div', { class: 'muted', style: { padding: '14px 8px', fontSize: '12px' } }, 'Trackplan allocates steps in this order. Each asset must accept its step\'s configuration, and the next step must be reachable through switches.'));
    if (!st) return h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } }, rail, h('div', { class: 'empty grow' }, 'No steps yet. Add one.'));
    const was = orig ? orig.config : {};
    const live = alloc ? alloc.liveConfiguration : null;
    const groups = [...new Set(rt.schema.map((f) => f.group || 'Configuration'))];
    const site = h('select', { class: 'in', onchange: (e) => { st.site = e.target.value || undefined; upd(); } }, h('option', { value: '' }, 'Any site'), TP.SITES.map((x) => h('option', { value: x, selected: st.site === x }, x)));
    const cands = TP.assets.filter((a) => a.typeId === rt.id);
    const acc = cands.filter((a) => !TP.accepts(a, rt, st, s.id) || TP.tasksOf(a.id).some((t) => t.strategyId === s.id)).length;
    const form = h('div', { class: 'grow scroll', 'data-scroll': 'cfgform' },
      h('div', { class: 'ph', style: { paddingBottom: '4px' } }, h('span', { class: 'badge' }, sel + 1), h('h2', { style: { fontSize: '15px', fontWeight: 600 } }, rt.name), h('span', { class: 'muted' }, `step ${sel + 1} of ${d.steps.length}`), h('span', { class: 'grow' }),
        h('button', { class: 'btn ghost sm icon', 'aria-label': 'Move step up', disabled: sel === 0, onclick: () => move(sel, -1) }, ic('up', 13)), h('button', { class: 'btn ghost sm icon', 'aria-label': 'Move step down', disabled: sel === d.steps.length - 1, onclick: () => move(sel, 1) }, ic('down', 13)),
        h('button', { class: 'btn ghost sm', onclick: () => { d.steps.splice(sel, 1); d.sel = Math.max(0, sel - 1); upd(); } }, ic('trash', 13), 'Remove step')),
      groups.map((g) => h('div', { class: 'fs' }, h('h3', {}, g, h('small', {}, `from the ${rt.name} tasking schema`)), h('div', { class: 'grid3' }, rt.schema.filter((f) => (f.group || 'Configuration') === g).map((f) => UI.schemaField(f, st.config, upd, { was: was[f.key], live: live ? live[f.key] : undefined }))))),
      !rt.schema.length && h('div', { class: 'fs muted' }, 'This resource type takes no configuration.'),
      h('div', { class: 'fs' }, h('h3', {}, 'Placement', h('small', {}, 'constrains which assets trackplan asks')), h('div', { class: 'grid3' },
        h('div', { class: 'f' }, h('label', {}, 'Site'), site, h('span', { class: 'hint' }, 'Leave empty to search every site')),
        h('div', { class: 'f', style: { gridColumn: 'span 2' } }, h('label', {}, 'Exclude assets'), h('div', { class: 'row', style: { flexWrap: 'wrap', minHeight: '30px' } }, (st.exclude || []).map((id) => h('span', { class: 'tag' }, h('span', { class: 'id' }, id), h('button', { class: 'btn ghost sm icon', style: { height: '18px', width: '18px' }, 'aria-label': 'Remove ' + id, onclick: () => { st.exclude = st.exclude.filter((x) => x !== id); upd(); } }, ic('x', 11)))),
          h('button', { class: 'btn sm', onclick: (e) => UI.popover(e.currentTarget, [h('header', {}, `Exclude a ${rt.name}`), h('div', { class: 'list' }, cands.filter((a) => !(st.exclude || []).includes(a.id) && (!st.site || a.attrs.site === st.site)).slice(0, 40).map((a) => h('button', { onclick: () => { st.exclude = [...(st.exclude || []), a.id]; document.querySelector('.pop')?.remove(); upd(); } }, UI.adot(a), h('span', { class: 'id' }, a.name), h('span', { class: 'muted' }, a.attrs.site))))]) }, ic('plus', 12), 'Add asset'))))));
    const pane = h('div', { class: 'pane', style: { width: '320px' } },
      h('div', { class: 'sec' }, h('h3', {}, 'Allocation'), alloc ? [h('div', { class: 'row' }, UI.adot(TP.asset(alloc.assetId) || { status: 'offline' }), UI.alink(alloc.assetId), h('span', { class: 'muted' }, TP.asset(alloc.assetId)?.attrs.site)), h('div', { class: 'muted', style: { marginTop: '6px', fontSize: '12.5px' } }, `${acc - 1 > 0 ? acc - 1 + ' more accept' : 'No other asset accepts'} this configuration now.`)] : h('span', { class: 'muted' }, s.result?.status === 'UNSAT' ? 'Not allocated: scheduling failed.' : 'Not allocated yet.')),
      h('div', { class: 'sec' }, h('h3', {}, 'Candidates'), h('div', { class: 'row', style: { gap: '18px' } }, h('div', { class: 'stat' }, h('b', {}, acc), h('span', {}, 'accept')), h('div', { class: 'stat' }, h('b', {}, cands.length - acc), h('span', {}, 'reject')), h('div', { class: 'stat' }, h('b', {}, cands.length), h('span', {}, rt.name))), h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '8px' } }, 'Counted against the unsaved configuration, before routing.')),
      live && h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, 'Live configuration', h('span', { class: 'muted', style: { fontWeight: 400 } }, 'read only, from trackplan')), h('pre', { class: 'code' }, JSON.stringify(live, null, 2))));
    return h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } }, routeStrip(s), h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } }, rail, form, pane));
  }

  /* --- Plan */
  const P = { preview: false, open: new Set() };
  function planTab(s) {
    const dirty = changes(s) > 0;
    const usePreview = P.preview || !s.result;
    const subject = usePreview ? { ...s, steps: D(s).steps } : s;
    const r = usePreview ? TP.plan(subject) : s.result;
    if (!r) return h('div', { class: 'empty' }, 'No plan yet.');
    const rows = [];
    subject.steps.forEach((st, i) => {
      const rt = TP.rt(st.resourceTypeId), tr = r.trace?.[i] || { accepted: [], rejected: [], unreachable: [], asked: 0 };
      const al = r.status === 'ALLOCATED' ? r.steps[i] : null, failed = r.status === 'UNSAT' && r.stepIndex === i, skipped = r.status === 'UNSAT' && i > r.stepIndex;
      const open = P.open.has(i) || failed;
      for (const v of (al && al.via) || []) rows.push(h('tr', {}, h('td'), h('td'), h('td', { colspan: 2, class: 'muted', style: { fontSize: '12px', height: '30px' } }, h('span', { class: 'row' }, UI.tp(TP.rt(TP.asset(v.assetId)?.typeId || 'wave-switch')), h('span', { class: 'id' }, TP.asset(v.assetId)?.name), `in ${+v.in.split(':')[2] + 1} → out ${+v.out.split(':')[2] + 1}`, h('span', {}, '· added by trackplan'))), h('td', { class: 'muted', style: { fontSize: '12px' } }, 'route found'), h('td')));
      const a = al && TP.asset(al.assetId);
      rows.push(h('tr', { class: (failed ? 'fail' : skipped ? 'dim' : '') + ' click', onclick: () => { P.open.has(i) ? P.open.delete(i) : P.open.add(i); APP.render(); } },
        h('td', { style: { width: '44px', color: failed ? 'var(--bad)' : 'var(--muted)' } }, skipped ? '–' : ic(open ? 'chev' : 'chevr', 12)), h('td', { style: { width: '36px' } }, h('b', {}, i + 1)), h('td', {}, UI.tp(rt)), h('td', { class: 'muted' }, UI.cfgText(rt, st.config), st.site ? ` · ${st.site}` : ''),
        h('td', { class: 'wrap' }, a ? h('div', { class: 'row' }, UI.ast(a), UI.alink(a.id), h('span', { class: 'muted' }, `${a.attrs.site} · picked from ${tr.acceptCount} that accept`)) : failed ? [h('b', { style: { color: 'var(--bad-ink)', fontWeight: 600 } }, 'No allocation. '), h('span', { style: { color: 'var(--bad-ink)' } }, `${tr.acceptCount} of ${tr.total} accept; ${tr.acceptCount ? 'none reachable from the step before' : 'none fit'}`)] : 'Not attempted'),
        h('td', { class: 'r muted' }, skipped ? '—' : `${(r.ms / subject.steps.length / 1000).toFixed(1)} s`)));
      if (open && !skipped) {
        const cand = [...tr.unreachable.map((id) => ({ id, v: 'Accepts · unreachable', k: 'warn', why: 'no free route through switches from the previous allocation' })), ...tr.accepted.map((id) => ({ id, v: 'Accepts', k: 'ok', why: al && id === al.assetId ? 'allocated' : 'not needed' })), ...tr.rejected.slice(0, 6).map((x) => ({ id: x.assetId, v: 'Rejects', k: 'bad', why: x.reason }))];
        const byWhy = {}; tr.rejected.forEach((x) => { const k = x.reason.replace(/[a-z]{3}-\d{4}/g, '…').replace(/held by .*/, 'at capacity').replace(/at \w+, step asks for \w+/, 'other site'); byWhy[k] = (byWhy[k] || 0) + 1; });
        rows.push(h('tr', { class: failed ? 'fail' : '' }, h('td'), h('td'), h('td', { colspan: 4, style: { height: 'auto', padding: '4px 12px 12px', whiteSpace: 'normal' } },
          h('table', { class: 't compact', style: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: '6px' } }, h('thead', {}, h('tr', {}, h('th', {}, 'Candidate'), h('th', {}, 'Verdict'), h('th', {}, 'Why'))),
            h('tbody', {}, cand.slice(0, 8).map((c) => h('tr', {}, h('td', {}, UI.alink(c.id), ' ', h('span', { class: 'muted' }, TP.asset(c.id)?.attrs.site)), h('td', {}, UI.st(c.v, c.k)), h('td', { class: 'wrap', style: { color: c.k === 'bad' ? 'var(--bad-ink)' : '' } }, c.why))),
              h('tr', {}, h('td', { colspan: 3, class: 'muted wrap' }, `${tr.rejected.length} rejected: `, Object.entries(byWhy).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${n} ${k}`).join(' · ') || 'none')))))));
      }
    });
    const vr = [];
    subject.steps.forEach((st, i) => {
      const al = r.status === 'ALLOCATED' ? r.steps[i] : null, failed = r.status === 'UNSAT' && r.stepIndex === i, skipped = r.status === 'UNSAT' && i > r.stepIndex;
      if (i) vr.push(h('span', { class: 'ln' + (failed ? ' bad' : skipped ? ' off' : '') }));
      for (const v of (al && al.via) || []) vr.push(h('span', { class: 'hop via' }, h('span', { class: 'badge sw' }, '↔'), h('span', { class: 'id' }, TP.asset(v.assetId)?.name), h('span', { class: 'muted' }, `in ${+v.in.split(':')[2] + 1} → out ${+v.out.split(':')[2] + 1}`)), h('span', { class: 'ln' }));
      vr.push(h('span', { class: 'hop' + (failed ? ' bad' : '') }, h('span', { class: 'badge' + (failed ? ' bad' : skipped ? ' off' : '') }, i + 1), al ? [h('span', { class: 'id' }, TP.asset(al.assetId)?.name), h('span', { class: 'muted' }, TP.asset(al.assetId)?.attrs.site)] : failed ? `No ${TP.rt(st.resourceTypeId).short.toLowerCase()} reached` : [TP.rt(st.resourceTypeId).name, h('span', { class: 'muted' }, '· not attempted')]));
    });
    return h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } },
      r.status === 'UNSAT' ? h('div', { class: 'strip bad' }, ic('alert', 14), h('span', {}, h('b', {}, `Scheduling failed at step ${r.stepIndex + 1}. `), r.message, r.stepIndex + 1 < subject.steps.length ? ` Step ${r.stepIndex + 2} was not attempted.` : ''))
        : h('div', { class: 'strip ok' }, ic('check', 14), h('span', {}, usePreview ? 'This configuration schedules.' : `Scheduled ${UI.when(r.at)}: ${r.steps.length} steps, ${r.hops.length} switches.`)),
      h('div', { class: 'tools' }, h('span', { class: 'inline' }, 'Showing ', h('b', {}, usePreview ? 'a dry run of the current configuration' : `the last run · ${UI.when(r.at)} · ${r.status === 'UNSAT' ? 'failed' : 'scheduled'}`)), h('span', { class: 'muted', style: { fontSize: '12.5px' } }, `${(r.ms / 1000).toFixed(1)} s`), h('span', { class: 'grow' }),
        s.result && h('span', { class: 'seg' }, h('button', { class: !P.preview ? 'on' : '', onclick: () => { P.preview = false; APP.render(); } }, 'Last run'), h('button', { class: P.preview ? 'on' : '', onclick: () => { P.preview = true; APP.render(); } }, 'Dry run', dirty ? ' (unsaved)' : ''))),
      h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } },
        h('div', { class: 'grow scroll', 'data-scroll': 'plan' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th'), h('th', {}, '#'), h('th', {}, 'Resource type'), h('th', {}, 'Requested'), h('th', {}, 'Result'), h('th', { class: 'r' }, 'Time'))), h('tbody', {}, rows))),
        h('div', { class: 'pane', style: { width: '316px' } }, h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, r.status === 'UNSAT' ? 'Route as far as it got' : 'Route'), h('div', { class: 'vroute' }, vr),
          h('a', { class: 'btn sm', style: { marginTop: '16px' }, href: `#/strategies/${s.id}/map` }, 'Show on map')))));
  }

  /* --- Map (live canvas-graph) */
  const M = { show: 'path' };
  function mapTab(s) {
    const r = s.result;
    const path = r && r.status === 'ALLOCATED' ? [...r.steps.map((x) => x.assetId), ...r.hops.map((x) => x.assetId)] : [];
    let ids;
    if (M.show === 'site') ids = new Set(TP.assets.filter((a) => a.attrs.site === (s.steps[0]?.site || 'DC1')).map((a) => a.id));
    else if (M.show === 'cand') { const i = r && r.status === 'UNSAT' ? r.stepIndex : 1; const tr = r?.trace?.[i]; ids = TP.neighbours([...path, ...(tr ? [...tr.accepted, ...tr.unreachable] : [])], 1); }
    else ids = path.length ? TP.neighbours(path, 1) : new Set(TP.assets.filter((a) => a.attrs.site === (s.steps[0]?.site || 'DC1')).map((a) => a.id));
    const T = APP.topo('smap', { onSelect: (sel) => { if (sel && sel.kind === 'asset') location.hash = `#/assets/${sel.id}/neighbourhood`; } });
    T.show([...ids], { overlay: s, key: s.id + M.show, fit: path.length ? path : null });
    T.huds([
      h('div', { class: 'hud', style: { left: '16px', top: '16px', width: '250px' } }, h('h4', {}, 'Key'),
        h('div', { class: 'lg' }, h('span', { class: 'badge' }, '1'), 'Step, allocated asset'), h('div', { class: 'lg' }, h('span', { class: 'badge sw' }, '↔'), 'Switch added by trackplan'),
        h('div', { class: 'lg' }, h('i', { style: { width: '22px', height: '3px', background: 'var(--accent)', borderRadius: '2px', display: 'block' } }), 'Dataflow on the path'), h('div', { class: 'lg' }, h('i', { style: { width: '22px', height: '3px', background: 'var(--ctl)', borderRadius: '2px', display: 'block' } }), 'Neighbours, not used'),
        !path.length && h('div', { class: 'muted', style: { marginTop: '6px' } }, r ? 'No path: scheduling failed.' : 'Not tasked yet.')),
      T.zoomHud(),
      h('div', { class: 'hud', style: { right: '16px', bottom: '16px', padding: '4px' } }, h('div', { class: 'lod', style: { padding: 0 } }, [['path', 'Path'], ['cand', r && r.status === 'UNSAT' ? `Candidates for step ${r.stepIndex + 1}` : 'Candidates for step 2'], ['site', 'Whole site']].map(([k, t]) => h('button', { class: M.show === k ? 'on' : '', onclick: () => { M.show = k; APP.render(); } }, t)))),
    ]);
    const st = TP.sstate(s);
    return h('div', { class: 'grow', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } },
      st === 'Stale' ? h('div', { class: 'strip warn' }, ic('alert', 14), h('span', {}, s.staleReason || 'Edited since last tasked', '. The map shows the live path.')) : null,
      T.el, h('div', { class: 'foot' }, 'Click an asset to open it. Scroll to zoom, drag to pan.'));
  }

  /* --- Events */
  function eventsTab(s) {
    const evs = TP.events.filter((e) => e.strategyId === s.id).slice().reverse();
    return h('div', { class: 'grow scroll' }, evs.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Time'), h('th', {}, 'Kind'), h('th', {}, 'Asset'), h('th', {}, 'Step'), h('th', {}, 'Live configuration'))), h('tbody', {}, evs.map((e) => h('tr', {}, h('td', { class: 'id muted' }, UI.time(e.ts)), h('td', {}, UI.st(UI.cap(e.kind.toLowerCase()), e.kind === 'RELEASE' ? 'none' : e.kind === 'UNSAT' ? 'bad' : 'ok')), h('td', {}, e.assetId ? UI.alink(e.assetId) : '—'), h('td', { class: 'muted' }, e.stepIndex != null ? e.stepIndex + 1 : e.assetId ? 'switch' : ''), h('td', { class: 'muted wrap' }, e.message || (e.liveConfiguration ? Object.entries(e.liveConfiguration).map(([k, v]) => `${k} ${v}`).join(' · ') : '')))))) : h('div', { class: 'empty' }, 'No configuration events yet.'));
  }

  /* --- Settings */
  function settingsTab(s) {
    const f = { name: s.name, description: s.description || '', owner: s.owner };
    return h('div', { class: 'grow scroll' },
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'General'), h('p', {}, 'Shown in lists and in events.')), h('div', { class: 'col', style: { maxWidth: '520px', gap: '14px' } },
        h('div', { class: 'f' }, h('label', { for: 'sn' }, 'Name'), h('input', { id: 'sn', class: 'in', value: f.name, oninput: (e) => (f.name = e.target.value) })),
        h('div', { class: 'f' }, h('label', { for: 'sd' }, 'Description'), h('textarea', { id: 'sd', class: 'in', rows: 3, oninput: (e) => (f.description = e.target.value) }, f.description)),
        h('div', { class: 'f' }, h('label', { for: 'so' }, 'Owner'), h('select', { id: 'so', class: 'in', onchange: (e) => (f.owner = e.target.value) }, ['Jimmy H.', 'Mika K.', 'Sam R.', 'Priya N.'].map((o) => h('option', { selected: o === f.owner }, o)))),
        h('div', {}, h('button', { class: 'btn pri', onclick: (e) => UI.act(e.currentTarget, 'Save', () => Object.assign(s, f, { changedAt: TP.clock }), 'Saved') }, 'Save')))),
      h('div', { class: 'settings' }, h('div', {}, h('h3', {}, 'Delete strategy'), h('p', {}, 'Releases every asset it holds, then removes it.')), h('div', {}, h('button', { class: 'btn danger', onclick: () => UI.confirm({ title: `Delete ${s.name}?`, body: s.result ? 'Its assets are released first. This cannot be undone.' : 'This cannot be undone.', onConfirm: () => UI.act(null, 'Delete', () => TP.removeStrategy(s.id), `${s.name} deleted`).then(() => (location.hash = '#/strategies')) }) }, ic('trash', 13), 'Delete strategy'))));
  }
})();
