/* Screen: Strategies — ordered steps (resource type + tasking configuration), resolve, per-step allocation */
(function () {
  const { h } = UI;
  const S = (APP.views.strategies = {});
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let selId = null, draft = null, dirty = false, resolving = false;
  const nonSwitch = () => TP.resourceTypes.filter((t) => !t.isSwitch);

  APP.openStrategy = (id) => { selId = id; draft = null; APP.go('strategies'); };
  S.init = () => { S.root = document.getElementById('screen-strategies'); S.refresh(); };
  S.onShow = () => S.refresh();

  const load = () => {
    if (selId === '__new') { if (!draft) draft = { id: null, name: 'New strategy', description: '', steps: [{ id: TP.uid('st'), resourceTypeId: 'wave-source', config: UI.defaultCfg(TP.rt('wave-source')) }] }; return; }
    const s = TP.strategy(selId);
    if (!s) { selId = TP.strategies[0] && TP.strategies[0].id; draft = null; return load(); }
    if (!draft || draft.id !== s.id) { draft = clone({ id: s.id, name: s.name, description: s.description, steps: s.steps }); dirty = false; }
  };
  const touch = () => { dirty = true; const b = S.root.querySelector('[data-save]'); if (b) b.disabled = false; const r = S.root.querySelector('[data-revert]'); if (r) r.disabled = false; };

  S.refresh = () => {
    if (!selId && TP.strategies[0]) selId = TP.strategies[0].id;
    load();
    S.root.replaceChildren(h('div', { class: 'strat' }, list(), editor()));
  };

  function list() {
    return h('div', { class: 'slist' },
      h('div', { class: 'row' }, h('h2', { style: { fontSize: '16px', flex: 1 } }, 'Strategies'), h('button', { class: 'btn sm primary', onclick: () => { selId = '__new'; draft = null; dirty = true; S.refresh(); } }, '+ New')),
      TP.strategies.map((s) => h('div', { class: 'sitem' + (s.id === selId ? ' on' : ''), tabindex: 0, onclick: () => { if (s.id !== selId) { selId = s.id; draft = null; S.refresh(); } } },
        h('div', { class: 'row' }, h('b', { style: { flex: 1 } }, s.name), UI.stratChip(s)),
        h('div', { class: 'chain' }, s.steps.map((st, i) => [i > 0 && h('span', { class: 'arr' }, '→'), h('span', { class: 'st' }, UI.swatch(TP.rt(st.resourceTypeId)), TP.rt(st.resourceTypeId).name)])))),
      selId === '__new' && h('div', { class: 'sitem on' }, h('b', {}, draft ? draft.name : 'New strategy'), h('span', { class: 'sub small' }, 'unsaved')),
    );
  }

  function editor() {
    const live = selId === '__new' ? null : TP.strategy(selId), res = live && live.result && !dirty ? live.result : null;
    const okAlloc = res && res.status === 'ALLOCATED' && !live.stale;
    const fails = res && res.status === 'UNSAT' ? res : null;
    const banner = !live ? h('div', { class: 'callout small' }, 'Not saved yet.') : live.stale ? h('div', { class: 'callout warn' }, h('b', {}, 'Stale. '), 'The network changed under this allocation (or the spec was edited). Re-resolve to refresh it.') :
      !live.result ? h('div', { class: 'callout small' }, 'Never resolved. Resolve asks trackplan to allocate assets for each step.') :
      live.result.status === 'ALLOCATED' ? h('div', { class: 'callout ok' }, h('b', {}, 'Allocated '), `at ${UI.time(live.result.at)} · ${live.result.steps.length} assets + ${live.result.hops.length} switch hops configured`) :
      h('div', { class: 'callout bad' }, h('b', {}, 'UNSAT. '), live.result.message);

    const stepEls = [];
    draft.steps.forEach((st, i) => {
      const rt = TP.rt(st.resourceTypeId), alloc = okAlloc && res.steps[i] && !dirty ? res.steps[i] : null, failHere = fails && fails.stepIndex === i;
      const move = (d) => { const j = i + d; if (j < 0 || j >= draft.steps.length) return; [draft.steps[i], draft.steps[j]] = [draft.steps[j], draft.steps[i]]; touch(); S.refresh(); };
      if (i > 0) {
        const via = okAlloc && res.steps[i] ? res.steps[i].via : null;
        stepEls.push(h('div', { class: 'via' }, via && via.length ? ['via ', via.map((x) => h('span', { class: 'chip' }, h('button', { class: 'link', onclick: () => APP.showOnTopology(x.assetId) }, UI.assetLabel(x.assetId)), ` ${x.in.split(':').slice(2).map((n) => +n + 1)} → ${x.out.split(':').slice(2).map((n) => +n + 1)}`)), h('span', { class: 'small' }, 'inserted by trackplan')] : via ? 'direct dataflow' : 'switches are inserted automatically when resolved'));
      }
      stepEls.push(h('div', { class: 'step' + (failHere ? ' fail' : '') },
        h('div', { class: 'step-head' }, h('span', { class: 'step-no' }, i + 1),
          h('select', { style: { maxWidth: '260px' }, 'aria-label': 'Resource type', onchange: (e) => { st.resourceTypeId = e.target.value; st.config = UI.defaultCfg(TP.rt(st.resourceTypeId)); touch(); S.refresh(); } },
            TP.resourceTypes.map((t) => h('option', { value: t.id, selected: t.id === st.resourceTypeId, disabled: t.isSwitch }, t.name + (t.isSwitch ? ' — switch, auto-inserted' : '')))),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn ghost sm icon', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(-1) }, '↑'), h('button', { class: 'btn ghost sm icon', 'aria-label': 'Move down', disabled: i === draft.steps.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { class: 'btn ghost sm icon danger', 'aria-label': 'Remove step', onclick: () => { draft.steps.splice(i, 1); touch(); S.refresh(); } }, '✕')),
        h('div', { class: 'lbl', style: { marginBottom: '6px' } }, 'Tasking configuration'),
        h('div', { class: 'cfg-grid' }, rt.schema.map((f) => UI.schemaField(f, st.config, touch))),
        alloc && h('div', { class: 'alloc' }, h('span', { class: 'chip ok' }, 'allocated'), UI.assetLink(alloc.assetId), h('span', { class: 'sub small' }, 'accepted the configuration → liveConfiguration:'), h('code', { class: 'small' }, JSON.stringify(alloc.liveConfiguration)),
          h('button', { class: 'btn sm ghost', onclick: () => APP.showEvents({ assetId: alloc.assetId, strategyId: live.id }) }, 'Events →')),
        failHere && h('div', { style: { marginTop: '10px' } },
          h('div', { class: 'small' }, h('b', {}, 'Why it failed: '), fails.message),
          fails.rejected.length ? h('details', {}, h('summary', {}, `${fails.rejected.length} candidates rejected`), h('ul', { class: 'cand-list' }, fails.rejected.map((r) => h('li', {}, h('b', {}, UI.assetLabel(r.assetId)), ' — ', r.reason)))) : null,
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: () => { APP.views.topology.setOverlay(live.id); APP.go('topology'); } }, 'Show candidates on topology'), fails.unreachable.length ? h('span', { class: 'sub small' }, 'Tip: wire an unreachable candidate into the network, then re-resolve.') : null)),
      ));
    });

    const save = () => {
      if (!draft.name.trim()) { UI.toast('Name is required', { kind: 'bad' }); return Promise.reject(); }
      return TP.api('Save strategy').then(() => {
        let s;
        if (draft.id) { s = TP.strategy(draft.id); Object.assign(s, { name: draft.name.trim(), description: draft.description, steps: clone(draft.steps) }); if (s.result) s.stale = true; }
        else { s = TP.addStrategy({ name: draft.name.trim(), description: draft.description, steps: clone(draft.steps) }); }
        selId = s.id; draft = null; dirty = false; TP.emit('strategies'); return s;
      });
    };
    const resolve = () => {
      resolving = true; S.refresh();
      return (dirty || selId === '__new' ? save() : Promise.resolve(TP.strategy(selId))).then((s) => TP.api('Resolve').then(() => {
        const r = TP.resolve(s); resolving = false; TP.emit('strategies');
        UI.toast(r.status === 'ALLOCATED' ? `Allocated ${s.name}` : `${s.name}: UNSAT at step ${r.stepIndex + 1}`, r.status === 'ALLOCATED' ? { action: { label: 'Show on topology', fn: () => { APP.views.topology.setOverlay(s.id); APP.go('topology'); } } } : { kind: 'bad' });
      })).catch((e) => { resolving = false; e && e.message && UI.toast(e.message, { kind: 'bad' }); S.refresh(); });
    };

    return h('div', { class: 'editor' }, h('div', { class: 'editor-in col', style: { gap: '14px' } },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('input', { type: 'text', value: draft.name, style: { fontSize: '18px', fontWeight: 700 }, 'aria-label': 'Strategy name', oninput: (e) => { draft.name = e.target.value; touch(); } })),
        live && h('button', { class: 'btn', onclick: () => { APP.views.topology.setOverlay(live.id); APP.go('topology'); } }, 'Show on topology'),
        live && h('button', { class: 'btn danger', onclick: () => UI.confirm({ title: `Delete ${live.name}?`, body: 'Its allocations are released: a RELEASE configuration event is recorded for every asset it holds.', onConfirm: () => TP.api('Delete').then(() => { TP.removeStrategy(live.id); selId = null; draft = null; UI.toast('Strategy deleted'); }) }) }, 'Delete')),
      h('textarea', { rows: 2, placeholder: 'Description (optional)', 'aria-label': 'Description', oninput: (e) => { draft.description = e.target.value; touch(); } }, draft.description),
      banner,
      h('div', { class: 'row' }, h('h3', { style: { fontSize: '14px' } }, 'Sequence'), h('span', { class: 'sub small' }, 'Ordered steps. Trackplan allocates one asset per step, in this order, and routes between them.')),
      stepEls.length ? stepEls : h('div', { class: 'empty card' }, 'No steps yet.'),
      h('div', {}, h('button', { class: 'btn', onclick: () => { const rt = nonSwitch()[0]; draft.steps.push({ id: TP.uid('st'), resourceTypeId: rt.id, config: UI.defaultCfg(rt) }); touch(); S.refresh(); } }, '+ Add step')),
      h('div', { class: 'row', style: { position: 'sticky', bottom: 0, background: 'var(--bg)', padding: '12px 0', borderTop: '1px solid var(--line)' } },
        h('span', { class: 'grow sub small' }, dirty ? 'Unsaved changes' : 'Saved'),
        h('button', { class: 'btn', 'data-revert': true, disabled: !dirty || selId === '__new', onclick: () => { draft = null; dirty = false; S.refresh(); } }, 'Revert'),
        h('button', { class: 'btn', 'data-save': true, disabled: !dirty, onclick: () => save().then(() => UI.toast('Strategy saved' + (live && live.result ? ' · now stale, re-resolve' : ''))).catch(() => {}) }, 'Save'),
        h('button', { class: 'btn primary', disabled: resolving || !draft.steps.length, onclick: resolve }, resolving ? 'Resolving…' : 'Save & resolve')),
    ));
  }
})();
