# Trackplan control UI — mockups

Static, no build step. Open `index.html` via any static server (`python3 -m http.server`).

Screens: Topology (canvas-graph look-alike), Assets, Dataflows, Strategies, Events, Resource types.

| File | Role |
|---|---|
| `js/model.js` | Resource types, seed data, store, fake API (`TP.api`), **mock** resolver |
| `js/graphcanvas.js` | Stand-in for `canvas-graph` (same LODs + intent callbacks). Replace with `<GraphCanvas>` in Ember |
| `js/view-*.js` | One file per screen |
| `css/mock.css` | Theme tokens match `claude-review/assembler-coupler-walkthrough.html` |

Mocked, not real: the resolver, all writes (latency/failure toggles in the header), group-drag (use "Connect group to…").
Entities: asset (ports from ResourceType), dataflow (port-to-port), strategy (ordered steps + tasking configuration), assetConfigurationEvents (read-only).
