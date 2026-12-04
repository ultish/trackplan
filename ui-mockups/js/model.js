/* Trackplan control UI — mock domain model, store, and a *mock* resolver.
 *
 * Everything here stands in for the GraphQL layer:
 *   TP.resourceTypes   <- spec-defined, read-only (query resourceTypes)
 *   TP.assets          <- Asset CRUD
 *   TP.connections     <- "dataflow" CRUD, shaped like canvas-graph's ConnectionInput (port ids)
 *   TP.strategies      <- Strategy CRUD (+ result written by trackplan, never by the UI)
 *   TP.events          <- assetConfigurationEvents (append-only, written by trackplan)
 *
 * TP.resolve() is NOT the real algorithm. It is just enough (candidate filter -> acceptance
 * check -> path through switches, with backtracking) to make the screens behave believably.
 */
(function () {
  const TP = (window.TP = window.TP || {});

  /* ---------------------------------------------------------------- resource types */
  TP.resourceTypes = [
    {
      id: 'wave-source', name: 'Wave Source', hue: 205, isSwitch: false,
      description: 'Optical transmitter. One wave output; carries one wavelength at a time, so tasks sharing it must agree.',
      ports: { in: [], out: [{ name: 'wave', count: 1 }] },
      fanRule: 'none', sharing: 'single', maxTasks: 3,
      schema: [
        { key: 'wavelength', label: 'Wavelength', type: 'enum', options: ['1310', '1550', '1625'], unit: 'nm', default: '1550' },
        { key: 'powerDbm', label: 'Launch power', type: 'number', unit: 'dBm', default: -3 },
      ],
    },
    {
      id: 'wave-switch', name: 'Wave Switch 10×10', hue: 265, isSwitch: true,
      description: 'Multicast optical switch. One input may feed many outputs; each output serves one task. Transparent: never listed in a strategy, inserted by trackplan.',
      ports: { in: [{ name: 'wave', count: 10 }], out: [{ name: 'wave', count: 10 }] },
      fanRule: 'fan-out', sharing: 'multi', maxTasks: 10, schema: [],
    },
    {
      id: 'wave-digital', name: 'Wave → Digital Converter', hue: 150, isSwitch: false,
      description: 'Receives a wave, outputs a digital stream at a fixed rate. One task at a time; each unit only supports some rates.',
      ports: { in: [{ name: 'wave', count: 1 }], out: [{ name: 'digital', count: 1 }] },
      fanRule: 'none', sharing: 'single', maxTasks: 1,
      schema: [
        { key: 'rate', label: 'Line rate', type: 'enum', options: ['10G', '25G', '100G'], default: '10G' },
        { key: 'fec', label: 'Forward error correction', type: 'bool', default: true },
      ],
      capability: (asset, cfg) => {
        const sup = (asset.attrs.supportedRates || '').split(',').map((s) => s.trim()).filter(Boolean);
        return !sup.length || sup.includes(cfg.rate) ? null : `supports ${sup.join(', ')}, not ${cfg.rate}`;
      },
    },
    {
      id: 'digital-switch', name: 'Digital Switch 1×10', hue: 320, isSwitch: true,
      description: 'Multiplexer: one digital input fans out to ten outputs. Transparent.',
      ports: { in: [{ name: 'digital', count: 1 }], out: [{ name: 'digital', count: 10 }] },
      fanRule: 'fan-out', sharing: 'multi', maxTasks: 10, schema: [],
    },
    {
      id: 'digital-sink', name: 'Digital Sink', hue: 35, isSwitch: false,
      description: 'Terminal receiver. One digital input; takes a routing key and a QoS class.',
      ports: { in: [{ name: 'digital', count: 1 }], out: [] },
      fanRule: 'none', sharing: 'single', maxTasks: 1,
      schema: [
        { key: 'key', label: 'Routing key', type: 'string', default: '' },
        { key: 'qos', label: 'QoS class', type: 'enum', options: ['bronze', 'silver', 'gold'], default: 'silver' },
      ],
    },
  ];
  TP.rt = (id) => TP.resourceTypes.find((t) => t.id === id);
  TP.typeColor = (rt, l = 55, s = 62) => `hsl(${rt.hue} ${s}% ${l}%)`;

  /* ---------------------------------------------------------------- ports */
  // flat list of ports for one side of an asset: [{dir,name,index,key,label}]
  TP.portsOf = (asset, dir) => {
    const rt = TP.rt(asset.typeId);
    const out = [];
    for (const g of rt.ports[dir]) for (let i = 0; i < g.count; i++) {
      out.push({ dir, name: g.name, index: i, key: `${dir}:${g.name}:${i}`, label: g.count > 1 ? `${g.name} ${i + 1}` : g.name });
    }
    return out;
  };
  TP.portByKey = (asset, key) => TP.portsOf(asset, key.split(':')[0]).find((p) => p.key === key);
  TP.portName = (key) => key.split(':')[1];
  TP.portLabel = (asset, key) => (asset && TP.portByKey(asset, key) ? TP.portByKey(asset, key).label : key);

  /* ---------------------------------------------------------------- store */
  let seq = 1000;
  TP.uid = (p) => `${p}-${++seq}`;
  const listeners = new Set();
  TP.on = (fn) => (listeners.add(fn), () => listeners.delete(fn));
  TP.emit = (what) => listeners.forEach((fn) => fn(what));

  TP.asset = (id) => TP.assets.find((a) => a.id === id);
  TP.strategy = (id) => TP.strategies.find((s) => s.id === id);
  TP.connsOf = (assetId) => TP.connections.filter((c) => c.from.assetId === assetId || c.to.assetId === assetId);
  TP.portConns = (assetId, key) => TP.connections.filter((c) => (c.from.assetId === assetId && c.from.port === key) || (c.to.assetId === assetId && c.to.port === key));

  TP.addAsset = (a) => { const x = { id: a.id || TP.uid('a'), status: 'ready', attrs: {}, ...a }; TP.assets.push(x); TP.emit('assets'); return x; };
  TP.updateAsset = (id, patch) => { Object.assign(TP.asset(id), patch); TP.emit('assets'); };
  TP.removeAsset = (id) => {
    const gone = TP.connections.filter((c) => c.from.assetId === id || c.to.assetId === id).map((c) => c.id);
    TP.connections = TP.connections.filter((c) => !gone.includes(c.id));
    TP.assets = TP.assets.filter((a) => a.id !== id);
    TP.strategies.forEach((s) => {
      if (s.result && (s.result.steps.some((x) => x.assetId === id) || s.result.hops.some((h) => h.assetId === id))) s.stale = true;
    });
    TP.emit('assets');
  };
  TP.addConnection = (c) => { const x = { id: TP.uid('c'), enabled: true, pending: false, ...c }; TP.connections.push(x); TP.emit('connections'); return x; };
  TP.removeConnection = (id) => {
    TP.connections = TP.connections.filter((c) => c.id !== id);
    TP.strategies.forEach((s) => { if (s.result && s.result.connectionIds.includes(id)) s.stale = true; });
    TP.emit('connections');
  };
  TP.addStrategy = (s) => { const x = { id: TP.uid('s'), name: 'Untitled strategy', description: '', steps: [], result: null, stale: false, ...s }; TP.strategies.push(x); TP.emit('strategies'); return x; };
  TP.removeStrategy = (id) => { TP.releaseStrategy(id); TP.strategies = TP.strategies.filter((s) => s.id !== id); TP.emit('strategies'); };

  /* fake network: every write goes through here so pending/failed states can be designed */
  TP.sim = { latency: 700, failWrites: false };
  TP.api = (label, fn) => new Promise((res, rej) => setTimeout(() => {
    if (TP.sim.failWrites) rej(new Error(`${label}: server refused (simulated)`));
    else res(fn ? fn() : undefined);
  }, TP.sim.latency));

  /* ---------------------------------------------------------------- events */
  TP.events = [];
  TP.clock = Date.parse('2026-12-04T08:12:00Z');
  const tick = () => (TP.clock += 37000 + Math.floor(Math.random() * 20000));
  TP.addEvent = (e) => { const x = { id: TP.uid('evt'), ts: tick(), ...e }; TP.events.push(x); return x; };

  // replay events -> current live tasks. One task per (asset, strategy, hopKey)
  TP.activeTasks = () => {
    const m = new Map();
    for (const e of TP.events) {
      const k = `${e.assetId}|${e.strategyId}`;
      if (e.kind === 'RELEASE') m.delete(k); else m.set(k, e);
    }
    return [...m.values()];
  };
  TP.tasksOf = (assetId) => TP.activeTasks().filter((t) => t.assetId === assetId);
  TP.releaseStrategy = (sid) => {
    for (const t of TP.activeTasks().filter((t) => t.strategyId === sid))
      TP.addEvent({ assetId: t.assetId, strategyId: sid, stepIndex: t.stepIndex, kind: 'RELEASE', liveConfiguration: null, hop: t.hop });
  };

  /* ---------------------------------------------------------------- mock resolver */
  // 1. take each step's tasking configuration, 2. ask each candidate asset "can you use this?",
  // 3. find a path between consecutive allocated assets through transparent switches, 4. backtrack.
  TP.accepts = (asset, rt, cfg, sid) => {
    if (asset.status !== 'ready') return `asset is ${asset.status}`;
    const held = TP.tasksOf(asset.id).filter((t) => t.strategyId !== sid);
    if (held.length >= rt.maxTasks) return `at capacity (${held.length}/${rt.maxTasks}), held by ${held.map((t) => TP.strategy(t.strategyId)?.name || t.strategyId).join(', ')}`;
    if (rt.sharing === 'single' && held.length) {
      for (const f of rt.schema) {
        const live = held[0].liveConfiguration?.[f.key];
        if (live !== undefined && String(live) !== String(cfg[f.key]) && f.key !== 'powerDbm')
          return `${f.key}=${cfg[f.key]} conflicts with live ${f.key}=${live}`;
      }
    }
    return rt.capability ? rt.capability(asset, cfg) : null;
  };

  function usedPorts(sid) {
    const used = new Set(); // "assetId|key"
    for (const t of TP.activeTasks()) {
      if (t.strategyId === sid || !t.hop) continue;
      const rt = TP.rt(TP.asset(t.assetId)?.typeId || '');
      if (t.hop.out) used.add(`${t.assetId}|${t.hop.out}`);
      if (t.hop.in && rt && rt.fanRule !== 'fan-out') used.add(`${t.assetId}|${t.hop.in}`);
    }
    return used;
  }

  // BFS from `from`'s outputs to `to`'s inputs, passing only through switches
  TP.findPath = (fromId, toId, sid) => {
    const used = usedPorts(sid);
    const q = [{ id: fromId, hops: [], conns: [] }];
    const seen = new Set([fromId]);
    while (q.length) {
      const cur = q.shift();
      const a = TP.asset(cur.id);
      for (const op of TP.portsOf(a, 'out')) {
        if (cur.id !== fromId && used.has(`${cur.id}|${op.key}`)) continue;
        for (const c of TP.connections) {
          if (!c.enabled || c.from.assetId !== cur.id || c.from.port !== op.key) continue;
          if (cur.hops.length && cur.hops[cur.hops.length - 1].out !== op.key) continue;
          const next = TP.asset(c.to.assetId);
          if (!next || used.has(`${next.id}|${c.to.port}`) && !TP.rt(next.typeId).isSwitch) continue;
          if (next.id === toId) return { hops: cur.hops, conns: [...cur.conns, c.id], entry: c.to.port, exit: op.key };
          if (!TP.rt(next.typeId).isSwitch || seen.has(next.id)) continue;
          const nextRt = TP.rt(next.typeId);
          if (nextRt.fanRule !== 'fan-out' && used.has(`${next.id}|${c.to.port}`)) continue;
          seen.add(next.id);
          // choose an exit port of the switch that is free and matches; enqueue one entry per free out (first free wins in BFS order)
          for (const o of TP.portsOf(next, 'out')) {
            if (used.has(`${next.id}|${o.key}`) || o.name !== c.to.port.split(':')[1]) continue;
            if (!TP.connections.some((x) => x.enabled && x.from.assetId === next.id && x.from.port === o.key)) continue;
            q.push({ id: next.id, hops: [...cur.hops, { assetId: next.id, in: c.to.port, out: o.key }], conns: [...cur.conns, c.id] });
          }
        }
      }
    }
    return null;
  };

  TP.resolve = (strategy) => {
    const sid = strategy.id;
    const trace = strategy.steps.map(() => ({ accepted: [], rejected: [], unreachable: [] }));
    let deepest = -1;
    const note = (i, kind, v) => {
      if (i > deepest) { deepest = i; trace.forEach((t, j) => j >= i && (t.accepted = [], t.rejected = [], t.unreachable = [])); }
      if (i !== deepest) return;
      const list = trace[i][kind];
      if (!list.some((x) => (x.assetId || x) === (v.assetId || v))) list.push(v);
    };

    function go(i, prev, picked, conns, hops) {
      if (i === strategy.steps.length) return { picked, conns, hops };
      const step = strategy.steps[i];
      const rt = TP.rt(step.resourceTypeId);
      for (const a of TP.assets.filter((x) => x.typeId === rt.id)) {
        const why = TP.accepts(a, rt, step.config, sid);
        if (why) { note(i, 'rejected', { assetId: a.id, reason: why }); continue; }
        let seg = { hops: [], conns: [] };
        if (prev) {
          seg = TP.findPath(prev.id, a.id, sid);
          if (!seg) { note(i, 'unreachable', a.id); continue; }
        }
        note(i, 'accepted', a.id);
        const r = go(i + 1, a, [...picked, { assetId: a.id, entry: seg.entry || null, exitFromPrev: seg.exit || null, via: seg.hops }], [...conns, ...seg.conns], [...hops, ...seg.hops]);
        if (r) return r;
      }
      return null;
    }
    const found = go(0, null, [], [], []);
    TP.releaseStrategy(sid);
    const at = TP.clock;
    if (!found) {
      const i = Math.max(deepest, 0), step = strategy.steps[i], t = trace[i];
      const rt = step && TP.rt(step.resourceTypeId);
      const total = rt ? TP.assets.filter((x) => x.typeId === rt.id).length : 0;
      const parts = [];
      if (!strategy.steps.length) parts.push('This strategy has no steps.');
      else {
        parts.push(`Step ${i + 1} (${rt.name}): ${t.accepted.length + t.unreachable.length} of ${total} candidates accept this tasking configuration` + (t.unreachable.length ? `, but none is reachable through switches from the previous allocation (${t.unreachable.join(', ')}).` : '.'));
        if (t.rejected.length && !t.unreachable.length) parts.push(`${t.rejected.length} rejected.`);
      }
      strategy.result = { status: 'UNSAT', at, stepIndex: i, message: parts.join(' '), rejected: t.rejected, unreachable: t.unreachable, steps: [], hops: [], connectionIds: [] };
      strategy.stale = false;
      TP.emit('strategies');
      return strategy.result;
    }
    // commit: one CONFIGURE/RECONFIGURE event per allocated asset + per switch hop
    const steps = found.picked.map((p, i) => {
      const step = strategy.steps[i], rt = TP.rt(step.resourceTypeId);
      const next = found.picked[i + 1];
      const inKey = p.entry; const outKey = next ? next.exitFromPrev : null;
      const live = { ...step.config };
      if (inKey) live.inputPort = inKey.split(':').slice(1).join(':');
      if (outKey) live.outputPort = outKey.split(':').slice(1).join(':');
      if (!inKey && !outKey) { /* lone step */ }
      TP.addEvent({ assetId: p.assetId, strategyId: sid, stepIndex: i, kind: 'CONFIGURE', liveConfiguration: live, hop: { in: inKey, out: outKey } });
      return { assetId: p.assetId, liveConfiguration: live, hop: { in: inKey, out: outKey }, via: p.via };
    });
    for (const h of found.hops) {
      TP.addEvent({ assetId: h.assetId, strategyId: sid, stepIndex: null, kind: 'CONFIGURE', liveConfiguration: { route: { in: h.in.split(':').slice(1).join(':'), out: h.out.split(':').slice(1).join(':') } }, hop: { in: h.in, out: h.out } });
    }
    strategy.result = { status: 'ALLOCATED', at, steps, hops: found.hops, connectionIds: found.conns };
    strategy.stale = false;
    TP.emit('strategies'); TP.emit('events');
    return strategy.result;
  };

  /* ---------------------------------------------------------------- seed */
  TP.seed = () => {
    TP.assets = []; TP.connections = []; TP.strategies = []; TP.events = []; seq = 1000;
    TP.clock = Date.parse('2026-12-04T08:12:00Z');
    const A = (id, typeId, extra = {}) => TP.assets.push({ id, name: id, typeId, status: 'ready', attrs: {}, ...extra });
    const C = (fa, fp, ta, tp) => TP.connections.push({ id: `c-${fa}-${ta}`, from: { assetId: fa, port: `out:${fp}` }, to: { assetId: ta, port: `in:${tp}` }, enabled: true, pending: false });

    for (let i = 1; i <= 8; i++) A(`src-0${i}`, 'wave-source', i === 7 ? { status: 'degraded' } : {});
    A('wsw-A', 'wave-switch');
    for (let i = 1; i <= 6; i++) A(`cnv-0${i}`, 'wave-digital', { attrs: { supportedRates: i >= 5 ? '10G, 25G, 100G' : '10G, 25G', site: 'DC1' } });
    A('dsw-A', 'digital-switch');
    for (let i = 1; i <= 8; i++) A(`snk-0${i}`, 'digital-sink');
    A('lab-src', 'wave-source'); A('lab-cnv', 'wave-digital', { attrs: { supportedRates: '10G', site: 'Lab' } }); A('lab-snk', 'digital-sink');

    for (let i = 1; i <= 8; i++) C(`src-0${i}`, 'wave:0', 'wsw-A', `wave:${i - 1}`);
    for (let i = 1; i <= 4; i++) C('wsw-A', `wave:${i - 1}`, `cnv-0${i}`, 'wave:0');
    C('cnv-01', 'digital:0', 'dsw-A', 'digital:0');
    for (let i = 1; i <= 4; i++) C('dsw-A', `digital:${i - 1}`, `snk-0${i}`, 'digital:0');
    C('cnv-02', 'digital:0', 'snk-05', 'digital:0');
    C('cnv-03', 'digital:0', 'snk-06', 'digital:0');
    C('cnv-04', 'digital:0', 'snk-07', 'digital:0');
    C('lab-src', 'wave:0', 'lab-cnv', 'wave:0'); C('lab-cnv', 'digital:0', 'lab-snk', 'digital:0');

    const S = (id, name, description, steps) => TP.strategies.push({ id, name, description, steps: steps.map((s, i) => ({ id: `${id}-st${i}`, ...s })), result: null, stale: false });
    S('s-a', 'Studio A feed', 'Primary programme feed into Studio A.', [
      { resourceTypeId: 'wave-source', config: { wavelength: '1550', powerDbm: -3 } },
      { resourceTypeId: 'wave-digital', config: { rate: '10G', fec: true } },
      { resourceTypeId: 'digital-sink', config: { key: 'studio-a', qos: 'gold' } }]);
    S('s-b', 'Studio B feed', 'Same wavelength as Studio A, so it may share the source.', [
      { resourceTypeId: 'wave-source', config: { wavelength: '1550', powerDbm: -3 } },
      { resourceTypeId: 'wave-digital', config: { rate: '25G', fec: true } },
      { resourceTypeId: 'digital-sink', config: { key: 'studio-b', qos: 'silver' } }]);
    S('s-c', 'Archive 100G capture', 'Needs a 100G-capable converter. cnv-05 and cnv-06 qualify but are not wired in yet.', [
      { resourceTypeId: 'wave-source', config: { wavelength: '1625', powerDbm: 0 } },
      { resourceTypeId: 'wave-digital', config: { rate: '100G', fec: true } },
      { resourceTypeId: 'digital-sink', config: { key: 'archive', qos: 'bronze' } }]);
    S('s-d', 'Lab loopback', 'Short 10G capture on a spare source.', [
      { resourceTypeId: 'wave-source', config: { wavelength: '1310', powerDbm: -6 } },
      { resourceTypeId: 'wave-digital', config: { rate: '10G', fec: false } },
      { resourceTypeId: 'digital-sink', config: { key: 'lab', qos: 'bronze' } }]);
    S('s-e', 'Overflow test', 'Not resolved yet. Press Resolve.', [
      { resourceTypeId: 'wave-source', config: { wavelength: '1550', powerDbm: -3 } },
      { resourceTypeId: 'digital-sink', config: { key: 'overflow', qos: 'silver' } }]);
    ['s-a', 's-b', 's-c', 's-d'].forEach((id) => TP.resolve(TP.strategy(id)));
    TP.emit('seed');
  };
  TP.seed();
})();
