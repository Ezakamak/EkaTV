# -*- coding: utf-8 -*-
"""EkaTV kurulum aracı (iPhone / a-Shell).

Paketleri indirir, doğrular ve eski Samsung Orsay televizyonun "Start App Sync"
ile okuyabileceği http://<ip>/widgetlist.xml adresini bu cihazdan sunar.

Tek satırla çalışır (a-Shell):
  python3 -c "import urllib.request as u;exec(u.urlopen('https://github.com/Ezakamak/EkaTV/releases/latest/download/ekatv-install.py').read())"

Design constraints (please keep them):
* One file, stdlib only, Python 3.8+. It may run through exec() from `python3 -c`,
  so never use __file__ and expect sys.argv[0] == '-c'.
* One process. In a-Shell "processes" are threads of the app and starting Python
  again and again can crash it: no subprocess, no multiprocessing, no fork.
* Every thread must be finished before Python exits, for the same reason.
"""
import argparse
import codecs
import errno
import hashlib
import html
import http.server
import ipaddress
import json
import os
import re
import select
import shlex
import shutil
import socket
import socketserver
import ssl
import stat
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

INSTALLER_VERSION = '0.4.0'
RELEASES = 'https://github.com/Ezakamak/EkaTV/releases'
HOTSPOT_IP = '172.20.10.1'
MAIN_ID = 'EkaTV'
TICKER_ID = 'EkaTVTickerTest'
DIAGNOSTICS_ID = 'EkaTVDiagnostics'
USER_AGENT = 'ekatv-installer/' + INSTALLER_VERSION

MAX_MANIFEST = 256 * 1024
MAX_PACKAGE = 100 * 1024 * 1024
MAX_UNPACKED = 200 * 1024 * 1024
MAX_ENTRIES = 5000
MAX_REPORT = 256 * 1024
KEEP_REPORTS = 50
REPORT_LINES = 40
MAX_CLIENTS = 32
CHUNK = 64 * 1024
NET_TIMEOUT = 20
CLIENT_TIMEOUT = 60
RETRY_WAITS = (1, 3)          # 3 deneme

ID_RE = re.compile(r'[A-Za-z][A-Za-z0-9_]{0,63}\Z')
FILE_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}(?:\.[A-Za-z0-9_-]{1,64}){0,4}\.zip\Z')
MEDIA_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}(?:\.[A-Za-z0-9_-]{1,64}){0,4}\.(?:mp4|mp3|m4a|aac|ts|jpg|png)\Z')
MEDIA_TYPE_RE = re.compile(r'(?:video|audio|image)/[a-z0-9][a-z0-9.+-]{0,40}\Z')
# Samsung SDK'sının paket adı: <kimlik>_<sürüm>_<bölge>_<tarih>.zip
SDK_NAME_RE = re.compile(r'(.+?)_\d+(?:\.\d+)+_[A-Za-z]+_\d{8}\Z')
VERSION_RE = re.compile(r'\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z]{1,16}(?:\.[0-9A-Za-z]{1,16}){0,3})?\Z')
SHA_RE = re.compile(r'[0-9a-f]{64}\Z')
REPORT_RE = re.compile(r'ekatv-rapor-(\d{8}-\d{6})(?:-(\d+))?\.txt\Z')


class InstallError(Exception):
    """Kullanıcıya olduğu gibi gösterilen hata."""


class NetError(InstallError):
    """Ağ yok ya da sunucuya ulaşılamadı."""


class NotFound(InstallError):
    pass


class BadDownload(InstallError):
    """Eksik ya da özeti tutmayan indirme."""


class BadPackage(InstallError):
    pass


# --------------------------------------------------------------------- ekran

_print_lock = threading.Lock()


def say(text=''):
    with _print_lock:
        try:
            print(text, flush=True)
        except UnicodeEncodeError:
            print(text.encode('ascii', 'replace').decode('ascii'), flush=True)
        except (OSError, ValueError):
            pass


# ESC'li diziler (CSI, OSC, DCS...), sonra kalan denetim karakterleri. Rapor ağdan
# gelir; süzülmeden yazılırsa terminale komut gönderebilir.
_ESC_SEQ = re.compile('(?:\x1b\\[|\x9b)[0-?]*[ -/]*[@-~]'
                      '|(?:\x1b[\\]PX^_]|[\x9d\x90\x98\x9e\x9f])[^\x07\x1b\x9c\n]*(?:\x07|\x1b\\\\|\x9c)?'
                      '|\x1b[ -/]*[0-~]')
_CONTROL = re.compile('[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]')


def clean(text, limit=160):
    """Tek satırlık, terminal için güvenli metin."""
    text = _CONTROL.sub('', _ESC_SEQ.sub('', text)).replace('\n', ' ').replace('\t', '  ')
    return text if len(text) <= limit else text[:limit - 1] + '…'


def tidy(path):
    """iPhone'daki uzun kapsayıcı yolu yerine ~/Documents/... göster."""
    home = os.path.expanduser('~')
    return '~' + path[len(home):] if path.startswith(home + os.sep) else path


def human(size):
    if size < 1024:
        return '%d bayt' % size
    if size < 1024 * 1024:
        return '%d KB' % round(size / 1024)
    return ('%.1f MB' % (size / 1048576)).replace('.', ',')


# --------------------------------------------------------------- sürüm dosyası

def _text(value, where, limit=200):
    if not isinstance(value, str) or not value.strip() or len(value) > limit or _CONTROL.search(value) \
            or '\n' in value or '\t' in value:
        raise InstallError('Sürüm dosyası geçersiz: %s' % where)
    return value.strip()


def parse_manifest(data, expect_version=None):
    """Sıkı denetim: tanımadığımız biçimdeki hiçbir dosya adı ya da kimlik geçmez."""
    try:
        doc = json.loads(data.decode('utf-8'))
    except (ValueError, RecursionError):
        raise InstallError('Sürüm dosyası okunamadı (bozuk JSON).')
    if not isinstance(doc, dict) or type(doc.get('schema')) is not int:
        raise InstallError('Sürüm dosyası geçersiz: schema')
    if doc['schema'] != 1:
        raise InstallError('Bu kurulum aracı eski kalmış. En yeni sürümünü çalıştır.')
    version = doc.get('version')
    if not isinstance(version, str) or not VERSION_RE.match(version):
        raise InstallError('Sürüm dosyası geçersiz: version')
    if expect_version and version != expect_version:
        raise InstallError('İstenen sürüm %s ama dosya %s diyor.' % (expect_version, version))
    raw = doc.get('packages')
    if not isinstance(raw, list) or not 1 <= len(raw) <= 20:
        raise InstallError('Sürüm dosyası geçersiz: packages')
    packages, seen = [], set()
    for item in raw:
        if not isinstance(item, dict):
            raise InstallError('Sürüm dosyası geçersiz: paket')
        pid, name, size, sha = (item.get(k) for k in ('id', 'file', 'size', 'sha256'))
        if not isinstance(pid, str) or not ID_RE.match(pid):
            raise InstallError('Sürüm dosyası geçersiz: paket kimliği')
        if not isinstance(name, str) or not FILE_RE.match(name):
            raise InstallError('Sürüm dosyası geçersiz: %s dosya adı' % pid)
        if type(size) is not int or not 0 < size <= MAX_PACKAGE:
            raise InstallError('Sürüm dosyası geçersiz: %s boyutu' % pid)
        if not isinstance(sha, str) or not SHA_RE.match(sha.lower()):
            raise InstallError('Sürüm dosyası geçersiz: %s SHA-256' % pid)
        if type(item.get('default', False)) is not bool:
            raise InstallError('Sürüm dosyası geçersiz: %s default' % pid)
        for key in ('id:' + pid.lower(), 'file:' + name.lower()):
            if key in seen:
                raise InstallError('Sürüm dosyası geçersiz: %s iki kez geçiyor' % pid)
            seen.add(key)
        title = _text(item.get('title'), pid + ' başlığı')
        packages.append({'id': pid, 'title': title, 'file': name, 'size': size, 'sha256': sha.lower(),
                         'description': _text(item.get('description', title), pid + ' açıklaması', 500),
                         'default': item.get('default', False)})
    media, skipped = parse_media(doc.get('media'))
    return {'version': version, 'packages': packages, 'media': media, 'media_skipped': skipped}


def parse_media(raw):
    """İsteğe bağlı test videosu/sesi. Geçersiz kayıt atlanır; kurulumu engellemez."""
    if raw is None:
        return [], 0
    if not isinstance(raw, list):
        return [], 1
    media, seen, skipped = [], set(), max(0, len(raw) - 20)
    for item in raw[:20]:
        name, size, sha, kind = ((item.get(k) for k in ('file', 'size', 'sha256', 'type'))
                                 if isinstance(item, dict) else (None,) * 4)
        if isinstance(name, str) and MEDIA_RE.match(name) and name.lower() not in seen \
                and type(size) is int and 0 < size <= MAX_PACKAGE \
                and isinstance(sha, str) and SHA_RE.match(sha.lower()) \
                and isinstance(kind, str) and MEDIA_TYPE_RE.match(kind):
            seen.add(name.lower())
            media.append({'file': name, 'size': size, 'sha256': sha.lower(), 'type': kind})
        else:
            skipped += 1
    return media, skipped


def select_packages(manifest, only=None, everything=False, ticker=False):
    packages = manifest['packages']
    if only:
        by_id = {p['id'].lower(): p for p in packages}
        missing = [i for i in only if i.lower() not in by_id]
        if missing:
            raise InstallError('Bu sürümde böyle bir paket yok: %s\nOlanlar: %s' % (
                clean(', '.join(missing)), ', '.join(p['id'] for p in packages)))
        wanted = {i.lower() for i in only}
        chosen = [p for p in packages if p['id'].lower() in wanted]
    elif everything:
        chosen = list(packages)
    else:
        chosen = [p for p in packages if p['default'] or (ticker and p['id'] == TICKER_ID)]
        if ticker and not any(p['id'] == TICKER_ID for p in chosen):
            raise InstallError('Bu sürümde Ticker Test paketi yok.')
    if not chosen:
        raise InstallError('Bu sürümde kurulacak paket yok.')
    return chosen


# --------------------------------------------------------------------- indirme

class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    """GitHub başka bir https adresine yönlendirir; http'ye düşmesine izin verme."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.full_url.lower().startswith('https:') and not newurl.lower().startswith('https:'):
            raise InstallError('Güvensiz yönlendirme engellendi.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def ca_candidates():
    """Bilinen kök sertifika dosyaları. Doğrulama hiçbir durumda kapatılmaz.

    a-Shell normalde SSL_CERT_FILE=$APPDIR/cacert.pem ayarlar; buradakiler
    bu ayar eksik ya da bozuk olduğunda denenen yedeklerdir.
    """
    found = [os.environ.get('SSL_CERT_FILE')]
    if os.environ.get('APPDIR'):
        found.append(os.path.join(os.environ['APPDIR'], 'cacert.pem'))
    found.append(os.path.join(os.path.expanduser('~'), 'Documents', 'cacert.pem'))
    for module in ('certifi', 'pip._vendor.certifi'):
        try:
            found.append(__import__(module, fromlist=['where']).where())
        except Exception:
            pass
    found += ['/etc/ssl/cert.pem', '/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt']
    return [p for i, p in enumerate(found) if p and p not in found[:i] and os.path.isfile(p)]


class Fetcher:
    def __init__(self):
        self._context = None
        self._widened = False

    def _open(self, url):
        if self._context is None:
            self._context = ssl.create_default_context()
        opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=self._context), _SafeRedirect())
        request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
        return opener.open(request, timeout=NET_TIMEOUT)

    def _widen(self):
        """Yedek kök sertifikaları bir kez ekle; eklenen varsa True."""
        if self._widened:
            return False
        self._widened = True
        added = False
        for path in ca_candidates():
            try:
                self._context.load_verify_locations(cafile=path)
                added = True
            except (OSError, ssl.SSLError):
                pass
        return added

    def _once(self, url, sink, limit):
        try:
            response = self._open(url)
        except urllib.error.HTTPError as err:
            err.close()
            if err.code in (404, 410):
                raise NotFound('Dosya bulunamadı (%d): %s' % (err.code, url))
            raise NetError('Sunucu hata verdi (%d).' % err.code)
        except urllib.error.URLError as err:
            if isinstance(err.reason, ssl.SSLCertVerificationError):
                raise err.reason
            raise NetError('İnternete ulaşılamadı: %s' % clean(str(err.reason)))
        with response:
            length = response.headers.get('Content-Length')
            total = 0
            while True:
                block = response.read(CHUNK)
                if not block:
                    break
                total += len(block)
                if total > limit:
                    raise BadDownload('Dosya beklenenden büyük.')
                sink(block)
            if length and length.isdigit() and int(length) != total:
                raise BadDownload('İndirme yarıda kesildi (%d / %s bayt).' % (total, length))
            return total

    def attempt(self, url, begin, limit, finish=None):
        """begin() her denemede yeni bir alıcı verir; finish() sonucu denetler."""
        tries = len(RETRY_WAITS) + 1
        for number in range(1, tries + 1):
            try:
                while True:
                    try:
                        self._once(url, begin(), limit)
                        break
                    except ssl.SSLCertVerificationError as err:
                        if not self._widen():
                            raise InstallError(
                                'Güvenli bağlantı doğrulanamadı (sertifika hatası).\n'
                                '  1) iPhone\'un tarih ve saatini "Otomatik" yap.\n'
                                '  2) App Store\'dan a-Shell\'i güncelle.\n'
                                '  3) Otel/iş yeri Wi-Fi\'ı kullanıyorsan mobil veriye geç.\n'
                                '  Ayrıntı: %s' % clean(str(getattr(err, 'verify_message', '') or err)))
                return finish() if finish else None
            except (NotFound, NetError, BadDownload, OSError) as err:
                # http.client hataları OSError değildir; aşağıda çevrilir.
                if isinstance(err, NotFound) or (
                        isinstance(err, OSError) and err.errno in (errno.ENOSPC, errno.EACCES, errno.EPERM, errno.EROFS)):
                    raise
                problem = err if isinstance(err, InstallError) else NetError('Bağlantı koptu: %s' % clean(str(err)))
            except urllib.request.http.client.HTTPException as err:
                problem = NetError('Bağlantı koptu: %s' % clean(type(err).__name__))
            if number == tries:
                raise problem
            say('  … olmadı, yeniden deniyorum (%d/%d)' % (number + 1, tries))
            time.sleep(RETRY_WAITS[number - 1])

    def read(self, url, limit):
        box = []

        def begin():
            box[:] = []
            return box.append
        self.attempt(url, begin, limit)
        return b''.join(box)

    def save(self, url, target, size, sha):
        """Önce .part dosyasına yaz, doğrula, sonra yerine koy."""
        part = target + '.part'
        state = {}

        def begin():
            if state.get('file'):
                state['file'].close()
            state['file'] = open(part, 'wb')
            state['hash'] = hashlib.sha256()

            def sink(block):
                state['file'].write(block)
                state['hash'].update(block)
            return sink

        def finish():
            state['file'].flush()
            os.fsync(state['file'].fileno())
            state['file'].close()
            got = os.path.getsize(part)
            if got != size:
                raise BadDownload('Boyut tutmuyor (%d / %d bayt).' % (got, size))
            if state['hash'].hexdigest() != sha:
                raise BadDownload('Güvenlik özeti (SHA-256) tutmuyor.')
            os.replace(part, target)
        try:
            self.attempt(url, begin, size, finish)
        except BadDownload as err:
            raise BadDownload('%s indirilemedi: %s\nBiraz sonra yeniden dene.' % (os.path.basename(target), err))
        finally:
            if state.get('file'):
                state['file'].close()
            remove(part)


# ---------------------------------------------------------------------- dosyalar

def remove(path):
    try:
        os.remove(path)
    except OSError:
        pass


def write_atomic(path, data):
    part = path + '.part'
    try:
        with open(part, 'wb') as out:
            out.write(data)
        os.replace(part, path)
    finally:
        remove(part)


def copy_atomic(source, target):
    part = target + '.part'
    try:
        shutil.copyfile(source, part)
        os.replace(part, target)
    finally:
        remove(part)


def file_matches(path, size, sha):
    try:
        if os.path.islink(path) or os.path.getsize(path) != size:
            return False
        digest = hashlib.sha256()
        with open(path, 'rb') as src:
            for block in iter(lambda: src.read(CHUNK), b''):
                digest.update(block)
        return digest.hexdigest() == sha
    except OSError:
        return False


def check_zip(path, need=('config.xml', 'index.html')):
    """Bütünlük, kök dosyalar ve tehlikeli yol denetimi. config.xml içeriğini döndürür."""
    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNPACKED:
                raise BadPackage('Paket açılınca çok büyük.')
            for info in infos:
                name = info.orig_filename.replace('\\', '/')
                if name.startswith('/') or re.match(r'[A-Za-z]:', name) or '..' in name.split('/') \
                        or any(ord(c) < 32 for c in name):
                    raise BadPackage('Pakette tehlikeli dosya yolu var: %s' % clean(name, 60))
                if stat.S_ISLNK(info.external_attr >> 16):
                    raise BadPackage('Pakette bağlantı (symlink) var.')
                if info.flag_bits & 1:
                    raise BadPackage('Paket parolalı.')
            names = {i.filename for i in infos}
            for name in need:
                if name not in names:
                    raise BadPackage('Paketin kökünde %s yok.' % name)
            broken = archive.testzip()
            if broken is not None:
                raise BadPackage('Paket bozuk: %s' % clean(broken, 60))
            if 'config.xml' not in names or archive.getinfo('config.xml').file_size > 1024 * 1024:
                raise BadPackage('config.xml okunamadı.')
            return archive.read('config.xml')
    except (InstallError, OSError):
        raise
    except Exception:           # BadZipFile, zlib/lzma/bz2 hataları, EOFError, RuntimeError...
        raise BadPackage('Zip dosyası bozuk.')


class Entry:
    """Televizyona sunulan bir dosya: uygulama paketi ya da (listeye girmeyen) test medyası."""

    def __init__(self, wid, title, description, name, path, ctype='application/zip'):
        self.id, self.title, self.description, self.file, self.path = wid, title, description, name, path
        self.ctype = ctype
        self.size = os.path.getsize(path)        # listedeki boyut her zaman gerçek dosyanınki


_XML_BAD = re.compile('[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ud800-\udfff\ufffe\uffff]')


def widgetlist(entries, host):
    def esc(value):
        return html.escape(_XML_BAD.sub('', value), quote=True).replace('&#x27;', '&apos;')
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<rsp stat="ok">', '<list>']
    for e in entries:
        lines += ['<widget id="%s">' % esc(e.id),
                  '<title>%s</title>' % esc(e.title),
                  '<compression type="zip" size="%d"/>' % e.size,
                  '<description>%s</description>' % esc(e.description),
                  '<download>http://%s/%s</download>' % (host, urllib.parse.quote(e.file)),
                  '</widget>']
    return ('\n'.join(lines + ['</list>', '</rsp>']) + '\n').encode('utf-8')


# -------------------------------------------------- televizyondaki diğer uygulamalar

def decode_text(data):
    if data[:2] in (codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE):
        return data.decode('utf-16', 'replace')
    try:
        return data.decode('utf-8-sig')
    except UnicodeDecodeError:
        return data.decode('cp1254', 'replace')


def _tag(name, text):
    match = re.search(r'<%s\b[^>]*>(.*?)</%s\s*>' % (name, name), text, re.S | re.I)
    if not match:
        return ''
    value = re.sub(r'<!\[CDATA\[(.*?)\]\]>', lambda m: html.escape(m.group(1)), match.group(1), flags=re.S)
    return clean(html.unescape(re.sub(r'<[^>]*>', '', value)), 200).strip()


def parse_old_list(text):
    """Elle yazılmış, belki bozuk bir widgetlist.xml'den kimlik/başlık/dosya çıkar."""
    apps = []
    for block in re.split(r'<widget(?=[\s>])', re.sub(r'<!--.*?-->', '', text, flags=re.S), flags=re.I)[1:]:
        head, _, body = block.partition('>')
        match = re.search(r'''\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))''', head, re.I)
        wid = clean(html.unescape(next((g for g in match.groups() if g is not None), '')), 64).strip() if match else ''
        url = _tag('download', body)
        name = urllib.parse.unquote(re.split(r'[?#]', url)[0].rstrip('/').rsplit('/', 1)[-1])
        if not wid and not name:
            continue
        apps.append({'id': wid or os.path.splitext(name)[0], 'title': _tag('title', body),
                     'description': _tag('description', body), 'file': name or wid + '.zip'})
    return apps


def list_zips(folder):
    """{küçük harfli ad: gerçek ad}; bağlantılar ve gizli dosyalar hariç."""
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return {}
    return {n.lower(): n for n in names if n.lower().endswith('.zip') and not n.startswith('.')
            and os.path.isfile(os.path.join(folder, n)) and not os.path.islink(os.path.join(folder, n))}


def collect_kept(extra_dir, old_dir, www, taken, keep_old=True):
    """extra/ ve eski ~/Documents/TV içindeki uygulamaları www'ye kopyala.

    Eşitleme, listede olmayan kullanıcı uygulamalarını televizyondan kaldırabilir;
    bu yüzden eski listedeki uygulamalar yeni listeye de konur.
    """
    entries, notes = [], []
    ids = {e.id.lower() for e in taken}
    files = {e.file.lower() for e in taken}
    wanted = [(extra_dir, real, None) for real in list_zips(extra_dir).values()]
    if keep_old:
        zips = list_zips(old_dir)
        try:
            with open(os.path.join(old_dir, 'widgetlist.xml'), 'rb') as src:
                old = parse_old_list(decode_text(src.read(1024 * 1024)))
        except OSError:
            old = []
        listed = set()
        for app in old:
            real = zips.get(app['file'].lower())
            if real:
                listed.add(real)
                wanted.append((old_dir, real, app))
            elif app['id'].lower() not in ids:
                notes.append('! "%s" eski listede var ama zip dosyası yok; televizyondan silinebilir.'
                             % clean(app['title'] or app['id'], 60))
        wanted += [(old_dir, real, None) for real in zips.values() if real not in listed]
    for folder, real, app in wanted:
        stem = os.path.splitext(real)[0]
        named = SDK_NAME_RE.match(stem)
        wid = clean(app['id'] if app else named.group(1) if named else stem, 64).strip()
        if not wid or wid.lower() in ids:
            continue
        base = re.sub(r'[^A-Za-z0-9_-]+', '-', stem).strip('-')[:60] or 'uygulama'
        # Geçerliyse özgün ad korunur; televizyon SDK biçimindeki adı önemsiyor olabilir.
        name, number = real if FILE_RE.match(real) else base + '.zip', 2
        while name.lower() in files:
            name, number = '%s-%d.zip' % (base, number), number + 1
        target = os.path.join(www, name)
        try:
            if os.path.getsize(os.path.join(folder, real)) > MAX_PACKAGE:
                raise BadPackage('Dosya çok büyük.')
            copy_atomic(os.path.join(folder, real), target)
            config = check_zip(target, need=('config.xml',))     # kaynağı değil, sunulacak kopyayı denetle
        except InstallError as err:
            remove(target)
            notes.append('! %s eklenmedi: %s' % (clean(real, 60), err))
            continue
        title = (app or {}).get('title') or _tag('widgetname', decode_text(config)) or wid
        entries.append(Entry(wid, title, (app or {}).get('description') or title, name, target))
        ids.add(wid.lower())
        files.add(name.lower())
    return entries, notes


# ---------------------------------------------------------------- paketleri hazırla

class Store:
    """Doğrulanmış sürümlerin yerel kopyası: cache/v<sürüm>/ + cache/latest.txt"""

    def __init__(self, root):
        self.root = root
        self.pointer = os.path.join(root, 'latest.txt')

    def folder(self, version):
        return os.path.join(self.root, 'v' + version)

    def load(self, version=None):
        """Kayıtlı sürümü döndür; yoksa None. Dosyalar kullanılırken ayrıca doğrulanır."""
        try:
            if version is None:
                with open(self.pointer, encoding='ascii') as src:
                    version = src.read(64).strip()
                if not VERSION_RE.match(version):
                    return None
            with open(os.path.join(self.folder(version), 'manifest.json'), 'rb') as src:
                return parse_manifest(src.read(MAX_MANIFEST), version)
        except (OSError, ValueError, InstallError):
            return None

    def commit(self, version, manifest_bytes):
        write_atomic(os.path.join(self.folder(version), 'manifest.json'), manifest_bytes)
        write_atomic(self.pointer, version.encode('ascii'))
        for name in os.listdir(self.root):
            path = os.path.join(self.root, name)
            if name != 'v' + version and VERSION_RE.match(name[1:]) and name[0] == 'v' \
                    and os.path.isdir(path) and not os.path.islink(path):
                shutil.rmtree(path, ignore_errors=True)


def from_local(folder, args):
    try:
        with open(os.path.join(folder, 'manifest.json'), 'rb') as src:
            data = src.read(MAX_MANIFEST + 1)
    except OSError:
        raise InstallError('%s klasöründe manifest.json bulunamadı.' % folder)
    manifest = parse_manifest(data, args.release)
    chosen = select_packages(manifest, args.only, args.all, args.ticker)
    for p in chosen:
        path = os.path.join(folder, p['file'])
        if not os.path.isfile(path):
            raise InstallError('%s bulunamadı.' % path)
        if not file_matches(path, p['size'], p['sha256']):
            raise BadDownload('%s bozuk: boyutu ya da özeti tutmuyor.' % p['file'])
    return manifest, chosen, folder


def from_network(args, store):
    fetcher = Fetcher()
    base = args.base_url
    if base:
        url = base + '/manifest.json'
    elif args.release:
        url = '%s/download/v%s/manifest.json' % (RELEASES, args.release)
    else:
        url = RELEASES + '/latest/download/manifest.json'
    say('Sürüm bilgisi alınıyor…')
    try:
        data = fetcher.read(url, MAX_MANIFEST)
        manifest = parse_manifest(data, args.release)
        chosen = select_packages(manifest, args.only, args.all, args.ticker)
        version = manifest['version']
        # Dosyalar "latest"ten değil bu sürümün kendi adresinden: arada yeni sürüm
        # yayınlanırsa manifest ile paketler karışmaz.
        source = base or '%s/download/v%s' % (RELEASES, version)
        folder = store.folder(version)
        os.makedirs(folder, exist_ok=True)
        for p in chosen:
            path = os.path.join(folder, p['file'])
            if file_matches(path, p['size'], p['sha256']):
                say('  %s zaten inmiş ✔' % p['title'])
                continue
            say('  %s iniyor (%s)…' % (p['title'], human(p['size'])))
            fetcher.save('%s/%s' % (source, p['file']), path, p['size'], p['sha256'])
            say('  %s indi, doğrulandı ✔' % p['title'])
        for p in chosen:
            check_zip(os.path.join(folder, p['file']))
        store.commit(version, data)
        fetch_media(fetcher, manifest, source, folder)
        return manifest, chosen, folder
    except NotFound:
        if args.release:
            raise InstallError('v%s sürümü bulunamadı.' % args.release)
        raise InstallError('Yayınlanmış bir EkaTV sürümü ya da paketi bulunamadı.\nBiraz sonra yeniden dene.')
    except NetError as err:
        manifest = store.load(args.release)
        try:
            chosen = select_packages(manifest, args.only, args.all, args.ticker) if manifest else []
        except InstallError:
            chosen = []         # kayıtlı sürümde istenen paket yok
        if chosen:
            folder = store.folder(manifest['version'])
            if all(file_matches(os.path.join(folder, p['file']), p['size'], p['sha256']) for p in chosen):
                say('! %s' % err)
                say('! Yeni sürüm denetlenemedi. Daha önce indirilip doğrulanmış v%s kullanılıyor.'
                    % manifest['version'])
                return manifest, chosen, folder
        raise NetError('%s\niPhone\'un internetini (mobil veri) aç ve yeniden dene.' % err)


def fetch_media(fetcher, manifest, source, folder):
    """Test videosu/sesi olmadan da kurulum yapılır: burada hiçbir hata dışarı çıkmaz."""
    for m in manifest['media']:
        path = os.path.join(folder, m['file'])
        if file_matches(path, m['size'], m['sha256']):
            continue
        say('  Test dosyası iniyor: %s (%s)…' % (m['file'], human(m['size'])))
        try:
            fetcher.save('%s/%s' % (source, m['file']), path, m['size'], m['sha256'])
        except (NotFound, BadDownload):
            continue
        except (InstallError, OSError):
            break               # internet gitmiş ya da yer yok; kalanları deneyip bekletme


def place_media(manifest, folder, target):
    """Doğrulanan medya dosyalarını www/media'ya kopyala; eksik olanı yalnızca bildir."""
    ready = []
    for m in manifest['media']:
        path = os.path.join(target, m['file'])
        try:
            os.makedirs(target, exist_ok=True)
            if not file_matches(os.path.join(folder, m['file']), m['size'], m['sha256']):
                continue
            copy_atomic(os.path.join(folder, m['file']), path)
            if file_matches(path, m['size'], m['sha256']):
                ready.append(Entry('media/' + m['file'], m['file'], '', m['file'], path, m['type']))
        except OSError:
            remove(path)
    missing = len(manifest['media']) + manifest['media_skipped'] - len(ready)
    if missing:
        say('! %d test video/ses dosyası alınamadı. Kurulum bundan etkilenmez.' % missing)
    keep = {e.file for e in ready}
    if os.path.isdir(target) and not os.path.islink(target):
        for name in os.listdir(target):
            if name not in keep and not os.path.isdir(os.path.join(target, name)):
                remove(os.path.join(target, name))
    return ready


def prepare(args, dirs):
    """www/ klasörünü doldurur; (sunulacak uygulamalar, test medyası) döndürür."""
    for key in ('www', 'cache', 'extra', 'reports'):
        os.makedirs(dirs[key], exist_ok=True)
    if args.local:
        manifest, chosen, folder = from_local(args.local, args)
    else:
        manifest, chosen, folder = from_network(args, Store(dirs['cache']))
    entries = []
    for p in chosen:
        target = os.path.join(dirs['www'], p['file'])
        copy_atomic(os.path.join(folder, p['file']), target)
        if not file_matches(target, p['size'], p['sha256']):
            raise BadDownload('%s kopyalanamadı.' % p['file'])
        check_zip(target)
        entries.append(Entry(p['id'], p['title'], p['description'], p['file'], target))
    say('EkaTV v%s hazır ✔' % manifest['version'])

    kept, notes = collect_kept(dirs['extra'], dirs['old'], dirs['www'], entries, not args.no_keep)
    media = place_media(manifest, folder, os.path.join(dirs['www'], 'media'))
    for note in notes:
        say(note)
    ours = len(entries)
    entries += kept

    listing = os.path.join(dirs['www'], 'widgetlist.xml')
    try:
        with open(listing, 'rb') as src:
            before = parse_old_list(decode_text(src.read(1024 * 1024)))
    except OSError:
        before = []
    now = {e.id.lower() for e in entries}
    for app in before:
        if app['id'].lower() not in now:
            say('! "%s" geçen sefer listedeydi, şimdi yok; televizyondan silinebilir.' % (app['title'] or app['id']))
    keep = {e.file for e in entries} | {'widgetlist.xml'}
    for name in os.listdir(dirs['www']):
        path = os.path.join(dirs['www'], name)
        if name not in keep and name.endswith(('.zip', '.part')) and (os.path.isfile(path) or os.path.islink(path)):
            remove(path)

    say('\nTelevizyona sunulacak uygulamalar:')
    for number, e in enumerate(entries):
        say('  • %s (%s)%s' % (e.title, human(e.size), '' if number < ours else ' — eski uygulaman'))
    if not kept:
        say('! DİKKAT: Emby, Media Station X gibi daha önce yüklediğin uygulamalar bu listede yok.\n'
            '  Eşitleme onları televizyondan silebilir. Kalsınlar istiyorsan zip dosyalarını\n'
            '  %s ya da %s klasörüne koy, sonra aracı yeniden çalıştır.'
            % (tidy(dirs['old']), tidy(dirs['extra'])))
    return entries, media


# -------------------------------------------------------------------------- adres

def classify_ip(text):
    """hotspot | lan | ambiguous | cellular | loopback | invalid

    10.x hem ev ağında hem mobil şebekede kullanılır, ayırt edilemez: 'ambiguous'.
    """
    try:
        ip = ipaddress.IPv4Address(text)
    except ValueError:
        return 'invalid'
    if ip in ipaddress.ip_network('172.20.10.0/28'):
        return 'hotspot'
    if ip.is_loopback:
        return 'loopback'
    if ip in ipaddress.ip_network('192.168.0.0/16') or ip in ipaddress.ip_network('172.16.0.0/12'):
        return 'lan'
    if ip in ipaddress.ip_network('10.0.0.0/8'):
        return 'ambiguous'
    if ip.is_unspecified or ip.is_multicast or ip.is_link_local or ip.is_reserved:
        return 'invalid'
    return 'cellular'         # 100.64/10 (CGNAT), 192.0.0.x (464XLAT) ve genel adresler


def is_ours(ip):
    """Adres şu an bu cihazda mı? Yalnız sahibi olduğumuz adrese bind edilebilir."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.bind((ip, 0))
            return True
        except OSError:
            return False


def route_addresses():
    """Çıkış arayüzlerinin adresleri. UDP connect paket göndermez."""
    found = []
    for target in ('192.168.1.1', '172.16.0.1', '10.0.0.1', '1.1.1.1'):
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            try:
                probe.connect((target, 9))
                ip = probe.getsockname()[0]
            except OSError:
                continue
        if ip not in found:
            found.append(ip)
    return found


class Address:
    """ip: televizyona yazılacak adres. bind: dinlenecek adres ('' = hepsi).
    accept: bind '' iken televizyonun bağlanabileceği yerel adresler."""

    def __init__(self, ip, bind, accept, notes=()):
        self.ip, self.bind, self.accept, self.notes = ip, bind, set(accept), list(notes)


def choose_address(explicit=None, ours=is_ours, routes=route_addresses):
    if explicit:
        kind = classify_ip(explicit)
        if kind == 'invalid':
            raise InstallError('Geçersiz IP adresi: %s' % clean(explicit, 40))
        notes = []
        if kind == 'cellular':
            notes.append('! %s yerel ağ adresine benzemiyor; televizyon ulaşamayabilir.' % explicit)
        if ours(explicit):
            # Yalnız bu bilgisayarda deneme: dışarıya hiç açılma.
            return Address(explicit, explicit if kind == 'loopback' else '', [explicit], notes)
        return Address(explicit, '', [explicit], notes + ['! %s şu an bu cihazda görünmüyor.' % explicit])
    if ours(HOTSPOT_IP):
        # Televizyonda çalıştığı bilinen `python3 -m http.server 80` gibi bütün arayüzler dinlenir;
        # başka adrese (mobil şebeke) gelenleri Server.verify_request geri çevirir.
        return Address(HOTSPOT_IP, '', [HOTSPOT_IP])
    # iPhone, 172.20.10.1 adresini ancak Kişisel Erişim Noktası açıkken (çoğu zaman bir
    # cihaz bağlanınca) alır. O yüzden adres yokken de vazgeçmeyip bekliyoruz.
    addresses = routes()
    lan = [ip for ip in addresses if classify_ip(ip) in ('lan', 'hotspot')]
    if lan:
        return Address(lan[0], '', [lan[0], HOTSPOT_IP], [
            'Bu cihaz %s adresiyle bir Wi-Fi ağında. Televizyon da aynı ağda olmalı.' % lan[0],
            'Kişisel Erişim Noktası kullanacaksan televizyona %s yaz.' % HOTSPOT_IP])
    notes = ['! Kişisel Erişim Noktası henüz görünmüyor.',
             '  Ayarlar > Kişisel Erişim Noktası > "Başkalarının Katılmasına İzin Ver" açık olsun,',
             '  sonra televizyonu bu ağa bağla. Televizyon bağlanınca adres kendiliğinden çalışır.']
    unsure = [ip for ip in addresses if classify_ip(ip) == 'ambiguous']
    if unsure:
        notes.append('  (Ev Wi-Fi\'ındaysan ve adresin %s ise --ip %s ile çalıştır.)' % (unsure[0], unsure[0]))
    return Address(HOTSPOT_IP, '', [HOTSPOT_IP], notes)


# ------------------------------------------------------------------------- sunucu

def main_entry(entries):
    """Kullanıcıya açması söylenecek uygulama."""
    for wanted in (MAIN_ID, DIAGNOSTICS_ID):
        for entry in entries:
            if entry.id == wanted:
                return entry
    return entries[0]


class Site:
    """Sunulabilecek her şey burada, bellekte sayılıdır; URL hiçbir zaman dosya yoluna çevrilmez."""

    def __init__(self, entries, reports_dir, media=()):
        self.packages = {'/' + e.file: e for e in entries}
        self.media = {'/media/' + e.file: e for e in media}
        self.played = set()
        self.entries = entries
        self.reports_dir = reports_dir
        self.lock = threading.Lock()
        self.clients = set()
        self.sent = set()
        self.unknown = 0

    def greet(self, client):
        with self.lock:
            new = client not in self.clients and len(self.clients) < 100
            if new:
                self.clients.add(client)
        if new:
            say('● Televizyon bağlandı (%s)' % client)

    def delivered(self, entry):
        say('✔ Paket gönderildi: %s (%s)' % (entry.title, human(entry.size)))
        with self.lock:
            before = len(self.sent)
            self.sent.add(entry.id)
            finished = before < len(self.sent) == len(self.entries)
        if finished:
            say('✔ Listedeki bütün paketler gönderildi.\n'
                '  Eşitleme bitince televizyonda "%s" uygulamasını aç.' % main_entry(self.entries).title)

    def playing(self, entry):
        with self.lock:
            new = entry.file not in self.played
            self.played.add(entry.file)
        if new:
            say('● Televizyon test dosyasını açıyor: %s' % entry.file)

    def save_report(self, text):
        """Dosya adını yalnız biz veririz. Denetim karakterleri \\x1b gibi görünür yazılır."""
        body = _CONTROL.sub(lambda m: '\\x%02x' % ord(m.group()) if ord(m.group()) < 256 else '\\u%04x' % ord(m.group()),
                            text.replace('\r\n', '\n').replace('\r', '\n'))
        with self.lock:
            os.makedirs(self.reports_dir, exist_ok=True)
            stamp = 'ekatv-rapor-' + time.strftime('%Y%m%d-%H%M%S')
            number = 1
            while True:
                path = os.path.join(self.reports_dir, stamp + ('' if number == 1 else '-%d' % number) + '.txt')
                try:
                    out = open(path, 'x', encoding='utf-8', newline='\n')
                    break
                except FileExistsError:
                    number += 1
            try:
                with out:
                    out.write(body)
            except OSError:
                remove(path)
                raise
            old = []
            for name in os.listdir(self.reports_dir):
                match = REPORT_RE.match(name)
                if match:
                    old.append((match.group(1), int(match.group(2) or 1), name))
            for _, _, name in sorted(old)[:-KEEP_REPORTS]:
                remove(os.path.join(self.reports_dir, name))
        return path

    def show_report(self, path, text):
        lines = text.replace('\r\n', '\n').replace('\r', '\n').strip('\n').split('\n')
        out = ['', '✔ Televizyondan test raporu geldi ✔', '  Kaydedildi: ' + tidy(path),
               '  Göndermek için: Dosyalar uygulaması > iPhone\'umda > a-Shell > EkaTV > reports',
               '  (dosyaya basılı tut > Paylaş)', '-' * 40]
        out += [clean(line) for line in lines[:REPORT_LINES]]
        if len(lines) > REPORT_LINES:
            out.append('… (%d satır daha dosyada)' % (len(lines) - REPORT_LINES))
        say('\n'.join(out + ['-' * 40]))


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'EkaTV'
    sys_version = ''
    protocol_version = 'HTTP/1.0'       # televizyonda çalıştığı bilinen `python3 -m http.server` ile aynı
    timeout = CLIENT_TIMEOUT

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Connection', 'close')
        self.close_connection = True
        super().end_headers()

    def reply(self, code, body=b'', ctype='text/plain; charset=utf-8', headers=()):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for key, value in headers:
            self.send_header(key, value)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def send_error(self, code, message=None, explain=None):
        self.reply(code, b'%d\n' % code)

    def reply_json(self, code, value, headers=()):
        # Uygulama televizyonda file:// kökeninden çalışır; yanıtı okuyabilmesi için CORS gerekir.
        self.reply(code, json.dumps(value, separators=(',', ':')).encode('utf-8'), 'application/json; charset=utf-8',
                   [('Access-Control-Allow-Origin', '*'), ('Cache-Control', 'no-store')] + list(headers))

    def route(self):
        path = self.path
        if path.lower().startswith(('http://', 'https://')):
            path = urllib.parse.urlsplit(path).path
        path = urllib.parse.unquote(re.split(r'[?#]', path)[0])
        return '/' + path.lstrip('/')

    def do_GET(self):
        site, path = self.server.site, self.route()
        if path == '/ekatv/ping':
            site.greet(self.client_address[0])
            return self.reply_json(200, {'ok': True, 'app': 'ekatv-installer', 'version': INSTALLER_VERSION})
        if path == '/ekatv/report':
            return self.reply_json(405, {'ok': False, 'error': 'method'}, [('Allow', 'POST, OPTIONS')])
        if path.lower() == '/widgetlist.xml':
            site.greet(self.client_address[0])
            # Paket adresleri, televizyonun gerçekten ulaştığı yerel adresle yazılır.
            host, port = self.connection.getsockname()[:2]
            body = widgetlist(site.entries, host if port == 80 else '%s:%d' % (host, port))
            self.reply(200, body, 'text/xml', [('Cache-Control', 'no-cache')])
            if self.command == 'GET':
                say('● Liste okundu (%d uygulama)' % len(site.entries))
            return None
        entry = site.packages.get(path)
        if entry:
            site.greet(self.client_address[0])
            return self.send_file(site, entry)
        if path in site.media:
            # Medya oynatıcılar aralık isteğini HTTP/1.1'de bekler; bağlantı yine her yanıttan sonra kapanır.
            self.protocol_version = 'HTTP/1.1'
            return self.send_file(site, site.media[path], media=True)
        with site.lock:
            site.unknown += 1
            shown = site.unknown <= 10
        if shown:
            say('  (yok sayılan istek: %s)' % clean(path, 80))
        return self.reply(404, b'404\n')

    do_HEAD = do_GET

    def byte_range(self, size):
        """Tek aralık; anlaşılmayan başlık yok sayılır. (başlangıç, bitiş) | None | 'bad'"""
        match = re.match(r'bytes=(\d{0,15})-(\d{0,15})\Z', self.headers.get('Range', '').strip())
        if not match or match.group(1) == match.group(2) == '':
            return None
        first, last = match.groups()
        if first == '':
            return (max(0, size - int(last)), size - 1) if int(last) else 'bad'
        first, last = int(first), min(int(last), size - 1) if last else size - 1
        return 'bad' if first >= size else (first, last) if first <= last else None

    def send_file(self, site, entry, media=False):
        try:
            fd = os.open(entry.path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_BINARY', 0))
        except OSError:
            fd = -1
        if fd < 0:
            say('✘ %s okunamadı.' % entry.file)
            return self.reply(500, b'500\n')
        with os.fdopen(fd, 'rb') as src:
            info = os.fstat(src.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size != entry.size:
                say('✘ %s değişmiş; aracı yeniden çalıştır.' % entry.file)
                return self.reply(500, b'500\n')
            span = self.byte_range(entry.size) if self.command == 'GET' else None
            if span == 'bad':
                return self.reply(416, b'', headers=[('Content-Range', 'bytes */%d' % entry.size)])
            first, last = span or (0, entry.size - 1)
            self.send_response(206 if span else 200)
            self.send_header('Content-Type', entry.ctype)
            self.send_header('Content-Length', str(last - first + 1))
            self.send_header('Accept-Ranges', 'bytes')
            if span:
                self.send_header('Content-Range', 'bytes %d-%d/%d' % (first, last, entry.size))
            if media:
                self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            if self.command == 'HEAD':
                return None
            if media:
                site.playing(entry)
            else:
                say('● Paket indiriliyor: %s (%s)' % (entry.title, human(last - first + 1)))
            src.seek(first)
            left = last - first + 1
            try:
                while left:
                    block = src.read(min(CHUNK, left))
                    if not block:
                        break
                    self.wfile.write(block)
                    left -= len(block)
            except OSError:
                pass
            if media:
                return None         # oynatıcılar bağlantıyı istedikleri an keser; hata sayılmaz
            if left:
                say('✘ Paket yarıda kesildi: %s (%d / %d bayt). Televizyonda yeniden eşitle.'
                    % (entry.title, last - first + 1 - left, last - first + 1))
            elif last == entry.size - 1:
                site.delivered(entry)
        return None

    def do_OPTIONS(self):
        if self.route() not in ('/ekatv/report', '/ekatv/ping'):
            return self.reply(404, b'404\n')
        return self.reply(200, b'', headers=[
            ('Access-Control-Allow-Origin', '*'), ('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'),
            ('Access-Control-Allow-Headers', 'Content-Type'), ('Access-Control-Max-Age', '600')])

    def do_POST(self):
        if self.route() != '/ekatv/report':
            return self.reply(404, b'404\n')
        length = (self.headers.get('Content-Length') or '').strip()
        if not length or self.headers.get('Transfer-Encoding'):
            return self.reply_json(411, {'ok': False, 'error': 'length'})
        if not re.match(r'[0-9]{1,15}\Z', length):
            return self.reply_json(400, {'ok': False, 'error': 'length'})
        length = int(length)
        if length > MAX_REPORT:
            self.drain(length)
            say('✘ Televizyondan gelen rapor çok büyük (%s), kaydedilmedi.' % human(length))
            return self.reply_json(413, {'ok': False, 'error': 'size'})
        # Content-Type denetlenmez: eski WebKit başlığı değiştirebiliyor, gövde zaten hep düz metin sayılıyor.
        try:
            data = self.rfile.read(length)
        except OSError:
            data = b''
        if len(data) != length or not data.strip():
            say('✘ Rapor eksik geldi, kaydedilmedi. Televizyonda yeniden gönder.')
            return self.reply_json(400, {'ok': False, 'error': 'body'})
        text = data.decode('utf-8-sig', 'replace')
        site = self.server.site
        try:
            path = site.save_report(text)
        except OSError as err:
            say('✘ Rapor kaydedilemedi: %s' % clean(str(err.strerror or err)))
            return self.reply_json(500, {'ok': False, 'error': 'save'})
        self.reply_json(200, {'ok': True})
        site.greet(self.client_address[0])
        site.show_report(path, text)
        return None

    def drain(self, length):
        """Gövde okunmadan kapatılırsa karşı taraf yanıt yerine bağlantı hatası görür; sınırlı oku."""
        left = min(length, 4 * MAX_REPORT)
        try:
            self.connection.settimeout(5)
            while left:
                block = self.rfile.read1(min(CHUNK, left))
                if not block:
                    break
                left -= len(block)
        except OSError:
            pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != 'nt'       # Windows'ta bu ayar portu başkasıyla paylaştırır
    request_queue_size = 16

    def __init__(self, address, port, site):
        self.site = site
        self.accept = address.accept if address.bind == '' else None
        self.active = {}
        self.active_lock = threading.Lock()
        self.refused = set()
        self.probes = {}
        super().__init__((address.bind, port), Handler)

    def server_bind(self):
        # HTTPServer.server_bind ters DNS sorgusu yapar; telefonda saniyelerce bekletebilir.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def verify_request(self, request, client_address):
        """Tek bayt okumadan önce: yalnız yerel ağdan ve yalnız beklenen adresimize gelenler.

        Bütün arayüzleri dinlemek mobil şebekeyi de açar. Mobil şebekede başka aboneler de 10.x
        kullandığı için kaynağın özel adres olması yetmez: bağlantının geldiği yerel adrese de bakılır.
        """
        seen = self.probes.get(client_address[1])
        if seen:                                # kendi yoklamamız (Service.alive)
            seen.set()
            return False
        source = classify_ip(client_address[0])
        if source not in ('hotspot', 'lan', 'ambiguous', 'loopback'):
            return False
        local = request.getsockname()[0]
        if self.accept is not None and local not in self.accept:
            if classify_ip(local) in ('hotspot', 'lan', 'loopback') and local not in self.refused:
                self.refused.add(local)
                say('! Bir cihaz %s adresinden bağlanmak istedi. Televizyonunsa aracı --ip %s ile çalıştır.'
                    % (local, local))
            return False
        self.site.greet(client_address[0])
        with self.active_lock:
            return len(self.active) < MAX_CLIENTS

    def process_request(self, request, client_address):
        thread = threading.Thread(target=self.process_request_thread, args=(request, client_address), daemon=True)
        with self.active_lock:
            self.active[thread] = request
        thread.start()

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            with self.active_lock:
                self.active.pop(threading.current_thread(), None)

    def handle_error(self, request, client_address):
        error = sys.exc_info()[1]
        if not isinstance(error, OSError):      # bağlantı kopmaları olağan
            say('✘ Beklenmeyen hata: %s' % clean('%s: %s' % (type(error).__name__, error)))


def open_server(address, port, site):
    try:
        return Server(address, port, site)
    except OSError as err:
        if err.errno == errno.EADDRINUSE:
            raise InstallError(
                '%d numaralı port kullanımda: önceki kurulum hâlâ açık olabilir.\n'
                '  a-Shell\'i tamamen kapat (ekranın altından yukarı kaydır, a-Shell\'i yukarı at),\n'
                '  yeniden aç ve aynı komutu bir kez daha çalıştır.' % port)
        if err.errno in (errno.EACCES, errno.EPERM):
            raise InstallError(
                '%d numaralı portu açmaya izin yok.\n'
                '  iPhone\'da: a-Shell\'i kapatıp yeniden aç. Bilgisayarda: yönetici olarak çalıştır.' % port)
        raise InstallError('Sunucu açılamadı: %s' % clean(str(err.strerror or err)))


class Service:
    """Dinleyen sunucu ve onun iş parçacığı."""

    def __init__(self, address, port, site):
        self.address, self.port, self.site = address, port, site
        self.server = self.thread = None
        self.present = is_ours(address.ip)
        self.trouble = None
        self.revived = 0

    def start(self):
        self.server = open_server(self.address, self.port, self.site)
        self.port = self.server.server_port
        self.thread = threading.Thread(target=self.server.serve_forever, args=(0.25,), daemon=True)
        self.thread.start()

    def stop(self):
        """Python kapanmadan önce bütün iş parçacıklarını bitir (a-Shell aynı süreçte yaşar)."""
        if not self.server:
            return
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)
        with self.server.active_lock:
            active = list(self.server.active.items())
        for _, request in active:
            try:
                request.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        for thread, _ in active:
            thread.join(2)
        self.server = None

    def alive(self):
        """Port gerçekten açık mı? Kendimize bağlanıp sunucunun bağlantıyı gördüğüne bakarız.

        iOS, arka plana düşen uygulamanın dinleyen soketini öldürebilir; Python bunu bildirmez ve
        araç "bekleniyor" derken televizyon bağlanamaz. True / False / None (anlaşılamadı).
        """
        if not self.server or not self.thread.is_alive():
            return False
        server, seen, port = self.server, threading.Event(), None
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.settimeout(1)
                probe.bind((self.address.ip, 0))
                port = probe.getsockname()[1]
                server.probes[port] = seen
                probe.connect((self.address.ip, self.port))
                return seen.wait(1)
            except ConnectionRefusedError:
                return False
            except OSError:
                return None
            finally:
                server.probes.pop(port, None)

    def reopen(self, message):
        self.stop()
        try:
            self.start()
            self.trouble = None
            say(message)
        except InstallError as err:             # 2 saniye sonra yeniden denenir; mesajı tekrarlama
            if str(err) != self.trouble:
                say('! %s' % err)
            self.trouble = str(err)

    def check(self):
        """Erişim noktası kapanıp açıldıysa ya da iOS portu kapattıysa sunucuyu yeniden aç."""
        present = is_ours(self.address.ip)
        if present != self.present:
            self.present = present
            if present:
                self.reopen('● Ağ hazır: %s' % self.address.ip)
            else:
                say('! Kişisel Erişim Noktası bağlantısı gitti. Televizyonu ağa yeniden bağla; bekliyorum…')
            return
        if not self.server:
            self.reopen('● Sunucu yeniden açıldı.')
            return
        with self.server.active_lock:
            busy = bool(self.server.active)
        if not present or (busy and self.thread.is_alive()):
            return                              # süren aktarımı asla kesme
        state = self.alive()
        if state:
            self.revived = 0
        elif state is False and self.revived < 3:
            self.revived += 1
            self.reopen('● Port kapanmıştı (a-Shell arka plana düşmüş olabilir), yeniden açtım. Şimdi tekrar eşitle.')


class Keyboard:
    """q + Enter. Engellemeden okur: takılı bir okuma, Python'un kapanmasını bozar."""

    WORDS = {'q', 'quit', 'exit', 'çık', 'cik', 'ç'}

    def __init__(self, fd=None):
        self.buffer = b''
        self.own = False
        self.fd = fd
        if fd is None:
            try:
                if sys.stdin is None or sys.stdin.closed:
                    raise OSError
                # a-Shell'de gerçek giriş 0 değildir; onun Python'unda os.dup(0) gerçek numarayı verir.
                # Bu kopya kapatılmaz: a-Shell'de terminalin kendisidir.
                self.fd = os.dup(0)
            except (OSError, ValueError, AttributeError):
                self.fd = None

    def wait(self, seconds):
        """Bekle; çıkış istendiyse True. Giriş yoksa/kapalıysa yalnızca bekler."""
        if self.fd is None:
            time.sleep(seconds)
            return False
        try:
            if not select.select([self.fd], [], [], seconds)[0]:
                return False
            data = os.read(self.fd, 1024)
        except (OSError, ValueError):
            data = b''
        if not data:
            self.fd = None
            return False
        self.buffer = (self.buffer + data)[-1024:]
        parts = re.split(b'[\r\n]', self.buffer)
        self.buffer = parts[-1]
        words = {p.decode('utf-8', 'ignore').strip().lower() for p in parts[:-1]}
        return bool(words & self.WORDS) or b'\x03' in data or self.buffer.lower() == b'q'


def soften_ctrl_c():
    """a-Shell'de Ctrl-C, Python'un iş parçacığını pthread_cancel ile öldürür: port açık kalır
    ve sonraki Python çökebilir. İptali kapatınca Ctrl-C normal KeyboardInterrupt olur."""
    if os.environ.get('TERM_PROGRAM') != 'a-Shell' and sys.platform != 'ios':
        return False
    try:
        import ctypes
        previous = ctypes.c_int(0)
        # Darwin <pthread.h>: PTHREAD_CANCEL_DISABLE == 0
        return ctypes.CDLL(None).pthread_setcancelstate(0, ctypes.byref(previous)) == 0
    except Exception:
        return False


def serve(entries, media, address, port, reports_dir, keyboard=None):
    service = Service(address, port, Site(entries, reports_dir, media))
    service.start()
    first = main_entry(entries)
    shown = address.ip if service.port == 80 else '%s:%d' % (address.ip, service.port)
    say('\n'.join([
        '', '=' * 40, ' TELEVİZYONDA YAPILACAKLAR', '=' * 40,
        ' 1. Televizyonu bu iPhone\'un Wi-Fi ağına (Kişisel Erişim Noktası) bağla.',
        ' 2. Smart Hub\'da Samsung hesabına "develop" ile giriş yap.',
        ' 3. Smart Hub > Uygulamalar > Diğer Uygulamalar (More Apps)',
        '    > Seçenekler (Options) > IP Setting. Şunu yaz:',
        '', '        %s' % shown, '',
        ' 4. Yine Seçenekler (Options) > Start App Sync.',
        ' 5. Bitince "%s" uygulamasını aç.' % first.title,
        '=' * 40,
        'Bu ekran AÇIK kalsın: başka uygulamaya geçersen aktarım durur.',
        'Bitirmek için: q yazıp Enter\'a bas.',
        '']))
    if service.present and service.alive():
        say('✔ Sunucu açık: http://%s/' % shown)
    say('Televizyon bekleniyor…')
    keyboard = keyboard or Keyboard()
    checked = time.monotonic()
    try:
        while not keyboard.wait(0.25):
            if time.monotonic() - checked >= 2:
                service.check()
                checked = time.monotonic()
    finally:
        service.stop()
    say('Kapatıldı. Yeniden çalıştıracaksan önce a-Shell\'i tamamen kapatıp aç.')


# --------------------------------------------------------------------------- giriş

class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise InstallError('Seçenek anlaşılamadı: %s\nYardım için --help yaz.' % message)


def parse_args(argv):
    p = Parser(prog='ekatv-install.py', add_help=False, allow_abbrev=False,
               description='EkaTV\'yi eski Samsung televizyona kurar. Seçeneksiz çalıştırmak yeterlidir.')
    p._optionals.title = 'Seçenekler'
    p.add_argument('-h', '--help', action='help', help='bu yardımı göster')
    p.add_argument('--ticker', action='store_true', help='Ticker Test paketini de kur')
    p.add_argument('--all', action='store_true', help='bütün EkaTV paketlerini kur')
    p.add_argument('--only', action='append', metavar='KİMLİK', help='yalnız bu paketi kur (tekrarlanabilir)')
    p.add_argument('--no-keep', action='store_true', help='~/Documents/TV içindeki eski uygulamaları listeye ekleme')
    p.add_argument('--release', metavar='SÜRÜM', help='belirli sürüm, örn. v0.1.0')
    p.add_argument('--local', metavar='KLASÖR', help='internetsiz: manifest.json ve zip\'lerin olduğu klasör')
    p.add_argument('--base-url', metavar='URL', help='manifest.json ve zip\'leri doğrudan bu adresten al')
    p.add_argument('--ip', help='televizyona yazılacak adres (normalde kendiliğinden bulunur)')
    p.add_argument('--port', type=int, default=80, help='varsayılan 80; televizyon yalnız 80\'i kullanır')
    p.add_argument('--no-serve', action='store_true', help='yalnız dosyaları hazırla, sunucu açma')
    p.add_argument('--home', metavar='KLASÖR', help='çalışma klasörü (varsayılan ~/Documents/EkaTV)')
    args = p.parse_args(argv)
    if args.release:
        args.release = re.sub(r'^[vV]', '', args.release)
        if not VERSION_RE.match(args.release):
            raise InstallError('Sürüm şöyle yazılmalı: v0.1.0')
    if args.base_url:
        args.base_url = args.base_url.rstrip('/')
        url = urllib.parse.urlsplit(args.base_url)
        local = url.hostname == 'localhost' or classify_ip(url.hostname or '') in ('hotspot', 'lan', 'ambiguous', 'loopback')
        if not url.hostname or not (url.scheme == 'https' or url.scheme == 'http' and local):
            raise InstallError('--base-url https:// ile başlamalı.')
    if not 0 <= args.port <= 65535:
        raise InstallError('Port 0 ile 65535 arasında olmalı.')
    if args.ip and classify_ip(args.ip) == 'invalid':
        raise InstallError('Geçersiz IP adresi: %s' % clean(args.ip, 40))
    return args


def run(argv):
    args = parse_args(argv)
    documents = os.path.join(os.path.expanduser('~'), 'Documents')
    home = os.path.abspath(os.path.expanduser(args.home or os.path.join(documents, 'EkaTV')))
    if args.local:
        args.local = os.path.abspath(os.path.expanduser(args.local))
    dirs = {key: os.path.join(home, key) for key in ('www', 'cache', 'extra', 'reports')}
    dirs['old'] = os.path.join(documents, 'TV')

    say('EkaTV kurulumu %s' % INSTALLER_VERSION)
    entries, media = prepare(args, dirs)
    address = choose_address(args.ip)
    host = address.ip if args.port in (0, 80) else '%s:%d' % (address.ip, args.port)
    listing = os.path.join(dirs['www'], 'widgetlist.xml')
    write_atomic(listing, widgetlist(entries, host))
    if args.no_serve:
        say('Dosyalar hazır: %s' % tidy(dirs['www']))
        return 0
    for note in address.notes:
        say(note)
    if args.port != 80:
        say('! Televizyon yalnız 80 numaralı portu kullanır; bu ayar sadece deneme içindir.')
    serve(entries, media, address, args.port, dirs['reports'])
    return 0


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError, OSError):
            pass
    soften_ctrl_c()
    try:
        if argv is None:
            argv = shlex.split(os.environ.get('EKATV_ARGS', '')) + sys.argv[1:]
        return run(argv)
    except KeyboardInterrupt:
        say('\nDurduruldu. Yeniden çalıştıracaksan önce a-Shell\'i tamamen kapatıp aç.')
        return 130
    except InstallError as err:
        say('\n✘ %s' % err)
        return 1
    except OSError as err:
        if err.errno == errno.ENOSPC:
            say('\n✘ iPhone\'da yer kalmamış. Biraz yer açıp yeniden dene.')
        else:
            say('\n✘ Dosya hatası: %s %s' % (clean(str(err.strerror or err)), clean(tidy(str(err.filename or '')))))
        return 1
    except Exception as err:
        say('\n✘ Beklenmeyen hata: %s' % clean('%s: %s' % (type(err).__name__, err)))
        return 1


if __name__ == '__main__':
    sys.exit(main())
