# Changelog

## 0.2.0 — 2026-12-26

Satellite access confirmed on a real UE46F8000. The new main app has only been run in the simulator.

- EkaTV main app: home over full-screen live TV, channel list, favourites, recents, search, number entry, info banner, settings
- Handles channel records without a name: hidden by default, name learned when tuned
- Fast channel list path (SEF mode 0) with fallback to probing every mode
- Installer listens on all interfaces, probes its own port and reopens it if iOS closed it
- Diagnostics report includes the whole channel list

## 0.1.0 — 2026-12-26

First hardware-feasibility release. Not verified on a real TV.

- EkaTV Diagnostics: platform, satellite channels, live video, remote, network tests, guided flow, report to phone
- EkaTV Ticker Test: separate Auto Ticker experiment
- iPhone / a-Shell installer that keeps existing sideloaded apps in the sync list
- Reproducible build, package checks, browser simulator, GitHub Actions
- Research notes on Orsay channel, window, lifecycle, key and packaging behaviour
