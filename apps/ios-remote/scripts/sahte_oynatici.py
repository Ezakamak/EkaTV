#!/usr/bin/env python3
"""Sınama için sahte televizyon oynatıcısı: 7676'da DLNA komutlarını alır, verilen akışı açar ve gerçek bir oynatıcı gibi tüketir.

Canlı akışta dört saniyelik görüntü biriktirip başlar, kendi hızında oynatır, tampon boşalınca durup yeniden biriktirir.
Bitmiş dosyayı önce HEAD ile sorar, parça parça ister, üç saniye oynatıp durur. Aldıklarını akis.ts'nin yanına yazar.
Gerçek televizyonun davranışını kanıtlamaz.

    sahte_oynatici.py akis.ts [kapı]    çalışır; her saniye durumunu yazar
    sahte_oynatici.py denetle akis.ts   dosyanın paketlerini ve saatini denetler
"""
import http.server
import os
import re
import sys
import threading
import time
import urllib.request

HOLD = 4.0
ABOUT = '''<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><serviceList>
<service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/smp_17_</controlURL></service>
<service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/smp_23_</controlURL></service>
</serviceList></device></root>'''


def clocks(data):
    """Paketlerdeki PCR değerleri, saniye."""
    for at in range(0, len(data) - 187, 188):
        if data[at + 3] & 0x20 and data[at + 4] and data[at + 5] & 0x10:
            b = data[at + 6:at + 11]
            yield (b[0] << 25 | b[1] << 17 | b[2] << 9 | b[3] << 1 | b[4] >> 7) / 90000


class Player:
    def __init__(self, path):
        self.path, self.url, self.state, self.lock = path, '', 'NO_MEDIA_PRESENT', threading.Lock()
        self.first = self.last = None
        self.position, self.playing, self.stalls = 0.0, False, 0
        self.turn = self.files = 0

    def play(self):
        self.turn += 1
        self.first = self.last = None
        self.position, self.playing, self.state = 0.0, False, 'TRANSITIONING'
        if not self.url.endswith('.ts'):
            threading.Thread(target=self.whole, args=(self.turn,), daemon=True).start()
            return
        threading.Thread(target=self.fetch, args=(self.turn,), daemon=True).start()
        threading.Thread(target=self.run, args=(self.turn,), daemon=True).start()

    def whole(self, turn):
        kind = self.url.rpartition('.')[2]
        with urllib.request.urlopen(urllib.request.Request(self.url, method='HEAD')) as answer:
            size, mime = int(answer.headers['Content-Length']), answer.headers['Content-Type']
        self.files += 1
        with open(os.path.join(os.path.dirname(self.path), 'dosya-%d.%s' % (self.files, kind)), 'wb') as out:
            for at in range(0, size, 400000):
                with urllib.request.urlopen(urllib.request.Request(self.url, headers={'Range': 'bytes=%d-%d' % (at, min(at + 399999, size - 1))})) as part:
                    out.write(part.read())
            print('dosya', self.files, kind, mime, size, out.tell(), flush=True)
        self.state = 'PLAYING'
        begun = time.monotonic()
        while turn == self.turn and (kind == 'jpg' or time.monotonic() - begun < 3):
            time.sleep(0.05)
            self.position = 0 if kind == 'jpg' else time.monotonic() - begun
        if turn == self.turn:
            self.state = 'STOPPED'

    def fetch(self, turn):
        rest = b''
        try:
            with urllib.request.urlopen(self.url, timeout=10) as answer, open(self.path, 'wb') as out:
                print('akış açıldı', answer.status, answer.headers.get('Content-Type'), flush=True)
                while turn == self.turn:
                    part = answer.read1(65536)
                    if not part:
                        break
                    out.write(part)
                    rest += part
                    whole = len(rest) // 188 * 188
                    for clock in clocks(rest[:whole]):
                        self.first = clock if self.first is None else self.first
                        self.last = clock
                    rest = rest[whole:]
        except OSError as error:
            print('akış kesildi', error, flush=True)

    def run(self, turn):
        before = time.monotonic()
        while turn == self.turn:
            time.sleep(0.02)
            now = time.monotonic()
            step, before = now - before, now
            if self.first is None:
                continue
            left = self.last - self.first - self.position
            if not self.playing and left > HOLD:
                self.playing, self.state = True, 'PLAYING'
            if self.playing and left < 0.2:
                self.playing = False
                self.stalls += 1
            if self.playing:
                self.position += step

    def stop(self):
        self.turn += 1
        if self.state != 'NO_MEDIA_PRESENT':
            self.state = 'STOPPED'


class Handler(http.server.BaseHTTPRequestHandler):
    player = None

    def do_GET(self):
        self.reply(200 if self.path == '/smp_15_' else 404, ABOUT if self.path == '/smp_15_' else '')

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0))).decode()
        action, player, inside = self.headers.get('SOAPACTION', '').strip('"').rpartition('#')[2], self.player, ''
        if action == 'SetAVTransportURI':
            player.stop()
            player.url = re.search('<CurrentURI>(.*?)</CurrentURI>', body).group(1).replace('&amp;', '&')
            print('adres', player.url, flush=True)
        elif action == 'Play':
            player.play()
        elif action == 'Stop':
            player.stop()
        elif action == 'GetTransportInfo':
            inside = '<CurrentTransportState>%s</CurrentTransportState>' % player.state
        elif action == 'GetPositionInfo':
            p = player.position
            inside = '<RelTime>%d:%02d:%06.3f</RelTime>' % (p // 3600, p // 60 % 60, p % 60)
        self.reply(200, '<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:%sResponse xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">%s</u:%sResponse></s:Body></s:Envelope>' % (action, inside, action))

    def reply(self, status, text):
        data = text.encode()
        self.send_response(status)
        self.send_header('Content-Type', 'text/xml')
        self.send_header('Content-Length', str(len(data) + (status == 200)))      # gerçek televizyon da bir fazla yazıyor
        self.end_headers()
        self.wfile.write(data)
        self.close_connection = False                                             # bağlantıyı kapatmadan bekletir

    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass


def serve(path, port):
    player = Handler.player = Player(path)
    server = http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while True:
        time.sleep(1)
        if player.first is not None and player.state in ('PLAYING', 'TRANSITIONING'):
            print('%s konum %.1f, tampon %.1f sn, takılma %d' % (player.state, player.position, player.last - player.first - player.position, player.stalls), flush=True)


def check(path):
    with open(path, 'rb') as src:
        data = src.read()
    whole = len(data) // 188 * 188
    counters, kinds, bad = {}, {}, 0
    for at in range(0, whole, 188):
        if data[at] != 0x47:
            raise SystemExit('paket %d eşitleme baytıyla başlamıyor' % (at // 188))
        pid = (data[at + 1] & 0x1F) << 8 | data[at + 2]
        kinds[pid] = kinds.get(pid, 0) + 1
        if pid != 0x1FFF:
            count = data[at + 3] & 0x0F
            bad += pid in counters and count != (counters[pid] + 1) % 16
            counters[pid] = count
    times = list(clocks(data[:whole]))
    back = sum(b <= a for a, b in zip(times, times[1:]))
    print('paketler %s; %.1f sn; sayaç atlaması %d; geri giden saat %d' % ({hex(k): v for k, v in sorted(kinds.items())}, times[-1] - times[0], bad, back))
    if bad or back or 0x100 not in kinds or 0x101 not in kinds or times[-1] - times[0] < 15:
        raise SystemExit('akış bozuk ya da eksik')


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'denetle':
        check(sys.argv[2])
    elif len(sys.argv) in (2, 3):
        serve(sys.argv[1], int(sys.argv[2]) if len(sys.argv) == 3 else 7676)
    else:
        raise SystemExit(__doc__)
