#!/usr/bin/env python3
"""Çevirileri denetler; eksik ya da fazla varsa yazar ve 1 ile çıkar.

    ceviri_denetle.py                kaynaklar: ekranda ve VoiceOver'da geçen her metnin Türkçesi ve İngilizcesi olmalı
    ceviri_denetle.py <.app | .ipa>  paket: iki dil de eksiksiz girmiş olmalı, başka dildeki telefonda İngilizce açılmalı

Türkçesi de açıkça yazılır. Xcode kaynak dilin boş bırakılan kayıtlarını pakete koymaz; Türkçe telefonda uygulama
İngilizce açılırdı. Yer tutucunun türünü (%@, %lld) derleyici belirler; koddaki metinle yalnız yeri karşılaştırılır.
"""
import itertools
import json
import pathlib
import plistlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TABLES, LANGUAGES = ('Localizable', 'InfoPlist'), ('tr', 'en')
# Uygulama ve içindeki ekran yansıtma eklentisi; ikisi de metinleri kendi paketinden okur.
PARTS = ('', 'PlugIns/EkaTVMirror.appex/')
HOLE = '\0'  # koddaki \(...) ile kayıttaki %@ ya da %lld yerine
SPECIFIER = re.compile(r'%(?:(\d+)\$)?(@|l{0,2}[du]|l?f)')
ESCAPES = {'n': '\n', 'r': '\r', 't': '\t', '0': '\0'}
# Ekrana çıkmayanlar: simge, kimlik ve saklama adları, protokol sözcükleri. Görünür yerdeki metin bunlara benzese de aranır.
TECHNICAL = re.compile(r'[a-z0-9.:/%{}"\0-]+|[A-Z]+|CFBundle\w+|.*(?:_|\r\n).*', re.S)
VISIBLE = ('localized: ', 'Text(', 'Button(', 'note(', 'finish(', 'rejected(')
# Ekrana çıkmayan işler: yalnız "localized:" ile yazılan metin aranır, gerisi protokol ve günlüktür.
BACKSTAGE = ('Shared', 'Mirror', 'Play')
# Televizyonla konuşulan ya da hiçbir dilde değişmeyen metinler.
FIXED = {'EkaTV Kumanda', 'EkaTV kanal adları', '(ad yok)', 'Error'}
# Çekirdekte ekrana çıkan adlar yalnız bu dosyalardadır; ötekilerde protokol metinleri durur.
CORE_NAMES = ('ChannelReport', 'PracticeTV', 'TVKey')


def load(table):
    return json.loads((ROOT / 'App' / (table + '.xcstrings')).read_text('utf-8'))['strings']


def value(entry, language):
    unit = entry.get('localizations', {}).get(language, {}).get('stringUnit', {})
    return unit.get('value', '').strip() if unit.get('state') == 'translated' else ''


def arguments(text):
    """Yer tutucular: sıra -> tür."""
    return {int(place or index): kind for index, (place, kind) in enumerate(SPECIFIER.findall(text), 1)}


def literals(source):
    """Swift kaynağındaki metin sabitleri: (satır, önündeki kod, metin). İç içe olanlar da sayılır."""
    source, found = source + '\n', []

    def string(i):
        text = ''
        while source[i] != '"':
            if source[i] != '\\':
                text, i = text + source[i], i + 1
            elif source[i + 1] == '(':
                text, i = text + HOLE, code(i + 2, True)
            elif source[i + 1] == 'u':
                end = source.index('}', i)
                text, i = text + chr(int(source[i + 3:end], 16)), end + 1
            else:
                text, i = text + ESCAPES.get(source[i + 1], source[i + 1]), i + 2
        return text, i + 1

    def code(i, nested=False):
        depth = 0
        while i < len(source):
            if source.startswith('//', i):
                i = source.find('\n', i)
            elif source[i] == '"':
                line, before = source.count('\n', 0, i) + 1, source[source.rfind('\n', 0, i) + 1:i]
                text, i = string(i + 1)
                found.append((line, before, text))
            elif source[i] == ')' and nested and not depth:
                return i + 1
            else:
                depth += {'(': 1, ')': -1}.get(source[i], 0)
                i += 1

    code(0)
    return found


def check_code(errors):
    keys = {SPECIFIER.sub(HOLE, key): key for key in load('Localizable')}
    unused = set(keys.values())
    core = [ROOT / 'Core/Sources/EkaRemoteCore' / (name + '.swift') for name in CORE_NAMES]
    for path in sorted([path for name in ('App', *BACKSTAGE) for path in (ROOT / name).glob('*.swift')] + core):
        backstage = path.parent.name in BACKSTAGE
        for line, before, text in literals(path.read_text('utf-8')):
            technical = not before.endswith('localized: ') if backstage else text in FIXED or not before.endswith(VISIBLE) and TECHNICAL.fullmatch(text)
            if text in keys:
                unused.discard(keys[text])
            elif not technical and any(letter.isalpha() for letter in text):
                errors.append('%s:%d: çeviri dosyasında yok: %s' % (path.relative_to(ROOT), line, text.replace(HOLE, '%@')))
    errors.extend('kodda geçmiyor: ' + key for key in sorted(unused))


def check_entries(errors):
    project = (ROOT / 'project.yml').read_text('utf-8')
    for table in TABLES:
        for key, entry in load(table).items():
            turkish, english = value(entry, 'tr'), value(entry, 'en')
            if not turkish or not english:
                errors.append('%s: Türkçesi ya da İngilizcesi yok: %s' % (table, key))
            elif arguments(turkish) != arguments(english):
                errors.append('%s: yer tutucular farklı: %s' % (table, key))
            if table == 'Localizable' and turkish != key:
                errors.append('Türkçesi koddakinden farklı: ' + key)
            if table == 'InfoPlist' and set(re.findall('INFOPLIST_KEY_%s: "(.*)"' % key, project)) != {english}:
                errors.append('project.yml içindeki metin İngilizcesiyle aynı değil: ' + key)


def reader(package):
    """Paketteki dosyayı veren işlev; dosya yoksa None döner."""
    if package.is_dir():
        return lambda name: (package / name).read_bytes() if (package / name).exists() else None
    archive = zipfile.ZipFile(package)
    files = {name.split('/', 2)[2]: name for name in archive.namelist() if re.match(r'Payload/[^/]+\.app/.', name)}
    return lambda name: archive.read(files[name]) if name in files else None


def check_package(package, errors):
    read = reader(package)
    for part in PARTS:
        region = plistlib.loads(read(part + 'Info.plist') or plistlib.dumps({})).get('CFBundleDevelopmentRegion')
        if region != 'en':
            errors.append('%sInfo.plist: CFBundleDevelopmentRegion %s; en olmalı' % (part, region))
        for table, language in itertools.product(TABLES, LANGUAGES):
            name = '%s%s.lproj/%s.strings' % (part, language, table)
            data = read(name)
            found = plistlib.loads(data) if data else {}
            missing = [key for key, entry in load(table).items() if found.get(key) != value(entry, language)]
            if missing:
                errors.append('%s: %d metin eksik ya da farklı, ilki: %s' % (name, len(missing), missing[0]))


if __name__ == '__main__':
    problems = []
    if len(sys.argv) > 1:
        package = pathlib.Path(sys.argv[1])
        if not package.exists():
            sys.exit('Paket yok: %s' % package)
        check_package(package, problems)
    else:
        check_code(problems)
        check_entries(problems)
    print('\n'.join(problems) or 'Çeviriler tamam: %d metin, Türkçe ve İngilizce' % sum(len(load(table)) for table in TABLES))
    sys.exit(1 if problems else 0)
