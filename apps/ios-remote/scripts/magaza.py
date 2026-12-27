#!/usr/bin/env python3
"""App Store Connect sayfasını magaza/magaza.json dosyasından doldurur (azure-pipelines.yml).

    magaza.py doldur    yalnız farklı olan alanları yazar

İncelemeye göndermez, yayınlamaz, iletişim bilgilerine dokunmaz. Anahtarı ve oturum bilgisini yazdırmaz.
"""
import json
import os
import sys
import time

import jwt
import requests
from cryptography.hazmat.primitives import serialization

API = 'https://api.appstoreconnect.apple.com'
BUNDLE_ID = 'net.ekatech.ekatv'
EDITABLE = ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY')
PAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'magaza', 'magaza.json')
errors = []


def token():
    text = os.environ['APP_STORE_CONNECT_PRIVATE_KEY'].replace('\\n', '\n')
    key = serialization.load_pem_private_key(text.encode(), password=None)
    now = int(time.time())
    return jwt.encode({'iss': os.environ['APP_STORE_CONNECT_ISSUER_ID'], 'iat': now, 'exp': now + 1000, 'aud': 'appstoreconnect-v1'},
                      key, algorithm='ES256', headers={'kid': os.environ['APP_STORE_CONNECT_KEY_IDENTIFIER']})


def call(method, path, body=None):
    answer = session.request(method, API + path, json=body, timeout=60)
    if answer.ok:
        return answer.json() if answer.content else {}
    reasons = ['%s %s' % (e.get('title', ''), e.get('detail', '')) for e in answer.json().get('errors', [])] if answer.content else []
    raise RuntimeError('%s %s: %d %s' % (method, path.split('?')[0], answer.status_code, ' / '.join(reasons)))


def save(name, item, wanted, links=None):
    """Kaydın farklı olan alanlarını yazar. links: ilişki adı -> (tür, kimlik)."""
    now = item.get('attributes') or {}
    attributes = {k: v for k, v in wanted.items() if now.get(k) != v}
    if not attributes and not links:
        print(name + ': zaten dolu')
        return
    data = {'type': item['type'], 'id': item['id']}
    if attributes:
        data['attributes'] = attributes
    if links:
        data['relationships'] = {k: {'data': {'type': t, 'id': i}} for k, (t, i) in links.items()}
    call('PATCH', '/v1/%s/%s' % (item['type'], item['id']), {'data': data})
    print('%s: yazıldı (%s)' % (name, ', '.join(list(attributes) + list(links or {}))))


def localized(parent, kind, owner, locale):
    """Dilin kaydı; yoksa açar."""
    for item in call('GET', '/v1/%s/%s/%s?limit=50' % (parent['type'], parent['id'], kind))['data']:
        if item['attributes']['locale'] == locale:
            return item
    link = {owner: {'data': {'type': parent['type'], 'id': parent['id']}}}
    return call('POST', '/v1/' + kind, {'data': {'type': kind, 'attributes': {'locale': locale}, 'relationships': link}})['data']


def part(name, work):
    """Bir bölüm yazılamazsa ötekiler yine doldurulur."""
    try:
        work()
    except (RuntimeError, KeyError, requests.RequestException) as error:
        errors.append('%s: %s' % (name, error))


def fill(page):
    app = next(a for a in call('GET', '/v1/apps?filter[bundleId]=' + BUNDLE_ID)['data'] if a['attributes']['bundleId'] == BUNDLE_ID)
    version = next(v for v in call('GET', '/v1/apps/%s/appStoreVersions?filter[platform]=IOS&limit=5' % app['id'])['data']
                   if v['attributes']['appStoreState'] in EDITABLE)
    info = next(i for i in call('GET', '/v1/apps/%s/appInfos' % app['id'])['data'] if i['attributes'].get('state', i['attributes'].get('appStoreState')) in EDITABLE)
    choice = page['app']
    part('Açıklama ve bağlantılar', lambda: save('Açıklama ve bağlantılar', localized(version, 'appStoreVersionLocalizations', 'appStoreVersion', page['locale']), page['text']))
    part('Sürüm', lambda: save('Sürüm', version, page['version']))
    part('Ad, alt başlık, gizlilik adresi', lambda: save('Ad, alt başlık, gizlilik adresi', localized(info, 'appInfoLocalizations', 'appInfo', page['locale']), page['info']))
    part('Kategori', lambda: save('Kategori', info, {}, {'primaryCategory': ('appCategories', choice['primaryCategory']), 'secondaryCategory': ('appCategories', choice['secondaryCategory'])}))
    part('İçerik hakları', lambda: save('İçerik hakları', app, {'contentRightsDeclaration': choice['contentRightsDeclaration']}))


if __name__ == '__main__':
    if sys.argv[1:] != ['doldur']:
        raise SystemExit(__doc__)
    session = requests.Session()
    session.headers['Authorization'] = 'Bearer ' + token()
    with open(PAGE, encoding='utf-8') as src:
        fill(json.load(src))
    for line in errors:
        print('##vso[task.logissue type=error]' + line)
    raise SystemExit(1 if errors else 0)
