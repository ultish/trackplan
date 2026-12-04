/* Live canvas-graph host (shared by Network, strategy Map, asset Neighbourhood, Wallboard), the Network page, the Wallboard */
(function () {
  const { h, ic } = UI;
  const cache = new Map();
  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#3b4fc4';

  // One persistent canvas per key, so pan, zoom and selection survive re-renders
  APP.topo = (key, cb = {}) => {
    let T = cache.get(key);
    if (!T) {
      const el = h('div', { class: 'topo' });
      const hud = h('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 } });
      T = { el, hud, cb, key: null, s: 1, mode: 'group' };
      T.gc = new GraphCanvas(el, {
        onSelect: (s) => T.cb.onSelect && T.cb.onSelect(s),
        onConnectRequest: (r) => (T.cb.onConnectRequest ? T.cb.onConnectRequest(r) : APP.connect(r.from, r.to)),
        onReject: (m) => UI.toast(m, { kind: 'bad' }),
        onView: (s, mode) => { T.s = s; T.mode = mode; if (T.zv) T.zv.textContent = Math.round(s * 100) + '%'; if (T.lodEl) [...T.lodEl.children].forEach((c, i) => c.classList.toggle('on', ['group', 'tile', 'card'][i] === mode)); },
      });
      el.append(hud);
      cache.set(key, T);
    }
    T.cb = cb;
    T.show = (ids, o = {}) => {
      const set = new Set(ids);
      const assets = TP.assets.filter((a) => set.has(a.id));
      const sig0 = T.gc.sig;
      T.gc.setData(assets, TP.connections.filter((c) => set.has(c.from.assetId) && set.has(c.to.assetId)));
      if (sig0 && sig0 !== T.gc.sig && T.key === o.key && o.focus) T.gc.focus(o.focus, T.gc.s);
      const s = o.overlay, r = s && s.result;
      T.gc.setHighlight(o.highlight || []);
      if (r && r.status === 'ALLOCATED') {
        const m = new Map(); r.steps.forEach((st, i) => m.set(st.assetId, String(i + 1))); r.hops.forEach((x) => m.set(x.assetId, '↔'));
        T.gc.setOverlay({ assets: m, conns: new Set(r.connectionIds), color: accent() });
      } else {
        T.gc.setOverlay(null);
        if (r && r.status === 'UNSAT') { const tr = r.trace?.[r.stepIndex]; T.gc.setHighlight(tr ? [...tr.unreachable] : []); }
      }
      if (o.select !== undefined && (T.key !== o.key || T.seq !== APP.routeSeq)) T.gc.setSelection(o.select);
      if (o.key !== undefined && (T.key !== o.key || T.seq !== APP.routeSeq)) {
        T.key = o.key; T.seq = APP.routeSeq;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          T.gc.resize(); T.gc.layout();
          if (o.fit && o.fit.length) T.gc.fit(false, o.fit.filter((id) => set.has(id)));
          else if (o.focus) { const nb = [...TP.neighbours([o.focus], 1)].filter((id) => set.has(id)); T.gc.fit(false, nb.length > 1 ? nb : undefined); }
          else T.gc.fit(false);
        }));
      }
    };
    T.huds = (kids) => T.hud.replaceChildren(...kids.filter(Boolean).map((k) => { k.style.pointerEvents = 'auto'; return k; }));
    T.zoomHud = () => {
      T.zv = h('span', { class: 'v' }, Math.round(T.s * 100) + '%');
      T.lodEl = h('div', { class: 'lod', style: { padding: 0 } }, ['Groups', 'Tiles', 'Cards'].map((t, i) => h('span', { class: ['group', 'tile', 'card'][i] === T.mode ? 'on' : '' }, t)));
      return h('div', { class: 'hud zoomhud' }, h('button', { class: 'btn ghost icon', 'aria-label': 'Zoom out', onclick: () => T.gc.zoomBy(1 / 1.4) }, '−'), T.zv, h('button', { class: 'btn ghost icon', 'aria-label': 'Zoom in', onclick: () => T.gc.zoomBy(1.4) }, '+'), h('button', { class: 'btn ghost icon', 'aria-label': 'Fit to screen', onclick: () => T.gc.fit() }, ic('fit', 14)), h('span', { style: { width: '1px', height: '18px', background: 'var(--line)', margin: '0 4px' } }), T.lodEl);
    };
    return T;
  };
  APP.topoInvalidate = () => cache.forEach((T) => T.gc.invalidate());
  APP._topos = cache;

  const legend = (ids, gc, pos) => {
    const set = new Set(ids);
    return h('div', { class: 'hud', style: { width: '230px', ...pos } }, h('h4', {}, 'Resource types · click to highlight'),
      TP.resourceTypes.map((rt) => { const list = TP.assets.filter((a) => a.typeId === rt.id && set.has(a.id)); return h('button', { class: 'lg', onclick: () => gc.setHighlight(list.map((a) => a.id)) }, UI.sq(rt), rt.name, rt.isSwitch && h('span', { class: 'tag', style: { height: '18px', fontSize: '11px' } }, 'switch'), h('b', {}, UI.n(list.length))); }),
      h('button', { class: 'link', style: { marginTop: '6px', fontSize: '12px' }, onclick: () => gc.setHighlight([]) }, 'Clear highlight'));
  };

  /* ============================================================ Network page */
  const NV = { scope: 'whole', site: 'DC1', sid: null, aid: null, overlay: '', sel: null };
  APP.views.network = (r) => {
    if (r.q.scope) { NV.scope = r.q.scope; if (r.q.id) NV[r.q.scope === 'strategy' ? 'sid' : r.q.scope === 'asset' ? 'aid' : 'site'] = r.q.id; history.replaceState(null, '', '#/network'); }
    if (!NV.sid) NV.sid = TP.strategies.find((s) => TP.sstate(s) === 'Stale')?.id || TP.strategies[0]?.id;
    if (!NV.aid || !TP.asset(NV.aid)) NV.aid = TP.assets.find((a) => a.typeId === 'wave-switch')?.id;
    const strat = TP.strategy(NV.sid);
    let ids, fit = null;
    if (NV.scope === 'site') ids = TP.assets.filter((a) => a.attrs.site === NV.site).map((a) => a.id);
    else if (NV.scope === 'strategy' && strat) { const rr = strat.result, path = rr && rr.status === 'ALLOCATED' ? [...rr.steps.map((x) => x.assetId), ...rr.hops.map((x) => x.assetId)] : []; ids = path.length ? [...TP.neighbours(path, 1)] : TP.assets.filter((a) => a.attrs.site === (strat.steps[0]?.site || 'DC1')).map((a) => a.id); fit = path; }
    else if (NV.scope === 'asset') { ids = [...TP.neighbours([NV.aid], 2)]; }
    else ids = TP.assets.map((a) => a.id);
    const overlay = NV.scope === 'strategy' ? strat : NV.overlay ? TP.strategy(NV.overlay) : null;
    const T = APP.topo('network', { onSelect: (s) => { NV.sel = s; APP.render(); } });
    T.show(ids, { key: NV.scope + NV.site + NV.sid + NV.aid, overlay, fit, focus: NV.scope === 'asset' ? NV.aid : null });
    T.huds([legend(ids, T.gc, { right: '16px', bottom: '16px' }), T.zoomHud(),
      overlay && h('div', { class: 'hud', style: { left: '16px', top: '16px', maxWidth: '520px' } }, h('span', { class: 'row' }, h('span', { class: 'badge' }, '1'), h('span', {}, h('b', {}, overlay.name), overlay.result?.status === 'ALLOCATED' ? ' · allocated path. Numbers are step order, ↔ marks switches trackplan added.' : overlay.result ? ` · ${overlay.result.message} Highlighted: candidates that accept but are unreachable.` : ' · not tasked.'))),
      !overlay && NV.scope === 'whole' && h('div', { class: 'hud', style: { left: '16px', top: '16px', maxWidth: '380px' } }, 'Groups are one resource type at one layer. Pipe width and number are dataflow counts. ', h('b', {}, 'Scroll to zoom'), ' to assets, then ports; drag a port to connect.')]);
    const selects = NV.scope === 'site' ? h('select', { class: 'in', style: { width: 'auto' }, 'aria-label': 'Site', onchange: (e) => { NV.site = e.target.value; APP.render(); } }, TP.SITES.map((s) => h('option', { selected: s === NV.site }, s)))
      : NV.scope === 'strategy' ? h('select', { class: 'in', style: { width: '240px' }, 'aria-label': 'Strategy', onchange: (e) => { NV.sid = e.target.value; APP.render(); } }, TP.strategies.map((s) => h('option', { value: s.id, selected: s.id === NV.sid }, `${s.name} · ${TP.sstate(s)}`)))
      : NV.scope === 'asset' ? h('select', { class: 'in', style: { width: '200px' }, 'aria-label': 'Asset', onchange: (e) => { NV.aid = e.target.value; APP.render(); } }, TP.assets.map((a) => h('option', { value: a.id, selected: a.id === NV.aid }, a.name)))
      : h('select', { class: 'in', style: { width: '240px' }, 'aria-label': 'Strategy overlay', onchange: (e) => { NV.overlay = e.target.value; APP.render(); } }, h('option', { value: '' }, 'Overlay: none'), TP.strategies.filter((s) => s.result).map((s) => h('option', { value: s.id, selected: s.id === NV.overlay }, `Overlay: ${s.name}`)));
    return {
      crumbs: ['Network'],
      actions: [h('a', { class: 'btn', href: '#/wall' }, ic('tv', 14), 'Wallboard')],
      body: h('div', { class: 'page' },
        h('div', { class: 'ph' }, h('h1', {}, 'Network'), h('span', { class: 'muted' }, NV.scope === 'whole' ? `${UI.n(TP.assets.length)} assets · ${UI.n(TP.connections.length)} dataflows` : `${UI.n(ids.length)} of ${UI.n(TP.assets.length)} assets in scope`), h('span', { class: 'grow' }),
          h('div', { class: 'seg' }, [['whole', 'Whole network'], ['site', 'Site'], ['strategy', 'Strategy'], ['asset', 'Asset']].map(([k, t]) => h('button', { class: NV.scope === k ? 'on' : '', onclick: () => { NV.scope = k; NV.sel = null; APP.render(); } }, t))), selects),
        h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0, borderTop: '1px solid var(--line)' } }, T.el, inspector(T, ids))),
    };
  };

  /* inspector */
  const kv = (rows) => h('dl', { class: 'kv' }, rows.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  function inspector(T, ids) {
    const sel = NV.sel, gc = T.gc, out = [];
    if (sel && sel.kind === 'asset' && TP.asset(sel.id)) {
      const a = TP.asset(sel.id), rt = TP.rt(a.typeId), tasks = TP.tasksOf(a.id);
      out.push(h('div', { class: 'sec' }, h('div', { class: 'row' }, UI.sq(rt), h('h2', { class: 'id', style: { fontSize: '16px', fontWeight: 600 } }, a.name)), h('div', { class: 'row', style: { marginTop: '6px' } }, UI.ast(a), h('span', { class: 'muted' }, `${rt.name} · ${a.attrs.site}`))),
        h('div', { class: 'sec' }, h('h3', {}, `Live configuration · ${tasks.length} task${tasks.length === 1 ? '' : 's'}`), tasks.length ? tasks.slice(0, 4).map((t) => h('div', { style: { marginBottom: '8px' } }, h('div', { class: 'row' }, UI.slink(t.strategyId), h('span', { class: 'tag' }, t.stepIndex != null ? `step ${t.stepIndex + 1}` : 'route')), h('div', { class: 'id muted', style: { marginTop: '3px' } }, Object.entries(t.liveConfiguration || {}).map(([k, v]) => `${k} ${v}`).join(' · ')))) : h('span', { class: 'muted' }, 'Idle.')),
        h('div', { class: 'sec' }, h('h3', {}, 'Ports'), ['in', 'out'].flatMap((d) => TP.portsOf(a, d).map((p) => { const c = TP.portConns(a.id, p.key)[0], o = c && (d === 'out' ? c.to : c.from); return h('div', { class: 'row', style: { height: '24px' } }, h('span', { class: 'id muted', style: { width: '74px' } }, `${d} ${p.label}`), o ? [h('span', { class: 'muted' }, d === 'out' ? '→' : '←'), UI.alink(o.assetId)] : h('span', { class: 'faint' }, 'free')); }))),
        h('div', { class: 'sec', style: { borderBottom: 0, display: 'flex', gap: '8px' } }, h('a', { class: 'btn', href: `#/assets/${a.id}` }, 'Open asset'), h('a', { class: 'btn', href: `#/assets/${a.id}/neighbourhood` }, 'Neighbourhood')));
    } else if (sel && sel.kind === 'conn' && TP.connections.find((c) => c.id === sel.id)) {
      const c = TP.connections.find((x) => x.id === sel.id), users = TP.strategies.filter((s) => s.result && s.result.connectionIds.includes(c.id));
      out.push(h('div', { class: 'sec' }, h('h2', { style: { fontSize: '16px', fontWeight: 600 } }, 'Dataflow'), h('div', { style: { marginTop: '10px' } }, kv([['From', [UI.alink(c.from.assetId), h('span', { class: 'muted' }, ` out ${TP.portLabel(TP.asset(c.from.assetId), c.from.port)}`)]], ['To', [UI.alink(c.to.assetId), h('span', { class: 'muted' }, ` in ${TP.portLabel(TP.asset(c.to.assetId), c.to.port)}`)]], ['State', c.pending ? 'saving…' : c.enabled ? 'enabled' : 'disabled']]))),
        h('div', { class: 'sec' }, h('h3', {}, 'Used by'), users.length ? users.map((s) => h('div', { class: 'row' }, UI.slink(s.id), UI.sst(s))) : h('span', { class: 'muted' }, 'No strategy routes over it.')),
        h('div', { class: 'sec', style: { borderBottom: 0 } }, h('button', { class: 'btn danger', onclick: () => users.length ? UI.confirm({ title: 'Remove this dataflow?', body: `${users.length} strateg${users.length > 1 ? 'ies' : 'y'} will become stale.`, confirm: 'Remove', onConfirm: () => APP.disconnect(c.id) }) : APP.disconnect(c.id) }, ic('unlink', 13), 'Disconnect'), h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '8px' } }, 'Removing a wire a strategy uses marks it stale until it is re-tasked.')));
    } else if (sel && sel.kind === 'group' && gc.group(sel.key)) {
      const g = gc.group(sel.key), rt = TP.rt(g.typeId), as = g.ids.map(TP.asset).filter(Boolean);
      const notReady = as.filter((a) => a.status !== 'ready'), busy = as.filter((a) => TP.tasksOf(a.id).length).length;
      const free = as.reduce((n, a) => n + TP.portsOf(a, 'out').filter((p) => !TP.portConns(a.id, p.key).length).length, 0);
      out.push(h('div', { class: 'sec' }, h('div', { class: 'row' }, UI.sq(rt), h('h2', { style: { fontSize: '16px', fontWeight: 600 } }, rt.name), h('span', { class: 'muted' }, `×${as.length}`)), h('div', { class: 'muted', style: { marginTop: '4px', fontSize: '12px' } }, `Group · ${[...new Set(as.map((a) => a.attrs.site))].join(', ')}`)),
        h('div', { class: 'sec', style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' } }, h('div', { class: 'stat' }, h('b', {}, busy), h('span', {}, 'with live tasks')), h('div', { class: 'stat' }, h('b', { style: { color: notReady.length ? 'var(--bad)' : '' } }, notReady.length), h('span', {}, 'not ready')), h('div', { class: 'stat' }, h('b', {}, as.length - busy), h('span', {}, 'idle')), h('div', { class: 'stat' }, h('b', {}, free), h('span', {}, 'free output ports'))),
        notReady.length ? h('div', { class: 'sec', style: { padding: '12px 0 4px' } }, h('h3', { style: { padding: '0 20px' } }, 'Not ready'), h('table', { class: 't compact' }, h('tbody', {}, notReady.slice(0, 8).map((a) => h('tr', {}, h('td', {}, h('span', { class: 'row' }, UI.adot(a), UI.alink(a.id))), h('td', { class: 'muted' }, TP.faults.find((f) => f.assetId === a.id)?.title || a.note || a.status)))))) : null,
        h('div', { class: 'sec', style: { borderBottom: 0 } }, h('a', { class: 'btn', href: '#/assets', onclick: () => APP.assetFilter && APP.assetFilter({ type: rt.id }) }, `Open in Assets`, ic('ext', 13))));
    } else if (sel && sel.kind === 'pipe') {
      const conns = TP.connections.filter((c) => gc.nodes.get(c.from.assetId)?.key === sel.from && gc.nodes.get(c.to.assetId)?.key === sel.to);
      const f = gc.group(sel.from), t = gc.group(sel.to);
      out.push(h('div', { class: 'sec' }, h('h2', { style: { fontSize: '16px', fontWeight: 600 } }, 'Pipe'), h('div', { style: { marginTop: '10px' } }, kv([['From', f ? `${TP.rt(f.typeId).name} ×${f.ids.length}` : ''], ['To', t ? `${TP.rt(t.typeId).name} ×${t.ids.length}` : ''], ['Dataflows', conns.length]]))),
        h('div', { class: 'sec', style: { padding: '12px 0 4px', borderBottom: 0 } }, h('h3', { style: { padding: '0 20px' } }, 'Dataflows'), h('table', { class: 't compact' }, h('tbody', {}, conns.slice(0, 30).map((c) => h('tr', {}, h('td', {}, UI.alink(c.from.assetId)), h('td', { class: 'muted' }, '→'), h('td', {}, UI.alink(c.to.assetId))))))));
    } else {
      const set = new Set(ids), as = TP.assets.filter((a) => set.has(a.id));
      const nr = as.filter((a) => a.status !== 'ready').length, live = as.filter((a) => TP.tasksOf(a.id).length).length;
      out.push(h('div', { class: 'sec' }, h('h2', { style: { fontSize: '16px', fontWeight: 600 } }, 'In scope'), h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginTop: '12px' } }, h('div', { class: 'stat' }, h('b', {}, UI.n(as.length)), h('span', {}, 'assets')), h('div', { class: 'stat' }, h('b', {}, UI.n(TP.connections.filter((c) => set.has(c.from.assetId) && set.has(c.to.assetId)).length)), h('span', {}, 'dataflows')), h('div', { class: 'stat' }, h('b', {}, UI.n(live)), h('span', {}, 'with live tasks')), h('div', { class: 'stat' }, h('b', { style: { color: nr ? 'var(--bad)' : '' } }, nr), h('span', {}, 'not ready')))),
        h('div', { class: 'sec', style: { borderBottom: 0 } }, h('p', { class: 'muted', style: { fontSize: '12.5px' } }, 'Select a group, pipe, asset or wire to inspect it. Everything here can also be done from the Strategies and Assets pages; this view is for seeing it.')));
    }
    return h('div', { class: 'pane', style: { width: '320px' } }, out);
  }

  /* ============================================================ Wallboard */
  APP.views.wall = () => {
    const T = APP.topo('wall', {});
    T.show(TP.assets.map((a) => a.id), { key: 'wall' });
    T.huds([T.zoomHud()]);
    const st = (k) => TP.strategies.filter((s) => TP.sstate(s) === k).length;
    const kpis = [[st('Tasked'), 'Strategies tasked', 'var(--ok)'], [st('Stale'), 'Stale', 'var(--warn)'], [st('Unsatisfied'), 'Unsatisfied', 'var(--bad)'], [TP.faults.filter((f) => f.state === 'open').length, 'Open faults', 'var(--bad)'], [TP.assets.filter((a) => a.status !== 'ready').length, 'Assets not ready', 'var(--bad)'], [TP.assets.filter((a) => a.typeId === 'wave-digital' && TP.tasksOf(a.id).length).length, 'Converters busy', '#eceef3']];
    const evs = TP.events.filter((e) => e.kind === 'CONFIGURE' && e.stepIndex != null).slice(-4).reverse();
    const clock = h('span', { class: 'clock' }, UI.time(TP.clock));
    return {
      bare: true,
      body: h('div', { class: 'wall', 'data-theme': 'dark' },
        h('div', { class: 'wtop' }, h('span', { class: 'logo', style: { background: '#eceef3' } }, h('b', { style: { borderColor: '#0e1014' } })), h('b', { style: { fontSize: '15px' } }, 'Trackplan'), h('span', { style: { color: '#8d93a1' } }, `All sites · ${TP.SITES.join(', ')}`), clock, h('a', { class: 'btn', href: '#/network', style: { marginLeft: '12px' } }, 'Exit wallboard')),
        h('div', { class: 'kpis' }, kpis.map(([n, t, c]) => h('div', { class: 'k' }, h('b', { style: { color: c } }, UI.n(n)), h('span', {}, t)))),
        T.el,
        h('div', { class: 'evs' }, evs.map((e) => { const s = TP.strategy(e.strategyId); return h('div', { class: 'ev' }, h('span', { class: 't' }, UI.time(e.ts)), h('b', {}, `${s ? s.name : 'Strategy'} · step ${e.stepIndex + 1}`), h('span', { class: 'm' }, `${TP.asset(e.assetId)?.name || ''} configured`)); }))),
    };
  };
})();
