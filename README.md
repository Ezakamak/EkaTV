# EkaTV

An open source TV interface project for 2011–2015 Samsung Orsay TVs that Samsung no longer supports. [Türkçe](README.tr.md)

**Status: early.** On a real UE46F8000 the diagnostics app read the satellite channel list, showed live TV under a
transparent page and changed channels. Main app 0.5.x ran on that TV too, with sound when it is opened from the first Smart Hub screen; the new home screen of 0.6 is not
confirmed on a TV yet. There is no GitHub release yet, so the install command below does not work until one is published.

| Part | Status |
|---|---|
| EkaTV Diagnostics | Ran on a UE46F8000 |
| Auto-start (ticker) | Does not work: `ticker=y` is refused on this European UE46F8000 |
| iPhone installer | Installed packages on the TV from an iPhone |
| EkaTV main app | Ran on a UE46F8000 (0.5.x). The new home screen of 0.6 is not confirmed on a TV yet. No sound when opened from "More Apps"; pin it to the first Smart Hub screen |
| [iPhone remote](apps/ios-remote/README.md) | For 2010–2013 Samsung smart TVs. Connects to a UE46F8000 and its keys work; importing the channel list is not yet tried on a real TV |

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

The home screen asks its sources directly; there is no server of ours in between, and each can be switched off in Settings.
News headlines (on by default) come from the RSS feeds of BBC News Türkçe, Euronews and CNN Türk. Football scores come from
undocumented ESPN and FIFA addresses, only after a team is chosen, and may stop working any day. For weather, only the chosen
province's coordinates go to [Open-Meteo](https://open-meteo.com) (data: CC BY 4.0). Licences: [THIRD_PARTY.md](THIRD_PARTY.md).
The app never scans, edits or deletes channels and needs no root or firmware changes. MIT licensed. Not affiliated with
Samsung; no Samsung SDK files are included.
