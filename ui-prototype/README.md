# Trackplan control UI: prototype v2

A clickable prototype of the picks from the design canvas (the C lists and editors plus the topology boards). It has no build step: serve the folder with any static server, for example `python3 -m http.server`, and open `index.html`.

Dark theme by default; switch it at the bottom of the sidebar.

## Screens

| Route | Screen |
|---|---|
| `#/strategies` | Saved views, filter, group by state, site or owner. A row opens a detail pane with the path, a dry run of re-tasking and recent events. Checkboxes open a bulk bar. |
| `#/strategies/:id/config` | Step rail and schema form. Shows requested against live values, placement (site, excluded assets), unsaved changes, Save and Save and task. |
| `#/strategies/:id/plan` | Per-step result of the last run or a dry run, candidate verdicts, and the route as far as it got. |
| `#/strategies/:id/map` | Live canvas-graph of the path and its neighbours, with step badges. |
| `#/assets` | Facets, then a table grouped by resource type with health bars in the group rows. Bulk set state. |
| `#/assets/:id/config` | Settings layout: identity, state, attributes, and read-only live configuration. |
| `#/assets/:id/ports` | Port table, a picker that lists only compatible free ports, and Disconnect. |
| `#/assets/:id/neighbourhood` | Live canvas-graph. Drag from port to port; confirm in the side pane. |
| `#/faults` | Inbox with affected strategies and a dry-run replacement per strategy. |
| `#/network` | Whole network, site, strategy or asset scope; overlay a strategy. |
| `#/wall` | Dark wallboard. |

## Files

| File | Role |
|---|---|
| `js/model.js` | Resource types, a seed of 3 sites, about 330 assets and 70 strategies, the store, the fake API (`TP.api`), and a mock resolver (`TP.plan` dry run, `TP.resolve` commit) |
| `js/graphcanvas.js` | Stand-in for `canvas-graph`, with the same levels of detail and intent callbacks. Replace it with `<GraphCanvas>` in Ember. |
| `js/view-*.js` | Screens |
| `js/app.js` | Routing, sidebar, ⌘K search, theme, mock-backend controls |
| `css/app.css` | Light and dark tokens. The canvas reads the same variables. |

What is mocked: the resolver, all writes (latency and failure toggles are in the sidebar) and the faults.
