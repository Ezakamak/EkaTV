# EkaTV

An open source TV interface project for 2011–2015 Samsung Orsay TVs that Samsung no longer supports. [Türkçe](README.tr.md)

**Status: hardware feasibility.** What is published is a diagnostics app, not the product. Access to the built-in
satellite tuner is **not yet proven on a real TV**, and the main interface will not be started until it is.

| Part | Status |
|---|---|
| EkaTV Diagnostics | Code complete, runs in the simulator, not tested on a TV |
| EkaTV Ticker Test | Code complete, not tested on a TV; unlikely to work in Europe |
| iPhone installer | Tested end to end on a computer, not on an iPhone |
| EkaTV main interface | Not started |

First target: **UE46F8000** (2013), firmware T-FXPDEUC-1136.0, built-in DVB-S2.

## Install

In a-Shell on an iPhone (or any Python 3.11+ allowed to use port 80):

```
python3 -c "import urllib.request as u;exec(u.urlopen('https://github.com/Ezakamak/EkaTV/releases/latest/download/ekatv-install.py').read())"
```

Read [INSTALLATION.md](INSTALLATION.md) (Turkish) first: **syncing may remove other sideloaded apps from the TV.**

## Develop

```
npm ci
npm run all        # lint, build, package checks, unit and installer tests
npm run test:e2e   # simulator in Chromium (needs Playwright)
npm run sim        # http://127.0.0.1:8080/ — always marked SIMULATOR
```

The TV output is plain ES5 with no runtime dependencies. See [ARCHITECTURE.md](ARCHITECTURE.md) and
[CONTRIBUTING.md](CONTRIBUTING.md). A test report from any Orsay TV is the most useful contribution right now.

The app never scans, edits or deletes channels and needs no root or firmware changes. MIT licensed. Not affiliated with
Samsung; no Samsung SDK files are included.
