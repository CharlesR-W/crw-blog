# graph-geometry widget: sources

The shipped file is `../graph-geometry.html` (self-contained, no dependencies). It is generated; edit the modules here and rebuild.

| file | role |
|---|---|
| `core.js` | numerics (eigen-solvers, MDS, graphs, shortest paths, stress, optimal transport, sample shapes); `node test_core.js` |
| `ui.js` | canvas, controls, matrix view, 3D view, the map diagram, stage framework, self-test runner |
| `stage-<id>.js` / `.css` | one interactive frame each; registers itself with `GGUI.register` and its checks with `GGUI.addTest` |
| `ref_<id>.py` | numpy/scipy reference for that frame; writes `fixtures/<id>.json` (`uv run --with numpy --with scipy python ref_<id>.py`) |
| `shell.html` | page template and shared CSS |
| `build.py` | inlines everything: `python3 build.py`, `--check` (stale?), `--stage <id>` (one frame to `.dev/<id>.html`) |

Frames: `map`, `koopman`, `ellipses`, `mds`, `forget`, `gram`, `dictionary`. Open `graph-geometry.html?stage=<id>` for one frame,
`?selftest=1` for the checks. Each frame posts its height to the parent page as `{type: 'gg-widget-height'}`.
