/* tiny DOM + UI helpers shared by all screens */
(function () {
  const h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked') e[k] = v;
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(9)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
    return e;
  };
  const UI = (window.UI = { h });

  UI.swatch = (rt) => h('span', { class: 'sw-type', style: { background: TP.typeColor(rt) } });
  UI.statusChip = (s) => h('span', { class: 'chip ' + (s === 'ready' ? 'ok' : s === 'degraded' ? 'bad' : '') }, h('span', { class: 'dot', style: { background: 'currentColor' } }), s);
  UI.stratChip = (s) => {
    const r = s.result;
    if (!r) return h('span', { class: 'chip' }, 'DRAFT');
    if (s.stale) return h('span', { class: 'chip warn' }, 'STALE · re-resolve');
    return h('span', { class: 'chip ' + (r.status === 'ALLOCATED' ? 'ok' : 'bad') }, r.status);
  };
  UI.time = (ts) => new Date(ts).toISOString().slice(11, 19) + 'Z';
  UI.json = (o) => h('pre', { class: 'json' }, JSON.stringify(o, null, 2));
  UI.cfgSummary = (cfg) => Object.entries(cfg || {}).map(([k, v]) => `${k}=${v}`).join(' · ');

  /* toasts */
  const toasts = () => document.getElementById('toasts');
  UI.toast = (msg, o = {}) => {
    const t = h('div', { class: 'toast ' + (o.kind || '') }, msg, o.action && h('button', { onclick: () => { o.action.fn(); t.remove(); } }, o.action.label));
    toasts().append(t); setTimeout(() => t.remove(), o.ms || 4200);
  };

  /* drawer / modal */
  const layer = (cls, content, onclose) => {
    const s = h('div', { class: 'scrim ' + cls, onmousedown: (e) => e.target === s && close() }, content);
    const close = () => { s.remove(); onclose && onclose(); document.removeEventListener('keydown', esc); };
    const esc = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', esc); document.body.append(s);
    return close;
  };
  UI.drawer = ({ title, body, footer }) => {
    let close;
    const el = h('div', { class: 'drawer' }, h('header', {}, h('h2', {}, title), h('button', { class: 'btn ghost icon', 'aria-label': 'Close', onclick: () => close() }, '✕')), h('div', { class: 'body' }, body), footer && h('footer', {}, footer(() => close())));
    close = layer('', el); return close;
  };
  UI.modal = ({ title, body, footer }) => {
    let close;
    const el = h('div', { class: 'modal' }, h('header', {}, h('h2', {}, title), h('button', { class: 'btn ghost icon', 'aria-label': 'Close', onclick: () => close() }, '✕')), h('div', { class: 'body' }, body), footer && h('footer', {}, footer(() => close())));
    close = layer('center', el); return close;
  };
  UI.confirm = ({ title, body, confirm = 'Delete', danger = true, onConfirm }) =>
    UI.modal({ title, body, footer: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn ' + (danger ? 'danger solid' : 'primary'), onclick: () => { close(); onConfirm(); } }, confirm)] });

  /* form field for one resource-type schema entry */
  UI.schemaField = (f, cfg, onchange) => {
    const set = (v) => { cfg[f.key] = v; onchange && onchange(); };
    let input;
    if (f.type === 'enum') input = h('select', { onchange: (e) => set(e.target.value) }, f.options.map((o) => h('option', { value: o, selected: String(cfg[f.key]) === o }, o + (f.unit ? ' ' + f.unit : ''))));
    else if (f.type === 'bool') input = h('select', { onchange: (e) => set(e.target.value === 'true') }, [true, false].map((o) => h('option', { value: String(o), selected: !!cfg[f.key] === o }, o ? 'enabled' : 'disabled')));
    else if (f.type === 'number') input = h('input', { type: 'number', value: cfg[f.key] ?? '', oninput: (e) => set(e.target.value === '' ? '' : Number(e.target.value)) });
    else input = h('input', { type: 'text', value: cfg[f.key] ?? '', oninput: (e) => set(e.target.value) });
    return h('div', { class: 'field' }, h('label', {}, f.label + (f.unit && f.type === 'number' ? ` (${f.unit})` : '')), input);
  };
  UI.defaultCfg = (rt) => Object.fromEntries(rt.schema.map((f) => [f.key, f.default]));

  UI.assetLabel = (id) => { const a = TP.asset(id); return a ? a.name : id + ' (deleted)'; };
  UI.assetLink = (id, extra) => h('button', { class: 'link', onclick: () => APP.showOnTopology(id) }, UI.assetLabel(id), extra);
})();
