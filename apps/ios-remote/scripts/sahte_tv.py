#!/usr/bin/env python3
"""Sınama için sahte televizyon: 55000'de eski Samsung kumanda protokolünü konuşur.

İlk bağlantıda birkaç saniye "onay bekleniyor" der, sonra izin verir. Gelen tuşları satır satır dosyaya yazar.
Gerçek televizyonun davranışını kanıtlamaz; yalnızca belgelenmiş yanıtları taklit eder.

    sahte_tv.py tuslar.txt [kapı] [onay süresi]
"""
import base64
import socketserver
import struct
import sys
import threading
import time
import urllib.request

KNOWN = set()


class TV(socketserver.BaseRequestHandler):
    def read(self, size):
        data = b''
        while len(data) < size:
            part = self.request.recv(size - len(data))
            if not part:
                raise ConnectionError
            data += part
        return data

    def block(self):
        return self.read(struct.unpack('<H', self.read(2))[0])

    def reply(self, payload):
        name = b'iapp.samsung'
        packet = b'\x02' + struct.pack('<H', len(name)) + name + struct.pack('<H', len(payload)) + payload
        self.request.sendall(packet[:4])        # parçalı gelsin
        time.sleep(0.02)
        self.request.sendall(packet[4:])

    def handle(self):
        allowed = False
        try:
            while True:
                self.read(1)
                self.block()
                body = self.block()
                if body[:2] == b'\x64\x00':
                    fields, rest = [], body[2:]
                    while rest:
                        size = struct.unpack('<H', rest[:2])[0]
                        fields.append(base64.b64decode(rest[2:2 + size], validate=True).decode())
                        rest = rest[2 + size:]
                    assert len(fields) == 3, fields
                    if fields[1] not in KNOWN:
                        self.reply(b'\x0a\x00\x02\x00\x00\x00')
                        time.sleep(self.server.approval)
                        KNOWN.add(fields[1])
                    allowed = True
                    self.reply(b'\x64\x00\x01\x00')
                elif body[:3] == b'\x00\x00\x00' and allowed:
                    size = struct.unpack('<H', body[3:5])[0]
                    key = base64.b64decode(body[5:5 + size], validate=True).decode()
                    with open(self.server.keys, 'a') as out:
                        out.write(key + '\n')
                    self.reply(b'\x00\x00\x00\x00')
                else:
                    self.reply(b'\x64\x00\x00\x00')
        except (ConnectionError, OSError):
            pass


LIST = 'EkaTV kanal adları 0.5.0\n\n' + '\n'.join(
    ['1\tTRT 1\ta\tlogo', '7\tTV8 HD\tb\t-', '8\t(ad yok)\tc\t-', '45\tNTV\td\tlogo'] + ['%d\tDeneme %d\te\t-' % (n, n) for n in range(100, 600)])


def send_list(port):
    """EkaTV'deki "Kanal adlarını gönder" yerine: uygulama beklemeye başlayınca listeyi bir kez yollar."""
    while True:
        try:
            request = urllib.request.Request('http://127.0.0.1:%d/ekatv/report' % port, LIST.encode(), {'Content-Type': 'text/plain;charset=UTF-8'})
            answer = urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=5).read()
            print('liste yanıtı:', answer.decode(), flush=True)
            return
        except OSError:
            time.sleep(6)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    server = Server(('127.0.0.1', int(sys.argv[2]) if len(sys.argv) > 2 else 55000), TV)
    server.keys = sys.argv[1]
    server.approval = float(sys.argv[3]) if len(sys.argv) > 3 else 5
    open(server.keys, 'w').close()
    if len(sys.argv) > 4:
        threading.Thread(target=send_list, args=(int(sys.argv[4]),), daemon=True).start()
    server.serve_forever()
