/* A stand-in for canvas-graph, for mockup purposes only. (v2: group labels sized for the screen, maintenance dot)
 *
 * It imitates the *behaviour* of canvas-graph (see /Users/jxhui/Developer/canvas-graph/README.md):
 *   - 2D canvas, three levels of detail by zoom: group blocks + pipes -> tiles -> cards with named ports
 *   - layers left-to-right by longest path, grouped by type, unconnected assets gathered in one block
 *   - gestures are *intents*: it never edits data, it calls onConnectRequest / onDisconnectRequest and
 *     draws a pending wire until the host's promise settles (pending = faded + dashed)
 *   - one selection model: asset | connection | group | pipe
 * Replace this file with <GraphCanvas> in the Ember app; the callbacks below map 1:1 onto its args.
 */
(function () {
  const CARD_W = 172, HEAD = 36, PORT_H = 17, GAP = 46, PAD = 34, GHEAD = 30, LAYER_GAP = 300, COMP_GAP = 120;
  const MODE_TILE = 0.32, MODE_CARD = 0.75;

  class GraphCanvas {
    constructor(el, cb) {
      this.el = el; this.cb = cb || {};
      this.cv = document.createElement('canvas');
      this.cv.className = 'gc-canvas';
      el.append(this.cv);
      this.ctx = this.cv.getContext('2d');
      this.s = 0.6; this.tx = 40; this.ty = 40;
      this.nodes = new Map(); this.groups = []; this.pipes = []; this.wires = [];
      this.sel = null; this.hover = null; this.overlay = null; this.highlight = new Set();
      this.drag = null; this.t0 = performance.now(); this.dirty = true; this.sig = '';
      this.assets = []; this.conns = [];
      new ResizeObserver(() => this.resize()).observe(el);
      this.bind();
      const loop = (t) => { if ((this.dirty || this.anim || this.hasPending || (this.sel && this.sel.kind === 'asset' && this.mode() !== 'group')) && this.el.isConnected) { this.dirty = false; try { this.draw(t); } catch (e) { console.error(e); } } requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }

    /* ------------------------------------------------------------ data + layout */
    setData(assets, conns) {
      this.assets = assets; this.conns = conns;
      const sig = assets.map((a) => a.id + a.typeId).join() + '|' + conns.map((c) => c.id).join();
      if (sig !== this.sig) { const first = !this.sig; this.sig = sig; this.layout(); if (first) this.fit(false); }
      else this.relink();
      this.hasPending = conns.some((c) => c.pending);
      if (this.sel && !this.exists(this.sel)) this.select(null);
      this.invalidate();
    }
    exists(sel) {
      if (sel.kind === 'asset') return this.nodes.has(sel.id);
      if (sel.kind === 'conn') return this.conns.some((c) => c.id === sel.id);
      if (sel.kind === 'group') return this.groups.some((g) => g.key === sel.key);
      return true;
    }
    relink() { this.buildWires(); }

    layout() {
      const assets = this.assets, conns = this.conns;
      const byId = new Map(assets.map((a) => [a.id, a]));
      const parent = new Map(assets.map((a) => [a.id, a.id]));
      const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
      for (const c of conns) if (byId.has(c.from.assetId) && byId.has(c.to.assetId)) parent.set(find(c.from.assetId), find(c.to.assetId));
      const comps = new Map();
      for (const a of assets) { const r = find(a.id); (comps.get(r) || comps.set(r, []).get(r)).push(a); }
      const pipelines = [], loose = [];
      for (const list of comps.values()) (list.length > 1 ? pipelines : loose).push(...(list.length > 1 ? [list] : list));
      pipelines.sort((a, b) => b.length - a.length);

      this.nodes = new Map(); this.groups = [];
      let y = 0, ci = 0;
      const cardH = (a) => HEAD + Math.max(TP.portsOf(a, 'in').length, TP.portsOf(a, 'out').length, 1) * PORT_H + 8;
      const placeGroup = (key, typeId, list, gx, gy, label) => {
        const n = list.length, cols = n > 6 ? Math.ceil(Math.sqrt(n)) : 1, rows = Math.ceil(n / cols);
        const ch = Math.max(...list.map(cardH));
        list.forEach((a, i) => {
          this.nodes.set(a.id, { a, rt: TP.rt(a.typeId), x: gx + PAD + (i % cols) * (CARD_W + GAP), y: gy + GHEAD + PAD / 2 + Math.floor(i / cols) * (ch + GAP), w: CARD_W, h: cardH(a), key });
        });
        const g = { key, typeId, label, ids: list.map((a) => a.id), x: gx, y: gy, w: cols * (CARD_W + GAP) - GAP + PAD * 2, h: GHEAD + PAD / 2 + rows * (ch + GAP) - GAP + PAD };
        this.groups.push(g); return g;
      };
      const groupSize = (list) => { const n = list.length, cols = n > 6 ? Math.ceil(Math.sqrt(n)) : 1, rows = Math.ceil(n / cols); const ch = Math.max(...list.map(cardH)); return { w: cols * (CARD_W + GAP) - GAP + PAD * 2, h: GHEAD + PAD / 2 + rows * (ch + GAP) - GAP + PAD }; };

      for (const comp of pipelines) {
        const ids = new Set(comp.map((a) => a.id)), layer = new Map(comp.map((a) => [a.id, 0]));
        for (let it = 0; it < comp.length; it++) {
          let ch = false;
          for (const c of conns) if (ids.has(c.from.assetId) && ids.has(c.to.assetId)) {
            const v = layer.get(c.from.assetId) + 1;
            if (v > layer.get(c.to.assetId) && v < comp.length) { layer.set(c.to.assetId, v); ch = true; }
          }
          if (!ch) break;
        }
        const nLayers = Math.max(...layer.values()) + 1;
        const cols = [];
        for (let L = 0; L < nLayers; L++) {
          const inL = comp.filter((a) => layer.get(a.id) === L), types = [];
          inL.forEach((a) => !types.includes(a.typeId) && types.push(a.typeId));
          const gs = types.map((t) => { const list = inL.filter((a) => a.typeId === t); return { t, list, ...groupSize(list) }; });
          cols.push({ L, gs, w: Math.max(...gs.map((g) => g.w)), h: gs.reduce((s, g) => s + g.h, 0) + (gs.length - 1) * GAP * 2 });
        }
        const H = Math.max(...cols.map((c) => c.h));
        let x = 0;
        for (const col of cols) {
          let gy = y + (H - col.h) / 2;
          for (const g of col.gs) { placeGroup(`${ci}:${col.L}:${g.t}`, g.t, g.list, x + (col.w - g.w) / 2, gy); gy += g.h + GAP * 2; }
          x += col.w + LAYER_GAP;
        }
        y += H + COMP_GAP; ci++;
      }
      // pack connected components into rows instead of one tall column
      if (pipelines.length > 1) {
        const comps = [];
        for (const g of this.groups) { const ci = +g.key.split(':')[0]; (comps[ci] = comps[ci] || []).push(g); }
        const bb = comps.map((gs) => { const x0 = Math.min(...gs.map((g) => g.x)), y0 = Math.min(...gs.map((g) => g.y)); return { gs, x0, y0, w: Math.max(...gs.map((g) => g.x + g.w)) - x0, h: Math.max(...gs.map((g) => g.y + g.h)) - y0 }; });
        const mw0 = 0, mw = Math.max(...bb.map((b) => b.w)), mh = Math.max(...bb.map((b) => b.h)), VW = this.W > 100 ? this.W : 1600, VH = this.H > 100 ? this.H : 840;
        let best = 1, bestS = 0;
        for (let k = 1; k <= bb.length; k++) { const rows = Math.ceil(bb.length / k), sc = Math.min(VW / (k * mw + (k - 1) * COMP_GAP * 1.6), VH / (rows * mh + (rows - 1) * COMP_GAP)); if (sc > bestS) { bestS = sc; best = k; } }
        const rowW = best * mw + (best - 1) * COMP_GAP * 1.6 + 1;
        let cx = 0, cy = 0, rowH = 0;
        for (const b of bb) {
          if (cx > 0 && cx + b.w > rowW) { cx = 0; cy += rowH + COMP_GAP; rowH = 0; }
          const dx = cx - b.x0, dy = cy - b.y0;
          for (const g of b.gs) { g.x += dx; g.y += dy; for (const id of g.ids) { const n = this.nodes.get(id); n.x += dx; n.y += dy; } }
          cx += b.w + COMP_GAP * 1.6; rowH = Math.max(rowH, b.h);
        }
        y = cy + rowH + COMP_GAP;
      }
      if (loose.length) {
        const types = []; loose.forEach((a) => !types.includes(a.typeId) && types.push(a.typeId));
        let x = 0, hmax = 0; const startY = y + 34;
        for (const t of types) { const g = placeGroup(`u:${t}`, t, loose.filter((a) => a.typeId === t), x, startY); x += g.w + GAP; hmax = Math.max(hmax, g.h); }
        this.looseFrame = { x: -10, y: y + 4, w: x - GAP + 20, h: hmax + 44, n: loose.length };
      } else this.looseFrame = null;
      this.buildWires();
    }

    portPos(id, key) {
      const n = this.nodes.get(id); if (!n) return null;
      const dir = key.split(':')[0], list = TP.portsOf(n.a, dir), i = list.findIndex((p) => p.key === key);
      return { x: dir === 'in' ? n.x : n.x + n.w, y: n.y + HEAD + i * PORT_H + PORT_H / 2 + 2, dir, i };
    }
    buildWires() {
      this.wires = [];
      for (const c of this.conns) {
        const a = this.portPos(c.from.assetId, c.from.port), b = this.portPos(c.to.assetId, c.to.port);
        if (!a || !b) continue;
        const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
        this.wires.push({ c, a, b, c1: { x: a.x + dx, y: a.y }, c2: { x: b.x - dx, y: b.y } });
      }
      const m = new Map();
      for (const c of this.conns) {
        const f = this.nodes.get(c.from.assetId), t = this.nodes.get(c.to.assetId); if (!f || !t || f.key === t.key) continue;
        const k = f.key + '>' + t.key; const e = m.get(k) || m.set(k, { from: f.key, to: t.key, n: 0, off: 0, pending: 0, ids: [] }).get(k);
        e.n++; e.ids.push(c.id); if (!c.enabled) e.off++; if (c.pending) e.pending++;
      }
      this.pipes = [...m.values()];
    }
    group(key) { return this.groups.find((g) => g.key === key); }

    /* ------------------------------------------------------------ camera */
    resize() {
      const r = this.el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.W = r.width; this.H = r.height; this.dpr = dpr;
      this.cv.width = Math.max(1, r.width * dpr); this.cv.height = Math.max(1, r.height * dpr);
      this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px';
      this.invalidate();
    }
    invalidate() { this.dirty = true; this.cb.onView && this.cb.onView(this.s, this.mode()); }
    mode() { return this.s < MODE_TILE ? 'group' : this.s < MODE_CARD ? 'tile' : 'card'; }
    bounds(ids) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const add = (x, y, w, h) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); };
      if (ids) ids.forEach((id) => { const n = this.nodes.get(id); n && add(n.x, n.y, n.w, n.h); });
      else { this.groups.forEach((g) => add(g.x, g.y, g.w, g.h)); if (this.looseFrame) add(this.looseFrame.x, this.looseFrame.y, this.looseFrame.w, this.looseFrame.h); }
      return x0 > x1 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    fit(animate = true, ids) {
      if (!this.W) this.resize();
      const b = this.bounds(ids); if (!b) return;
      if (this.W < 120 || this.H < 120) return; const pad = 50, s = Math.max(0.05, Math.min((this.W - pad * 2) / b.w, (this.H - pad * 2) / b.h, ids ? 1.1 : 1.4));
      this.cam(s, this.W / 2 - (b.x + b.w / 2) * s, this.H / 2 - (b.y + b.h / 2) * s, animate);
    }
    focus(id, scale = 1) {
      const n = this.nodes.get(id); if (!n) return;
      const s = Math.max(this.s, scale);
      this.cam(s, this.W / 2 - (n.x + n.w / 2) * s, this.H / 2 - (n.y + n.h / 2) * s, true);
    }
    zoomBy(f, cx = this.W / 2, cy = this.H / 2) {
      const s = Math.min(3, Math.max(0.08, this.s * f)), k = s / this.s;
      this.cam(s, cx - (cx - this.tx) * k, cy - (cy - this.ty) * k, false);
    }
    cam(s, tx, ty, animate) {
      if (!animate) { this.s = s; this.tx = tx; this.ty = ty; this.invalidate(); return; }
      const f = { s: this.s, tx: this.tx, ty: this.ty }, t0 = performance.now();
      this.anim = true;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - k, 3);
        this.s = f.s + (s - f.s) * e; this.tx = f.tx + (tx - f.tx) * e; this.ty = f.ty + (ty - f.ty) * e;
        this.cb.onView && this.cb.onView(this.s, this.mode());
        if (k < 1) requestAnimationFrame(step); else this.anim = false;
        this.dirty = true;
      };
      requestAnimationFrame(step);
    }
    toWorld(px, py) { return { x: (px - this.tx) / this.s, y: (py - this.ty) / this.s }; }

    /* ------------------------------------------------------------ external state */
    select(sel) { this.sel = sel; this.cb.onSelect && this.cb.onSelect(sel); this.invalidate(); }
    setSelection(sel) { this.sel = sel; this.invalidate(); }
    setOverlay(o) { this.overlay = o; this.invalidate(); }
    setHighlight(ids) { this.highlight = new Set(ids); this.invalidate(); }

    /* ------------------------------------------------------------ interaction */
    bind() {
      const cv = this.cv;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = pos(e); this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y); }, { passive: false });
      cv.addEventListener('dblclick', (e) => { const p = pos(e); this.zoomBy(1.8, p.x, p.y); });
      cv.addEventListener('pointerdown', (e) => {
        cv.setPointerCapture(e.pointerId); const p = pos(e), hit = this.hit(p.x, p.y);
        this.drag = hit.port && this.mode() !== 'group' ? { kind: 'connect', from: hit.port, p, snap: null, bad: null } : { kind: 'pan', sx: p.x, sy: p.y, tx: this.tx, ty: this.ty, moved: false, hit };
        cv.style.cursor = 'grabbing'; this.invalidate();
      });
      cv.addEventListener('pointermove', (e) => {
        const p = pos(e), d = this.drag;
        if (!d) {
          const hit = this.hit(p.x, p.y), k = JSON.stringify([hit.port && hit.port.key, hit.port && hit.port.assetId, hit.asset, hit.wire, hit.group, hit.pipe]);
          if (k !== this.hk) { this.hk = k; this.hover = hit; this.invalidate(); }
          cv.style.cursor = hit.port && this.mode() !== 'group' ? 'crosshair' : hit.asset || hit.wire || hit.group || hit.pipe ? 'pointer' : 'grab';
          return;
        }
        if (d.kind === 'pan') {
          if (Math.hypot(p.x - d.sx, p.y - d.sy) > 3) d.moved = true;
          if (d.moved) { this.tx = d.tx + p.x - d.sx; this.ty = d.ty + p.y - d.sy; this.invalidate(); }
        } else { d.p = p; this.updateSnap(d); this.invalidate(); }
      });
      cv.addEventListener('pointerup', (e) => {
        const d = this.drag; this.drag = null; cv.style.cursor = 'grab'; if (!d) return;
        if (d.kind === 'connect') {
          if (d.snap) {
            const a = d.from.dir === 'out' ? d.from : d.snap, b = d.from.dir === 'out' ? d.snap : d.from;
            this.cb.onConnectRequest && this.cb.onConnectRequest({ from: { assetId: a.assetId, port: a.key }, to: { assetId: b.assetId, port: b.key }, source: 'port-drag' });
          } else if (d.bad) this.cb.onReject && this.cb.onReject(d.bad);
        } else if (!d.moved) {
          const h = d.hit;
          this.select(h.asset ? { kind: 'asset', id: h.asset } : h.wire ? { kind: 'conn', id: h.wire } : h.group ? { kind: 'group', key: h.group } : h.pipe ? { kind: 'pipe', from: h.pipe.from, to: h.pipe.to } : null);
        }
        this.invalidate();
      });
      cv.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.hk = ''; this.invalidate(); } });
    }

    // what is under (px,py)
    hit(px, py) {
      const w = this.toWorld(px, py), m = this.mode(), r = {};
      if (m === 'group') {
        for (const g of this.groups) if (w.x >= g.x && w.x <= g.x + g.w && w.y >= g.y && w.y <= g.y + g.h) r.group = g.key;
        for (const p of this.pipes) { if (this.pipeDist(p, w) * this.s < 7) { r.pipe = { from: p.from, to: p.to }; r.group = null; } }
        return r;
      }
      for (const n of this.nodes.values()) {
        if (m !== 'group') for (const dir of ['in', 'out']) TP.portsOf(n.a, dir).forEach((pt, i) => {
          const x = dir === 'in' ? n.x : n.x + n.w, y = n.y + HEAD + i * PORT_H + PORT_H / 2 + 2;
          if (Math.hypot(w.x - x, w.y - y) * this.s < 9) r.port = { ...pt, assetId: n.a.id, x, y };
        });
        if (w.x >= n.x && w.x <= n.x + n.w && w.y >= n.y && w.y <= n.y + n.h) r.asset = n.a.id;
      }
      if (r.port) return r;
      if (!r.asset) {
        for (const wr of this.wires) if (this.wireDist(wr, w) * this.s < 6) { r.wire = wr.c.id; break; }
        if (!r.wire) for (const g of this.groups) if (w.x >= g.x && w.x <= g.x + g.w && w.y >= g.y && w.y <= g.y + GHEAD) r.group = g.key;
      }
      return r;
    }
    bez(wr, t) {
      const u = 1 - t, a = wr.a, b = wr.b, c1 = wr.c1, c2 = wr.c2;
      return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y };
    }
    wireDist(wr, w) { let d = 1e9; for (let i = 0; i <= 24; i++) { const p = this.bez(wr, i / 24); d = Math.min(d, Math.hypot(p.x - w.x, p.y - w.y)); } return d; }
    pipeGeom(p) {
      const f = this.group(p.from), t = this.group(p.to); if (!f || !t) return null;
      const a = { x: f.x + f.w, y: f.y + f.h / 2 }, b = { x: t.x, y: t.y + t.h / 2 }, dx = Math.max(50, Math.abs(b.x - a.x) / 2);
      return { a, b, c1: { x: a.x + dx, y: a.y }, c2: { x: b.x - dx, y: b.y } };
    }
    pipeDist(p, w) { const g = this.pipeGeom(p); if (!g) return 1e9; let d = 1e9; for (let i = 0; i <= 24; i++) { const q = this.bez(g, i / 24); d = Math.min(d, Math.hypot(q.x - w.x, q.y - w.y)); } return d; }

    // port-drag snapping: nearest valid opposite port within the magnet radius
    updateSnap(d) {
      d.snap = null; d.bad = null;
      const w = this.toWorld(d.p.x, d.p.y), from = d.from, R = 70 / this.s;
      let best = null, bd = 1e9;
      for (const n of this.nodes.values()) {
        if (n.a.id === from.assetId) continue;
        for (const dir of ['in', 'out']) TP.portsOf(n.a, dir).forEach((pt, i) => {
          const x = dir === 'in' ? n.x : n.x + n.w, y = n.y + HEAD + i * PORT_H + PORT_H / 2 + 2, dist = Math.hypot(w.x - x, w.y - y);
          if (dist > R) return;
          const cand = { ...pt, assetId: n.a.id, x, y }, why = this.canConnect(from, cand);
          if (why === true) { if (dist < bd) { bd = dist; best = cand; } }
          else if (dist * this.s < 12) d.bad = why;
        });
      }
      d.snap = best; if (best) d.bad = null;
    }
    canConnect(a, b) {
      if (a.dir === b.dir) return `Connect an output to an input (both are ${a.dir}s)`;
      if (a.name !== b.name) return `Port types differ: ${a.name} ≠ ${b.name}`;
      if (a.assetId === b.assetId) return 'Cannot connect an asset to itself';
      const o = a.dir === 'out' ? a : b, i = a.dir === 'out' ? b : a;
      if (TP.portConns(i.assetId, i.key).length) return `${TP.asset(i.assetId).name} ${TP.portLabel(TP.asset(i.assetId), i.key)} already has a dataflow`;
      if (TP.portConns(o.assetId, o.key).length) return `${TP.asset(o.assetId).name} ${TP.portLabel(TP.asset(o.assetId), o.key)} already has a dataflow`;
      return true;
    }

    /* ------------------------------------------------------------ drawing */
    colors() {
      const cs = getComputedStyle(this.el), v = (n, d) => cs.getPropertyValue(n).trim() || d;
      return { bg: v('--bg', '#f6f7fb'), panel: v('--panel', '#fff'), ink: v('--ink', '#111'), sub: v('--sub', '#667'), line: v('--line', '#ddd'), accent: v('--accent', '#2f6fed'), ok: v('--bound', '#12946b'), bad: v('--failed', '#d8395a'), warn: v('--frontier', '#e2a400'), grid: v('--grid', 'rgba(128,128,160,.12)'), hl: v('--cg-highlight', '#ffffff') };
    }
    draw(t) {
      const { ctx, dpr } = this; if (!this.W) return this.resize();
      const C = (this.C = this.colors()), s = this.s, mode = this.mode(), ov = this.overlay;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);
      this.drawGrid(C);
      ctx.save(); ctx.translate(this.tx, this.ty); ctx.scale(s, s);
      const vis = { x0: -this.tx / s - 40, y0: -this.ty / s - 40, x1: (this.W - this.tx) / s + 40, y1: (this.H - this.ty) / s + 40 };
      const inView = (x, y, w, h) => x + w > vis.x0 && x < vis.x1 && y + h > vis.y0 && y < vis.y1;
      const ovAssets = ov && ov.assets, dimA = (id) => (ovAssets && !ovAssets.has(id) ? 0.2 : 1);
      const selA = this.sel && this.sel.kind === 'asset' ? this.sel.id : null;
      let selN = null, selE = null;
      if (selA && mode !== 'group') {
        selN = new Set([selA]); selE = new Set();
        for (const c of this.conns) if (c.from.assetId === selA || c.to.assetId === selA) { selE.add(c.id); selN.add(c.from.assetId); selN.add(c.to.assetId); }
      }
      const tsec = (t || performance.now()) / 1000;

      // unconnected frame
      if (this.looseFrame) {
        const f = this.looseFrame; ctx.save(); ctx.setLineDash([6 / s, 5 / s]); ctx.strokeStyle = C.sub; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.2 / s;
        this.rr(f.x, f.y, f.w, f.h, 12); ctx.stroke(); ctx.restore();
        this.text(`Unconnected assets · ${f.n}`, f.x + 12, f.y + 18, Math.max(12.5, 12 / this.s), C.sub, 600, 'left');
      }
      // group frames
      for (const g of this.groups) {
        if (!inView(g.x, g.y, g.w, g.h)) continue;
        const rt = TP.rt(g.typeId), col = TP.typeColor(rt), selG = this.sel && this.sel.kind === 'group' && this.sel.key === g.key;
        const ovHas = ov ? g.ids.some((id) => ovAssets.has(id)) : true;
        ctx.save(); ctx.globalAlpha = (ov && !ovHas ? 0.25 : 1) * (selN && !g.ids.some((id) => selN.has(id)) ? 0.35 : 1);
        if (mode === 'group') {
          ctx.fillStyle = col.replace(')', ' / .16)'); this.rr(g.x, g.y, g.w, g.h, 14); ctx.fill();
          ctx.strokeStyle = selG ? C.accent : col.replace(')', ' / .65)'); ctx.lineWidth = (selG ? 3 : 1.6) / s; ctx.stroke();
          const bad = g.ids.filter((id) => this.nodes.get(id).a.status !== 'ready').length;
          const cx = g.x + g.w / 2, cy = g.y + g.h / 2, fs = Math.min(15 / s, g.w / 7.5);
          this.text(rt.name, cx, cy - fs * 0.4, fs, C.ink, 650, 'center');
          this.text(`×${g.ids.length.toLocaleString('en-US')}` + (bad ? `  ·  ${bad} not ready` : ''), cx, cy + fs * 1.05, fs * 0.8, bad ? C.bad : C.sub, 500, 'center');
        } else {
          ctx.fillStyle = col.replace(')', ' / .06)'); this.rr(g.x, g.y, g.w, g.h, 12); ctx.fill();
          ctx.strokeStyle = selG ? C.accent : col.replace(')', ' / .35)'); ctx.lineWidth = (selG ? 2.5 : 1) / s; ctx.stroke();
          this.text(`${rt.name}  ×${g.ids.length}`, g.x + 12, g.y + 17, 12, selG ? C.accent : C.sub, 650, 'left', Math.max(0, g.w - 20));
        }
        ctx.restore();
      }

      // wires / pipes
      if (mode === 'group') {
        for (const p of this.pipes) {
          const g = this.pipeGeom(p); if (!g) continue;
          const on = ov && p.ids.some((id) => ov.conns.has(id)), selP = this.sel && this.sel.kind === 'pipe' && this.sel.from === p.from && this.sel.to === p.to;
          const lw = 3 + Math.log2(p.n + 1) * 2.4, col = TP.typeColor(TP.rt(this.group(p.from).typeId), 52);
          ctx.save(); ctx.globalAlpha = ov && !on ? 0.12 : 0.75; ctx.lineCap = 'round';
          ctx.strokeStyle = selP ? C.accent : on ? ov.color : col; ctx.lineWidth = lw / 1; if (p.pending) ctx.setLineDash([8, 6]);
          ctx.beginPath(); ctx.moveTo(g.a.x, g.a.y); ctx.bezierCurveTo(g.c1.x, g.c1.y, g.c2.x, g.c2.y, g.b.x, g.b.y); ctx.stroke();
          const m = this.bez(g, 0.5); ctx.globalAlpha = ov && !on ? 0.3 : 1; ctx.setLineDash([]);
          const lab = String(p.n), fs = 13 / Math.max(s, 0.001) * Math.min(1, s * 2.2 + 0.35);
          ctx.fillStyle = C.panel; ctx.strokeStyle = C.line; ctx.lineWidth = 1 / s; const w = (lab.length * 8 + 14) / s * 1.1 * Math.min(1, s * 2 + .3) ;
          this.rr(m.x - w / 2, m.y - fs * 0.8, w, fs * 1.6, fs * 0.8); ctx.fill(); ctx.stroke();
          this.text(lab, m.x, m.y + fs * 0.35, fs, C.ink, 650, 'center');
          ctx.restore();
        }
      } else {
        const hovA = this.hover && this.hover.asset, hovW = this.hover && this.hover.wire;
        const path = (wr) => { ctx.beginPath(); ctx.moveTo(wr.a.x, wr.a.y); ctx.bezierCurveTo(wr.c1.x, wr.c1.y, wr.c2.x, wr.c2.y, wr.b.x, wr.b.y); };
        const draw = (wr, pass) => {
          const c = wr.c, from = this.nodes.get(c.from.assetId); if (!from) return;
          const onPath = ov && ov.conns.has(c.id), isSel = this.sel && this.sel.kind === 'conn' && this.sel.id === c.id, picked = selE && selE.has(c.id);
          const hot = hovW === c.id || (!selE && hovA && (c.from.assetId === hovA || c.to.assetId === hovA));
          const top = onPath || isSel || picked || hot;
          if (pass === 0 && top) return; if (pass === 1 && !top) return;
          const minx = Math.min(wr.a.x, wr.b.x), maxx = Math.max(wr.a.x, wr.b.x); if (!inView(minx - 60, Math.min(wr.a.y, wr.b.y) - 60, maxx - minx + 120, Math.abs(wr.a.y - wr.b.y) + 120)) return;
          const base = 2 / s * Math.min(1, Math.max(s, 0.6)), col = TP.typeColor(from.rt, 52);
          let alpha = c.pending ? 0.5 : 0.7;
          if (ov && !onPath) alpha = 0.1;
          if (selE && !picked) alpha = 0.06; // everything not touching the selection fades right back
          if (top) alpha = c.pending ? 0.75 : 1;
          ctx.save(); ctx.lineCap = 'round';
          if (picked || isSel) { ctx.globalAlpha = 0.22; ctx.strokeStyle = col; ctx.lineWidth = base * 5; path(wr); ctx.stroke(); } // glow
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = isSel ? C.ink : onPath && !picked ? ov.color : col;
          ctx.lineWidth = base * (isSel ? 1.9 : onPath ? 2.1 : picked ? 1.7 : hot ? 1.5 : 1);
          if (c.pending) { ctx.setLineDash([7 / s, 6 / s]); ctx.lineDashOffset = -tsec * 25 / s; } else if (!c.enabled) ctx.setLineDash([3 / s, 5 / s]);
          path(wr); ctx.stroke();
          if (picked && !c.pending) { // flowing dashes show direction
            ctx.setLineDash([6 / s, 16 / s]); ctx.lineDashOffset = -tsec * 60 / s;
            ctx.globalAlpha = 0.9; ctx.strokeStyle = C.hl; ctx.lineWidth = base * 0.7; path(wr); ctx.stroke();
          }
          ctx.restore();
        };
        this.wires.forEach((w) => draw(w, 0)); this.wires.forEach((w) => draw(w, 1));
      }

      // assets
      if (mode !== 'group') {
        for (const n of this.nodes.values()) {
          if (!inView(n.x, n.y, n.w, n.h)) continue;
          this.drawAsset(n, mode, C, dimA(n.a.id) * (selN && !selN.has(n.a.id) ? 0.3 : 1), n.a.id === selA, this.hover && this.hover.asset === n.a.id, ov && ovAssets.get(n.a.id));
        }
      }

      // connect drag
      const d = this.drag;
      if (d && d.kind === 'connect') this.drawConnectDrag(d, C);
      ctx.restore();

      // hover port label
      const hp = this.hover && this.hover.port;
      if (hp && !d && mode !== 'group') {
        const lab = `${TP.asset(hp.assetId).name} · ${hp.dir === 'in' ? 'in' : 'out'} ${hp.label}` + (TP.portConns(hp.assetId, hp.key).length ? '' : ' (free)');
        const sx = hp.x * s + this.tx, sy = hp.y * s + this.ty;
        ctx.font = '600 11.5px -apple-system,system-ui,sans-serif'; const w = ctx.measureText(lab).width + 14;
        const x = hp.dir === 'out' ? sx + 12 : sx - 12 - w;
        ctx.fillStyle = C.ink; ctx.globalAlpha = 0.92; this.rrS(x, sy - 11, w, 22, 6); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = C.bg; ctx.textAlign = 'left'; ctx.fillText(lab, x + 7, sy + 4);
      }
      if (d && d.kind === 'connect' && (d.bad || d.snap)) {
        const lab = d.bad || `Release to connect → ${TP.asset(d.snap.assetId).name} ${d.snap.label}`;
        ctx.font = '600 12px -apple-system,system-ui,sans-serif'; const w = ctx.measureText(lab).width + 18;
        ctx.fillStyle = d.bad ? C.bad : C.ok; this.rrS(d.p.x + 14, d.p.y + 14, w, 26, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(lab, d.p.x + 23, d.p.y + 31);
      }
    }

    drawGrid(C) {
      const { ctx } = this, step = 40 * this.s; if (step < 12) return;
      ctx.fillStyle = C.grid; const ox = this.tx % step, oy = this.ty % step;
      for (let x = ox; x < this.W; x += step) for (let y = oy; y < this.H; y += step) ctx.fillRect(x, y, 1.4, 1.4);
    }

    drawAsset(n, mode, C, alpha, selected, hovered, badge) {
      const { ctx } = this, s = this.s, rt = n.rt, a = n.a, col = TP.typeColor(rt), card = mode === 'card';
      const tasks = TP.tasksOf(a.id).length;
      ctx.save(); ctx.globalAlpha = alpha;
      if (selected) { ctx.shadowColor = col; ctx.shadowBlur = 42 * Math.min(1, s * 2); }
      else if (hovered) { ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3; }
      ctx.fillStyle = C.panel; this.rr(n.x, n.y, n.w, n.h, 9); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.fillStyle = col.replace(')', ' / .16)'); ctx.save(); this.rr(n.x, n.y, n.w, n.h, 9); ctx.clip(); ctx.fillRect(n.x, n.y, n.w, HEAD); ctx.fillStyle = col; ctx.fillRect(n.x, n.y, 4, n.h); ctx.restore();
      ctx.strokeStyle = selected ? col : this.highlight.has(a.id) ? C.warn : hovered ? col : C.line; ctx.lineWidth = (selected ? 3.2 : this.highlight.has(a.id) ? 2.6 : 1.2) / s * Math.min(1, s * 1.5 + .2);
      this.rr(n.x, n.y, n.w, n.h, 9); ctx.stroke();
      // title
      const fs = card ? 12.5 : Math.min(15, Math.max(11, 9 / s));
      this.text(a.name, n.x + 14, n.y + (card ? 17 : HEAD / 2 + fs * 0.35), fs, C.ink, 650, 'left', n.w - 40);
      if (card) this.text(rt.name + (tasks ? `  ·  ${tasks} task${tasks > 1 ? 's' : ''}` : ''), n.x + 14, n.y + 30, 10.5, tasks ? C.accent : C.sub, 500, 'left', n.w - 24);
      // status dot
      ctx.fillStyle = a.status === 'ready' ? C.ok : a.status === 'degraded' ? C.bad : a.status === 'maintenance' ? C.warn : C.sub; ctx.beginPath(); ctx.arc(n.x + n.w - 12, n.y + 13, 4.2, 0, 7); ctx.fill();
      // ports
      for (const dir of ['in', 'out']) TP.portsOf(a, dir).forEach((p, i) => {
        const x = dir === 'in' ? n.x : n.x + n.w, y = n.y + HEAD + i * PORT_H + PORT_H / 2 + 2, used = TP.portConns(a.id, p.key).length > 0;
        const drag = this.drag && this.drag.kind === 'connect', valid = drag && this.drag.from.assetId !== a.id && this.canConnect(this.drag.from, { ...p, assetId: a.id }) === true;
        const hov = this.hover && this.hover.port && this.hover.port.assetId === a.id && this.hover.port.key === p.key;
        const r = (valid ? 6.4 : hov ? 6 : 4.6);
        if (selected) { ctx.save(); ctx.globalAlpha = alpha * 0.55; ctx.strokeStyle = col; ctx.lineWidth = 2 / s * Math.min(1, s * 1.5 + .2); ctx.beginPath(); ctx.arc(x, y, 9 + 3 * Math.sin(performance.now() / 200), 0, 7); ctx.stroke(); ctx.restore(); }
        if (valid) { ctx.fillStyle = C.accent; ctx.globalAlpha = alpha * (0.25 + 0.2 * Math.sin(performance.now() / 160)); ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.fill(); ctx.globalAlpha = alpha; }
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
        ctx.fillStyle = used ? TP.typeColor(rt, 52) : C.panel; ctx.fill(); ctx.strokeStyle = valid ? C.accent : TP.typeColor(rt, 52); ctx.lineWidth = 1.8 / s * Math.min(1, s * 1.5 + .2); ctx.stroke();
        if (card) this.text(p.label, dir === 'in' ? x + 11 : x - 11, y + 3.6, 10.5, used ? C.ink : C.sub, 500, dir === 'in' ? 'left' : 'right');
      });
      if (badge) { // strategy overlay badge
        const bx = n.x + n.w / 2, by = n.y - 2, r = 11 / Math.min(1, Math.max(s, .5));
        ctx.globalAlpha = 1; ctx.fillStyle = this.overlay.color; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill();
        this.text(String(badge), bx, by + r * 0.36, r * 1.05, '#fff', 700, 'center');
      }
      ctx.restore();
    }

    drawConnectDrag(d, C) {
      const { ctx } = this, s = this.s, n = this.nodes.get(d.from.assetId), i = TP.portsOf(n.a, d.from.dir).findIndex((p) => p.key === d.from.key);
      const ax = d.from.dir === 'out' ? n.x + n.w : n.x, ay = n.y + HEAD + i * PORT_H + PORT_H / 2 + 2;
      const target = d.snap ? { x: d.snap.x, y: d.snap.y } : this.toWorld(d.p.x, d.p.y), dir = d.from.dir === 'out' ? 1 : -1;
      const dx = Math.max(40, Math.abs(target.x - ax) / 2) * dir;
      ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = d.bad ? C.bad : d.snap ? C.ok : C.accent; ctx.lineWidth = 3 / s * Math.min(1, s * 1.5 + .2);
      if (!d.snap) ctx.setLineDash([8 / s, 6 / s]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.bezierCurveTo(ax + dx, ay, target.x - dx, target.y, target.x, target.y); ctx.stroke();
      if (d.snap) { ctx.fillStyle = C.ok; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(target.x, target.y, 14, 0, 7); ctx.fill(); }
      ctx.restore();
    }

    /* ------------------------------------------------------------ primitives */
    rr(x, y, w, h, r) { const c = this.ctx; c.beginPath(); w = Math.abs(w); h = Math.abs(h); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }
    rrS(x, y, w, h, r) { const c = this.ctx; c.save(); c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.beginPath(); c.roundRect(x, y, Math.abs(w), Math.abs(h), Math.max(0, r)); c.restore(); }
    text(str, x, y, size, color, weight, align, maxW) {
      const c = this.ctx; c.font = `${weight} ${size}px -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif`; c.fillStyle = color; c.textAlign = align;
      if (maxW && c.measureText(str).width > maxW) { while (str.length > 1 && c.measureText(str + '…').width > maxW) str = str.slice(0, -1); str += '…'; }
      c.fillText(str, x, y);
    }
  }
  window.GraphCanvas = GraphCanvas;
})();
