# Security / Güvenlik

Report vulnerabilities through GitHub **Security > Report a vulnerability**. If that button is missing, open an issue that
asks for a private contact and contains no details.

- **Installer:** downloads over verified HTTPS, checks size and SHA-256 from the same release, and serves only the files in
  its list. The report endpoint accepts text up to 256 KB. The TV leg is plain HTTP because Orsay requires it; run it only
  on your own hotspot or home network. The checksums detect corrupted downloads, not a compromised GitHub account.
- **TV apps:** no telemetry, no accounts, no tokens. The home screen reads news feeds (BBC News Türkçe, Euronews, CNN Türk; can be
  switched off), football scores after a team is chosen (ESPN, FIFA; the team's number is part of the address) and weather after a
  province is chosen (only its coordinates go to Open-Meteo). The BBC feed is read over plain HTTP. Scores and weather use HTTPS and
  fall back to plain HTTP for the rest of the day when HTTPS fails. Remote text is shown as text, never run, and a QR code is drawn
  only for the news site's own address. Reports go only to the phone address shown on screen. Device ID and
  MAC address are never read. The network test contacts example.com, httpbin.org, github.com, google.com and, for the
  optional playback test, an Apple sample stream.
- **Old TVs:** a 2013 TV no longer gets security updates. Do not send passwords from it over HTTP.
