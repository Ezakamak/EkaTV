#!/bin/bash
# Benzeticide sınama; Azure ve GitHub aynı betiği kullanır.
#   scripts/sina.sh hazirla [Xcode.app]
#   scripts/sina.sh hepsi | yansitma | arayuz
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$1" = hazirla ]; then
  if [ -d "${2:-}" ]; then sudo xcode-select -s "$2"; fi
  xcodebuild -version
  curl -fsSL --retry 5 --retry-all-errors -o /tmp/xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/download/2.49.0/xcodegen.zip
  unzip -q /tmp/xcodegen.zip -d /tmp/xcodegen-dist
  /tmp/xcodegen-dist/xcodegen/bin/xcodegen generate
  exit
fi

mkdir -p build/logs/ekran
if [ "$1" != arayuz ]; then (cd Core && swift test 2>&1 | tail -5); fi
python3 scripts/sahte_tv.py build/logs/tuslar.txt 55000 6 8099 > build/logs/liste.txt 2>&1 & TV=$!
python3 scripts/sahte_oynatici.py build/logs/yansit.ts > build/logs/oynatici.txt 2>&1 & OYNATICI=$!
trap 'kill $TV $OYNATICI' EXIT
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; c=[x for r in sorted(d) if "iOS" in r for x in d[r] if x["name"].endswith("Pro Max")]; print(c[-1]["udid"])')
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" >/dev/null
xcrun simctl status_bar "$UDID" override --time 21:41 --batteryLevel 100 --wifiBars 3 || true
case "$1" in
  yansitma) YALNIZ=(-only-testing:EkaTVMirrorTests) ;;
  arayuz) YALNIZ=(-only-testing:EkaTVRemoteUITests) ;;
  *) YALNIZ=() ;;
esac
RESULT=0
# Ses kodlayıcısı gerçek zamanlıdır; telefondaki gibi hızlandırılmış derlenmezse akışı tıkar.
xcodebuild test -project EkaTVRemote.xcodeproj -scheme EkaTVRemote -destination "platform=iOS Simulator,id=$UDID" ${YALNIZ[@]+"${YALNIZ[@]}"} \
  -derivedDataPath build/dd -resultBundlePath build/sonuc.xcresult CODE_SIGNING_ALLOWED=NO SWIFT_OPTIMIZATION_LEVEL=-O > build/logs/test.log 2>&1 || RESULT=$?
grep -nE "error:|warning: .*(App|Mirror|Shared)/|Test Case.*(passed|failed)|TEST (SUCCEEDED|FAILED|BUILD)|yansıt:" build/logs/test.log | head -90 || true
xcrun xcresulttool export attachments --path build/sonuc.xcresult --output-path build/logs/ekran || true
exit $RESULT
