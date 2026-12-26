# Contributing / Katkı

The most valuable contribution is a **Diagnostics report from a real Orsay TV** (model, firmware, tuner type). Remove
anything private before posting; reports contain channel names but no device ID or MAC address.

- TV code (`apps/`, `packages/`) is ES5 with no runtime dependencies. Run `npm run all` before a pull request.
- Samsung calls belong in `packages/platform-orsay` only. Cite the source of every method signature in `docs/research/`.
- A call that returns without an error is not a success. Read the state back or ask the viewer.
- Nothing may scan, edit, sort or delete the TV's channel map, or touch LNB/DiSEqC, firmware or service menus.
- Exit must always work. Do not register volume keys.
- Never commit Samsung SDK files. Do not mix Tizen APIs into Orsay code.
- Do not set `display:none` on Samsung plugin objects, and do not register keys before `onShow`.
- Channel logos are trademarks: never commit them. `node tools/logos/hazirla.js` and `node tools/build/build.js --logolar`
  make a local package with logos; published packages have none. Leave a channel without a logo if its identity is unclear.
- New version: update `version` and `releaseDate` in `package.json`, `INSTALLER_VERSION` in `ekatv_install.py`,
  `docs/release-notes.md` and `CHANGELOG.md`, run all tests, then push a `vX.Y.Z` tag.
- Say "verified on TV" only with a report from that model.

Katkılar Türkçe veya İngilizce olabilir.
