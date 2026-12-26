#!/usr/bin/env python3
"""Ad hoc imza yardımcısı (azure-pipelines.yml). Codemagic CLI araçlarını kullanır.

    imza.py hazirlik       kayıtlı aygıt ve anahtara uyan dağıtım sertifikası var mı; App ID yoksa kaydeder
    imza.py profil-sil     bu uygulamanın ad hoc profillerini siler (yeni aygıt eklenince)
    imza.py dogrula <ipa>  imzayı, kimliği ve profildeki aygıtları denetler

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


def app_ids():
    return asc('bundle-ids', 'list', '--bundle-id-identifier', BUNDLE_ID, '--strict-match-identifier', '--platform', 'IOS')


def prepare():
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization as s
    models = sorted(attr(d, 'model') or '?' for d in phones())
    print('Kayıtlı iPhone: %d (%s)' % (len(models), ', '.join(models)))
    if not models:
        fail('Hesapta etkin iPhone kayıtlı değil; ad hoc yapı hiçbir yere kurulamaz.')
    with open(KEY_FILE, 'rb') as src:
        key = s.load_pem_private_key(src.read(), password=None)
    public = lambda k: k.public_bytes(s.Encoding.DER, s.PublicFormat.SubjectPublicKeyInfo)
    for kind in ('DISTRIBUTION', 'IOS_DISTRIBUTION'):
        for item in asc('certificates', 'list', '--type', kind):
            content = attr(item, 'certificateContent')
            if content and public(x509.load_der_x509_certificate(base64.b64decode(content)).public_key()) == public(key.public_key()):
                print('Dağıtım sertifikası bulundu, bitiş %s' % attr(item, 'expirationDate')[:10])
                break
        else:
            continue
        break
    else:
        fail('Anahtara uyan dağıtım sertifikası yok. Bu hat sertifika oluşturmaz.')
    if app_ids():
        print('App ID kayıtlı: ' + BUNDLE_ID)
    else:
        asc('bundle-ids', 'create', BUNDLE_ID, '--name', 'EkaTV Kumanda', '--platform', 'IOS')
        print('App ID kaydedildi: ' + BUNDLE_ID)


def delete_profiles():
    for app in app_ids():
        for profile in asc('bundle-ids', 'profiles', app['id']):
            if attr(profile, 'profileType') == 'IOS_APP_ADHOC':
                asc('profiles', 'delete', profile['id'])
                print('Ad hoc profil silindi')


def verify(path):
    with tempfile.TemporaryDirectory() as work:
        subprocess.run(['ditto', '-xk', path, work], check=True)
        payload = os.path.join(work, 'Payload')
        app = os.path.join(payload, next(n for n in os.listdir(payload) if n.endswith('.app')))
        with open(os.path.join(app, 'Info.plist'), 'rb') as src:
            info = plistlib.load(src)
        raw = subprocess.run(['security', 'cms', '-D', '-i', os.path.join(app, 'embedded.mobileprovision')], capture_output=True, check=True)
        profile = plistlib.loads(raw.stdout)
        binary = os.path.join(app, info['CFBundleExecutable'])
        archs = subprocess.run(['lipo', '-archs', binary], capture_output=True, text=True).stdout.split()
        signed = subprocess.run(['codesign', '--verify', '--deep', '--strict', app], capture_output=True, text=True)
        with open(binary, 'rb') as src:
            test_code = b'EKATV_TEST_HOST' in src.read()
    listed = set(profile.get('ProvisionedDevices', []))
    missing = [d for d in phones() if attr(d, 'udid') not in listed]
    print('%s %s (%s), en az iOS %s, %s, profil bitişi %s, %d aygıt' % (
        info['CFBundleIdentifier'], info['CFBundleShortVersionString'], info['CFBundleVersion'], info['MinimumOSVersion'],
        ' '.join(archs), profile.get('ExpirationDate'), len(listed)))
    for bad, message in ((info['CFBundleIdentifier'] != BUNDLE_ID, 'Kimlik yanlış'), ('arm64' not in archs, 'arm64 yok'),
                         (signed.returncode, 'İmza geçersiz: ' + signed.stderr.strip()), (not listed, 'Ad hoc profil değil'),
                         (profile.get('Entitlements', {}).get('get-task-allow'), 'Geliştirme profiliyle imzalanmış'),
                         (test_code, 'Sınama kodu Release yapıya girmiş'),
                         (missing, '%d kayıtlı iPhone profilde yok; hattı profilYenile ile çalıştır' % len(missing))):
        if bad:
            fail(message)
    print('İmza, kimlik ve aygıt listesi doğru; kayıtlı bütün iPhone\'lar profilde.')


if __name__ == '__main__':
    command = sys.argv[1:]
    if command == ['hazirlik']:
        prepare()
    elif command == ['profil-sil']:
        delete_profiles()
    elif command[:1] == ['dogrula'] and len(command) == 2:
        verify(command[1])
    else:
        raise SystemExit(__doc__)
