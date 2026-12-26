# -*- coding: utf-8 -*-
"""tools/installer/ekatv_install.py testleri. Yalnız standart kütüphane, internet gerekmez.

  python3 -m unittest discover -s tests/installer
"""
import ast
import contextlib
import errno
import hashlib
import http.client
import http.server
import importlib.util
import io
import json
import os
import re
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[2] / 'tools' / 'installer' / 'ekatv_install.py'
sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('ekatv_install', SCRIPT)
ek = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ek)

CONFIG = '<?xml version="1.0"?><widget><widgetname itemtype="string">%s</widgetname></widget>'
LAUNCH = "import urllib.request as u;exec(u.urlopen('%s').read())"
DIAG_FILE = 'EkaTVDiagnostics_0.100_Europe_20261226.zip'
TICK_FILE = 'EkaTVTickerTest_0.100_Europe_20261226.zip'


def make_zip(files=None, title='Uygulama', compression=zipfile.ZIP_DEFLATED):
    out = io.BytesIO()
    if files is None:
        files = {'config.xml': CONFIG % title, 'index.html': '<html></html>', 'app/main.js': 'var a = 1;' * 500}
    with zipfile.ZipFile(out, 'w', compression) as archive:
        for name, body in files.items():
            archive.writestr(name, body)
    return out.getvalue()


def package(pid, data, **extra):
    item = {'id': pid, 'title': pid, 'description': pid + ' açıklama', 'file': pid + '.zip', 'size': len(data),
            'sha256': hashlib.sha256(data).hexdigest(), 'default': True}
    item.update(extra)
    return item


def media(name, data, kind='video/mp4', **extra):
    return dict({'file': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'type': kind}, **extra)


def manifest_bytes(packages, version='0.1.0', schema=1, **extra):
    return json.dumps(dict({'schema': schema, 'version': version, 'packages': packages}, **extra)).encode('utf-8')


class TempCase(unittest.TestCase):
    def setUp(self):
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.tmp = Path(holder.name).resolve()
        self.out = io.StringIO()
        redirect = contextlib.redirect_stdout(self.out)
        redirect.__enter__()
        self.addCleanup(redirect.__exit__, None, None, None)
        env = mock.patch.dict(os.environ, {'HOME': str(self.tmp), 'NO_PROXY': '*', 'no_proxy': '*'})
        env.start()
        self.addCleanup(env.stop)
        waits = mock.patch.object(ek, 'RETRY_WAITS', (0, 0))
        waits.start()
        self.addCleanup(waits.stop)

    def write(self, relative, data):
        path = self.tmp / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data if isinstance(data, bytes) else data.encode('utf-8'))
        return path

    def wait_for(self, text, seconds=5):
        end = time.monotonic() + seconds
        while text not in self.out.getvalue():
            if time.monotonic() > end:
                self.fail('beklenen çıktı gelmedi: %r\n%s' % (text, self.out.getvalue()))
            time.sleep(0.01)


# ------------------------------------------------------------------------ kaynak

class SourceTest(unittest.TestCase):
    def test_single_process_stdlib_and_exec_safe(self):
        tree = ast.parse(SCRIPT.read_text('utf-8'), feature_version=(3, 8))
        banned = {'subprocess', 'multiprocessing', 'concurrent', 'asyncio'}
        for node in ast.walk(tree):
            names = [a.name for a in node.names] if isinstance(node, ast.Import) else \
                [node.module] if isinstance(node, ast.ImportFrom) else []
            for name in names:
                self.assertNotIn(name.split('.')[0], banned)
                if hasattr(sys, 'stdlib_module_names'):
                    self.assertIn(name.split('.')[0], sys.stdlib_module_names)
            if isinstance(node, ast.Name):
                self.assertNotEqual(node.id, '__file__')
            if isinstance(node, ast.Attribute):
                self.assertNotIn(node.attr, {'system', 'popen', 'fork', 'execv', 'spawnv',
                                             '_create_unverified_context', 'CERT_NONE', 'check_hostname'})


# ---------------------------------------------------------------------- manifest

class ManifestTest(unittest.TestCase):
    def setUp(self):
        self.pkg = package('EkaTVDiagnostics', b'x' * 10)

    def bad(self, data, **kw):
        with self.assertRaises(ek.InstallError):
            ek.parse_manifest(data, **kw)

    def test_valid(self):
        got = ek.parse_manifest(manifest_bytes([dict(self.pkg, file=DIAG_FILE)], '1.2.3-beta.1'))
        self.assertEqual(got['version'], '1.2.3-beta.1')
        self.assertEqual((got['packages'][0]['id'], got['packages'][0]['file']), ('EkaTVDiagnostics', DIAG_FILE))
        self.assertEqual((got['media'], got['media_skipped']), ([], 0))

    def test_bad_documents(self):
        for data in (b'', b'[]', b'{', b'\xff\xfe', b'null', b'[' * 100000,
                     manifest_bytes([]), manifest_bytes([self.pkg] * 2), manifest_bytes([self.pkg], schema=2),
                     manifest_bytes([self.pkg], schema=True), manifest_bytes('x'), manifest_bytes([1])):
            self.bad(data)
        for version in ('', '1', '../1.0.0', '1.0.0/..', 'v1.0.0', '1.0.0\n', 5, None):
            self.bad(manifest_bytes([self.pkg], version))

    def test_bad_fields(self):
        cases = {
            'id': ['', 'a b', '../x', 'x"y', '1abc', None, 'x' * 65, 'İd'],
            'file': ['../a.zip', 'a/b.zip', 'a\\b.zip', '/a.zip', '..zip', 'a..zip', '.a.zip', 'a.zip\n', 'a.exe',
                     'a%2f.zip', 7],
            'size': [0, -1, '10', 1.5, True, None, ek.MAX_PACKAGE + 1],
            'sha256': ['', 'z' * 64, 'a' * 63, None, 'a' * 65],
            'default': ['true', 1],
            'title': ['', None, 'a\x1b[31m', 'a\nb', 'x' * 201],
            'description': [None, 'a\x07'],
        }
        for key, values in cases.items():
            for value in values:
                with self.subTest(key=key, value=value):
                    self.bad(manifest_bytes([dict(self.pkg, **{key: value})]))

    def test_media_is_strict_but_never_fatal(self):
        good = media('ekatv-test.mp4', b'v')
        bad = [dict(good, file=f) for f in ('../a.mp4', 'a/b.mp4', 'a.html', 'a.zip', 'widgetlist.xml', '', None)]
        bad += [dict(good, file='b.mp4', type=t) for t in ('text/html', 'video/mp4\r\nX: y', None)]
        bad += [dict(good, file='c.mp4', size=0), dict(good, file='d.mp4', sha256='x'), good, 5]
        got = ek.parse_manifest(manifest_bytes([self.pkg], media=[good] + bad))
        self.assertEqual([m['file'] for m in got['media']], ['ekatv-test.mp4'])
        self.assertEqual(got['media_skipped'], len(bad))
        self.assertEqual(ek.parse_manifest(manifest_bytes([self.pkg], media='x'))['media'], [])

    def test_version_must_match_request(self):
        self.bad(manifest_bytes([self.pkg], '0.2.0'), expect_version='0.1.0')

    def test_selection(self):
        doc = ek.parse_manifest(manifest_bytes([self.pkg, package(ek.TICKER_ID, b'y', default=False),
                                                package('Other', b'z', default=False)]))

        def ids(**kw):
            return [p['id'] for p in ek.select_packages(doc, **kw)]
        self.assertEqual(ids(), ['EkaTVDiagnostics'])
        self.assertEqual(ids(ticker=True), ['EkaTVDiagnostics', ek.TICKER_ID])
        self.assertEqual(ids(everything=True), ['EkaTVDiagnostics', ek.TICKER_ID, 'Other'])
        self.assertEqual(ids(only=['ekatvtickertest']), [ek.TICKER_ID])
        with self.assertRaises(ek.InstallError):
            ids(only=['Nope'])


# --------------------------------------------------------------------------- zip

class ZipTest(TempCase):
    def bad(self, data, need=('config.xml', 'index.html')):
        with self.assertRaises(ek.BadPackage):
            ek.check_zip(str(self.write('a.zip', data)), need)

    def test_good(self):
        self.assertIn(b'widgetname', ek.check_zip(str(self.write('a.zip', make_zip()))))

    def test_structure(self):
        self.bad(make_zip({'index.html': ''}))
        self.bad(make_zip({'config.xml': ''}))
        self.bad(make_zip({'app/config.xml': '', 'app/index.html': ''}))
        self.bad(b'not a zip')
        self.bad(b'')
        ek.check_zip(str(self.write('b.zip', make_zip({'config.xml': ''}))), ('config.xml',))

    def test_traversal(self):
        for name in ('../x', 'a/../../x', '/etc/x', '..\\x', 'C:\\x', 'a\nb'):
            with self.subTest(name=name):
                self.bad(make_zip({'config.xml': '', 'index.html': '', name: 'x'}))

    def test_symlink(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w') as archive:
            archive.writestr('config.xml', '')
            archive.writestr('index.html', '')
            link = zipfile.ZipInfo('link')
            link.external_attr = 0o120777 << 16
            archive.writestr(link, '/etc/passwd')
        self.bad(out.getvalue())

    def test_corrupt_content(self):
        data = make_zip({'config.xml': 'c', 'index.html': 'HELLO-WORLD'}, compression=zipfile.ZIP_STORED)
        self.bad(data.replace(b'HELLO-WORLD', b'HELLO-WORLT', 1))
        self.bad(make_zip()[:-40])

    def test_too_big_when_unpacked(self):
        with mock.patch.object(ek, 'MAX_UNPACKED', 1000):
            self.bad(make_zip({'config.xml': '', 'index.html': 'a' * 5000}))


# --------------------------------------------------------------------------- xml

class XmlTest(TempCase):
    def entry(self, wid, title, description, size=12345, name=None):
        path = self.write('www/' + (name or wid + '.zip'), b'\0' * size)
        return ek.Entry(wid, title, description, path.name, str(path))

    def test_exact_known_working_format(self):
        got = ek.widgetlist([self.entry('EkaTVDiagnostics', 'EkaTV Diagnostics', 'EkaTV Diagnostics')], '172.20.10.1')
        self.assertEqual(got.decode('utf-8'), '''<?xml version="1.0" encoding="UTF-8"?>
<rsp stat="ok">
<list>
<widget id="EkaTVDiagnostics">
<title>EkaTV Diagnostics</title>
<compression type="zip" size="12345"/>
<description>EkaTV Diagnostics</description>
<download>http://172.20.10.1/EkaTVDiagnostics.zip</download>
</widget>
</list>
</rsp>
''')

    def test_escaping(self):
        nasty = 'A&B <i>"q"</i> \'s\' ]]> ğüş\x00\x1b\ud800'
        root = ET.fromstring(ek.widgetlist([self.entry('x"y&z', nasty, nasty, 1, 'a.zip')], '1.2.3.4:8080'))
        widget = root.find('list/widget')
        self.assertEqual(widget.get('id'), 'x"y&z')
        self.assertEqual(widget.findtext('title'), 'A&B <i>"q"</i> \'s\' ]]> ğüş')
        self.assertEqual(widget.find('compression').get('size'), '1')
        self.assertEqual(widget.findtext('download'), 'http://1.2.3.4:8080/a.zip')


# --------------------------------------------------------------------- eski apps

class KeepAppsTest(TempCase):
    def collect(self, keep=True, taken=()):
        (self.tmp / 'www').mkdir(exist_ok=True)
        return ek.collect_kept(str(self.tmp / 'extra'), str(self.tmp / 'TV'), str(self.tmp / 'www'), list(taken), keep)

    def test_lenient_old_list(self):
        apps = ek.parse_old_list('''<rsp><list><!-- <widget id="Old"><title>no</title></widget> -->
          <WIDGET foo="1" ID='Emby'><Title><![CDATA[Emby & Co]]></Title>
             <download>http://192.168.1.5/My%20Emby.zip?x=1</download></WIDGET>
          <widget id=msx><title>Media &amp; Station\x1b[31m</title><download>http://1.1.1.1/MSX.ZIP</download>
          <widget id="NoDownload"><title>x</title></widget>
          <widget><title>empty</title></widget>''')
        self.assertEqual([(a['id'], a['title'], a['file']) for a in apps],
                         [('Emby', 'Emby & Co', 'My Emby.zip'), ('msx', 'Media & Station', 'MSX.ZIP'),
                          ('NoDownload', 'x', 'NoDownload.zip')])

    def test_old_folder_is_kept_with_original_ids(self):
        self.write('TV/widgetlist.xml',
                   '<widget id="Emby"><title>Emby</title><download>http://1/My Emby.zip</download></widget>'
                   '<widget id="msx"><title>Media Station X</title><download>http://1/m.zip</download></widget>'
                   '<widget id="Gone"><title>Gone</title><download>http://1/gone.zip</download></widget>')
        emby = make_zip(title='x')
        self.write('TV/my emby.zip', emby)
        self.write('TV/m.zip', make_zip({'config.xml': ''}))
        entries, notes = self.collect()
        self.assertEqual([(e.id, e.title, e.file) for e in entries],
                         [('Emby', 'Emby', 'my-emby.zip'), ('msx', 'Media Station X', 'm.zip')])
        self.assertEqual(entries[0].size, len(emby))
        self.assertTrue(entries[0].path.startswith(str(self.tmp / 'www')))
        self.assertEqual((self.tmp / 'www/my-emby.zip').read_bytes(), emby)
        self.assertEqual(len(notes), 1)
        self.assertIn('Gone', notes[0])
        self.assertEqual(self.collect(keep=False), ([], []))

    def test_zip_without_list_entry_is_kept_too(self):
        self.write('TV/Emby_1.2.3_Europe_20200101.zip', make_zip(title='Emby'))
        entries, notes = self.collect()
        self.assertEqual([(e.id, e.title, e.file) for e in entries],
                         [('Emby', 'Emby', 'Emby_1.2.3_Europe_20200101.zip')])
        self.assertEqual(notes, [])
        self.write('TV/widgetlist.xml', '<widget id="Other"><download>http://1/other.zip</download></widget>')
        self.write('TV/other.zip', make_zip(title='Diğer'))
        self.assertEqual([(e.id, e.title) for e in self.collect()[0]], [('Other', 'Diğer'), ('Emby', 'Emby')])

    def test_extra_folder(self):
        self.write('extra/My App.zip', make_zip(title='Güzel &amp; Uygulama'))
        self.write('extra/broken.zip', b'nope')
        self.write('extra/evil.zip', make_zip({'config.xml': '', '../x': ''}))
        self.write('extra/notes.txt', 'x')
        self.write('extra/.hidden.zip', make_zip())
        secret = self.write('secret.zip', make_zip())
        (self.tmp / 'extra/link.zip').symlink_to(secret)
        entries, notes = self.collect()
        self.assertEqual([(e.id, e.title, e.file) for e in entries], [('My App', 'Güzel & Uygulama', 'My-App.zip')])
        self.assertEqual(len(notes), 2)
        self.assertEqual(sorted(os.listdir(self.tmp / 'www')), ['My-App.zip'])

    def test_no_duplicates_and_ours_wins(self):
        ours = self.write('www/' + DIAG_FILE, make_zip())
        taken = [ek.Entry('EkaTVDiagnostics', 't', 'd', ours.name, str(ours))]
        self.write('extra/ekatvdiagnostics.zip', make_zip(title='eski'))
        self.write('TV/EkaTVDiagnostics_0.090_Europe_20260101.zip', make_zip(title='eski'))
        self.write('extra/a b.zip', make_zip())
        self.write('extra/a-b.zip', make_zip())
        entries, _ = self.collect(taken=taken)
        self.assertEqual(sorted(e.file for e in entries), ['a-b-2.zip', 'a-b.zip'])
        self.assertEqual(ours.read_bytes(), make_zip())


# -------------------------------------------------------------------------- adres

class AddressTest(unittest.TestCase):
    def test_classification(self):
        for ip, kind in {'172.20.10.1': 'hotspot', '172.20.10.5': 'hotspot', '172.20.11.1': 'lan', '192.168.1.7': 'lan',
                         '10.0.0.5': 'ambiguous', '100.64.3.2': 'cellular', '100.127.0.1': 'cellular',
                         '192.0.0.2': 'cellular', '8.8.8.8': 'cellular', '172.32.0.1': 'cellular',
                         '127.0.0.1': 'loopback', '0.0.0.0': 'invalid', '169.254.1.1': 'invalid', '224.0.0.1': 'invalid',
                         'abc': 'invalid', '': 'invalid', '1.2.3': 'invalid', '::1': 'invalid'}.items():
            self.assertEqual(ek.classify_ip(ip), kind, ip)

    def pick(self, explicit=None, ours=(), routes=()):
        a = ek.choose_address(explicit, ours=lambda ip: ip in ours, routes=lambda: list(routes))
        return a.ip, a.bind, a.accept

    def test_hotspot_wins(self):
        self.assertEqual(self.pick(ours=['172.20.10.1'], routes=['10.20.30.40', '192.168.1.5']),
                         ('172.20.10.1', '', {'172.20.10.1'}))

    def test_cellular_is_never_chosen(self):
        for route in ('10.20.30.40', '100.70.1.2', '85.1.2.3', '192.0.0.2'):
            self.assertEqual(self.pick(routes=[route]), ('172.20.10.1', '', {'172.20.10.1'}))

    def test_wifi(self):
        self.assertEqual(self.pick(routes=['10.1.1.1', '192.168.1.5']),
                         ('192.168.1.5', '', {'192.168.1.5', '172.20.10.1'}))

    def test_explicit(self):
        self.assertEqual(self.pick('10.0.0.7', ours=['10.0.0.7']), ('10.0.0.7', '', {'10.0.0.7'}))
        self.assertEqual(self.pick('127.0.0.1', ours=['127.0.0.1']), ('127.0.0.1', '127.0.0.1', {'127.0.0.1'}))
        self.assertEqual(self.pick('10.0.0.7'), ('10.0.0.7', '', {'10.0.0.7'}))
        with self.assertRaises(ek.InstallError):
            self.pick('hotspot')

    def test_is_ours(self):
        self.assertTrue(ek.is_ours('127.0.0.1'))
        self.assertFalse(ek.is_ours('192.0.2.1'))


# ------------------------------------------------------------------------- sunucu

class ServerCase(TempCase):
    address = ek.Address('127.0.0.1', '127.0.0.1', ['127.0.0.1'])

    def setUp(self):
        super().setUp()
        self.data = make_zip()
        self.video = bytes(range(256)) * 40
        path = self.write('www/EkaTVDiagnostics.zip', self.data)
        clip = self.write('www/media/ekatv-test.mp4', self.video)
        self.write('www/secret.txt', 'gizli')
        self.write('www/media/secret.txt', 'gizli')
        self.write('secret.txt', 'gizli')
        self.entry = ek.Entry('EkaTVDiagnostics', 'EkaTV Diagnostics', 'd', path.name, str(path))
        self.clip = ek.Entry('media/ekatv-test.mp4', clip.name, '', clip.name, str(clip), 'video/mp4')
        self.reports = self.tmp / 'reports'
        self.service = ek.Service(self.address, 0, ek.Site([self.entry], str(self.reports), [self.clip]))
        self.service.start()
        self.addCleanup(self.service.stop)
        self.port = self.service.port

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=10)
        try:
            conn.request(method, path, body, headers or {})
            response = conn.getresponse()
            return response.status, response.headers, response.read()
        finally:
            conn.close()

    def raw(self, data):
        with socket.create_connection(('127.0.0.1', self.port), timeout=10) as sock:
            sock.sendall(data)
            got = b''
            while True:
                block = sock.recv(65536)
                if not block:
                    return got
                got += block


class ServerTest(ServerCase):
    def test_list_and_package(self):
        # Televizyonun gönderdiği biçim: zaman damgalı sorgu, sonra User-Agent'sız zip isteği.
        status, headers, body = self.request('GET', '/widgetlist.xml?timestamp=1766750000000')
        self.assertEqual((status, headers['Connection'], headers['Content-Length']), (200, 'close', str(len(body))))
        widget = ET.fromstring(body).find('list/widget')
        self.assertEqual(widget.find('compression').get('size'), str(len(self.data)))
        url = widget.findtext('download')
        self.assertEqual(url, 'http://127.0.0.1:%d/EkaTVDiagnostics.zip' % self.port)
        self.assertNotIn(b'mp4', body)
        status, headers, body = self.request('GET', url.split(str(self.port))[1], headers={'User-Agent': ''})
        self.assertEqual((status, body), (200, self.data))
        self.assertEqual(headers['Content-Type'], 'application/zip')
        self.wait_for('bütün paketler gönderildi')
        for text in ('Televizyon bağlandı', 'Liste okundu', 'Paket indiriliyor', 'Paket gönderildi',
                     '"EkaTV Diagnostics" uygulamasını aç'):
            self.assertEqual(self.out.getvalue().count(text), 1, text)

    def test_tolerant_list_path(self):
        for path in ('/WidgetList.XML', '//widgetlist.xml', '/widgetlist.xml?t=1&x=../..', 'http://tv/widgetlist.xml'):
            self.assertEqual(self.request('GET', path)[0], 200, path)

    def test_head(self):
        for path, size in (('/widgetlist.xml', None), ('/EkaTVDiagnostics.zip', len(self.data)),
                           ('/media/ekatv-test.mp4', len(self.video))):
            got = self.raw(('HEAD %s HTTP/1.1\r\nHost: x\r\nRange: bytes=0-1\r\n\r\n' % path).encode())
            head, _, body = got.partition(b'\r\n\r\n')
            self.assertIn(b' 200 ', head)
            self.assertEqual(body, b'')
            if size:
                self.assertIn(b'Content-Length: %d' % size, head)
        self.assertNotIn('Paket gönderildi', self.out.getvalue())

    def test_everything_else_is_404(self):
        for path in ('/', '/secret.txt', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/www/', '/reports/',
                     '/EkaTVDiagnostics.zip/', '/./EkaTVDiagnostics.zip', '/EkaTVDiagnostics.zip%00',
                     '/ekatvdiagnostics.zip', '/etc/passwd', '/ekatv/report/x', '/ekatv/', '/ekatv-test.mp4', '/media/',
                     '/media', '/media/secret.txt', '/media/../secret.txt', '/media/%2e%2e/%2e%2e/secret.txt'):
            status, _, body = self.request('GET', path)
            self.assertEqual((status, b'gizli' in body), (404, False), path)
        self.assertEqual(self.request('POST', '/widgetlist.xml', b'x')[0], 404)
        self.assertEqual(self.request('OPTIONS', '/x')[0], 404)
        self.assertEqual(self.request('DELETE', '/EkaTVDiagnostics.zip')[0], 501)

    def test_unknown_path_cannot_inject_terminal(self):
        self.raw(b'GET /\x1b]0;pwned\x07%1b[31mx HTTP/1.0\r\n\r\n')
        self.wait_for('yok sayılan istek')
        self.assertNotIn('\x1b', self.out.getvalue())

    def test_ranges(self):
        for path, data in (('/EkaTVDiagnostics.zip', self.data), ('/media/ekatv-test.mp4', self.video)):
            size = len(data)
            for value, status, body in (('bytes=0-9', 206, data[:10]), ('bytes=10-', 206, data[10:]),
                                        ('bytes=-5', 206, data[-5:]), ('bytes=0-999999999', 206, data),
                                        ('bytes=%d-' % size, 416, b''), ('bytes=0-1,3-4', 200, data), ('junk', 200, data)):
                got = self.request('GET', path, headers={'Range': value})
                self.assertEqual((got[0], got[2]), (status, body), value)
                self.assertEqual(got[1]['Content-Length'], str(len(body)))
            got = self.request('GET', path, headers={'Range': 'bytes=0-9'})
            self.assertEqual(got[1]['Content-Range'], 'bytes 0-9/%d' % size)

    def test_media(self):
        status, headers, body = self.request('GET', '/media/ekatv-test.mp4?x=1')
        self.assertEqual((status, body, headers['Content-Type'], headers['Accept-Ranges'], headers['Connection']),
                         (200, self.video, 'video/mp4', 'bytes', 'close'))
        self.request('GET', '/media/ekatv-test.mp4', headers={'Range': 'bytes=5-'})
        head = self.raw(b'GET /media/ekatv-test.mp4 HTTP/1.1\r\nHost: x\r\nRange: bytes=0-1\r\n\r\n')
        self.assertTrue(head.startswith(b'HTTP/1.1 206 '), head[:40])
        self.assertEqual(self.out.getvalue().count('test dosyasını açıyor'), 1)
        self.assertNotIn('Paket', self.out.getvalue())

    def test_file_swapped_after_start(self):
        path = Path(self.entry.path)
        for target in ('secret.txt', self.write('same-size.txt', b'gizli'.ljust(len(self.data), b'!')).name):
            path.unlink()
            path.symlink_to(self.tmp / target)
            status, _, body = self.request('GET', '/EkaTVDiagnostics.zip')
            self.assertEqual((status, b'gizli' in body), (500, False), target)

    def test_aborted_download_is_reported(self):
        big = self.write('www/big.zip', b'\0' * (20 * 1024 * 1024))
        self.service.site.packages['/big.zip'] = ek.Entry('Big', 'Big', 'd', 'big.zip', str(big))
        with socket.create_connection(('127.0.0.1', self.port), timeout=10) as sock:
            sock.sendall(b'GET /big.zip HTTP/1.0\r\n\r\n')
            sock.recv(1000)
        self.wait_for('Paket yarıda kesildi')
        self.assertNotIn('Paket gönderildi', self.out.getvalue())

    def test_port_busy(self):
        with self.assertRaises(ek.InstallError) as ctx:
            ek.open_server(self.address, self.port, self.service.site)
        self.assertIn('port kullanımda', str(ctx.exception))

    def test_port_permission(self):
        with mock.patch.object(ek, 'Server', side_effect=PermissionError(errno.EACCES, 'x')):
            with self.assertRaises(ek.InstallError) as ctx:
                ek.open_server(self.address, 80, None)
        self.assertIn('izin yok', str(ctx.exception))

    def test_port_is_free_after_stop_even_with_idle_client(self):
        idle = socket.create_connection(('127.0.0.1', self.port), timeout=10)
        self.addCleanup(idle.close)
        time.sleep(0.1)
        started = time.monotonic()
        self.service.stop()
        self.assertLess(time.monotonic() - started, 3)
        self.assertFalse([t for t in threading.enumerate() if 'process_request_thread' in t.name])
        again = ek.Service(self.address, self.port, self.service.site)
        again.start()
        again.stop()

    def test_reopens_when_hotspot_returns(self):
        with mock.patch.object(ek, 'is_ours', return_value=False):
            self.service.check()
        self.wait_for('bağlantısı gitti')
        self.service.check()
        self.wait_for('Ağ hazır: 127.0.0.1')
        self.assertEqual(self.request('GET', '/widgetlist.xml')[0], 200)

    def test_probe_sees_live_server_and_is_not_a_client(self):
        self.assertIs(self.service.alive(), True)
        self.service.check()
        self.assertNotIn('bağlandı', self.out.getvalue())
        self.assertFalse(self.service.server.probes)

    def test_reopens_when_ios_kills_the_port(self):
        self.service.server.shutdown()
        self.service.server.server_close()
        self.assertIs(self.service.alive(), False)
        self.service.check()
        self.wait_for('Port kapanmıştı')
        self.assertEqual(self.request('GET', '/widgetlist.xml')[0], 200)
        self.wait_for('Televizyon bağlandı')

    def test_running_transfer_is_never_cut_by_the_probe(self):
        idle = socket.create_connection(('127.0.0.1', self.port), timeout=10)
        self.addCleanup(idle.close)
        self.wait_for('Televizyon bağlandı')
        with mock.patch.object(self.service, 'alive', return_value=False):
            self.service.check()
        self.assertNotIn('Port kapanmıştı', self.out.getvalue())

    def test_unclear_probe_does_not_restart(self):
        with mock.patch.object(self.service, 'alive', return_value=None):
            self.service.check()
        self.assertNotIn('Port kapanmıştı', self.out.getvalue())

    def test_client_limit(self):
        with mock.patch.object(ek, 'MAX_CLIENTS', 0):
            try:
                got = self.raw(b'GET /widgetlist.xml HTTP/1.0\r\n\r\n')
            except ConnectionError:
                got = b''
        self.assertEqual(got, b'')


class WildcardServerTest(ServerCase):
    """Adres henüz yokken 0.0.0.0 dinlenir; beklenmeyen yerel adrese gelen bağlantı düşürülür."""
    address = ek.Address('172.20.10.1', '', ['172.20.10.1'])

    def test_wrong_local_address_is_dropped(self):
        try:
            got = self.raw(b'GET /widgetlist.xml HTTP/1.0\r\n\r\n')
        except ConnectionError:
            got = b''
        self.assertEqual(got, b'')
        self.wait_for('--ip 127.0.0.1')

    def test_filter(self):
        server = self.service.server

        def ok(client, local):
            return server.verify_request(mock.Mock(getsockname=lambda: (local, 80)), (client, 5))
        self.assertTrue(ok('172.20.10.3', '172.20.10.1'))
        self.assertFalse(ok('10.5.5.5', '10.5.5.9'))              # mobil şebekedeki başka abone
        self.assertFalse(ok('85.1.1.1', '172.20.10.1'))
        self.assertFalse(ok('100.64.0.9', '172.20.10.1'))


# ------------------------------------------------------------------ rapor ve ping

class ReportTest(ServerCase):
    TYPE = {'Content-Type': 'text/plain;charset=UTF-8'}

    def files(self):
        return sorted(os.listdir(self.reports)) if self.reports.is_dir() else []

    def test_ping(self):
        status, headers, body = self.request('GET', '/ekatv/ping?x=1')
        self.assertEqual((status, headers['Access-Control-Allow-Origin']), (200, '*'))
        self.assertEqual(json.loads(body), {'ok': True, 'app': 'ekatv-installer', 'version': ek.INSTALLER_VERSION})

    def test_options(self):
        for path in ('/ekatv/report', '/ekatv/ping'):
            status, headers, _ = self.request('OPTIONS', path)
            self.assertEqual((status, headers['Access-Control-Allow-Origin']), (200, '*'))
            self.assertIn('POST', headers['Access-Control-Allow-Methods'])
            self.assertEqual(headers['Access-Control-Allow-Headers'], 'Content-Type')

    def test_saved_and_shown(self):
        text = 'Model: UE46F8000\nUydu: çalışıyor ✔\n' + '\n'.join('satır %d' % i for i in range(1, 60))
        status, headers, body = self.request('POST', '/ekatv/report', text.encode('utf-8'), self.TYPE)
        self.assertEqual((status, json.loads(body), headers['Access-Control-Allow-Origin']), (200, {'ok': True}, '*'))
        name, = self.files()
        self.assertRegex(name, r'\Aekatv-rapor-\d{8}-\d{6}\.txt\Z')
        self.assertEqual((self.reports / name).read_text('utf-8'), text)
        self.wait_for('satır daha dosyada')
        out = self.out.getvalue()
        for expected in ('Televizyondan test raporu geldi ✔', '~/reports/' + name, 'a-Shell > EkaTV > reports',
                         'satır 38\n'):
            self.assertIn(expected, out)
        self.assertNotIn('satır 39\n', out)

    def test_escape_sequences(self):
        evil = ('A\x1b[2J\x1b[31mB\x1b]0;baslik\x07C\x1b]52;c;ZXZpbA==\x1b\\D\x9b31mE\x07\x08F\x00G\x7f\u202eH\rI'
                '\x1bPq\x1b\\J\x1b]8;;http://x\n\x1bcK')
        self.assertEqual(self.request('POST', '/ekatv/report', evil.encode('utf-8'), self.TYPE)[0], 200)
        self.wait_for('ABCDEFGH')
        self.wait_for('K\n')
        saved = (self.reports / self.files()[0]).read_text('utf-8')
        for text in (self.out.getvalue(), saved):
            self.assertIsNone(re.search('[\x00-\x08\x0b-\x1f\x7f-\x9f\u202e]', text))
        self.assertIn('\\x1b[2J', saved)            # kanıt kaybolmasın diye görünür yazılır

    def test_long_lines_are_cut_on_screen_only(self):
        self.request('POST', '/ekatv/report', b'x' * 5000)
        self.wait_for('…')
        self.assertLess(max(map(len, self.out.getvalue().split('\n'))), 200)
        self.assertEqual((self.reports / self.files()[0]).stat().st_size, 5000)

    def test_size_limit(self):
        self.assertEqual(self.request('POST', '/ekatv/report', b'x' * ek.MAX_REPORT, self.TYPE)[0], 200)
        status, headers, body = self.request('POST', '/ekatv/report', b'x' * (ek.MAX_REPORT + 1), self.TYPE)
        self.assertEqual((status, headers['Access-Control-Allow-Origin'], json.loads(body)['ok']), (413, '*', False))
        self.assertEqual(len(self.files()), 1)

    def test_bad_requests(self):
        head = b'POST /ekatv/report HTTP/1.0\r\n'
        for request, status in ((head + b'\r\n', 411),
                                (head + b'Transfer-Encoding: chunked\r\n\r\n1\r\nx\r\n0\r\n\r\n', 411),
                                (head + b'Content-Length: -5\r\n\r\n', 400), (head + b'Content-Length: abc\r\n\r\n', 400),
                                (head + b'Content-Length: 0\r\n\r\n', 400)):
            got = self.raw(request)
            self.assertIn(b' %d ' % status, got.split(b'\r\n')[0])
            self.assertIn(b'Access-Control-Allow-Origin: *', got)
        self.assertEqual(self.request('GET', '/ekatv/report')[0], 405)
        self.assertEqual(self.files(), [])

    def test_truncated_body_is_not_saved(self):
        with socket.create_connection(('127.0.0.1', self.port), timeout=10) as sock:
            sock.sendall(b'POST /ekatv/report HTTP/1.0\r\nContent-Length: 100\r\n\r\nyarim')
            sock.shutdown(socket.SHUT_WR)
            self.assertIn(b' 400 ', sock.recv(1000))
        self.assertEqual(self.files(), [])

    def test_client_cannot_choose_the_name(self):
        self.request('POST', '/ekatv/report?name=../../evil.txt', b'x', {'Content-Disposition': 'filename=../evil'})
        self.assertRegex(self.files()[0], r'\Aekatv-rapor-')

    def test_keeps_last_fifty(self):
        self.reports.mkdir()
        for i in range(60):
            (self.reports / ('ekatv-rapor-20200101-%06d.txt' % i)).write_text('x')
        (self.reports / 'benim-notum.txt').write_text('x')
        with mock.patch.object(ek.time, 'strftime', return_value='20300101-000000'):
            for _ in range(3):
                self.assertEqual(self.service.site.save_report('x')[-4:], '.txt')
        names = self.files()
        self.assertIn('benim-notum.txt', names)
        self.assertEqual(len(names), ek.KEEP_REPORTS + 1)
        for name in ('ekatv-rapor-20300101-000000.txt', 'ekatv-rapor-20300101-000000-2.txt',
                     'ekatv-rapor-20300101-000000-3.txt', 'ekatv-rapor-20200101-000059.txt'):
            self.assertIn(name, names)
        self.assertNotIn('ekatv-rapor-20200101-000012.txt', names)


# ----------------------------------------------------------------------- indirme

class ReleaseServer:
    """GitHub'ın yerine geçen küçük sunucu: {yol: gövde} ya da {yol: [her istek için bir yanıt]}."""

    def __init__(self, files):
        self.files, self.hits = files, []
        outer = self

        class Reply(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                outer.hits.append(self.path)
                item = outer.files.get(self.path)
                if isinstance(item, list):
                    item = item.pop(0) if len(item) > 1 else item[0]
                if item is None or isinstance(item, int):
                    self.send_error(item or 404)
                    return
                body, claimed = item if isinstance(item, tuple) else (item, None)
                self.send_response(200)
                self.send_header('Content-Length', str(claimed or len(body)))
                self.end_headers()
                self.wfile.write(body)
        self.httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Reply)
        self.url = 'http://127.0.0.1:%d' % self.httpd.server_port
        threading.Thread(target=self.httpd.serve_forever, args=(0.05,), daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class DownloadCase(TempCase):
    LATEST = '/latest/download/manifest.json'
    DIAG = '/download/v0.1.0/' + DIAG_FILE
    TICK = '/download/v0.1.0/' + TICK_FILE

    def setUp(self):
        super().setUp()
        self.diag, self.tick = make_zip(title='Diag'), make_zip(title='Tick')
        self.packages = [package('EkaTVDiagnostics', self.diag, file=DIAG_FILE),
                         package(ek.TICKER_ID, self.tick, file=TICK_FILE, default=False)]
        self.release = ReleaseServer({
            self.LATEST: manifest_bytes(self.packages), '/download/v0.1.0/manifest.json': manifest_bytes(self.packages),
            self.DIAG: self.diag, self.TICK: self.tick})
        self.addCleanup(self.release.close)
        patch = mock.patch.object(ek, 'RELEASES', self.release.url)
        patch.start()
        self.addCleanup(patch.stop)

    def main(self, *args):
        return ek.main(['--no-serve', *args])

    @property
    def www(self):
        return self.tmp / 'Documents/EkaTV/www'

    def leftovers(self):
        return [str(p) for p in self.tmp.rglob('*.part')]


class DownloadTest(DownloadCase):
    def test_default_install_uses_versioned_urls(self):
        self.assertEqual(self.main(), 0, self.out.getvalue())
        self.assertEqual(self.release.hits, [self.LATEST, self.DIAG])
        self.assertEqual(sorted(os.listdir(self.www)), [DIAG_FILE, 'widgetlist.xml'])
        self.assertEqual((self.www / DIAG_FILE).read_bytes(), self.diag)
        widget = ET.parse(str(self.www / 'widgetlist.xml')).getroot().find('list/widget')
        self.assertEqual(widget.get('id'), 'EkaTVDiagnostics')
        self.assertEqual(widget.find('compression').get('size'), str(len(self.diag)))
        self.assertTrue(widget.findtext('download').endswith('/' + DIAG_FILE))
        self.assertEqual(self.leftovers(), [])

    def test_second_run_does_not_download_again(self):
        self.main()
        self.release.hits.clear()
        self.assertEqual(self.main('--ticker'), 0)
        self.assertEqual(self.release.hits, [self.LATEST, self.TICK])
        self.assertIn('zaten inmiş', self.out.getvalue())
        self.assertEqual(self.main(), 0)
        self.assertIn('"EkaTVTickerTest" geçen sefer listedeydi', self.out.getvalue())
        self.assertFalse((self.www / TICK_FILE).exists())

    def test_release_option(self):
        self.assertEqual(self.main('--release', 'v0.1.0', '--only', 'EkaTVTickerTest'), 0)
        self.assertEqual(self.release.hits, ['/download/v0.1.0/manifest.json', self.TICK])
        self.assertEqual(self.main('--release', 'v9.9.9'), 1)
        self.assertEqual(self.main('--release', '../x'), 1)

    def test_base_url(self):
        mirror = ReleaseServer({'/m/manifest.json': manifest_bytes(self.packages), '/m/' + DIAG_FILE: self.diag})
        self.addCleanup(mirror.close)
        self.assertEqual(self.main('--base-url', mirror.url + '/m/'), 0)
        self.assertEqual(self.main('--base-url', 'http://example.com/x'), 1)
        self.assertEqual(self.main('--base-url', 'file:///etc'), 1)

    def test_bad_hash_is_refused(self):
        self.release.files[self.DIAG] = self.diag[:-1] + b'!'
        self.assertEqual(self.main(), 1)
        self.assertEqual(self.release.hits.count(self.DIAG), 3)
        self.assertIn('SHA-256', self.out.getvalue())
        self.assertFalse(list(self.tmp.rglob('*.zip')))
        self.assertEqual(self.leftovers(), [])

    def test_truncated_then_server_error_then_success(self):
        self.release.files[self.DIAG] = [(self.diag[:100], len(self.diag)), 503, self.diag]
        self.assertEqual(self.main(), 0, self.out.getvalue())
        self.assertEqual(self.out.getvalue().count('yeniden deniyorum'), 2)
        self.assertEqual((self.www / DIAG_FILE).read_bytes(), self.diag)

    def test_truncated_every_time(self):
        self.release.files[self.DIAG] = (self.diag[:100], len(self.diag))
        self.assertEqual(self.main(), 1)
        self.assertIn(DIAG_FILE + ' indirilemedi', self.out.getvalue())
        self.assertIn('yarıda kesildi', self.out.getvalue())
        self.assertEqual(self.leftovers(), [])

    def test_oversized_download_is_stopped(self):
        self.release.files[self.DIAG] = self.diag + b'x' * 10
        self.assertEqual(self.main(), 1)

    def test_correct_hash_but_unsafe_zip(self):
        evil = make_zip({'config.xml': '', 'index.html': '', '../../evil': 'x'})
        self.release.files[self.LATEST] = manifest_bytes([package('EkaTVDiagnostics', evil, file=DIAG_FILE)])
        self.release.files[self.DIAG] = evil
        self.assertEqual(self.main(), 1)
        self.assertIn('tehlikeli', self.out.getvalue())

    def test_missing_release(self):
        self.release.files.clear()
        self.assertEqual(self.main(), 1)
        self.assertEqual(len(self.release.hits), 1)
        self.assertIn('Yayınlanmış', self.out.getvalue())

    def test_offline_uses_verified_copy(self):
        self.assertEqual(self.main(), 0)
        with mock.patch.object(ek, 'RELEASES', 'http://127.0.0.1:1'):
            self.assertEqual(self.main(), 0)
            self.assertIn('Daha önce indirilip doğrulanmış v0.1.0', self.out.getvalue())
            self.assertEqual(self.main('--ticker'), 1)          # o paket hiç indirilmedi
            (self.tmp / 'Documents/EkaTV/cache/v0.1.0' / DIAG_FILE).write_bytes(self.diag + b'x')
            self.assertEqual(self.main(), 1)                    # bozulan kopya kullanılmaz
        self.assertIn('internetini', self.out.getvalue())

    def test_new_version_prunes_old_cache(self):
        self.main()
        self.release.files[self.LATEST] = manifest_bytes(self.packages, '0.2.0')
        self.release.files['/download/v0.2.0/' + DIAG_FILE] = self.diag
        self.assertEqual(self.main(), 0)
        self.assertEqual(sorted(os.listdir(self.tmp / 'Documents/EkaTV/cache')), ['latest.txt', 'v0.2.0'])

    def test_keeps_old_apps_by_default_and_says_so(self):
        self.write('Documents/TV/widgetlist.xml',
                   '<widget id="Emby"><title>Emby</title><download>http://1/Emby.zip</download></widget>')
        self.write('Documents/TV/Emby.zip', make_zip())
        self.assertEqual(self.main(), 0)
        self.assertRegex(self.out.getvalue(), r'• Emby \(.*\) — eski uygulaman')
        self.assertNotIn('DİKKAT', self.out.getvalue())
        ids = [w.get('id') for w in ET.parse(str(self.www / 'widgetlist.xml')).getroot().iter('widget')]
        self.assertEqual(ids, ['EkaTVDiagnostics', 'Emby'])
        self.assertEqual(self.main('--no-keep'), 0)
        self.assertIn('DİKKAT', self.out.getvalue())
        self.assertEqual(sorted(os.listdir(self.www)), [DIAG_FILE, 'widgetlist.xml'])
        self.assertTrue((self.tmp / 'Documents/TV/Emby.zip').exists())

    def test_warns_when_no_old_apps_found(self):
        self.assertEqual(self.main(), 0)
        for text in ('DİKKAT: Emby, Media Station X', '~/Documents/TV', '~/Documents/EkaTV/extra'):
            self.assertIn(text, self.out.getvalue())

    def with_media(self, *items):
        self.release.files[self.LATEST] = manifest_bytes(self.packages, media=list(items))

    def test_media_is_downloaded_but_not_listed(self):
        self.with_media(media('ekatv-test.mp4', b'video'), media('ekatv-test.mp3', b'ses', 'audio/mpeg'))
        self.release.files['/download/v0.1.0/ekatv-test.mp4'] = b'video'
        self.release.files['/download/v0.1.0/ekatv-test.mp3'] = b'ses'
        self.assertEqual(self.main(), 0)
        self.assertEqual(sorted(os.listdir(self.www / 'media')), ['ekatv-test.mp3', 'ekatv-test.mp4'])
        self.assertNotIn('ekatv-test', (self.www / 'widgetlist.xml').read_text('utf-8'))
        self.assertNotIn('test video/ses', self.out.getvalue())
        self.with_media()
        self.assertEqual(self.main(), 0)
        self.assertEqual(os.listdir(self.www / 'media'), [])

    def test_media_failure_only_warns(self):
        self.with_media(media('missing.mp4', b'video'), media('wrong.mp4', b'video'), media('ok.mp3', b'ses', 'audio/mpeg'),
                        media('../evil.mp4', b'x'))
        self.release.files['/download/v0.1.0/wrong.mp4'] = b'VIDEO'
        self.release.files['/download/v0.1.0/ok.mp3'] = b'ses'
        self.assertEqual(self.main(), 0, self.out.getvalue())
        self.assertEqual(os.listdir(self.www / 'media'), ['ok.mp3'])
        self.assertIn('3 test video/ses dosyası alınamadı', self.out.getvalue())
        self.assertEqual(self.leftovers(), [])

    def test_https_cannot_be_redirected_to_http(self):
        handler = ek._SafeRedirect()
        request = ek.urllib.request.Request('https://github.com/x')
        with self.assertRaises(ek.InstallError):
            handler.redirect_request(request, None, 302, 'Found', {}, 'http://evil/x')
        self.assertIsNotNone(handler.redirect_request(request, None, 302, 'Found', {}, 'https://ok/x'))

    def test_certificate_failure_is_explained_and_never_bypassed(self):
        error = ek.urllib.error.URLError(ssl.SSLCertVerificationError(1, 'certificate verify failed'))
        with mock.patch.object(ek.Fetcher, '_open', autospec=True, side_effect=error) as opened, \
                mock.patch.object(ek.Fetcher, '_widen', side_effect=[True, False]):
            self.assertEqual(self.main(), 1)
        self.assertEqual(opened.call_count, 2)
        self.assertIn('tarih ve saatini', self.out.getvalue())

    def test_verification_is_on_and_fallback_ca_is_loaded(self):
        if not ek.ca_candidates():
            self.skipTest('bu makinede CA dosyası yok')
        fetcher = ek.Fetcher()
        with contextlib.suppress(Exception):
            fetcher._open('http://127.0.0.1:1/')
        self.assertTrue(fetcher._widen())
        self.assertFalse(fetcher._widen())
        self.assertEqual(fetcher._context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(fetcher._context.check_hostname)

    def test_disk_full(self):
        with mock.patch.object(ek, 'write_atomic', side_effect=OSError(errno.ENOSPC, 'full')):
            self.assertEqual(self.main(), 1)
        self.assertIn('yer kalmamış', self.out.getvalue())

    def test_bad_options(self):
        for args in (['--nope'], ['--port', '99999'], ['--port', 'x'], ['--ip', 'x']):
            self.assertEqual(self.main(*args), 1, args)
        self.assertEqual(self.release.hits, [])


# ---------------------------------------------------------------------- klavye

@unittest.skipIf(os.name == 'nt', 'select yalnız soketlerde çalışır')
class KeyboardTest(unittest.TestCase):
    def feed(self, *chunks):
        r, w = os.pipe()
        self.addCleanup(os.close, r)
        keyboard = ek.Keyboard(r)
        results = []
        for chunk in chunks:
            os.write(w, chunk)
            results.append(keyboard.wait(0.1))
        os.close(w)
        return results, keyboard

    def test_words(self):
        self.assertEqual(self.feed(b'\n', b'hello\n', b' Q \n')[0], [False, False, True])
        self.assertEqual(self.feed(b'qui', b't\r')[0], [False, True])
        self.assertEqual(self.feed('çık\n'.encode('utf-8'))[0], [True])
        self.assertEqual(self.feed(b'q')[0], [True])            # satır tamponu olmayan terminal

    def test_closed_input_does_not_spin(self):
        _, keyboard = self.feed()
        self.assertFalse(keyboard.wait(0))
        self.assertIsNone(keyboard.fd)
        started = time.monotonic()
        self.assertFalse(keyboard.wait(0.1))
        self.assertGreater(time.monotonic() - started, 0.08)


# --------------------------------------------------------------------- uçtan uca

class LaunchTest(TempCase):
    """Gerçek komut satırlarını ayrı bir Python sürecinde çalıştırır (yalnız testte)."""

    ARGS = ['--local', 'dist', '--ip', '127.0.0.1', '--port', '0']

    def setUp(self):
        super().setUp()
        self.diag = make_zip()
        self.write('dist/manifest.json', manifest_bytes(
            [package('EkaTVDiagnostics', self.diag, file=DIAG_FILE, title='EkaTV Diagnostics')],
            media=[media('ekatv-test.mp4', b'video')]))
        self.write('dist/' + DIAG_FILE, self.diag)
        self.write('dist/ekatv-test.mp4', b'video')
        self.env = dict(os.environ, HOME=str(self.tmp), PYTHONDONTWRITEBYTECODE='1')
        for name in ('EKATV_ARGS', 'PYTHONIOENCODING'):
            self.env.pop(name, None)

    def start(self, command, env=None):
        proc = subprocess.Popen([sys.executable, *command], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, env=dict(self.env, **(env or {})), cwd=str(self.tmp))
        self.addCleanup(proc.wait)
        self.addCleanup(proc.stdout.close)
        self.addCleanup(proc.stdin.close)
        self.addCleanup(lambda: proc.poll() is None and proc.kill())
        return proc

    def drive(self, proc):
        """Çıktıdaki adresi bul, televizyon gibi davran, rapor gönder."""
        text = ''
        while 'Televizyon bekleniyor' not in text:
            line = proc.stdout.readline().decode('utf-8')
            self.assertTrue(line, 'erken kapandı:\n' + text)
            text += line
        port = int(re.search(r'127\.0\.0\.1:(\d+)', text).group(1))

        def call(method, path, body=None):
            conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
            conn.request(method, path, body)
            response = conn.getresponse()
            data = response.read()
            conn.close()
            self.assertEqual(response.status, 200)
            return data
        widget = ET.fromstring(call('GET', '/widgetlist.xml?timestamp=1')).find('list/widget')
        self.assertEqual(call('GET', '/' + widget.findtext('download').rsplit('/', 1)[1]), self.diag)
        self.assertEqual(call('GET', '/media/ekatv-test.mp4'), b'video')
        call('POST', '/ekatv/report', 'sonuç: tamam'.encode('utf-8'))
        return text

    def finish(self, proc):
        out, _ = proc.communicate(timeout=15)
        return out.decode('utf-8')

    def web(self):
        server = ReleaseServer({'/ekatv-install.py': SCRIPT.read_bytes()})
        self.addCleanup(server.close)
        return LAUNCH % (server.url + '/ekatv-install.py')

    def test_exec_from_url_with_arguments_and_quit(self):
        proc = self.start(['-c', self.web(), *self.ARGS])
        text = self.drive(proc)
        self.assertIn('5. Bitince "EkaTV Diagnostics" uygulamasını aç.', text)
        proc.stdin.write(b'q\n')
        proc.stdin.flush()
        rest = self.finish(proc)
        self.assertEqual(proc.returncode, 0, rest)
        self.assertIn('Paket gönderildi', rest)
        self.assertIn('sonuç: tamam', rest)
        self.assertNotIn('Traceback', rest)
        self.assertEqual(len(list((self.tmp / 'Documents/EkaTV/reports').glob('ekatv-rapor-*.txt'))), 1)

    def test_exec_with_environment_arguments(self):
        proc = self.start(['-c', self.web()], {'EKATV_ARGS': '--local "dist" --no-serve --ip 172.20.10.1'})
        out = self.finish(proc)
        self.assertEqual(proc.returncode, 0, out)
        self.assertIn('<download>http://172.20.10.1/%s</download>' % DIAG_FILE,
                      (self.tmp / 'Documents/EkaTV/www/widgetlist.xml').read_text('utf-8'))

    @unittest.skipIf(os.name == 'nt', 'POSIX')
    def test_file_form_and_ctrl_c(self):
        proc = self.start([str(SCRIPT), *self.ARGS])
        self.drive(proc)
        proc.send_signal(signal.SIGINT)
        rest = self.finish(proc)
        self.assertEqual(proc.returncode, 130, rest)
        self.assertIn('Durduruldu', rest)
        self.assertNotIn('Traceback', rest)

    def test_ascii_terminal(self):
        proc = self.start([str(SCRIPT), '--local', 'dist', '--no-serve'],
                          {'PYTHONIOENCODING': 'ascii', 'LC_ALL': 'C', 'PYTHONUTF8': '0'})
        self.assertIn('Dosyalar hazır', self.finish(proc))
        self.assertEqual(proc.returncode, 0)

    def test_damaged_local_package(self):
        self.write('dist/' + DIAG_FILE, self.diag + b'x')
        proc = self.start([str(SCRIPT), *self.ARGS])
        out = self.finish(proc)
        self.assertEqual(proc.returncode, 1)
        self.assertIn('bozuk', out)
        self.assertNotIn('Traceback', out)

    def test_help(self):
        proc = self.start([str(SCRIPT), '--help'])
        self.assertIn('--ticker', self.finish(proc))
        self.assertEqual(proc.returncode, 0)


if __name__ == '__main__':
    unittest.main()
