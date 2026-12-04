/* Screen: Topology — the canvas-graph view + left rail (search, legend, strategy overlay) + right inspector */
(function () {
  const { h } = UI;
  const V = (APP.views.topology = {});
  let gc, sel = null, overlayStrategy = null, hud = {};
  const root = () => document.getElementById('screen-topology');

  /* ---- write intents (shared with other screens) ---- */
  APP.requestConnect = (req) => {
    const conn = TP.addConnection({ from: req.from, to: req.to, pending: true });
    return TP.api('Connect').then(() => {
      conn.pending = false; TP.emit('connections');
      const a = TP.asset(req.from.assetId), b = TP.asset(req.to.assetId);
      UI.toast(`Connected ${a.name} → ${b.name}`, { action: { label: 'Undo', fn: () => APP.requestDisconnect(conn.id, true) } });
    }).catch((e) => {
      TP.connections = TP.connections.filter((c) => c !== conn); TP.emit('connections');
      UI.toast(e.message, { kind: 'bad' });
    });
  };
  APP.requestDisconnect = (id, quiet) => {
    const c = TP.connections.find((x) => x.id === id); if (!c) return Promise.resolve();
    const copy = { from: c.from, to: c.to }; c.pending = true; TP.emit('connections');
    return TP.api('Disconnect').then(() => {
      TP.removeConnection(id);
      if (!quiet) UI.toast('Dataflow removed', { action: { label: 'Undo', fn: () => APP.requestConnect(copy) } });
    }).catch((e) => { c.pending = false; TP.emit('connections'); UI.toast(e.message, { kind: 'bad' }); });
  };

  /* ---- build ---- */
  V.init = () => {
    const el = root();
    const canvasWrap = h('div', { class: 'canvas-wrap' });
    hud.zoom = h('span', {}, '—'); hud.mode = h('span', { class: 'sub small' }, '');
    hud.info = h('div', { class: 'info', hidden: true });
    canvasWrap.append(
      h('div', { class: 'hud tl' }, hud.info),
      h('div', { class: 'hud bl' },
        h('div', { class: 'pill' },
          h('button', { 'aria-label': 'Zoom out', onclick: () => gc.zoomBy(1 / 1.4) }, '−'), hud.zoom,
          h('button', { 'aria-label': 'Zoom in', onclick: () => gc.zoomBy(1.4) }, '+'),
          h('button', { 'aria-label': 'Fit', title: 'Fit to screen', onclick: () => gc.fit() }, '⤢')),
        h('div', { class: 'info' }, hud.mode)),
    );
    V.rail = h('div', { class: 'rail' }); V.ins = h('div', { class: 'rail right' });
    el.append(h('div', { class: 'topo' }, V.rail, canvasWrap, V.ins));
    gc = V.gc = new GraphCanvas(canvasWrap, {
      onSelect: (s) => { sel = s; V.renderInspector(); },
      onConnectRequest: (req) => APP.requestConnect(req),
      onReject: (msg) => UI.toast(msg, { kind: 'bad' }),
      onView: (s, mode) => {
        hud.zoom.textContent = Math.round(s * 100) + '%';
        hud.mode.textContent = mode === 'group' ? 'Groups & pipes · zoom in for assets' : mode === 'tile' ? 'Tiles · zoom in for ports' : 'Cards · drag a port to connect';
      },
    });
    gc.resize();
    V.refresh();
  };

  V.refresh = () => {
    if (!gc) return;
    gc.setData(TP.assets, TP.connections);
    if (overlayStrategy && !TP.strategy(overlayStrategy)) overlayStrategy = null;
    V.applyOverlay(); V.renderRail(); V.renderInspector();
  };
  V.onShow = () => { gc.resize(); V.refresh(); };

  V.applyOverlay = () => {
    const s = overlayStrategy && TP.strategy(overlayStrategy);
    gc.setHighlight([]); hud.info.hidden = true;
    if (!s || !s.result) return gc.setOverlay(null);
    const r = s.result;
    if (r.status === 'ALLOCATED') {
      const assets = new Map();
      r.steps.forEach((st, i) => assets.set(st.assetId, String(i + 1)));
      r.hops.forEach((x) => assets.set(x.assetId, '↔'));
      gc.setOverlay({ assets, conns: new Set(r.connectionIds), color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2f6fed' });
      hud.info.hidden = false; hud.info.replaceChildren(h('b', {}, s.name), ' · allocated path highlighted. ', h('span', { class: 'sub' }, 'Numbers are step order, ↔ marks transparent switches.'));
    } else {
      gc.setOverlay(null);
      gc.setHighlight([...r.unreachable, ...r.rejected.map((x) => x.assetId)].filter((x) => TP.asset(x)));
      hud.info.hidden = false; hud.info.replaceChildren(h('b', {}, s.name), ' · UNSAT. ', r.message);
    }
  };
  V.setOverlay = (sid) => { overlayStrategy = sid; V.applyOverlay(); V.renderRail(); };
  V.select = (s) => { gc.setSelection(s); sel = s; V.renderInspector(); };
  V.focusAsset = (id) => { V.select({ kind: 'asset', id }); gc.focus(id, 0.95); };

  /* ---- left rail ---- */
  V.renderRail = () => {
    const q = V.rail.querySelector('input'), qv = q ? q.value : '';
    const counts = TP.resourceTypes.map((rt) => [rt, TP.assets.filter((a) => a.typeId === rt.id).length]);
    const strat = overlayStrategy && TP.strategy(overlayStrategy);
    const results = qv ? TP.assets.filter((a) => a.name.toLowerCase().includes(qv.toLowerCase())) : [];
    gc.setHighlight(strat && strat.result && strat.result.status === 'UNSAT' ? gc.highlight : results.map((a) => a.id));
    V.rail.replaceChildren(
      h('div', {}, h('button', { class: 'btn primary', style: { width: '100%', justifyContent: 'center' }, onclick: () => APP.openAssetForm() }, '+ New asset')),
      h('div', {}, h('h3', {}, 'Search'),
        h('input', { type: 'text', placeholder: 'Find asset by name…', value: qv, oninput: () => V.renderRail(), onkeydown: (e) => { if (e.key === 'Enter' && results[0]) V.focusAsset(results[0].id); } }),
        qv && h('div', { class: 'col', style: { marginTop: '6px', gap: '2px' } }, results.slice(0, 7).map((a) => h('button', { class: 'link', style: { textAlign: 'left' }, onclick: () => V.focusAsset(a.id) }, a.name, h('span', { class: 'sub small' }, '  ' + TP.rt(a.typeId).name))), !results.length && h('span', { class: 'sub small' }, 'No match'))),
      h('div', {}, h('h3', {}, 'Resource types'),
        counts.map(([rt, n]) => h('div', { class: 'legend-row', title: 'Highlight these assets', onclick: () => gc.setHighlight(TP.assets.filter((a) => a.typeId === rt.id).map((a) => a.id)) }, UI.swatch(rt), rt.name, rt.isSwitch && h('span', { class: 'tag' }, 'switch'), h('b', {}, n)))),
      h('div', {}, h('h3', {}, 'Strategy overlay'),
        h('select', { onchange: (e) => V.setOverlay(e.target.value || null) }, h('option', { value: '' }, 'None'), TP.strategies.map((s) => h('option', { value: s.id, selected: s.id === overlayStrategy }, `${s.name} — ${s.result ? s.result.status : 'DRAFT'}`))),
        strat && strat.result && strat.result.status === 'ALLOCATED' && h('div', { class: 'col', style: { marginTop: '8px', gap: '3px' } }, strat.result.steps.map((st, i) => h('div', { class: 'small' }, h('b', {}, `${i + 1}. `), UI.assetLink(st.assetId), h('span', { class: 'sub' }, ' · ' + TP.rt(TP.asset(st.assetId)?.typeId || 'wave-source').name)))),
        strat && h('button', { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => APP.openStrategy(strat.id) }, 'Open strategy →')),
      h('div', { class: 'callout small sub' }, h('b', {}, 'Gestures'), h('br'), 'Scroll = zoom · drag = pan · click = select.', h('br'), 'Zoom to cards, then drag from a port to a matching port to create a dataflow. Delete removes the selected wire.'),
    );
  };

  /* ---- right inspector ---- */
  const kv = (rows) => h('dl', { class: 'kv', style: { margin: 0 } }, rows.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  V.renderInspector = () => {
    const out = [];
    if (!sel) {
      const deg = TP.assets.filter((a) => a.status !== 'ready').length;
      out.push(h('h2', { style: { fontSize: '16px' } }, 'Network'),
        kv([['Assets', TP.assets.length], ['Dataflows', TP.connections.length], ['Degraded', deg], ['Live tasks', TP.activeTasks().length], ['Strategies', TP.strategies.length + ' · ' + TP.strategies.filter((s) => s.result && s.result.status === 'ALLOCATED' && !s.stale).length + ' allocated']]),
        h('div', { class: 'callout small sub' }, 'Select an asset, wire, group or pipe to inspect it. Everything here is also editable from the Assets, Dataflows and Strategies tabs.'));
    } else if (sel.kind === 'asset') out.push(...assetInspector(TP.asset(sel.id)));
    else if (sel.kind === 'conn') out.push(...connInspector(TP.connections.find((c) => c.id === sel.id)));
    else if (sel.kind === 'group') out.push(...groupInspector(gc.group(sel.key)));
    else if (sel.kind === 'pipe') out.push(...pipeInspector(sel));
    V.ins.replaceChildren(...out.filter(Boolean));
  };

  function assetInspector(a) {
    if (!a) return [];
    const rt = TP.rt(a.typeId), tasks = TP.tasksOf(a.id);
    const portsBlock = ['in', 'out'].map((dir) => TP.portsOf(a, dir).length && h('div', {}, h('h3', {}, dir === 'in' ? 'Input ports' : 'Output ports'),
      TP.portsOf(a, dir).map((p) => {
        const c = TP.portConns(a.id, p.key)[0], other = c && (dir === 'out' ? c.to : c.from);
        return h('div', { class: 'portrow' }, h('span', { class: 'dot', style: { background: c ? TP.typeColor(rt, 52) : 'transparent', border: '2px solid ' + TP.typeColor(rt, 52) } }), h('span', { class: 'pn' }, p.label),
          c ? [h('span', { class: 'sub' }, dir === 'out' ? '→' : '←'), UI.assetLink(other.assetId, h('span', { class: 'sub small' }, ' ' + TP.portLabel(TP.asset(other.assetId), other.port))), h('span', { class: 'grow' }), h('button', { class: 'btn ghost sm icon', title: 'Remove dataflow', onclick: () => APP.requestDisconnect(c.id) }, '✕')]
            : h('span', { class: 'sub small' }, 'free'));
      })));
    return [
      h('div', { class: 'ins-head' }, h('div', { class: 'badge', style: { background: TP.typeColor(rt) } }), h('div', {}, h('h2', {}, a.name), h('div', { class: 'sub small' }, rt.name))),
      h('div', { class: 'row' }, UI.statusChip(a.status), rt.isSwitch && h('span', { class: 'chip' }, 'transparent switch'),
        h('span', { class: 'grow' }), h('button', { class: 'btn sm', onclick: () => APP.openAssetForm(a) }, 'Edit'), h('button', { class: 'btn sm danger', onclick: () => APP.confirmDeleteAsset(a.id) }, 'Delete')),
      Object.keys(a.attrs).length ? kv(Object.entries(a.attrs)) : null,
      h('div', { class: 'sect' }, h('h3', {}, 'Live configuration' + (tasks.length ? ` · ${tasks.length} task${tasks.length > 1 ? 's' : ''}` : '')),
        tasks.length ? tasks.map((t) => h('div', { class: 'cfg' }, h('div', { class: 'h' }, h('button', { class: 'link', onclick: () => APP.openStrategy(t.strategyId) }, TP.strategy(t.strategyId)?.name || t.strategyId), t.stepIndex != null ? h('span', { class: 'tag' }, 'step ' + (t.stepIndex + 1)) : h('span', { class: 'tag' }, 'fabric')), h('code', { class: 'small' }, JSON.stringify(t.liveConfiguration))))
          : h('div', { class: 'sub small' }, rt.isSwitch ? 'No routes through this switch.' : 'Idle. No strategy has allocated this asset.')),
      ...portsBlock.map((b) => b && h('div', { class: 'sect' }, b)),
      h('div', { class: 'sect row' }, h('button', { class: 'btn sm', onclick: () => APP.showEvents({ assetId: a.id }) }, 'Configuration events →')),
    ];
  }

  function connInspector(c) {
    if (!c) return [];
    const a = TP.asset(c.from.assetId), b = TP.asset(c.to.assetId);
    const used = TP.strategies.filter((s) => s.result && s.result.connectionIds.includes(c.id));
    return [
      h('h2', { style: { fontSize: '16px' } }, 'Dataflow'),
      h('div', { class: 'row' }, c.pending ? h('span', { class: 'chip warn' }, 'saving…') : c.enabled ? h('span', { class: 'chip ok' }, 'enabled') : h('span', { class: 'chip' }, 'disabled'), h('span', { class: 'chip' }, TP.portName(c.from.port))),
      kv([['From', [UI.assetLink(a.id), h('span', { class: 'sub' }, ' · out ' + TP.portLabel(a, c.from.port))]], ['To', [UI.assetLink(b.id), h('span', { class: 'sub' }, ' · in ' + TP.portLabel(b, c.to.port))]]]),
      h('div', { class: 'sect' }, h('h3', {}, 'Used by'), used.length ? used.map((s) => h('div', {}, h('button', { class: 'link', onclick: () => APP.openStrategy(s.id) }, s.name), ' ', UI.stratChip(s))) : h('span', { class: 'sub small' }, 'No strategy routes over this wire.')),
      h('div', { class: 'sect row' },
        h('button', { class: 'btn sm', onclick: () => APP.api_toggle(c.id) }, c.enabled ? 'Disable' : 'Enable'), h('span', { class: 'grow' }),
        h('button', { class: 'btn sm danger', onclick: () => APP.requestDisconnect(c.id) }, 'Disconnect')),
      used.length ? h('div', { class: 'callout warn small' }, 'Removing or disabling this wire marks the strategies above STALE until they are re-resolved.') : null,
    ];
  }

  function groupInspector(g) {
    if (!g) return [];
    const rt = TP.rt(g.typeId), as = g.ids.map((id) => TP.asset(id)).filter(Boolean);
    return [
      h('div', { class: 'ins-head' }, h('div', { class: 'badge', style: { background: TP.typeColor(rt) } }), h('div', {}, h('h2', {}, `${rt.name} ×${as.length}`), h('div', { class: 'sub small' }, 'Group · same type, same layer'))),
      kv([['Degraded', as.filter((a) => a.status !== 'ready').length], ['Busy', as.filter((a) => TP.tasksOf(a.id).length).length + ' with live tasks'], ['Free ports', as.reduce((n, a) => n + ['in', 'out'].reduce((m, d) => m + TP.portsOf(a, d).filter((p) => !TP.portConns(a.id, p.key).length).length, 0), 0)]]),
      h('div', { class: 'row' }, h('button', { class: 'btn sm primary', onclick: () => connectGroupDialog(g) }, 'Connect group to…'), h('button', { class: 'btn sm', onclick: () => APP.openAssetForm(null, rt.id) }, '+ Add')),
      h('div', { class: 'sect' }, h('h3', {}, 'Assets'), h('div', { class: 'col', style: { gap: '2px', maxHeight: '260px', overflow: 'auto' } }, as.map((a) => h('div', { class: 'row' }, h('span', { class: 'dot', style: { background: a.status === 'ready' ? 'var(--bound)' : 'var(--failed)' } }), UI.assetLink(a.id))))),
    ];
  }

  function pipeInspector(p) {
    const f = gc.group(p.from), t = gc.group(p.to); if (!f || !t) return [];
    const conns = TP.connections.filter((c) => gc.nodes.get(c.from.assetId)?.key === p.from && gc.nodes.get(c.to.assetId)?.key === p.to);
    return [
      h('h2', { style: { fontSize: '16px' } }, 'Group dataflows'),
      kv([['From', `${TP.rt(f.typeId).name} ×${f.ids.length}`], ['To', `${TP.rt(t.typeId).name} ×${t.ids.length}`], ['Dataflows', conns.length]]),
      h('div', { class: 'sect' }, h('h3', {}, 'Wires'), h('div', { class: 'col', style: { gap: '3px', maxHeight: '300px', overflow: 'auto' } }, conns.map((c) => h('div', { class: 'row small' }, UI.assetLabel(c.from.assetId), h('span', { class: 'sub' }, '→'), UI.assetLabel(c.to.assetId), h('span', { class: 'grow' }), h('button', { class: 'btn ghost sm icon', onclick: () => V.select({ kind: 'conn', id: c.id }) }, '↗'))))),
      h('button', { class: 'btn sm danger', onclick: () => UI.confirm({ title: `Remove ${conns.length} dataflows?`, body: 'All wires in this pipe are removed. Strategies that route over them become STALE.', confirm: `Remove ${conns.length}`, onConfirm: () => conns.forEach((c) => APP.requestDisconnect(c.id, true)) }) }, `Disconnect all ${conns.length}`),
    ];
  }

  /* ---- connect a whole group to another (the canvas-graph "group drag" -> pairing dialog) ---- */
  function connectGroupDialog(from) {
    const targets = gc.groups.filter((g) => g.key !== from.key);
    let to = targets.find((g) => TP.portsOf(TP.asset(from.ids[0]), 'out').some((o) => g.ids.some((id) => TP.portsOf(TP.asset(id), 'in').some((i) => i.name === o.name)))) || targets[0];
    const body = h('div'); let pairs = [];
    const plan = () => {
      const taken = new Set(); pairs = [];
      for (const fid of from.ids) for (const op of TP.portsOf(TP.asset(fid), 'out')) {
        if (TP.portConns(fid, op.key).length) continue;
        for (const tid of to.ids) {
          const ip = TP.portsOf(TP.asset(tid), 'in').find((p) => p.name === op.name && !TP.portConns(tid, p.key).length && !taken.has(tid + p.key));
          if (ip) { taken.add(tid + ip.key); pairs.push({ on: true, from: { assetId: fid, port: op.key }, to: { assetId: tid, port: ip.key } }); break; }
        }
      }
    };
    const render = () => {
      plan();
      const nf = new Set(pairs.map((p) => p.from.assetId)).size, nt = new Set(pairs.map((p) => p.to.assetId)).size;
      body.replaceChildren(
        h('div', { class: 'field' }, h('label', {}, 'Connect'), h('div', {}, h('b', {}, `${TP.rt(from.typeId).name} ×${from.ids.length}`), ' → ',
          h('select', { style: { width: 'auto', display: 'inline-block' }, onchange: (e) => { to = targets.find((g) => g.key === e.target.value); render(); } }, targets.map((g) => h('option', { value: g.key, selected: g === to }, `${TP.rt(g.typeId).name} ×${g.ids.length}`)))),
          h('div', { class: 'hint' }, 'Pairs are suggested from free ports with matching names; untick any you do not want.')),
        pairs.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'From'), h('th', {}, 'To'))),
          h('tbody', {}, pairs.map((p) => h('tr', {}, h('td', {}, h('input', { type: 'checkbox', checked: p.on, onchange: (e) => (p.on = e.target.checked) })), h('td', {}, `${UI.assetLabel(p.from.assetId)} · ${TP.portLabel(TP.asset(p.from.assetId), p.from.port)}`), h('td', {}, `${UI.assetLabel(p.to.assetId)} · ${TP.portLabel(TP.asset(p.to.assetId), p.to.port)}`))))) : h('div', { class: 'callout bad' }, 'No compatible free ports between these groups.'),
        h('div', { class: 'sub small', style: { marginTop: '8px' } }, `${pairs.length} suggested · ${nf === 1 && nt > 1 ? 'one-to-many' : nf > 1 && nt === 1 ? 'many-to-one' : nf > 1 ? 'many-to-many' : 'one-to-one'}`));
    };
    render();
    UI.modal({ title: 'Connect groups', body, footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => { close(); const todo = pairs.filter((p) => p.on); todo.forEach((p) => APP.requestConnect(p)); } }, 'Create dataflows')] });
  }

  V.onKey = (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && sel && sel.kind === 'conn') { e.preventDefault(); APP.requestDisconnect(sel.id); } };

  APP.api_toggle = (id) => {
    const c = TP.connections.find((x) => x.id === id); if (!c) return;
    c.pending = true; TP.emit('connections');
    TP.api('Update').then(() => { c.pending = false; c.enabled = !c.enabled; TP.strategies.forEach((s) => { if (s.result && s.result.connectionIds.includes(id)) s.stale = true; }); TP.emit('connections'); TP.emit('strategies'); })
      .catch((e) => { c.pending = false; TP.emit('connections'); UI.toast(e.message, { kind: 'bad' }); });
  };
})();
