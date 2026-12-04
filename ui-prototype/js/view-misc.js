/* Faults inbox, Activity, Resource types */
(function () {
  const { h, ic } = UI;

  /* ============================================================ Faults */
  const F = { state: 'open', sel: null };
  APP.views.faults = (r) => {
    if (r.id) { const f = TP.faults.find((x) => x.id === r.id); if (f) { F.sel = f.id; F.state = f.state; } }
    const list = TP.faults.filter((f) => f.state === F.state).sort((a, b) => TP.affectedBy(b.assetId).length - TP.affectedBy(a.assetId).length || b.raisedAt - a.raisedAt);
    if (!list.find((f) => f.id === F.sel)) F.sel = list[0]?.id;
    const counts = (s) => TP.faults.filter((f) => f.state === s).length;
    const rows = list.map((f) => { const a = TP.asset(f.assetId), n = TP.affectedBy(f.assetId).length; return h('tr', { class: 'click' + (f.id === F.sel ? ' sel' : ''), onclick: () => { F.sel = f.id; APP.render(); } },
      h('td', {}, h('span', { class: 'row' }, a && UI.sq(TP.rt(a.typeId)), h('span', { class: 'id', style: { fontWeight: 500 } }, a ? a.name : f.assetId))),
      h('td', {}, f.title), h('td', {}, a ? UI.ast(a) : ''), h('td', {}, n ? h('span', { class: 'pill warn' }, `${n} strateg${n > 1 ? 'ies' : 'y'}`) : h('span', { class: 'muted' }, 'none')),
      h('td', { class: 'muted' }, a?.attrs.site), h('td', { class: 'r muted' }, UI.ago(f.raisedAt))); });
    const f = TP.faults.find((x) => x.id === F.sel);
    return {
      crumbs: ['Faults'],
      body: h('div', { class: 'page' },
        h('div', { class: 'views' }, [['open', 'Open'], ['acknowledged', 'Acknowledged'], ['resolved', 'Resolved']].map(([k, t]) => h('button', { class: 'view' + (F.state === k ? ' on' : ''), onclick: () => { F.state = k; F.sel = null; APP.render(); } }, t, h('span', { class: k === 'open' && counts(k) ? 'bad' : '' }, counts(k))))),
        h('div', { class: 'row grow', style: { alignItems: 'stretch', minHeight: 0 } },
          h('div', { class: 'grow scroll' }, list.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Asset'), h('th', {}, 'Fault'), h('th', {}, 'Asset state'), h('th', {}, 'Affects'), h('th', {}, 'Site'), h('th', { class: 'r' }, 'Open for'))), h('tbody', {}, rows)) : h('div', { class: 'empty' }, `No ${F.state} faults.`)),
          f ? faultDetail(f) : null)),
    };
  };
  function faultDetail(f) {
    const a = TP.asset(f.assetId), aff = a ? TP.affectedBy(a.id) : [];
    const was = a && a.status; if (a) a.status = 'maintenance';
    const repl = aff.map((s) => { const p = TP.plan(s); const now = new Set([...s.result.steps.map((x) => x.assetId), ...s.result.hops.map((x) => x.assetId)]); const nu = p.status === 'ALLOCATED' ? [...p.steps.map((x) => x.assetId), ...p.hops.map((x) => x.assetId)].filter((x) => !now.has(x)) : null; return { s, nu, p }; });
    if (a) a.status = was;
    const setState = (state, btn) => UI.act(btn, 'Update fault', () => { f.state = state; }, `${f.id} ${state}`);
    const fix = (btn) => UI.act(btn, 'Maintenance and re-task', () => { TP.updateAsset(a.id, { status: 'maintenance', note: f.title }); f.state = 'acknowledged'; return aff.map((s) => TP.resolve(s)); }, (rs) => `${a.name} in maintenance · ${rs.filter((x) => x.status === 'ALLOCATED').length} of ${rs.length} strategies re-tasked`);
    return h('div', { class: 'pane', style: { width: '520px' } },
      h('div', { class: 'sec' }, h('div', { class: 'row' }, a && UI.sq(TP.rt(a.typeId)), h('h2', { class: 'id', style: { fontSize: '17px', fontWeight: 600 } }, a ? a.name : f.assetId), h('span', { class: 'muted' }, a ? `${TP.rt(a.typeId).name} · ${a.attrs.site}` : 'deleted'), h('span', { class: 'grow' }), a && UI.ast(a)),
        h('div', { style: { marginTop: '10px' } }, h('b', {}, f.title + '. '), h('span', { class: 'muted' }, `${f.id} · raised ${UI.when(f.raisedAt)} by device telemetry · open ${UI.ago(f.raisedAt)}`)),
        h('div', { class: 'row', style: { marginTop: '14px', flexWrap: 'wrap' } },
          f.state !== 'resolved' && a && aff.length ? h('button', { class: 'btn pri', onclick: (e) => fix(e.currentTarget) }, 'Set maintenance and re-task affected') : null,
          f.state === 'open' && h('button', { class: 'btn', onclick: (e) => setState('acknowledged', e.currentTarget) }, 'Acknowledge'),
          f.state !== 'resolved' && h('button', { class: 'btn', onclick: (e) => setState('resolved', e.currentTarget) }, 'Resolve'),
          a && h('a', { class: 'btn ghost', href: `#/assets/${a.id}` }, 'Open asset'), a && h('a', { class: 'btn ghost', href: `#/network?scope=asset&id=${a.id}` }, 'Show in Network'))),
      h('div', { class: 'sec', style: { padding: '12px 0 4px' } }, h('h3', { style: { padding: '0 20px' } }, 'Affected strategies', h('span', { class: 'pill warn' }, aff.length)),
        aff.length ? h('table', { class: 't compact' }, h('tbody', {}, repl.map(({ s, nu, p }) => h('tr', {}, h('td', {}, UI.slink(s.id)), h('td', {}, UI.sst(s)), h('td', { class: 'muted wrap' }, nu ? (nu.length ? ['Re-tasking uses ', nu.map((x, i) => [i ? ', ' : '', UI.alink(x)])] : 'Re-tasking keeps the same assets') : h('span', { style: { color: 'var(--bad-ink)' } }, 'No replacement: ' + p.message)))))) : h('div', { class: 'muted', style: { padding: '0 20px 12px' } }, 'No strategy uses this asset.')),
      h('div', { class: 'sec', style: { borderBottom: 0 } }, h('h3', {}, 'Timeline'), h('div', { class: 'col', style: { gap: '8px' } },
        h('div', { class: 'row' }, h('span', { class: 'id muted' }, UI.time(f.raisedAt)), h('span', { class: 'pill bad' }, 'Fault'), f.title),
        a && a.status !== 'ready' && h('div', { class: 'row' }, h('span', { class: 'id muted' }, UI.time(a.changedAt)), h('span', { class: 'pill warn' }, 'State'), `Asset set to ${a.status}`),
        aff.filter((s) => s.stale).map((s) => h('div', { class: 'row' }, h('span', { class: 'id muted' }, UI.time(s.changedAt)), h('span', { class: 'pill warn' }, 'Strategy'), `${s.name} marked stale`)))));
  }

  /* ============================================================ Activity */
  const A = { kind: 'all', q: '' };
  APP.views.activity = () => {
    const q = A.q.toLowerCase();
    const evs = TP.events.filter((e) => (A.kind === 'all' || e.kind === A.kind) && (!q || [(TP.asset(e.assetId)?.name || ''), (TP.strategy(e.strategyId)?.name || '')].join(' ').toLowerCase().includes(q))).slice(-300).reverse();
    return {
      crumbs: ['Activity'],
      body: h('div', { class: 'page' },
        h('div', { class: 'tools' }, h('div', { class: 'seg' }, [['all', 'All'], ['CONFIGURE', 'Configure'], ['RELEASE', 'Release'], ['UNSAT', 'Unsatisfied']].map(([k, t]) => h('button', { class: A.kind === k ? 'on' : '', onclick: () => { A.kind = k; APP.render(); } }, t))),
          h('label', { class: 'search', style: { width: '260px', background: 'var(--bg)' } }, ic('search', 14), h('input', { type: 'text', placeholder: 'Asset or strategy', 'aria-label': 'Filter activity', value: A.q, oninput: (e) => { A.q = e.target.value; APP.render({ keepFocus: true }); } })), h('span', { class: 'grow' }), h('span', { class: 'muted' }, 'assetConfigurationEvents, newest first · written by trackplan')),
        h('div', { class: 'grow scroll', 'data-scroll': 'act' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Time'), h('th', {}, 'Kind'), h('th', {}, 'Asset'), h('th', {}, 'Strategy'), h('th', {}, 'Live configuration'))),
          h('tbody', {}, evs.map((e) => h('tr', {}, h('td', { class: 'id muted' }, UI.time(e.ts)), h('td', {}, UI.st(UI.cap(e.kind.toLowerCase()), e.kind === 'RELEASE' ? 'none' : e.kind === 'UNSAT' ? 'bad' : 'ok')), h('td', {}, e.assetId ? UI.alink(e.assetId) : '—'), h('td', {}, UI.slink(e.strategyId)), h('td', { class: 'muted wrap' }, e.message || (e.liveConfiguration ? Object.entries(e.liveConfiguration).map(([k, v]) => `${k} ${v}`).join(' · ') : '—')))))))),
    };
  };

  /* ============================================================ Resource types */
  APP.views.types = () => ({
    crumbs: ['Resource types'],
    body: h('div', { class: 'page scroll' }, h('div', { class: 'strip', style: { background: 'var(--bg2)' } }, 'Defined by the spec. Read only here.'),
      TP.resourceTypes.map((rt) => h('div', { class: 'settings' },
        h('div', {}, h('h3', { class: 'row' }, UI.sq(rt), rt.name, rt.isSwitch && h('span', { class: 'tag' }, 'transparent switch')), h('p', {}, rt.description), h('p', {}, h('a', { class: 'link', href: '#/assets', onclick: () => APP.assetFilter && APP.assetFilter({ type: rt.id }) }, `${TP.assets.filter((a) => a.typeId === rt.id).length} assets`))),
        h('div', { class: 'col', style: { maxWidth: '700px' } },
          h('dl', { class: 'kv' }, h('dt', {}, 'Inputs'), h('dd', {}, rt.ports.in.map((p) => `${p.count} × ${p.name}`).join(', ') || '—'), h('dt', {}, 'Outputs'), h('dd', {}, rt.ports.out.map((p) => `${p.count} × ${p.name}`).join(', ') || '—'), h('dt', {}, 'Tasks at once'), h('dd', {}, `${rt.maxTasks} (${rt.sharing})`)),
          rt.schema.length ? h('table', { class: 't compact', style: { border: '1px solid var(--line)', borderRadius: '6px' } }, h('thead', {}, h('tr', {}, h('th', {}, 'Tasking field'), h('th', {}, 'Type'), h('th', {}, 'Default'))), h('tbody', {}, rt.schema.map((f) => h('tr', {}, h('td', {}, f.label, f.required && h('span', { class: 'req' }, '*')), h('td', { class: 'muted' }, f.type === 'enum' ? f.options.join(' | ') : f.type), h('td', { class: 'id' }, String(f.default)))))) : null)))),
  });
})();
