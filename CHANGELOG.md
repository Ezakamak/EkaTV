# Changelog

## iPhone remote 1.1 — unreleased

Mirroring, photos and videos confirmed on a real UE46F8000.

- English added; the app follows the phone's language and opens in English on phones set to any other language
- When the TV cannot be reached, the app says which models it works with
- Channel numbers above 999 no longer show a thousands separator
- Channel numbers and the TV address can be typed with Arabic, Persian or Indic digits
- Screen mirroring through the TV's own media player; nothing has to be installed on the TV. Picture and sound confirmed on a UE46F8000, about two seconds behind
- Photos, videos and music from the phone play on the TV; formats a 2013 set cannot open are converted first. Photos and videos confirmed on a UE46F8000

## 0.6.2 — 2026-12-27

Second round of fixes from the review. Tried only in the simulator.

- Digits typed while the winter scene stands alone are no longer lost
- Stop, Pause and the blue key silence the music on every screen; a failed start does not repeat at every launch
- A match reminder also asks while music is playing; music waits for the end of extra time
- Removing a favourite by mistake and adding it back keeps its place; weather can be switched off for good
- A goal box never shows the minute of the previous goal
- Damaged stored data is discarded instead of breaking the home screen

## 0.6.1 — 2026-12-27

Fixes from a review of the new home screen. Tried only in the simulator.

- Pressing Exit just after the home screen opened could leave the TV on its media player; the broadcast now always comes back, and a source chosen
  with the remote is left alone
- New match and news cards no longer hide to the left; the weather card stands next to the match
- Fewer than six favourites: the first row is filled with well known channels, the yellow key adds and removes, the focus starts on the channel being watched
- A match on another day shows its date large; a match without news after kick-off stays as "Başladı"; penalties, interrupted matches, the minute and scorer of a goal
- Several match reminders can be set; the question names the match
- Music left on starts only after EkaTV is opened, never when coming back from a channel; the winter scene appears at once and stands alone after one minute
- On New Year's Eve the countdown stays on the screen around midnight
- Moving through the cards costs the TV much less work; settings and favourites live in their own small file with a backup
- Settings return to the home screen when opened from it; the province list starts at İstanbul

## 0.6.0 — 2026-12-27

New home screen. Tried only in the simulator, not yet on a TV.

- Rows for favourites, today, recently watched and genres; two are visible at a time and the focus never moves when data arrives
- "Bugün": the followed team's match, news headlines and the weather. News come from BBC News Türkçe, Euronews and CNN Türk; scores need a
  chosen team; a goal, kick-off or full time is announced while a channel that cannot carry the match is on
- Reading screen for news and matches; the full story opens on the phone through a QR code
- New Year look from 10 December to 5 January: branches, snow that measures its own speed, countdown, sparklers at midnight. The blue key
  plays two songs over a winter night; the broadcast pauses meanwhile and comes back
- Programme names from the TV's own guide, where the channel sends them
- Without favourites the best known channels are shown first
- The clock is corrected from the answers of the sources when the TV's own clock is more than ten minutes off

## 0.5.4 — 2026-12-27

- Diagnostics: the playback test runs each file for 6 seconds so it can be seen and heard, tries music from inside the package, and checks that the broadcast comes back

## 0.5.3 — 2026-12-27

- New app icon on the TV, made from `design/tv-icon.png`

## iPhone remote 1.0 — unreleased

- First version for the App Store; the pipeline can upload it to App Store Connect and fill in the store page from `apps/ios-remote/magaza`
- Supported years corrected to 2010–2013: 2014 and 2015 sets use an encrypted protocol with a PIN
- Practice mode: every screen works against a virtual TV on the phone, marked "Deneme modu"; nothing goes to the network
- The TV can be given a name; "Salon TV" is gone
- Links to the privacy and support pages on ekatech.net
- The channel import says that EkaTV must be installed on the TV
- New app icon, made from `design/ios-icon.png` by `tools/build/icons.js`

## 0.5.2 — 2026-12-26

- About 110 more channels matched to official logos. Sources: the channel's own site or app, or the channel list of a licensed carrier. Channels whose identity could not be confirmed stay without a logo
- Logo preparation limits parallel downloads, retries once, trims white margins and shrinks long labels
- "Kanal adlarını gönder" help text explains how the remote receives the list

## 0.5.1 — 2026-12-26

- Channel panel shows one line: logo, number, name and the clock. The previous and next channels, "opening" and "favourite" texts are gone

## iPhone remote 0.2.1 — 2026-12-26

- The touch surface, arrow ring, digits page and channel list no longer write which command was sent; only a problem is shown

## iPhone remote 0.2.0 — 2026-12-26

- "Televizyondan al": receives the channel list EkaTV sends, keeps the three shortcuts
- Pairing and keys confirmed on a UE46F8000; the list import is not yet tried on a real TV

## iPhone remote 0.1.0 — 2026-12-26

Not yet tried on a real TV.

- Native iPhone remote for 2010–2013 Samsung sets over the legacy protocol (TCP 55000): touch surface, arrow ring, digits, colour keys, hand-entered channels
- Finds the TV on the local network and walks through the approval shown on the TV
- "Sent" is shown only after the TV acknowledges the key
- Manual Azure pipeline: simulator tests against a fake TV, then a signed ad hoc IPA

## 0.5.0 — 2026-12-26

- Green button opens a channel menu: favourite, hide from the list, remind
- Hidden channels leave the list, groups and Channel +/-; the All tab, search and their number still reach them
- Reminders ask at the chosen half hour whether to open the channel; they work only while EkaTV is open
- Optional clock in the corner during live TV

## 0.4.2 — 2026-12-26

- Channel list shows the logo of each channel, or a short name badge when there is none
- Settings entry that sends the channel names to the installer on the phone, so missing logos can be added
- Moving in the list repaints two rows instead of all of them

## 0.4.1 — 2026-12-26

- Channel list: the first OK opens the channel and keeps the list, OK on the open channel closes the list
- The list keeps its place and focus while a channel opens
- Logo sources for about 40 more channels

## 0.4.0 — 2026-12-26

Runs on a UE46F8000; logos show on the TV.

- Home screen has a third row with channel groups; OK opens the group in the channel list
- New channel banner without a box, with the clock and the channels that Channel + and − will open
- Position bar in long lists
- Channel logos on the home screen and in the banner, for personal builds only: `tools/logos/hazirla.js` fetches them from the channels' own sites, `build.js --logolar` packs them. Logos are trademarks, so neither the repository nor published packages contain them
- Removed the four sound methods of 0.2.1: none of them helped on the real TV. Pinning EkaTV to the first Smart Hub screen and opening it from there does

## 0.3.0 — 2026-12-26

Simulator only so far; not yet run on a TV.

- Channel groups (news, sport, kids, HD…) guessed from channel names; the TV gives no genre
- Favourites can be reordered; channel keys can be limited to favourites
- Optional weather on the home screen for a chosen Turkish province (Open-Meteo, off by default, HTTP fallback)

## 0.2.1 — 2026-12-26

- Settings entry that tries four ways to bring live sound back when the app is opened from "More Apps"; the chosen one runs at every start. Which one works on the TV is not known yet
- Ticker Test: blue key tries to open the main app
- Confirmed on the real UE46F8000 that a `ticker=y` package is refused while the identical `ticker=n` build installs; root-free auto-start is not possible on this set

## 0.2.0 — 2026-12-26

Satellite access confirmed on a real UE46F8000. The main app ran on the same TV; no sound when opened from "More Apps".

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
