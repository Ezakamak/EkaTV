#!/usr/bin/env python3
"""İmza yardımcısı (azure-pipelines.yml). Codemagic CLI araçlarını kullanır. TÜR: telefon (ad hoc) ya da magaza.

    imza.py hazirlik TÜR       kayıtlı aygıt ya da mağaza kaydı ve anahtara uyan sertifika var mı; App ID yoksa kaydeder
    imza.py profil-sil         bu uygulamanın ad hoc profillerini siler (yeni aygıt eklenince)
    imza.py dogrula TÜR <ipa>  imzayı, kimliği ve profili denetler
    imza.py anahtar <dosya>    App Store Connect anahtarını altool'un okuduğu düzenli PEM olarak yazar

Sertifika oluşturmaz, başka uygulamanın kimliğine ya da profiline dokunmaz, UDID ve anahtar yazdırmaz.
"""
import base64
import json
import os
import plistlib
import subprocess
import sys
import tempfile

BUNDLE_ID = 'net.ekatech.ekatv'
# Uygulama ve içindeki ekran yansıtma eklentisi; ikisinin de kendi App ID'si ve profili vardır.
BUNDLES = {BUNDLE_ID: 'EkaTV Kumanda', BUNDLE_ID + '.yansit': 'EkaTV Ekran Yansitma'}
KEY_FILE = '/tmp/dist_cert_key'


def fail(message):
    print('##vso[task.logissue type=error]' + message)
    raise SystemExit(1)


def asc(*args):
    result = subprocess.run(['app-store-connect', *args, '--json', '--no-color'], capture_output=True, text=True)
    if result.returncode:
        sys.stderr.write('\n'.join(result.stderr.strip().splitlines()[-15:]) + '\n')
        fail('app-store-connect %s başarısız' % ' '.join(args[:2]))
    data = json.loads(result.stdout) if result.stdout.strip() else []
    return data.get('data', [data]) if isinstance(data, dict) else data


def attr(item, key):
    return (item.get('attributes') or {}).get(key) or ''


def phones():
    return [d for d in asc('devices', 'list', '--platform', 'IOS', '--status', 'ENABLED') if attr(d, 'deviceClass') == 'IPHONE']


def app_ids(bundle):
    return asc('bundle-ids', 'list', '--bundle-id-identifier', bundle, '--strict-match-identifier', '--platform', 'IOS')


def prepare(kind):
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization as s
    if kind == 'magaza':
        if not asc('apps', 'list', '--bundle-id-identifier', BUNDLE_ID, '--strict-match-identifier'):
            fail("App Store Connect'te bu kimlikle uygulama kaydı yok; önce orada uygulamayı aç.")
        print('App Store Connect kaydı bulundu')
    else:
        models = sorted(attr(d, 'model') or '?' for d in phones())
        print('Kayıtlı iPhone: %d (%s)' % (len(models), ', '.join(models)))
        if not models:
            fail('Hesapta etkin iPhone kayıtlı değil; ad hoc yapı hiçbir yere kurulamaz.')
    with open(KEY_FILE, 'rb') as src:
        key = s.load_pem_private_key(src.read(), password=None)
    public = lambda k: k.public_bytes(s.Encoding.DER, s.PublicFormat.SubjectPublicKeyInfo)
    for name in ('DISTRIBUTION', 'IOS_DISTRIBUTION'):
        for item in asc('certificates', 'list', '--type', name):
            content = attr(item, 'certificateContent')
            if content and public(x509.load_der_x509_certificate(base64.b64decode(content)).public_key()) == public(key.public_key()):
                print('Dağıtım sertifikası bulundu, bitiş %s' % attr(item, 'expirationDate')[:10])
                break
        else:
            continue
        break
    else:
        fail('Anahtara uyan dağıtım sertifikası yok. Bu hat sertifika oluşturmaz.')
    for bundle, name in BUNDLES.items():
        known = app_ids(bundle)
        if not known:
            asc('bundle-ids', 'create', bundle, '--name', name, '--platform', 'IOS')
        print('App ID %s: %s' % ('kayıtlı' if known else 'kaydedildi', bundle))


def delete_profiles():
    for app in (app for bundle in BUNDLES for app in app_ids(bundle)):
        for profile in asc('bundle-ids', 'profiles', app['id']):
            if attr(profile, 'profileType') == 'IOS_APP_ADHOC':
                asc('profiles', 'delete', profile['id'])
                print('Ad hoc profil silindi')


def verify(kind, path):
    with tempfile.TemporaryDirectory() as work:
        subprocess.run(['ditto', '-xk', path, work], check=True)
        payload = os.path.join(work, 'Payload')
        app = os.path.join(payload, next(n for n in os.listdir(payload) if n.endswith('.app')))
        parts = [app] + [os.path.join(app, 'PlugIns', n) for n in os.listdir(os.path.join(app, 'PlugIns')) if n.endswith('.appex')]
        if len(parts) != len(BUNDLES):
            fail('Pakette %d parça var, %d olmalı' % (len(parts), len(BUNDLES)))
        for part, bundle in zip(parts, BUNDLES):
            verify_part(kind, part, bundle)
    print('İmza ve kimlikler doğru, mağaza profili.' if kind == 'magaza' else 'İmza, kimlikler ve aygıt listesi doğru; kayıtlı bütün iPhone\'lar profilde.')


def verify_part(kind, app, bundle):
    with open(os.path.join(app, 'Info.plist'), 'rb') as src:
        info = plistlib.load(src)
    raw = subprocess.run(['security', 'cms', '-D', '-i', os.path.join(app, 'embedded.mobileprovision')], capture_output=True, check=True)
    profile = plistlib.loads(raw.stdout)
    binary = os.path.join(app, info['CFBundleExecutable'])
    archs = subprocess.run(['lipo', '-archs', binary], capture_output=True, text=True).stdout.split()
    signed = subprocess.run(['codesign', '--verify', '--deep', '--strict', app], capture_output=True, text=True)
    rights = subprocess.run(['codesign', '-d', '--entitlements', '-', '--xml', app], capture_output=True).stdout
    shared = any(group.endswith('.' + BUNDLE_ID) for group in (plistlib.loads(rights) if rights else {}).get('keychain-access-groups', []))
    with open(binary, 'rb') as src:
        test_code = b'EKATV_TEST_HOST' in src.read()
    listed = set(profile.get('ProvisionedDevices', []))
    store = kind == 'magaza'
    missing = [] if store else [d for d in phones() if attr(d, 'udid') not in listed]
    print('%s %s (%s), en az iOS %s, %s, profil bitişi %s, %d aygıt' % (
        info['CFBundleIdentifier'], info['CFBundleShortVersionString'], info['CFBundleVersion'], info['MinimumOSVersion'],
        ' '.join(archs), profile.get('ExpirationDate'), len(listed)))
    for bad, message in ((info['CFBundleIdentifier'] != bundle, 'Kimlik yanlış'), ('arm64' not in archs, 'arm64 yok'),
                         (not shared, 'Ortak anahtarlık izni yok; uygulama ile eklenti haberleşemez'),
                         (signed.returncode, 'İmza geçersiz: ' + signed.stderr.strip()),
                         (store == bool(listed), 'Profil türü yanlış'),
                         (profile.get('Entitlements', {}).get('get-task-allow'), 'Geliştirme profiliyle imzalanmış'),
                         (test_code, 'Sınama kodu Release yapıya girmiş'),
                         (missing, '%d kayıtlı iPhone profilde yok; hattı profilYenile ile çalıştır' % len(missing))):
        if bad:
            fail('%s: %s' % (bundle, message))


def write_key(path):
    from cryptography.hazmat.primitives import serialization as s
    text = os.environ['APP_STORE_CONNECT_PRIVATE_KEY'].replace('\\n', '\n')
    key = s.load_pem_private_key(text.encode(), password=None)
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'wb') as out:
        out.write(key.private_bytes(s.Encoding.PEM, s.PrivateFormat.PKCS8, s.NoEncryption()))


if __name__ == '__main__':
    command = sys.argv[1:]
    if command in (['hazirlik', 'telefon'], ['hazirlik', 'magaza']):
        prepare(command[1])
    elif command == ['profil-sil']:
        delete_profiles()
    elif command[:1] == ['dogrula'] and command[1:2] in (['telefon'], ['magaza']) and len(command) == 3:
        verify(command[1], command[2])
    elif command[:1] == ['anahtar'] and len(command) == 2:
        write_key(command[1])
    else:
        raise SystemExit(__doc__)
