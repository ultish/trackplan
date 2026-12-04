/* DOM and UI helpers shared by every screen */
(function () {
  const h = (tag, props, ...kids) => {
    const svgTags = h.svg;
    const e = svgTags ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.setAttribute('class', v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked' || k === 'indeterminate') e[k] = v;
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(9)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
    return e;
  };
  const UI = (window.UI = { h });

  const P = {
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>', plus: '<path d="M8 3v10M3 8h10"/>',
    layers: '<path d="M8 2 14 5 8 8 2 5z"/><path d="M2 8l6 3 6-3"/><path d="M2 11l6 3 6-3"/>',
    cube: '<path d="M8 1.5 14 5v6L8 14.5 2 11V5z"/><path d="M2 5l6 3.5L14 5M8 8.5v6"/>',
    alert: '<path d="M8 2 14.5 13.5h-13z"/><path d="M8 6.5v3.5M8 12v.01"/>', clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    share: '<circle cx="3.5" cy="8" r="1.8"/><circle cx="12.5" cy="3.5" r="1.8"/><circle cx="12.5" cy="12.5" r="1.8"/><path d="M5 7.2l6-3M5 8.8l6 3"/>',
    book: '<path d="M3 2.5h8a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2z"/><path d="M3 11.5a2 2 0 0 1 2-2h8"/>',
    chev: '<path d="M4 6l4 4 4-4"/>', chevr: '<path d="M6 4l4 4-4 4"/>', x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', check: '<path d="M3 8.5 6.5 12 13 4.5"/>',
    filter: '<path d="M2 3.5h12L9.5 9v4l-3 1.5V9z"/>', link: '<path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8"/>',
    dots: '<circle cx="3.5" cy="8" r=".9"/><circle cx="8" cy="8" r=".9"/><circle cx="12.5" cy="8" r=".9"/>', fit: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
    up: '<path d="M8 13V3M4 7l4-4 4 4"/>', down: '<path d="M8 3v10M4 9l4 4 4-4"/>', ext: '<path d="M9 3h4v4M13 3 7.5 8.5M11 9.5V13H3V5h3.5"/>',
    play: '<path d="M5 3.5v9l7-4.5z"/>', stop: '<rect x="4" y="4" width="8" height="8" rx="1"/>', trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>',
    sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
    moon: '<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z"/>', tv: '<rect x="1.5" y="3" width="13" height="8.5" rx="1.5"/><path d="M5.5 14h5"/>',
    unlink: '<path d="M6.5 9.5 9.5 6.5M4 7.5l-1 1a2.5 2.5 0 0 0 3.5 3.5l1-1M12 8.5l1-1A2.5 2.5 0 0 0 9.5 4l-1 1"/>',
  };
  UI.ic = (name, size = 15) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.5'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true'); s.style.flex = 'none'; s.innerHTML = P[name] || ''; return s; };

  /* vocabulary */
  UI.sq = (rt) => h('i', { class: 'sq', style: { background: TP.typeColor(rt) } });
  UI.tp = (rt, label) => h('span', { class: 'tp' }, UI.sq(rt), label || rt.name);
  UI.seq = (steps) => h('span', { class: 'seq' }, steps.map((s, i) => [i ? h('em', {}, '→') : null, h('span', { class: 'row', style: { gap: '5px' } }, UI.sq(TP.rt(s.resourceTypeId)), TP.rt(s.resourceTypeId).short)]));
  const C = (k) => `var(--${k})`;
  UI.st = (text, k) => h('span', { class: 'st' }, h('i', { class: 'dot', style: { background: C(k) } }), text);
  UI.SK = { Tasked: 'ok', Stale: 'warn', Unsatisfied: 'bad', Draft: 'none', Released: 'none' };
  UI.AK = { ready: 'ok', degraded: 'bad', maintenance: 'warn', offline: 'none' };
  UI.sst = (s) => { const k = TP.sstate(s); return UI.st(k, UI.SK[k]); };
  UI.ast = (a) => UI.st(cap(a.status), UI.AK[a.status]);
  UI.adot = (a) => h('i', { class: 'dot', style: { background: C(UI.AK[a.status]) }, title: a.status });
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  UI.cap = cap;
  UI.n = (x) => Number(x).toLocaleString('en-US');
  const NOW = () => TP.clock;
  UI.when = (ts) => {
    if (!ts) return '—';
    const d = new Date(ts), n = new Date(NOW()), days = Math.floor((Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) / 864e5);
    if (days <= 0) return d.toISOString().slice(11, 16);
    if (days === 1) return 'Yesterday';
    if (days < 6) return d.toUTCString().slice(0, 3);
    return d.toUTCString().slice(8, 11) + ' ' + d.getUTCDate();
  };
  UI.time = (ts) => new Date(ts).toISOString().slice(11, 19);
  UI.ago = (ts) => { const m = Math.round((NOW() - ts) / 60e3); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  UI.cfgText = (rt, cfg) => rt.schema.length ? rt.schema.map((f) => fmtVal(f, cfg?.[f.key])).filter(Boolean).join(' · ') : '';
  const fmtVal = (f, v) => v === undefined || v === '' ? '' : f.type === 'bool' ? `${f.key === 'fec' ? 'FEC' : f.label} ${v ? 'on' : 'off'}` : `${v}${f.unit ? ' ' + f.unit : ''}`;
  UI.fmtVal = fmtVal;
  UI.alink = (id, extra) => { const a = TP.asset(id); return h('a', { href: `#/assets/${id}`, class: 'id', onclick: (e) => e.stopPropagation() }, a ? a.name : id + ' (deleted)', extra); };
  UI.slink = (id) => { const s = TP.strategy(id); return h('a', { href: `#/strategies/${id}`, onclick: (e) => e.stopPropagation(), style: { fontWeight: 500 } }, s ? s.name : id); };

  /* toasts */
  UI.toast = (msg, o = {}) => {
    const t = h('div', { class: 'toast ' + (o.kind || '') }, h('span', {}, msg), o.action && h('button', { onclick: () => { o.action.fn(); t.remove(); } }, o.action.label));
    document.getElementById('toasts').append(t); setTimeout(() => t.remove(), o.ms || 4200);
  };
  // run a write: button shows busy, failures toast
  UI.act = (btn, label, fn, ok) => {
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    return TP.api(label, fn).then((r) => { ok && UI.toast(typeof ok === 'function' ? ok(r) : ok); TP.emit(label); return r; })
      .catch((e) => UI.toast(e.message, { kind: 'bad' }))
      .finally(() => { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } });
  };

  /* modal */
  UI.modal = ({ title, body, footer, width }) => {
    let s;
    const close = () => { s.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => e.key === 'Escape' && close();
    const el = h('div', { class: 'modal', style: width ? { width } : null }, h('header', {}, h('h2', {}, title), h('button', { class: 'btn ghost icon', 'aria-label': 'Close', onclick: close }, UI.ic('x'))), h('div', { class: 'body' }, body), footer && h('footer', {}, footer(close)));
    s = h('div', { class: 'scrim', onmousedown: (e) => e.target === s && close() }, el);
    document.addEventListener('keydown', esc); document.body.append(s);
    return close;
  };
  UI.confirm = ({ title, body, confirm = 'Delete', danger = true, onConfirm }) =>
    UI.modal({ title, body: h('p', {}, body), footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn ' + (danger ? 'pri danger' : 'pri'), style: danger ? { background: 'var(--bad)', borderColor: 'var(--bad)', color: '#fff' } : null, onclick: () => { close(); onConfirm(); } }, confirm)] });

  /* popover anchored under an element */
  UI.popover = (anchor, content) => {
    document.querySelectorAll('.pop').forEach((p) => p.remove());
    const r = anchor.getBoundingClientRect();
    const p = h('div', { class: 'pop', style: { position: 'fixed', top: r.bottom + 6 + 'px', left: Math.max(8, Math.min(innerWidth - 392, r.right - 380)) + 'px' } }, content);
    document.body.append(p);
    const off = (e) => { if (!p.contains(e.target) && e.target !== anchor) { p.remove(); document.removeEventListener('mousedown', off); } };
    setTimeout(() => document.addEventListener('mousedown', off));
    return () => { p.remove(); document.removeEventListener('mousedown', off); };
  };

  /* one field of a resource-type schema; live value shown under it */
  UI.schemaField = (f, cfg, onchange, o = {}) => {
    const set = (v) => { cfg[f.key] = v; onchange && onchange(); };
    const diff = o.was !== undefined && String(o.was) !== String(cfg[f.key]);
    let input;
    const cls = 'in' + (diff ? ' diff' : '');
    if (f.type === 'enum') input = h('select', { class: cls, onchange: (e) => set(e.target.value) }, f.options.map((v) => h('option', { value: v, selected: String(cfg[f.key]) === v }, v + (f.unit ? ' ' + f.unit : ''))));
    else if (f.type === 'bool') input = h('select', { class: cls, onchange: (e) => set(e.target.value === 'true') }, [true, false].map((v) => h('option', { value: String(v), selected: !!cfg[f.key] === v }, v ? 'Enabled' : 'Disabled')));
    else if (f.type === 'number') input = h('input', { class: cls, type: 'number', value: cfg[f.key] ?? '', onchange: (e) => set(e.target.value === '' ? '' : Number(e.target.value)) });
    else input = h('input', { class: cls, type: 'text', value: cfg[f.key] ?? '', onchange: (e) => set(e.target.value) });
    const id = 'f-' + f.key + '-' + Math.random().toString(36).slice(2, 7); input.id = id;
    return h('div', { class: 'f' }, h('label', { for: id }, f.label, f.required && h('span', { class: 'req' }, '*')), input,
      diff ? h('span', { class: 'hint' }, h('span', { class: 'chg' }, 'changed'), ' was ', fmtVal(f, o.was) || 'empty') : null,
      o.live !== undefined ? h('span', { class: 'hint' }, 'Live: ', fmtVal(f, o.live) || '—') : f.hint ? h('span', { class: 'hint' }, f.hint) : null);
  };
  UI.defaultCfg = (rt) => Object.fromEntries(rt.schema.map((f) => [f.key, f.default]));

  /* selection set with checkbox helpers */
  UI.cbx = (on, fn, label) => h('input', { type: 'checkbox', class: 'cb', checked: on, 'aria-label': label || 'Select', onclick: (e) => e.stopPropagation(), onchange: (e) => fn(e.target.checked) });
})();
