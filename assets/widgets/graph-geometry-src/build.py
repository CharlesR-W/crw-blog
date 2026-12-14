#!/usr/bin/env python3
"""Inline the source modules into the single shipped file ../graph-geometry.html.

    python3 build.py            # build
    python3 build.py --check    # exit 1 if the shipped file is stale
    python3 build.py --stage ID # development build of one stage only -> .dev/ID.html (so a half-written
                                # stage file elsewhere cannot break the page you are working on)

Inputs (this directory): shell.html, core.js, ui.js, stage-*.js (each registers itself with GGUI.register),
optional stage-*.css, and fixtures/*.json (written by the ref_*.py reference scripts; merged under their file stem).
No dependencies beyond the standard library.
"""
import json
import pathlib
import sys

SRC = pathlib.Path(__file__).resolve().parent
OUT = SRC.parent / "graph-geometry.html"


def build(only: str | None = None) -> str:
    shell = (SRC / "shell.html").read_text()
    stage_js = sorted(SRC.glob("stage-*.js")) if only is None else [SRC / f"stage-{only}.js"]
    scripts = [SRC / "core.js", SRC / "ui.js"] + stage_js
    js = "\n".join(f"// ===== {p.name} =====\n{p.read_text()}" for p in scripts)
    if "</script" in js.lower():
        sys.exit("a source file contains '</script', which would end the inline script early")
    stage_css = sorted(SRC.glob("stage-*.css")) if only is None else [p for p in [SRC / f"stage-{only}.css"] if p.exists()]
    css = "\n".join(p.read_text() for p in stage_css)
    fixtures = {p.stem: json.loads(p.read_text()) for p in sorted((SRC / "fixtures").glob("*.json"))}
    fx = json.dumps(fixtures, separators=(",", ":")).replace("</", "<\\/")
    return shell.replace("/*STAGE_CSS*/", css).replace("/*FIXTURES*/", fx).replace("/*SCRIPTS*/", js)


if __name__ == "__main__":
    if "--stage" in sys.argv:
        sid = sys.argv[sys.argv.index("--stage") + 1]
        dev = SRC / ".dev"
        dev.mkdir(exist_ok=True)
        (dev / f"{sid}.html").write_text(build(sid))
        print(f"wrote {dev / (sid + '.html')}")
        sys.exit(0)
    html = build()
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != html:
            sys.exit(f"{OUT.name} is stale: run build.py")
        print("up to date")
    else:
        OUT.write_text(html)
        print(f"wrote {OUT} ({len(html) / 1024:.0f} kB)")
