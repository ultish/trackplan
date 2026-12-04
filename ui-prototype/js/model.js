/* Trackplan control UI v2 — mock domain model, store, fake API and a *mock* resolver.
 *
 * Stands in for the GraphQL layer:
 *   TP.resourceTypes  spec-defined, read-only
 *   TP.assets         Asset CRUD (state, site, attrs)
 *   TP.connections    dataflow CRUD, port-to-port (canvas-graph ConnectionInput shape)
 *   TP.strategies     Strategy CRUD; .result is written by trackplan, never by the UI
 *   TP.events         assetConfigurationEvents, append-only, written by trackplan
 *   TP.faults         faults raised by device telemetry
 *
 * TP.resolve() is NOT the real algorithm: candidate filter -> acceptance check -> path through
 * transparent switches, with backtracking. Enough to make the screens behave believably.
 */
(function () {
  const TP = (window.TP = window.TP || {});

  /* ---------------------------------------------------------------- resource types */
  TP.resourceTypes = [
    {
      id: 'wave-source', name: 'Wave Source', short: 'Source', code: 'src', hue: 245, isSwitch: false,
      description: 'Optical transmitter. One wave output; carries one wavelength at a time, so tasks sharing it must agree.',
      ports: { in: [], out: [{ name: 'wave', count: 1 }] }, sharing: 'shared', maxTasks: 3,
      schema: [
        { key: 'wavelength', label: 'Wavelength', type: 'enum', options: ['1310', '1550', '1625'], unit: 'nm', default: '1550', required: true, group: 'Signal' },
        { key: 'powerDbm', label: 'Launch power', type: 'number', unit: 'dBm', default: -3, group: 'Signal', hint: 'Between −10 and +3' },
      ],
      attrs: [{ key: 'model', label: 'Model' }, { key: 'serial', label: 'Serial' }],
    },
    {
      id: 'wave-switch', name: 'Wave Switch', short: 'W-switch', code: 'wsw', hue: 295, isSwitch: true,
      description: '10×10 multicast optical switch. One input may feed many outputs; each output serves one task. Transparent: never a strategy step, trackplan inserts it.',
      ports: { in: [{ name: 'wave', count: 10 }], out: [{ name: 'wave', count: 10 }] }, sharing: 'multi', maxTasks: 10, fanOut: true, schema: [],
      attrs: [{ key: 'model', label: 'Model' }, { key: 'serial', label: 'Serial' }],
    },
    {
      id: 'wave-digital', name: 'Wave → Digital', short: 'Converter', code: 'cnv', hue: 165, isSwitch: false,
      description: 'Receives a wave, outputs a digital stream at a fixed rate. One task at a time; each unit supports only some rates.',
      ports: { in: [{ name: 'wave', count: 1 }], out: [{ name: 'digital', count: 1 }] }, sharing: 'single', maxTasks: 1,
      schema: [
        { key: 'rate', label: 'Line rate', type: 'enum', options: ['10G', '25G', '100G'], default: '10G', required: true, group: 'Signal' },
        { key: 'fec', label: 'Forward error correction', type: 'bool', default: true, required: true, group: 'Signal' },
        { key: 'framing', label: 'Framing', type: 'enum', options: ['Ethernet', 'OTN'], default: 'Ethernet', group: 'Signal' },
      ],
      attrs: [{ key: 'supportedRates', label: 'Supported rates', hint: 'Comma separated. Trackplan asks the asset, this is what it answers with.' }, { key: 'firmware', label: 'Firmware' }, { key: 'serial', label: 'Serial' }],
      capability: (asset, cfg) => {
        const sup = (asset.attrs.supportedRates || '').split(',').map((s) => s.trim()).filter(Boolean);
        return !sup.length || sup.includes(cfg.rate) ? null : `supports ${sup.join(', ')}, not ${cfg.rate}`;
      },
    },
    {
      id: 'digital-switch', name: 'Digital Switch', short: 'D-switch', code: 'dsw', hue: 345, isSwitch: true,
      description: '1×10 multiplexer: one digital input fans out to ten outputs. Transparent.',
      ports: { in: [{ name: 'digital', count: 1 }], out: [{ name: 'digital', count: 10 }] }, sharing: 'multi', maxTasks: 10, fanOut: true, schema: [],
      attrs: [{ key: 'model', label: 'Model' }, { key: 'serial', label: 'Serial' }],
    },
    {
      id: 'digital-sink', name: 'Digital Sink', short: 'Sink', code: 'snk', hue: 70, isSwitch: false,
      description: 'Terminal receiver. One digital input; takes a routing key and a QoS class.',
      ports: { in: [{ name: 'digital', count: 1 }], out: [] }, sharing: 'single', maxTasks: 1,
      schema: [
        { key: 'key', label: 'Routing key', type: 'string', default: '', required: true, group: 'Delivery' },
        { key: 'qos', label: 'QoS class', type: 'enum', options: ['bronze', 'silver', 'gold'], default: 'silver', group: 'Delivery' },
      ],
      attrs: [{ key: 'room', label: 'Room' }, { key: 'serial', label: 'Serial' }],
    },
  ];
  TP.rt = (id) => TP.resourceTypes.find((t) => t.id === id);
  TP.typeColor = (rt, l = 55) => `oklch(${((l + 4) / 100).toFixed(2)} 0.13 ${rt.hue})`;
  TP.SITES = ['DC1', 'DC2', 'LON2'];
  TP.STATES = ['ready', 'degraded', 'maintenance', 'offline'];

  /* ---------------------------------------------------------------- ports */
  TP.portsOf = (asset, dir) => {
    const out = [];
    for (const g of TP.rt(asset.typeId).ports[dir]) for (let i = 0; i < g.count; i++)
      out.push({ dir, name: g.name, index: i, key: `${dir}:${g.name}:${i}`, label: g.count > 1 ? `${g.name} ${i + 1}` : g.name });
    return out;
  };
  TP.portByKey = (asset, key) => TP.portsOf(asset, key.split(':')[0]).find((p) => p.key === key);
  TP.portLabel = (asset, key) => (asset && TP.portByKey(asset, key) ? TP.portByKey(asset, key).label : key);

  /* ---------------------------------------------------------------- store */
  let seq = 5000;
  TP.uid = (p) => `${p}-${++seq}`;
  const listeners = new Set();
  TP.on = (fn) => (listeners.add(fn), () => listeners.delete(fn));
  TP.emit = (what) => { idx = null; listeners.forEach((fn) => fn(what)); };

  let idx = null; // id -> asset, (asset|port) -> conns
  const index = () => {
    if (idx) return idx;
    idx = { a: new Map(TP.assets.map((a) => [a.id, a])), s: new Map(TP.strategies.map((s) => [s.id, s])), pc: new Map(), ac: new Map() };
    for (const c of TP.connections) {
      for (const [aid, p] of [[c.from.assetId, c.from.port], [c.to.assetId, c.to.port]]) {
        const k = aid + '|' + p; (idx.pc.get(k) || idx.pc.set(k, []).get(k)).push(c);
        (idx.ac.get(aid) || idx.ac.set(aid, []).get(aid)).push(c);
      }
    }
    return idx;
  };
  TP.reindex = () => { idx = null; };
  TP.asset = (id) => index().a.get(id);
  TP.strategy = (id) => index().s.get(id);
  TP.connsOf = (aid) => index().ac.get(aid) || [];
  TP.portConns = (aid, key) => index().pc.get(aid + '|' + key) || [];
  TP.neighbours = (ids, hops = 1) => {
    const seen = new Set(ids); let front = [...ids];
    for (let h = 0; h < hops; h++) {
      const next = [];
      for (const id of front) for (const c of TP.connsOf(id)) for (const o of [c.from.assetId, c.to.assetId]) if (!seen.has(o)) { seen.add(o); next.push(o); }
      front = next;
    }
    return seen;
  };

  TP.addAsset = (a) => { const x = { id: a.id || TP.uid('a'), status: 'ready', attrs: {}, changedAt: TP.clock, ...a }; x.name = x.name || x.id; TP.assets.push(x); TP.emit('assets'); return x; };
  TP.updateAsset = (id, patch) => {
    const a = TP.asset(id), was = a.status; Object.assign(a, patch, { changedAt: TP.clock });
    if (patch.status && patch.status !== was && patch.status !== 'ready') markStaleFor(id, `${a.name} ${patch.status === 'maintenance' ? 'in maintenance' : patch.status}`);
    TP.emit('assets');
  };
  TP.removeAsset = (id) => {
    const a = TP.asset(id);
    markStaleFor(id, `${a.name} deleted`);
    TP.connections = TP.connections.filter((c) => c.from.assetId !== id && c.to.assetId !== id);
    TP.assets = TP.assets.filter((x) => x.id !== id);
    TP.emit('assets');
  };
  function markStaleFor(assetId, reason) {
    for (const s of TP.strategies) {
      const r = s.result; if (!r || r.status !== 'ALLOCATED' || s.stale) continue;
      if (r.steps.some((x) => x.assetId === assetId) || r.hops.some((h) => h.assetId === assetId)) { s.stale = true; s.staleReason = reason; s.changedAt = TP.clock; }
    }
  }
  TP.addConnection = (c) => { const x = { id: TP.uid('c'), enabled: true, pending: false, ...c }; TP.connections.push(x); TP.emit('connections'); return x; };
  TP.removeConnection = (id) => {
    const c = TP.connections.find((x) => x.id === id); if (!c) return;
    const why = `Dataflow ${TP.asset(c.from.assetId)?.name} ${TP.portLabel(TP.asset(c.from.assetId), c.from.port)} → ${TP.asset(c.to.assetId)?.name} removed`;
    TP.connections = TP.connections.filter((x) => x.id !== id);
    TP.strategies.forEach((s) => { if (s.result && s.result.connectionIds.includes(id) && !s.stale) { s.stale = true; s.staleReason = why; s.changedAt = TP.clock; } });
    TP.emit('connections');
  };
  TP.addStrategy = (s) => { const x = { id: TP.uid('s'), code: 'STR-' + String(++strSeq).padStart(4, '0'), name: 'Untitled strategy', owner: 'Jimmy H.', description: '', steps: [], result: null, stale: false, changedAt: TP.clock, ...s }; TP.strategies.push(x); TP.emit('strategies'); return x; };
  TP.removeStrategy = (id) => { TP.releaseStrategy(id); TP.strategies = TP.strategies.filter((s) => s.id !== id); TP.emit('strategies'); };
  let strSeq = 0;

  /* strategy state as the UI shows it */
  TP.sstate = (s) => (!s.result ? (s.released ? 'Released' : 'Draft') : s.result.status === 'UNSAT' ? 'Unsatisfied' : s.stale ? 'Stale' : 'Tasked');

  /* fake network: every write goes through here so pending and failed states can be designed */
  TP.sim = { latency: 600, failWrites: false };
  TP.api = (label, fn) => new Promise((res, rej) => setTimeout(() => {
    if (TP.sim.failWrites) rej(new Error(`${label}: server refused (simulated)`));
    else res(fn ? fn() : undefined);
  }, TP.sim.latency));

  /* ---------------------------------------------------------------- events -> live tasks */
  TP.events = [];
  TP.clock = Date.parse('2026-12-04T04:30:00Z');
  const tick = () => (TP.clock += 9000 + Math.floor(rnd() * 20000));
  let tasksCache = null;
  TP.addEvent = (e) => { const x = { id: TP.uid('evt'), ts: tick(), ...e }; TP.events.push(x); tasksCache = null; return x; };
  TP.activeTasks = () => {
    if (tasksCache) return tasksCache.all;
    const m = new Map();
    for (const e of TP.events) { const k = `${e.assetId}|${e.strategyId}`; if (e.kind === 'RELEASE') m.delete(k); else m.set(k, e); }
    const all = [...m.values()], by = new Map();
    for (const t of all) (by.get(t.assetId) || by.set(t.assetId, []).get(t.assetId)).push(t);
    tasksCache = { all, by }; return all;
  };
  TP.tasksOf = (aid) => { TP.activeTasks(); return tasksCache.by.get(aid) || []; };
  TP.releaseStrategy = (sid) => {
    for (const t of TP.activeTasks().filter((t) => t.strategyId === sid))
      TP.addEvent({ assetId: t.assetId, strategyId: sid, stepIndex: t.stepIndex, kind: 'RELEASE', liveConfiguration: null, hop: t.hop });
  };

  /* ---------------------------------------------------------------- faults */
  TP.faults = [];
  TP.addFault = (assetId, title, extra = {}) => { const f = { id: 'FLT-' + (2200 + TP.faults.length), assetId, title, raisedAt: TP.clock - Math.floor(rnd() * 5 * 3600e3), state: 'open', ...extra }; TP.faults.push(f); return f; };
  TP.affectedBy = (assetId) => TP.strategies.filter((s) => s.result && s.result.status === 'ALLOCATED' && (s.result.steps.some((x) => x.assetId === assetId) || s.result.hops.some((h) => h.assetId === assetId)));

  /* ---------------------------------------------------------------- mock resolver */
  TP.accepts = (asset, rt, step, sid) => {
    const cfg = step.config;
    if (step.site && asset.attrs.site !== step.site) return `at ${asset.attrs.site}, step asks for ${step.site}`;
    if ((step.exclude || []).includes(asset.id)) return 'excluded by the step';
    if (asset.status !== 'ready') return `asset is ${asset.status}`;
    const held = TP.tasksOf(asset.id).filter((t) => t.strategyId !== sid);
    if (held.length >= rt.maxTasks) return `at capacity, held by ${held.map((t) => TP.strategy(t.strategyId)?.name || t.strategyId).join(', ')}`;
    if (rt.sharing === 'shared' && held.length) {
      for (const f of rt.schema) {
        const live = held[0].liveConfiguration?.[f.key];
        if (live !== undefined && String(live) !== String(cfg[f.key]) && f.key !== 'powerDbm') return `${f.key} ${cfg[f.key]} conflicts with live ${live}`;
      }
    }
    return rt.capability ? rt.capability(asset, cfg) : null;
  };

  function usedPorts(sid) {
    const used = new Set();
    for (const t of TP.activeTasks()) {
      if (t.strategyId === sid || !t.hop) continue;
      const rt = TP.rt(TP.asset(t.assetId)?.typeId || 'wave-source');
      if (t.hop.out) used.add(`${t.assetId}|${t.hop.out}`);
      if (t.hop.in && !rt.fanOut) used.add(`${t.assetId}|${t.hop.in}`);
    }
    return used;
  }

  // BFS from `from`'s outputs to `to`'s inputs, through switches only
  TP.findPath = (fromId, toId, sid, used = usedPorts(sid)) => {
    const q = [{ id: fromId, hops: [], conns: [] }], seen = new Set([fromId]);
    while (q.length) {
      const cur = q.shift(), a = TP.asset(cur.id);
      for (const op of TP.portsOf(a, 'out')) {
        if (cur.id !== fromId && used.has(`${cur.id}|${op.key}`)) continue;
        if (cur.hops.length && cur.hops[cur.hops.length - 1].out !== op.key) continue;
        for (const c of TP.portConns(cur.id, op.key)) {
          if (!c.enabled || c.from.assetId !== cur.id) continue;
          const next = TP.asset(c.to.assetId); if (!next) continue;
          const nrt = TP.rt(next.typeId);
          if (next.id === toId) return { hops: cur.hops, conns: [...cur.conns, c.id], entry: c.to.port, exit: op.key };
          if (!nrt.isSwitch || seen.has(next.id) || next.status !== 'ready') continue;
          if (!nrt.fanOut && used.has(`${next.id}|${c.to.port}`)) continue;
          seen.add(next.id);
          for (const o of TP.portsOf(next, 'out')) {
            if (used.has(`${next.id}|${o.key}`) || o.name !== c.to.port.split(':')[1]) continue;
            if (!TP.portConns(next.id, o.key).some((x) => x.enabled && x.from.assetId === next.id)) continue;
            q.push({ id: next.id, hops: [...cur.hops, { assetId: next.id, in: c.to.port, out: o.key }], conns: [...cur.conns, c.id] });
          }
        }
      }
    }
    return null;
  };

  // dry=true: plan only, no events, no state change (used by "if re-tasked now" and the Plan tab)
  TP.plan = (strategy) => {
    const sid = strategy.id, used = usedPorts(sid), t0 = performance.now();
    const trace = strategy.steps.map(() => ({ accepted: [], rejected: [], unreachable: [], asked: 0 }));
    let deepest = -1, budget = 4000;
    const note = (i, kind, v) => {
      if (i > deepest) { deepest = i; trace.forEach((t, j) => { if (j >= i) { t.accepted = []; t.rejected = []; t.unreachable = []; } }); }
      if (i !== deepest) return;
      const list = trace[i][kind];
      if (!list.some((x) => (x.assetId || x) === (v.assetId || v))) list.push(v);
    };
    function go(i, prev, picked, conns, hops) {
      if (i === strategy.steps.length) return { picked, conns, hops };
      const step = strategy.steps[i], rt = TP.rt(step.resourceTypeId);
      for (const a of TP.assets) {
        if (a.typeId !== rt.id) continue;
        if (--budget < 0) return null;
        trace[i].asked++;
        const why = TP.accepts(a, rt, step, sid);
        if (why) { note(i, 'rejected', { assetId: a.id, reason: why }); continue; }
        let seg = { hops: [], conns: [] };
        if (prev) { seg = TP.findPath(prev.id, a.id, sid, used); if (!seg) { note(i, 'unreachable', a.id); continue; } }
        note(i, 'accepted', a.id);
        const r = go(i + 1, a, [...picked, { assetId: a.id, entry: seg.entry || null, exitFromPrev: seg.exit || null, via: seg.hops }], [...conns, ...seg.conns], [...hops, ...seg.hops]);
        if (r) return r;
      }
      return null;
    }
    const found = strategy.steps.length ? go(0, null, [], [], []) : null;
    strategy.steps.forEach((step, i) => { const rt = TP.rt(step.resourceTypeId), all = TP.assets.filter((a) => a.typeId === rt.id); trace[i].total = all.length; trace[i].acceptCount = all.filter((a) => !TP.accepts(a, rt, step, sid)).length; });
    const ms = Math.round(performance.now() - t0 + 40 + strategy.steps.length * 90);
    if (!found) {
      const i = Math.max(deepest, 0), step = strategy.steps[i], t = trace[i];
      const rt = step && TP.rt(step.resourceTypeId);
      const total = rt ? TP.assets.filter((x) => x.typeId === rt.id).length : 0;
      let message = 'This strategy has no steps.';
      if (step) message = t.unreachable.length
        ? `Step ${i + 1} (${rt.name}): ${t.unreachable.length} of ${total} accept the configuration, none is reachable from the step before.`
        : `Step ${i + 1} (${rt.name}): none of ${total} accept the configuration.`;
      return { status: 'UNSAT', stepIndex: i, message, trace, ms, steps: [], hops: [], connectionIds: [] };
    }
    const steps = found.picked.map((p, i) => {
      const next = found.picked[i + 1], live = { ...strategy.steps[i].config };
      if (p.entry) live.inputPort = p.entry.split(':').slice(1).join(':');
      if (next && next.exitFromPrev) live.outputPort = next.exitFromPrev.split(':').slice(1).join(':');
      return { assetId: p.assetId, liveConfiguration: live, hop: { in: p.entry, out: next ? next.exitFromPrev : null }, via: p.via };
    });
    return { status: 'ALLOCATED', trace, ms, steps, hops: found.hops, connectionIds: found.conns };
  };

  TP.resolve = (strategy) => {
    const sid = strategy.id;
    TP.releaseStrategy(sid);
    const r = TP.plan(strategy);
    r.at = TP.clock;
    if (r.status === 'ALLOCATED') {
      r.steps.forEach((st, i) => TP.addEvent({ assetId: st.assetId, strategyId: sid, stepIndex: i, kind: 'CONFIGURE', liveConfiguration: st.liveConfiguration, hop: st.hop }));
      for (const h of r.hops) TP.addEvent({ assetId: h.assetId, strategyId: sid, stepIndex: null, kind: 'CONFIGURE', liveConfiguration: { route: `${h.in.split(':').slice(1).join(' ')} → ${h.out.split(':').slice(1).join(' ')}` }, hop: { in: h.in, out: h.out } });
      r.taskedConfig = JSON.parse(JSON.stringify(strategy.steps));
    } else TP.addEvent({ assetId: null, strategyId: sid, kind: 'UNSAT', message: r.message });
    strategy.result = r; strategy.stale = false; strategy.staleReason = null; strategy.released = false; strategy.changedAt = TP.clock;
    strategy.runs = [{ at: r.at, status: r.status, ms: r.ms }, ...(strategy.runs || [])].slice(0, 12);
    return r;
  };
  TP.release = (strategy) => { TP.releaseStrategy(strategy.id); strategy.result = null; strategy.stale = false; strategy.released = true; strategy.changedAt = TP.clock; };

  /* ---------------------------------------------------------------- seed: 3 sites, ~420 assets, ~90 strategies */
  let rs = 7;
  const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  TP.seed = () => {
    rs = 7; seq = 5000; strSeq = 0;
    TP.assets = []; TP.connections = []; TP.strategies = []; TP.events = []; TP.faults = []; tasksCache = null; idx = null;
    TP.clock = Date.parse('2026-12-04T04:30:00Z');
    const n = { src: 0, wsw: 0, cnv: 0, dsw: 0, snk: 0 }, T = { src: 'wave-source', wsw: 'wave-switch', cnv: 'wave-digital', dsw: 'digital-switch', snk: 'digital-sink' };
    const A = (k, site, attrs = {}) => { const id = `${k}-${String(++n[k]).padStart(4, '0')}`; TP.assets.push({ id, name: id, typeId: T[k], status: 'ready', attrs: { site, serial: 'SN' + Math.floor(rnd() * 9e6 + 1e6), ...attrs }, changedAt: TP.clock - Math.floor(rnd() * 20 * 86400e3) }); return id; };
    const C = (fa, fp, ta, tp) => TP.connections.push({ id: TP.uid('c'), from: { assetId: fa, port: `out:${fp}` }, to: { assetId: ta, port: `in:${tp}` }, enabled: true, pending: false });
    const blocks = { DC1: 4, DC2: 3, LON2: 3 };
    for (const [site, nb] of Object.entries(blocks)) {
      for (let b = 0; b < nb; b++) {
        const srcs = Array.from({ length: 9 }, () => A('src', site, { model: pick(['TX-400', 'TX-410']) }));
        const w = A('wsw', site, { model: 'OSX-10' });
        const cnvs = Array.from({ length: 8 }, (_, i) => A('cnv', site, { supportedRates: i % 3 === 2 ? '10G' : '10G, 25G', firmware: pick(['4.2.1', '4.2.1', '4.3.0']) }));
        const d = A('dsw', site, { model: 'DMX-10' });
        const dsinks = Array.from({ length: 6 }, () => A('snk', site, { room: pick(['Studio A', 'Studio B', 'MCR', 'Edit 3', 'Archive', 'OB bay']) }));
        const sinks = Array.from({ length: 7 }, () => A('snk', site, { room: pick(['Studio A', 'Studio B', 'MCR', 'Edit 3', 'Archive', 'Newsroom']) }));
        srcs.forEach((s, i) => C(s, 'wave:0', w, `wave:${i}`));
        cnvs.forEach((c, i) => C(w, `wave:${i}`, c, 'wave:0'));
        C(cnvs[0], 'digital:0', d, 'digital:0');
        dsinks.forEach((s, i) => C(d, `digital:${i}`, s, 'digital:0'));
        cnvs.slice(1).forEach((c, i) => C(c, 'digital:0', sinks[i], 'digital:0'));
      }
      // new, not wired in yet
      A('cnv', site, { supportedRates: '10G, 25G, 100G', firmware: '4.3.0' }); A('snk', site, { room: 'Spare' });
    }
    idx = null;
    // strategies
    const S = (name, site, steps, extra = {}) => TP.strategies.push({ id: TP.uid('s'), code: 'STR-' + String(++strSeq).padStart(4, '0'), name, owner: pick(['Jimmy H.', 'Mika K.', 'Sam R.', 'Priya N.']), description: '', steps: steps.map((s, i) => ({ id: TP.uid('st'), site, ...s })), result: null, stale: false, changedAt: 0, ...extra });
    const feed = (rate, key, qos = 'silver', wl = '1550', fec = true) => [
      { resourceTypeId: 'wave-source', config: { wavelength: wl, powerDbm: -3 } },
      { resourceTypeId: 'wave-digital', config: { rate, fec, framing: 'Ethernet' } },
      { resourceTypeId: 'digital-sink', config: { key, qos } }];
    const names = ['Studio A feed', 'Studio B feed', 'Master control backup', 'Weather loop', 'Radio simulcast', 'Archive 100G capture', 'Sports OB-14 return', 'Newsroom contribution 3', 'Newsroom contribution 4', 'Pool feed — Court 1', 'Pool feed — Court 2', 'Pool feed — Court 3', 'Pool feed — Court 4', 'Election night 1', 'Election night 2', 'Parliament live', 'Traffic cams', 'Regional opt-out North', 'Regional opt-out South', 'Kids channel PGM', 'Lab loopback', 'Overflow test', 'Promo playout', 'Subtitles return', 'Sign language PiP', 'Studio C feed', 'Studio D feed', 'Edit 3 review', 'Finance ticker', 'Breakfast show PGM'];
    let k = 0;
    for (const site of TP.SITES) for (let i = 0; i < 24; i++) {
      const nm = names[k % names.length] + (k >= names.length ? ` ${site}` : ''); k++;
      const rate = nm.includes('100G') ? '100G' : rnd() < 0.35 ? '25G' : '10G';
      const wl = nm.startsWith('Sports') ? '1625' : rnd() < 0.15 ? '1310' : '1550';
      S(nm, site, feed(rate, nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18), pick(['bronze', 'silver', 'silver', 'gold']), wl));
    }
    // a few drafts
    TP.strategies.slice(-9).forEach((s) => (s.draft = true));
    TP.strategies.find((s) => s.name === 'Lab loopback').steps.splice(1, 1); // source -> sink: impossible without a converter
    // resolve everything that is not a draft, in order
    for (const s of TP.strategies) { TP.clock += 60e3; if (!s.draft) TP.resolve(s); else s.changedAt = TP.clock - 86400e3 * (1 + Math.floor(rnd() * 5)); }
    // then the morning: faults, maintenance, an edit, a removed dataflow
    TP.clock = Date.parse('2026-12-04T08:20:00Z');
    const studioB = TP.strategies.find((s) => s.name === 'Studio B feed');
    const sb = studioB.result.steps;
    const deg = (id, title) => { TP.updateAsset(id, { status: 'degraded' }); TP.addFault(id, title); };
    const byType = (t, site) => TP.assets.filter((a) => a.typeId === t && (!site || a.attrs.site === site));
    const taskedOf = (t) => byType(t).filter((a) => TP.tasksOf(a.id).length && !sb.some((x) => x.assetId === a.id));
    deg(taskedOf('wave-digital')[3].id, 'FEC lock lost');
    TP.addFault(taskedOf('wave-switch')[2].id, 'Port 4 optical power low', { severity: 'warning' });
    deg(taskedOf('digital-sink')[5].id, 'Heartbeat missed');
    deg(byType('wave-source', 'DC2')[4].id, 'Temperature high');
    deg(byType('digital-sink', 'LON2')[9].id, 'Heartbeat missed');
    TP.addFault(byType('wave-digital', 'LON2')[2].id, 'Firmware mismatch', { severity: 'warning' });
    TP.updateAsset(byType('wave-source', 'DC1')[13].id, { status: 'maintenance', note: 'Until 14:00' });
    TP.updateAsset(byType('digital-sink', 'DC2')[3].id, { status: 'maintenance', note: 'Until 18:00' });
    TP.updateAsset(byType('digital-sink', 'LON2')[20].id, { status: 'offline', note: 'Decommissioned' });
    // Studio B: rate edited since tasked, and a dataflow on its path removed
    TP.clock = Date.parse('2026-12-04T09:41:00Z');
    studioB.steps[1].config.rate = studioB.steps[1].config.rate === '25G' ? '10G' : '25G';
    const sinkConn = studioB.result.connectionIds[studioB.result.connectionIds.length - 1];
    TP.removeConnection(sinkConn);
    TP.clock = Date.parse('2026-12-04T09:44:00Z');
    idx = null;
    TP.emit('seed');
  };
  TP.seed();
})();
