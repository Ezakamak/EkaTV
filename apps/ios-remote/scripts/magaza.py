#!/usr/bin/env python3
"""App Store Connect'teki uygulama sayfasını magaza/magaza.json ve oradaki ekran görüntülerinden, bütün dillerde doldurur.

    magaza.py durum            sayfanın şu anki hâlini gösterir, hiçbir şey yazmaz
    magaza.py doldur [--kuru]  dosyalardan farklı olan alanları yazar; --kuru yalnızca neyin yazılacağını gösterir
    magaza.py derleme <no>     yüklenen derleme işlenene kadar bekler (en çok 30 dakika), sonra sürüme bağlar
    magaza.py deneme           TestFlight'ta iç grup yoksa açar ve yalnız hesabın sahibini ekler
    magaza.py gonder <no>      sürüme bu derleme bağlıysa sürümü Apple incelemesine gönderir

Yalnızca BUNDLE_ID uygulamasının düzenlenebilir sürümüne yazar. gonder dışında hiçbir komut incelemeye göndermez;
hiçbiri yayınlamaz. Ekran görüntüsü dışında bir şey silmez. İletişim bilgilerine dokunmaz; onları ve anahtarı yazdırmaz.
"""
import hashlib
import json
import os
import re
import struct
import sys
import time
import traceback
from datetime import date
from decimal import Decimal

import jwt
import requests
from cryptography.hazmat.primitives.serialization import load_pem_private_key

API = 'https://api.appstoreconnect.apple.com'
BUNDLE_ID = 'net.ekatech.ekatv'
FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'magaza')
SCREEN = (1320, 2868)
WAITS = (3, 10, 30, 60)

# İncelemeye eklenmiş ya da gönderilmiş sürüm bu listede yok; ona yazılmaz.
EDITABLE = ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY')
FINISHED = ('READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION')

# Gönderilebilen bütün yazma istekleri. reviewSubmission olanları yalnız gonder kullanır; yayınlama adresi bilerek yok.
WRITES = {
    'POST': ('appInfoLocalizations', 'appStoreVersions', 'appStoreVersionLocalizations', 'appStoreReviewDetails',
             'appPriceSchedules', 'appAvailabilities', 'appScreenshotSets', 'appScreenshots', 'betaGroups', 'betaTesters',
             'reviewSubmissions', 'reviewSubmissionItems'),
    'PATCH': ('apps', 'appInfos', 'appInfoLocalizations', 'ageRatingDeclarations', 'appStoreVersions',
              'appStoreVersionLocalizations', 'appStoreReviewDetails', 'territoryAvailabilities', 'appScreenshotSets', 'appScreenshots',
              'reviewSubmissions'),
    'DELETE': ('appScreenshots',),
}

# magaza.json'un bölümleri. PAGE, "locales" içinde her dil için ayrı yazılır.
SECTIONS = {
    'app': ('contentRightsDeclaration', 'primaryCategory', 'secondaryCategory'),
    'version': ('versionString', 'copyright', 'releaseType'),
    'review': ('demoAccountRequired', 'notes'),
    'price': ('baseTerritory', 'customerPrice'),
    'availability': ('closed', 'availableInNewTerritories'),
    'screenshots': ('displayType',),
}
PAGE = {
    'info': ('name', 'subtitle', 'privacyPolicyUrl'),
    'text': ('description', 'keywords', 'promotionalText', 'whatsNew', 'supportUrl', 'marketingUrl'),
}

# Apple'ın uzunluk sınırları: karakter ve UTF-8 bayt.
LIMITS = {'name': 30, 'subtitle': 30, 'promotionalText': 170, 'description': 4000, 'whatsNew': 4000}
BYTE_LIMITS = {'keywords': 100, 'notes': 4000}
REQUIRED = {'platform', 'versionString', 'locale', 'name'}

LABELS = {
    'contentRightsDeclaration': 'İçerik hakları', 'primaryCategory': 'Ana kategori', 'secondaryCategory': 'İkinci kategori',
    'primaryLocale': 'Ana dil', 'locale': 'Dil', 'name': 'Ad', 'subtitle': 'Alt başlık', 'privacyPolicyUrl': 'Gizlilik sayfası',
    'platform': 'Platform', 'versionString': 'Sürüm', 'copyright': 'Telif hakkı', 'releaseType': 'Yayınlama',
    'description': 'Açıklama', 'keywords': 'Anahtar kelimeler', 'promotionalText': 'Tanıtım metni', 'whatsNew': 'Yenilikler',
    'supportUrl': 'Destek sayfası', 'marketingUrl': 'Tanıtım sayfası',
    'demoAccountRequired': 'İnceleyene hesap gerekir mi', 'notes': 'İnceleme notu',
}
WORDS = {
    True: 'evet', False: 'hayır', 'MANUAL': 'onaydan sonra elle', 'AFTER_APPROVAL': 'onaylanınca kendiliğinden',
    'DOES_NOT_USE_THIRD_PARTY_CONTENT': 'başkasına ait içerik yok', 'USES_THIRD_PARTY_CONTENT': 'başkasına ait içerik var',
}
SELLABLE = ('AVAILABLE', 'AVAILABLE_FOR_SALE_UNRELEASED_APP', 'PROCESSING_TO_AVAILABLE')
CONTACT = {'contactFirstName': 'ad', 'contactLastName': 'soyad', 'contactPhone': 'telefon', 'contactEmail': 'e-posta'}
WRITTEN, UPLOADED, DELETED = ('Yazıldı', 'Yazılacak'), ('Yüklendi', 'Yüklenecek'), ('Silindi', 'Silinecek')


class Problem(Exception):
    """Ekrana yazılacak, beklenen hata."""


class Refusal(Problem):
    """Apple'ın geri çevirdiği istek."""

    def __init__(self, answer):
        try:
            errors = answer.json()['errors']
        except (ValueError, KeyError, TypeError):
            errors = []
        sources = [e.get('source') or {} for e in errors]
        self.status = answer.status_code
        self.pointers = [s.get('pointer') or s.get('parameter') or '' for s in sources]
        lines = ['%s %s: %s %s' % (e.get('status'), e.get('title'), e.get('detail'), p) for e, p in zip(errors, self.pointers)]
        super().__init__(' | '.join(line.strip() for line in lines) or 'HTTP %d' % self.status)

    def fields(self, names):
        """Hatanın gösterdiği alanlar."""
        return {name for name in names if any(name in pointer.split('/') for pointer in self.pointers)}


def retry(request):
    """İsteği gönderir; 429, 5xx, geçici 401 ve kopan bağlantıda bekleyip birkaç kez daha dener."""
    for wait in (*WAITS, None):
        try:
            answer = request()
        except requests.RequestException:
            answer = None
        if answer is not None and answer.status_code not in (401, 429) and answer.status_code < 500:
            return answer
        if wait:
            asked = '' if answer is None else answer.headers.get('Retry-After', '')
            time.sleep(min(int(asked), 120) if asked.isdigit() else wait)
    if answer is None:
        raise Problem('Apple sunucusuna bağlanılamadı')
    return answer


def private_key():
    """Anahtar ortam değişkeninden gelir; satır sonları \\n diye yazılmış olabilir."""
    try:
        return load_pem_private_key(os.environ['APP_STORE_CONNECT_PRIVATE_KEY'].replace('\\n', '\n').encode(), password=None)
    except (KeyError, ValueError, TypeError):
        raise Problem('App Store Connect anahtarı okunamadı; "ios-signing" değişken grubuna bak') from None


class Api:
    """App Store Connect istemcisi. Bütün yazma istekleri write() içinden geçer; kuru çalışmada hiçbiri gönderilmez."""

    def __init__(self, dry=False):
        self.dry, self.key = dry, private_key()
        self.token, self.renew = '', 0
        self.changes, self.problems = 0, []

    def headers(self):
        """15 dakikalık kimlik; 10 dakikada bir yenilenir. Saat Apple'ınkinden az ileriyse reddedilmesin diye bir dakika geriden başlar."""
        now = int(time.time())
        if now >= self.renew:
            claims = {'iss': os.environ['APP_STORE_CONNECT_ISSUER_ID'], 'iat': now - 60, 'exp': now + 900, 'aud': 'appstoreconnect-v1'}
            self.token = jwt.encode(claims, self.key, 'ES256', {'kid': os.environ['APP_STORE_CONNECT_KEY_IDENTIFIER']})
            self.renew = now + 600
        return {'Authorization': 'Bearer ' + self.token}

    def call(self, method, path, query=None, body=None):
        if not path.startswith('/v'):
            raise Problem('Apple beklenmeyen bir adres verdi')
        answer = retry(lambda: self.request(method, path, query, body))
        if answer.status_code >= 400:
            raise Refusal(answer)
        return answer.json() if answer.content else {}

    def request(self, method, path, query, body):
        answer = requests.request(method, API + path, params=query, json=body, headers=self.headers(), timeout=60)
        if answer.status_code == 401:
            self.renew = 0
        return answer

    def find(self, path, query=None):
        """Tek kayıt; yoksa None."""
        try:
            return self.call('GET', path, query).get('data')
        except Refusal as refusal:
            if refusal.status == 404:
                return None
            raise

    def each(self, path, query):
        """Listedeki kayıtlar, bütün sayfalarıyla."""
        while path:
            page = self.call('GET', path, query)
            yield from page['data']
            path, query = (page['links'].get('next') or '').removeprefix(API), None

    def write(self, method, path, data=None, included=None):
        if path.split('/')[2] not in WRITES[method]:
            raise Problem('Bu betik %s %s isteğini göndermez' % (method, path))
        body = {key: value for key, value in (('data', data), ('included', included)) if value is not None}
        return {} if self.dry else self.call(method, path, body=body or None)

    def log(self, words, text):
        self.changes += 1
        say('%s: %s' % (words[self.dry], text))


def say(text):
    print(text, flush=True)


def attributes(item):
    return (item or {}).get('attributes') or {}


def related(item, name):
    """İlişkideki kaydın kimliği; yoksa None."""
    return (((item.get('relationships') or {}).get(name) or {}).get('data') or {}).get('id')


def ref(kind, item):
    return {'data': {'type': kind, 'id': (item or {}).get('id')}}


def plain(value):
    return value.replace('\r\n', '\n').strip() if isinstance(value, str) else value


def shown(value):
    """Değerin ekrandaki kısa hâli."""
    if value is None or value == '':
        return 'boş'
    text = ' '.join(WORDS.get(value, str(value)).split())
    return text if len(text) <= 120 else '%d karakter' % len(value)


def label(name, locale=None):
    """Alanın ya da bölümün ekrandaki adı; dile bağlıysa dili de yazar."""
    return LABELS.get(name, name) + (' (%s)' % locale if locale and name != 'locale' else '')


def attempt(api, title, action, *args):
    """Bir bölümü çalıştırır; takılırsa hatayı not eder ki öteki bölümler sürsün."""
    try:
        return action(api, *args)
    except Problem as problem:
        api.problems.append('%s: %s' % (title, problem))
    except Exception:
        traceback.print_exc()
        api.problems.append('%s: beklenmeyen hata, ayrıntısı yukarıda' % title)


# --- magaza klasörü ---

def odd_fields(given, sections, others):
    """Eksik ya da fazla alanların adları."""
    odd = set(given) ^ {*sections, *others}
    for section, keys in sections.items():
        odd |= {'%s.%s' % (section, key) for key in set(given.get(section) or ()) ^ set(keys)}
    return odd


def text_faults(texts):
    """Apple'ın sınırlarına uymayan metinler."""
    sizes = [(k, len(v), LIMITS[k], 'karakter') for k, v in texts.items() if k in LIMITS]
    sizes += [(k, len(v.encode()), BYTE_LIMITS[k], 'bayt') for k, v in texts.items() if k in BYTE_LIMITS]
    faults = ['%s %d %s, en çok %d olabilir' % (LABELS[k], size, unit, most) for k, size, most, unit in sizes if size > most]
    if 'name' in texts and len(texts['name']) < 2:
        faults.append('Ad en az 2 karakter olmalı')
    words = [w.strip() for w in texts['keywords'].split(',')] if texts.get('keywords') else []
    return faults + ['"%s" anahtar kelimesi çok kısa, en az 3 karakter olmalı' % w for w in words if len(w) < 3]


def read_plan():
    """magaza.json'u okur. Yapısı ya da bir metnin uzunluğu yanlışsa hiçbir şey yazılmadan durulur."""
    try:
        with open(os.path.join(FOLDER, 'magaza.json'), encoding='utf-8') as src:
            plan = json.load(src)
    except (OSError, ValueError) as error:
        raise Problem('magaza.json okunamadı: %s' % error) from None
    pages = plan.get('locales') or {}
    odd = odd_fields(plan, SECTIONS, ('primaryLocale', 'locales', 'ageRating'))
    for locale, page in pages.items():
        odd |= {'%s.%s' % (locale, name) for name in odd_fields(page, PAGE, ('screenshots',))}
    if odd:
        raise Problem('magaza.json içinde eksik ya da fazla alan: ' + ', '.join(sorted(odd)))
    faults = text_faults(plan['review'])
    for locale, page in pages.items():
        faults += ['%s: %s' % (locale, fault) for fault in text_faults({**page['info'], **page['text']})]
    if plan['primaryLocale'] not in pages:
        faults.append('ana dilin (%s) metinleri yok' % plan['primaryLocale'])
    if faults:
        raise Problem('magaza.json düzeltilmeli: ' + '; '.join(faults))
    return plan


def read_screenshots(folder):
    """1.png, 2.png ... sırasıyla (ad, içerik, md5)."""
    path = os.path.join(FOLDER, folder)
    names = [n for n in os.listdir(path) if n.endswith('.png')] if os.path.isdir(path) else []
    order = ['%d.png' % n for n in range(1, len(names) + 1)]
    if set(names) != set(order) or not 1 <= len(order) <= 10:
        raise Problem('"%s" klasöründe 1.png, 2.png ... diye sıralı, en çok 10 görüntü olmalı' % folder)
    shots = []
    for name in order:
        with open(os.path.join(path, name), 'rb') as src:
            data = src.read()
        if data[:8] != b'\x89PNG\r\n\x1a\n' or struct.unpack('>IIBB', data[16:26]) != (*SCREEN, 8, 2):
            raise Problem('%s %dx%d boyunda, saydamlığı olmayan bir PNG olmalı' % (name, *SCREEN))
        shots.append((name, data, hashlib.md5(data).hexdigest()))
    if len({md5 for _, _, md5 in shots}) != len(shots):
        raise Problem('"%s" klasöründe aynı görüntü iki kez var' % folder)
    return shots


# --- Apple'daki kayıtlar ---

def find_app(api):
    """BUNDLE_ID'nin uygulaması. Apple'ın süzgeci benzer kimlikleri de getirebildiği için birebir karşılaştırılır."""
    query = {'filter[bundleId]': BUNDLE_ID, 'fields[apps]': 'name,bundleId,primaryLocale,contentRightsDeclaration', 'limit': 200}
    apps = [a for a in api.each('/v1/apps', query) if attributes(a).get('bundleId') == BUNDLE_ID]
    if len(apps) != 1:
        raise Problem('%s kimliğiyle tek uygulama beklenirken %d bulundu' % (BUNDLE_ID, len(apps)))
    return apps[0]


def find_version(api, app, name):
    """(bu addaki sürüm ya da None, öteki sürümler)"""
    query = {'filter[platform]': 'IOS', 'fields[appStoreVersions]': 'versionString,appVersionState,copyright,releaseType', 'limit': 200}
    versions = list(api.each('/v1/apps/%s/appStoreVersions' % app['id'], query))
    wanted = next((v for v in versions if attributes(v).get('versionString') == name), None)
    return wanted, [v for v in versions if v is not wanted]


def editable_version(api, app, name):
    """Yazılacak sürüm; daha açılmamışsa None. Yazılamayacak durumda hata verir."""
    version, others = find_version(api, app, name)
    state = attributes(version).get('appVersionState')
    if version and state not in EDITABLE:
        raise Problem('Sürüm %s şu an düzenlenemez (%s). Hiçbir şey yazılmadı.' % (name, state))
    pending = [attributes(v).get('versionString') for v in others if attributes(v).get('appVersionState') not in FINISHED]
    if not version and pending:
        raise Problem('Sürüm %s yok ama %s bitmemiş duruyor. Hiçbir şey yazılmadı.' % (name, ', '.join(pending)))
    return version


def find_info(api, app):
    """Düzenlenebilir uygulama bilgisi; yoksa yayındaki."""
    query = {'fields[appInfos]': 'state,primaryCategory,secondaryCategory', 'include': 'primaryCategory,secondaryCategory', 'limit': 200}
    infos = list(api.each('/v1/apps/%s/appInfos' % app['id'], query))
    if not infos:
        raise Problem('Uygulama bilgisi kaydı bulunamadı')
    return min(infos, key=lambda info: attributes(info).get('state') not in EDITABLE)


def editable_info(api, app):
    info = find_info(api, app)
    if attributes(info).get('state') not in EDITABLE:
        raise Problem('Uygulama bilgisi şu an düzenlenemez (%s)' % attributes(info).get('state'))
    return info


def localization(api, owner, kind, locale):
    """Uygulama bilgisinin ya da sürümün bu dildeki metinleri; yoksa None."""
    if not owner:
        return None
    rows = api.each('/v1/%s/%s/%s' % (owner['type'], owner['id'], kind), {'filter[locale]': locale, 'limit': 200})
    return next((r for r in rows if attributes(r).get('locale') == locale), None)


def review_detail(api, version, fields):
    """Sürümün inceleme bilgisi; yalnız istenen alanlar okunur."""
    query = {'fields[appStoreReviewDetails]': ','.join(fields)}
    return api.find('/v1/appStoreVersions/%s/appStoreReviewDetail' % version['id'], query) if version else None


def current_price(api, app):
    """(ana ülke, bugünkü fiyat); fiyat hiç girilmemişse (None, None)."""
    schedule = api.find('/v1/apps/%s/appPriceSchedule' % app['id'])
    base = api.find('/v1/appPriceSchedules/%s/baseTerritory' % schedule['id']) if schedule else None
    if not base:
        return None, None
    query = {'filter[territory]': base['id'], 'include': 'appPricePoint', 'limit': 200}
    page = api.call('GET', '/v1/appPriceSchedules/%s/manualPrices' % schedule['id'], query)
    points = {point['id']: attributes(point).get('customerPrice') for point in page.get('included', [])}
    today = date.today().isoformat()
    for price in page['data']:
        start, end = attributes(price).get('startDate'), attributes(price).get('endDate')
        if (not start or start <= today) and (not end or end > today):
            return base['id'], Decimal(points[related(price, 'appPricePoint')])
    return base['id'], None


def territory_rows(api, availability):
    """Ülke kodu -> satış kaydı."""
    query = {'fields[territoryAvailabilities]': 'available,contentStatuses,territory', 'include': 'territory', 'limit': 200}
    rows = api.each('/v2/appAvailabilities/%s/territoryAvailabilities' % availability['id'], query)
    return {related(row, 'territory'): row for row in rows}


def screenshot_set(api, texts, kind):
    """(bu ekran boyunun görüntü takımı ya da None, içindeki görüntüler sırasıyla)"""
    query = {'filter[screenshotDisplayType]': kind, 'limit': 200}
    sets = api.each('/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % texts['id'], query) if texts else ()
    group = next((s for s in sets if attributes(s).get('screenshotDisplayType') == kind), None)
    query = {'fields[appScreenshots]': 'fileName,sourceFileChecksum,assetDeliveryState', 'limit': 200}
    return group, list(api.each('/v1/appScreenshotSets/%s/appScreenshots' % group['id'], query)) if group else []


def delivery(shot):
    return (attributes(shot).get('assetDeliveryState') or {}).get('state')


# --- doldur ---

def differences(current, wanted):
    """Yazılması gereken alanlar. magaza.json'da boş bırakılan metin sayfadakini silmez."""
    return {k: v for k, v in wanted.items() if v != '' and plain(current.get(k)) != plain(v)}


def save(api, kind, item, changes, owner=None, part='attributes', summary=None):
    """Alanları yazar, kayıt yoksa açar. Apple bir alanı geri çevirirse onu hata diye not eder, kalanları yine yazar."""
    if item and not changes:
        return item
    locale = attributes(item).get('locale') or changes.get('locale')
    while True:
        try:
            if item:
                answer = api.write('PATCH', '/v1/%s/%s' % (kind, item['id']), {'type': kind, 'id': item['id'], part: changes})
            else:
                answer = api.write('POST', '/v1/' + kind, {'type': kind, 'attributes': changes, 'relationships': owner})
            break
        except Refusal as refusal:
            bad = refusal.fields(changes)
            if refusal.status != 409 or not bad or bad == set(changes) or (not item and bad & REQUIRED):
                raise
            api.problems.append('%s: %s' % (', '.join(label(k, locale) for k in changes if k in bad), refusal))
            changes = {k: v for k, v in changes.items() if k not in bad}
    if summary:
        api.log(WRITTEN, summary.format(len(changes)))
    else:
        for key, value in changes.items():
            api.log(WRITTEN, '%s: %s' % (label(key, locale), shown(value['data']['id'] if part == 'relationships' else value)))
    return answer.get('data', item)


def save_texts(api, owner, relation, kind, locale, wanted):
    """Bu dildeki metinleri yazar; dil yoksa ekler. Apple dili o arada kendisi eklemişse onun üzerine yazar."""
    item = localization(api, owner, kind, locale)
    changes = differences(attributes(item), wanted)
    try:
        save(api, kind, item, changes if item else {'locale': locale, **changes}, {relation: ref(relation + 's', owner)})
    except Refusal:
        if item or not localization(api, owner, kind, locale):
            raise
        save_texts(api, owner, relation, kind, locale, wanted)


def fill_version(api, app, version, plan):
    changes = differences(attributes(version), plan['version'])
    return save(api, 'appStoreVersions', version, changes if version else {'platform': 'IOS', **changes}, {'app': ref('apps', app)})


def fill_rights(api, app, version, plan):
    save(api, 'apps', app, differences(attributes(app), {'contentRightsDeclaration': plan['app']['contentRightsDeclaration']}))


def fill_categories(api, app, version, plan):
    info, names = editable_info(api, app), ('primaryCategory', 'secondaryCategory')
    changes = differences({n: related(info, n) for n in names}, {n: plan['app'][n] for n in names})
    save(api, 'appInfos', info, {n: ref('appCategories', {'id': v}) for n, v in changes.items()}, part='relationships')


def fill_info(api, app, version, plan, locale):
    save_texts(api, editable_info(api, app), 'appInfo', 'appInfoLocalizations', locale, plan['locales'][locale]['info'])


def fill_age(api, app, version, plan):
    item = api.find('/v1/appInfos/%s/ageRatingDeclaration' % editable_info(api, app)['id'])
    if not item:
        raise Problem('Apple yaş sınırı kaydını vermedi')
    save(api, 'ageRatingDeclarations', item, differences(attributes(item), plan['ageRating']), summary='Yaş sınırı soruları: {} cevap')


def fill_text(api, app, version, plan, locale):
    save_texts(api, version, 'appStoreVersion', 'appStoreVersionLocalizations', locale, plan['locales'][locale]['text'])


def fill_review(api, app, version, plan):
    """İnceleme notunu yazar. Apple iletişim bilgisi boşken bunu kabul etmiyor; o bilgiyi uygulamanın sahibi doldurur."""
    item = review_detail(api, version, SECTIONS['review'])
    owner = {'appStoreVersion': ref('appStoreVersions', version)}
    try:
        save(api, 'appStoreReviewDetails', item, differences(attributes(item), plan['review']), owner)
    except Refusal as refusal:
        if any(name in str(refusal) for name in CONTACT):
            raise Problem('Apple önce iletişim bilgini istiyor. App Review Information bölümünü doldur, sonra bunu yeniden çalıştır. %s'
                          % refusal) from None
        raise


def fill_price(api, app, version, plan):
    """Fiyatı yazar. Uygulama zaten ücretsizse ana ülkesi farklı olsa da dokunmaz."""
    territory, wanted = plan['price']['baseTerritory'], Decimal(plan['price']['customerPrice'])
    base, price = current_price(api, app)
    if price == wanted and (wanted == 0 or base == territory):
        return
    query = {'filter[territory]': territory, 'fields[appPricePoints]': 'customerPrice', 'limit': 200}
    points = api.each('/v1/apps/%s/appPricePoints' % app['id'], query)
    point = next((p for p in points if Decimal(attributes(p)['customerPrice']) == wanted), None)
    if not point:
        raise Problem('%s için %s fiyatı Apple listesinde yok' % (territory, wanted))
    entry = {'type': 'appPrices', 'id': '${fiyat}'}
    owner = {'app': ref('apps', app), 'baseTerritory': ref('territories', {'id': territory}), 'manualPrices': {'data': [entry]}}
    details = {'attributes': {'startDate': None}, 'relationships': {'appPricePoint': ref('appPricePoints', point)}}
    api.write('POST', '/v1/appPriceSchedules', {'type': 'appPriceSchedules', 'relationships': owner}, [{**entry, **details}])
    api.log(WRITTEN, 'Fiyat: %s (%s)' % ('ücretsiz' if wanted == 0 else wanted, territory))


def fill_territories(api, app, version, plan):
    """closed dışındaki bütün ülkeleri satışa açar: kayıt yoksa hepsini tek istekte bildirir, varsa yalnız farklı olanları değiştirir."""
    wanted, closed = plan['availability'], set(plan['availability']['closed'])
    current = api.find('/v1/apps/%s/appAvailabilityV2' % app['id'])
    rows = territory_rows(api, current) if current else {t['id']: t for t in api.each('/v1/territories', {'limit': 200})}
    if closed - set(rows):
        raise Problem('Apple listesinde olmayan ülke: ' + ', '.join(sorted(closed - set(rows))))
    if not current:
        return open_sales(api, app, closed, sorted(rows), wanted['availableInNewTerritories'])
    for code, row in sorted(rows.items()):
        if attributes(row).get('available') == (code in closed):
            summary = 'Satış ülkesi %s: %s' % (code, 'kapalı' if code in closed else 'açık')
            save(api, 'territoryAvailabilities', row, {'available': code not in closed}, summary=summary)
    if attributes(current).get('availableInNewTerritories') != wanted['availableInNewTerritories']:
        say('Not: "yeni ülkelerde kendiliğinden satışa aç" seçeneği buradan değiştirilemiyor; Pricing and Availability sayfasından değiştir.')


def open_sales(api, app, closed, codes, later):
    entries = [{'type': 'territoryAvailabilities', 'id': '${%s}' % code} for code in codes]
    details = [{**entry, 'attributes': {'available': code not in closed}, 'relationships': {'territory': ref('territories', {'id': code})}}
               for entry, code in zip(entries, codes)]
    owner = {'app': ref('apps', app), 'territoryAvailabilities': {'data': entries}}
    data = {'type': 'appAvailabilities', 'attributes': {'availableInNewTerritories': later}, 'relationships': owner}
    api.write('POST', '/v2/appAvailabilities', data, details)
    api.log(WRITTEN, 'Satış ülkeleri: %d ülke açık; kapalı: %s' % (len(codes) - len(closed), ', '.join(sorted(closed)) or 'yok'))


def remove(api, shots, locale):
    for shot in shots:
        try:
            api.write('DELETE', '/v1/appScreenshots/' + shot['id'])
        except Refusal as refusal:
            if refusal.status != 404:
                raise
        api.log(DELETED, 'eski görüntü %s (%s)' % (attributes(shot).get('fileName'), locale))


def open_set(api, texts, kind):
    owner = {'appStoreVersionLocalization': ref('appStoreVersionLocalizations', texts)}
    data = {'type': 'appScreenshotSets', 'attributes': {'screenshotDisplayType': kind}, 'relationships': owner}
    return api.write('POST', '/v1/appScreenshotSets', data).get('data')


def upload(api, group, name, data, md5):
    """Görüntüye yer ayırır, parçalarını Apple'ın verdiği adreslere yollar, yüklemeyi kapatır; kaydın kimliğini verir."""
    if api.dry:
        return None
    owner = {'appScreenshotSet': ref('appScreenshotSets', group)}
    place = {'type': 'appScreenshots', 'attributes': {'fileName': name, 'fileSize': len(data)}, 'relationships': owner}
    shot = api.write('POST', '/v1/appScreenshots', place)['data']
    for part in attributes(shot)['uploadOperations']:
        piece = data[part['offset']:part['offset'] + part['length']]
        headers = {h['name']: h['value'] for h in part.get('requestHeaders') or []}
        answer = retry(lambda: requests.request(part['method'], part['url'], data=piece, headers=headers, timeout=300))
        if not answer.ok:
            raise Problem('%s yüklenemedi (HTTP %d)' % (name, answer.status_code))
    done = {'type': 'appScreenshots', 'id': shot['id'], 'attributes': {'uploaded': True, 'sourceFileChecksum': md5}}
    api.write('PATCH', '/v1/appScreenshots/' + shot['id'], done)
    return shot['id']


def wait_processed(api, name, shot_id, end):
    """Apple görüntüyü işleyene kadar bekler."""
    while True:
        shot = api.call('GET', '/v1/appScreenshots/' + shot_id, {'fields[appScreenshots]': 'assetDeliveryState'})['data']
        if delivery(shot) == 'COMPLETE':
            return
        if delivery(shot) == 'FAILED':
            errors = attributes(shot)['assetDeliveryState'].get('errors') or []
            raise Problem('Apple %s dosyasını kabul etmedi: %s' % (name, ', '.join('%s %s' % (e.get('code'), e.get('description')) for e in errors)))
        if time.monotonic() > end:
            raise Problem('%s 10 dakikada işlenmedi; biraz sonra yeniden çalıştır' % name)
        time.sleep(5)


def fill_screenshots(api, app, version, plan, locale):
    """Takımı klasörle aynı yapar: aynı görüntü kalır, fazlası silinir, eksiği yüklenir, sıra ayarlanır."""
    kind, files = plan['screenshots']['displayType'], read_screenshots(plan['locales'][locale]['screenshots'])
    texts = localization(api, version, 'appStoreVersionLocalizations', locale)
    if not texts and not api.dry:
        raise Problem('Sürümün bu dilde metin kaydı yok, görüntü yüklenemez')
    group, current = screenshot_set(api, texts, kind)
    usable = {attributes(s).get('sourceFileChecksum'): s['id'] for s in current if delivery(s) in ('UPLOAD_COMPLETE', 'COMPLETE')}
    ids = {name: usable.get(md5) for name, _, md5 in files}
    same = [s['id'] for s in current] == list(ids.values())
    remove(api, [s for s in current if s['id'] not in ids.values()], locale)
    group = group or open_set(api, texts, kind)
    for name, data, md5 in files:
        if not ids[name]:
            ids[name] = upload(api, group, name, data, md5)
            api.log(UPLOADED, 'ekran görüntüsü %s (%s)' % (name, locale))
    if not api.dry:
        end = time.monotonic() + 600
        for name, shot_id in ids.items():
            wait_processed(api, name, shot_id, end)
    if not same:
        set_order(api, texts, kind, group, ids, locale)


def set_order(api, texts, kind, group, ids, locale):
    """Sırayı yazar. Yanıtı kaybolup yinelenmiş bir istekten artan boş kayıt varsa önce onu siler."""
    if not api.dry:
        remove(api, [s for s in screenshot_set(api, texts, kind)[1] if s['id'] not in ids.values()], locale)
        order = [{'type': 'appScreenshots', 'id': shot_id} for shot_id in ids.values()]
        api.write('PATCH', '/v1/appScreenshotSets/%s/relationships/appScreenshots' % group['id'], order)
    api.log(WRITTEN, '%s: %s' % (label('Görüntü sırası', locale), ', '.join(ids)))


def fill_primary(api, app, plan, complete):
    """Ana dil: sayfanın kendi dilinde yazılmadığı ülkeler bunu görür. Apple görüntüsü eksik dili ana dil yapmadığı için en son yazılır.
    Yeni ana dilin önceki bir sürümle onaylanmış olması da gerekir; o zamana kadar geri çevrilmesi hata sayılmaz."""
    current, wanted = attributes(app).get('primaryLocale'), plan['primaryLocale']
    if current == wanted:
        return
    if not complete:
        return say('Not: %s sayfası eksik kaldığı için ana dil değiştirilmedi.' % wanted)
    try:
        save(api, 'apps', app, {'primaryLocale': wanted})
    except Refusal as refusal:
        if refusal.status != 409:
            raise
        say('Not: ana dil şimdilik %s kaldı. Apple %s dilini önce bir sürümle onaylıyor; sonraki sürümde yeniden denenir. %s' % (current, wanted, refusal))


APP_PARTS = (('İçerik hakları', fill_rights), ('Kategoriler', fill_categories), ('Yaş sınırı', fill_age),
             ('Fiyat', fill_price), ('Satış ülkeleri', fill_territories))
VERSION_PARTS = (('İnceleme notu', fill_review),)
# Her dil için ayrı yazılanlar
PAGE_APP_PARTS = (('Ad ve alt başlık', fill_info),)
PAGE_VERSION_PARTS = (('Sayfa metinleri', fill_text), ('Ekran görüntüleri', fill_screenshots))


def fill_page(api, app, version, plan, locale):
    """Bir dilin adını, metinlerini ve görüntülerini yazar; hepsi sorunsuz yazıldıysa True."""
    before, writable = len(api.problems), bool(version) or api.dry
    for title, part in PAGE_APP_PARTS + (PAGE_VERSION_PARTS if writable else ()):
        attempt(api, label(title, locale), part, app, version, plan, locale)
    return writable and len(api.problems) == before


def fill(api, plan):
    """Sayfayı doldurur. Bir bölüm takılsa da ötekiler sürer; sürüm düzenlenemiyorsa hiçbirine başlanmaz."""
    app = find_app(api)
    version = editable_version(api, app, plan['version']['versionString'])
    version = attempt(api, 'Sürüm', fill_version, app, version, plan) or version
    if not version and not api.dry:
        api.problems.append('Sürüm kaydı olmadığı için metinler, inceleme notu ve görüntüler yazılamadı')
    for title, part in APP_PARTS + (VERSION_PARTS if version or api.dry else ()):
        attempt(api, title, part, app, version, plan)
    complete = [locale for locale in plan['locales'] if fill_page(api, app, version, plan, locale)]
    attempt(api, 'Ana dil', fill_primary, app, plan, plan['primaryLocale'] in complete)
    if not api.changes and not api.problems:
        say('Değişecek bir şey yok.')


# --- derleme ---

def wait_build(api, app, name, number):
    """Derleme kullanılabilir olana kadar 30 saniyede bir bakar."""
    query = {'filter[app]': app['id'], 'filter[preReleaseVersion.version]': name, 'filter[preReleaseVersion.platform]': 'IOS',
             'filter[version]': number, 'fields[builds]': 'version,processingState', 'limit': 200}
    end, last = time.monotonic() + 1800, None
    while True:
        build = next((b for b in api.each('/v1/builds', query) if attributes(b).get('version') == number), None)
        state = attributes(build).get('processingState', 'daha görünmüyor')
        if state != last:
            say('Derleme %s (%s): %s' % (name, number, state))
        if state == 'VALID':
            return build
        if state in ('FAILED', 'INVALID'):
            raise Problem('Apple derlemeyi geri çevirdi (%s); nedeni App Store Connect > TestFlight sayfasında yazar' % state)
        if time.monotonic() > end:
            raise Problem('Derleme 30 dakikada hazır olmadı; biraz sonra yeniden çalıştır')
        last = state
        time.sleep(30)


def attach_build(api, plan, number):
    name = plan['version']['versionString']
    app = find_app(api)
    version = editable_version(api, app, name)
    if not version:
        raise Problem('Sürüm %s daha açılmamış; önce doldur komutunu çalıştır' % name)
    build = wait_build(api, app, name, number)
    attached = api.find('/v1/appStoreVersions/%s/build' % version['id'], {'fields[builds]': 'version'})
    if attached and attached['id'] == build['id']:
        return say('Derleme zaten sürüm %s kaydına bağlı.' % name)
    api.write('PATCH', '/v1/appStoreVersions/%s/relationships/build' % version['id'], {'type': 'builds', 'id': build['id']})
    api.log(WRITTEN, 'Sürüm %s artık %s numaralı derlemeyi kullanıyor' % (name, number))


# --- gonder ---

def open_submission(api, app):
    """Daha gönderilmemiş inceleme kaydı; yoksa açar. Apple'da süren ya da takılmış bir inceleme varsa durur."""
    query = {'filter[app]': app['id'], 'filter[platform]': 'IOS', 'fields[reviewSubmissions]': 'state', 'limit': 200}
    pending = [s for s in api.each('/v1/reviewSubmissions', query) if attributes(s).get('state') not in ('COMPLETE', 'CANCELING')]
    busy = [attributes(s).get('state') for s in pending if attributes(s).get('state') != 'READY_FOR_REVIEW']
    if busy:
        raise Problem('Apple\'da bitmemiş bir inceleme var (%s); yenisi açılmadı' % ', '.join(map(str, busy)))
    if pending:
        return pending[0]
    data = {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': ref('apps', app)}}
    return api.write('POST', '/v1/reviewSubmissions', data)['data']


def submit(api, plan, number):
    name = plan['version']['versionString']
    app = find_app(api)
    version = find_version(api, app, name)[0]
    state = attributes(version).get('appVersionState')
    # READY_FOR_REVIEW: önceki deneme sürümü incelemeye eklemiş ama gönderememiş.
    if state not in (*EDITABLE, 'READY_FOR_REVIEW'):
        raise Problem('Sürüm %s gönderilecek durumda değil (%s)' % (name, state or 'daha açılmamış'))
    attached = attributes(api.find('/v1/appStoreVersions/%s/build' % version['id'], {'fields[builds]': 'version'})).get('version')
    if attached != number:
        raise Problem('Sürüm %s kaydına %s numaralı derleme bağlı, %s değil; gönderilmedi' % (name, attached or 'hiçbir', number))
    submission = open_submission(api, app)
    items = list(api.each('/v1/reviewSubmissions/%s/items' % submission['id'], {'include': 'appStoreVersion', 'limit': 200}))
    if any(related(i, 'appStoreVersion') != version['id'] for i in items):
        raise Problem('Açık inceleme kaydında başka bir şey daha var; gönderilmedi')
    if not items:
        owner = {'reviewSubmission': ref('reviewSubmissions', submission), 'appStoreVersion': ref('appStoreVersions', version)}
        api.write('POST', '/v1/reviewSubmissionItems', {'type': 'reviewSubmissionItems', 'relationships': owner})
    data = {'type': 'reviewSubmissions', 'id': submission['id'], 'attributes': {'submitted': True}}
    answer = api.write('PATCH', '/v1/reviewSubmissions/' + submission['id'], data)
    say('Sürüm %s (%s) incelemeye gönderildi: %s' % (name, number, attributes(answer.get('data')).get('state')))


# --- durum ---

def account_holder(api):
    query = {'filter[roles]': 'ACCOUNT_HOLDER', 'fields[users]': 'username,firstName,lastName', 'limit': 2}
    try:
        people = api.call('GET', '/v1/users', query)['data']
    except Refusal as refusal:
        if refusal.status == 403:
            raise Problem('Bu anahtar hesaptaki kişileri göremiyor; kendini TestFlight sayfasından grubun içine ekle') from None
        raise
    if len(people) != 1:
        raise Problem('Hesabın sahibi bulunamadı')
    return attributes(people[0])


def open_testing(api, plan):
    """TestFlight'ta iç grup yoksa açar ve hesabın sahibini ekler. Başkasını çağırmaz; kişinin adını ve adresini yazdırmaz."""
    app = find_app(api)
    query = {'fields[betaGroups]': 'name,isInternalGroup', 'limit': 50}
    group = next((g for g in api.each('/v1/apps/%s/betaGroups' % app['id'], query) if attributes(g).get('isInternalGroup')), None)
    if not group:
        wanted = {'name': 'Ekip', 'isInternalGroup': True, 'hasAccessToAllBuilds': True}
        group = api.write('POST', '/v1/betaGroups', {'type': 'betaGroups', 'attributes': wanted, 'relationships': {'app': ref('apps', app)}})['data']
        say('TestFlight iç grubu açıldı')
    if list(api.each('/v1/betaGroups/%s/betaTesters' % group['id'], {'fields[betaTesters]': 'state', 'limit': 200})):
        return say('Grupta zaten deneyen var; kimse eklenmedi')
    owner = account_holder(api)
    person = {'email': owner['username'], 'firstName': owner.get('firstName'), 'lastName': owner.get('lastName')}
    member = {'type': 'betaTesters', 'attributes': person, 'relationships': {'betaGroups': {'data': [{'type': 'betaGroups', 'id': group['id']}]}}}
    try:
        api.write('POST', '/v1/betaTesters', member)
    except Refusal as refusal:
        raise Problem('Hesabın sahibi gruba eklenemedi (HTTP %d); kendini TestFlight sayfasından grubun içine ekle' % refusal.status) from None
    say('Hesabın sahibi gruba eklendi')


def show(name, value):
    say('  %s: %s' % (label(name), shown(value)))


def show_each(name, values):
    """Bir alanın bütün dillerdeki hâli, tek satırda."""
    say('  %s: %s' % (label(name), ' | '.join('%s (%s)' % (shown(value), locale) for locale, value in values.items())))


def shot_count(shots):
    return '%d adet, %d tanesi hazır' % (len(shots), sum(delivery(s) == 'COMPLETE' for s in shots)) if shots else None


def show_info(api, app, version, plan):
    info = find_info(api, app)
    show('Durum', attributes(info).get('state'))
    show('contentRightsDeclaration', attributes(app).get('contentRightsDeclaration'))
    for name in ('primaryCategory', 'secondaryCategory'):
        show(name, related(info, name))
    texts = {locale: attributes(localization(api, info, 'appInfoLocalizations', locale)) for locale in plan['locales']}
    for name in PAGE['info']:
        show_each(name, {locale: text.get(name) for locale, text in texts.items()})
    age = attributes(api.find('/v1/appInfos/%s/ageRatingDeclaration' % info['id']))
    empty = [name for name, answer in age.items() if answer is None]
    if len(empty) == len(age):
        return show('Yaş sınırı soruları', None)
    say('  Yaş sınırı soruları: %d cevaplı, boş duranlar: %s' % (len(age) - len(empty), ', '.join(empty) or 'yok'))


def show_version(api, app, version, plan):
    if not version:
        return show('Durum', 'daha açılmamış')
    state = attributes(version).get('appVersionState')
    show('Durum', '%s, %s' % (state, 'düzenlenebilir' if state in EDITABLE else 'düzenlenemez'))
    for name in ('copyright', 'releaseType'):
        show(name, attributes(version).get(name))
    texts = {locale: localization(api, version, 'appStoreVersionLocalizations', locale) for locale in plan['locales']}
    for name in PAGE['text']:
        show_each(name, {locale: attributes(text).get(name) for locale, text in texts.items()})
    review = attributes(review_detail(api, version, SECTIONS['review']))
    show('demoAccountRequired', review.get('demoAccountRequired'))
    show('notes', review.get('notes') and '%d karakter' % len(review['notes']))
    build = api.find('/v1/appStoreVersions/%s/build' % version['id'], {'fields[builds]': 'version'})
    show('Bağlı derleme', attributes(build).get('version'))
    kind = plan['screenshots']['displayType']
    show_each('Ekran görüntüleri', {locale: shot_count(screenshot_set(api, text, kind)[1]) for locale, text in texts.items()})


def show_sales(api, app, version, plan):
    base, price = current_price(api, app)
    show('Fiyat', price if price is None else 'ücretsiz' if price == 0 else '%s (%s)' % (price, base))
    availability = api.find('/v1/apps/%s/appAvailabilityV2' % app['id'])
    if not availability:
        return show('Satış ülkeleri', None)
    rows = territory_rows(api, availability)
    closed = sorted(code for code, row in rows.items() if not attributes(row).get('available'))
    say('  Satış ülkeleri: %d ülkenin %d tanesi açık; kapalı: %s' % (len(rows), len(rows) - len(closed), ', '.join(closed) or 'yok'))
    show('Yeni ülkelerde kendiliğinden satışa açılsın', attributes(availability).get('availableInNewTerritories'))
    opened = {code: attributes(row).get('contentStatuses') or () for code, row in sorted(rows.items()) if code not in closed}
    for reason in sorted({reason for reasons in opened.values() for reason in reasons} - set(SELLABLE)):
        say('  Açık ama Apple engel gösteriyor (%s): %s' % (reason, ', '.join(code for code, reasons in opened.items() if reason in reasons)))


def show_builds(api, app, version, plan):
    query = {'filter[app]': app['id'], 'include': 'preReleaseVersion', 'sort': '-uploadedDate', 'limit': 10,
             'fields[builds]': 'version,processingState,preReleaseVersion', 'fields[preReleaseVersions]': 'version'}
    page = api.call('GET', '/v1/builds', query)
    names = {v['id']: attributes(v).get('version') for v in page.get('included', [])}
    for build in page['data']:
        show('%s (%s)' % (names.get(related(build, 'preReleaseVersion')), attributes(build).get('version')), attributes(build).get('processingState'))
    if not page['data']:
        say('  Yüklenmiş derleme yok')


def show_testflight(api, app, version, plan):
    """Deneme grupları ve paketlerin denemedeki durumu. Kişilerin adı ve adresi okunmaz, yalnız sayılır."""
    query = {'fields[betaGroups]': 'name,isInternalGroup,hasAccessToAllBuilds', 'limit': 50}
    groups = list(api.each('/v1/apps/%s/betaGroups' % app['id'], query))
    for group in groups:
        people = list(api.each('/v1/betaGroups/%s/betaTesters' % group['id'], {'fields[betaTesters]': 'state', 'limit': 200}))
        states = ', '.join(sorted(str(attributes(p).get('state')) for p in people)) or 'kimse yok'
        kind = 'iç grup' if attributes(group).get('isInternalGroup') else 'dış grup'
        builds = 'bütün paketler' if attributes(group).get('hasAccessToAllBuilds') else 'paketler elle ekleniyor'
        say('  %s (%s, %s): %s' % (attributes(group).get('name'), kind, builds, states))
    if not groups:
        say('  Deneme grubu yok')
    query = {'filter[app]': app['id'], 'include': 'buildBetaDetail', 'sort': '-uploadedDate', 'limit': 5,
             'fields[builds]': 'version,buildBetaDetail', 'fields[buildBetaDetails]': 'internalBuildState,externalBuildState'}
    page = api.call('GET', '/v1/builds', query)
    details = {d['id']: attributes(d) for d in page.get('included', [])}
    for build in page['data']:
        say('  %s: %s' % (attributes(build).get('version'), details.get(related(build, 'buildBetaDetail'), {}).get('internalBuildState')))


def show_todo(api, app, version, plan):
    """API'nin yazamadıkları. İletişim bilgisinin yalnız dolu mu boş mu olduğuna bakılır."""
    page = 'Apps > %s > ' % attributes(app).get('name')
    review = attributes(review_detail(api, version, CONTACT))
    empty = [label for name, label in CONTACT.items() if not review.get(name)]
    if version and empty:
        say('  - İnceleme için iletişim bilgin (boş: %s): %s%s > App Review Information. Bunlar boşken Apple inceleme notunu da almıyor;'
            ' doldurunca sayfayı bir kez daha doldur.' % (', '.join(empty), page, plan['version']['versionString']))
    say('  - Gizlilik soruları: %sApp Privacy > Get Started. Uygulama veri toplamadığı için "No, we do not collect data from this app"'
        ' seçilir, sonra Publish. Buradan görünmüyor; yaptıysan geç.' % page)
    say('  - AB satıcı durumu (trader): Business > Agreements > Compliance > Digital Services Act. Bu bildirilmeden uygulama AB ülkelerinde'
        ' yayınlanmaz. Buradan yazılamıyor; yaptıysan geç.')


def status(api, plan):
    app = find_app(api)
    name = plan['version']['versionString']
    version, others = find_version(api, app, name)
    say('%s (%s), ana dil: %s' % (attributes(app).get('name'), BUNDLE_ID, attributes(app).get('primaryLocale')))
    for other in others:
        say('Öteki sürüm %s: %s' % (attributes(other).get('versionString'), attributes(other).get('appVersionState')))
    for title, part in (('Uygulama bilgisi', show_info), ('Sürüm ' + name, show_version), ('Fiyat ve ülkeler', show_sales),
                        ('Yüklenen derlemeler', show_builds), ('TestFlight', show_testflight), ('Senin dolduracakların', show_todo)):
        say('\n' + title)
        attempt(api, title, part, app, version, plan)


def main(command):
    known = command in (['durum'], ['doldur'], ['doldur', '--kuru'], ['deneme'])
    if not known and not (len(command) == 2 and command[0] in ('derleme', 'gonder') and re.fullmatch(r'[0-9.]+', command[1])):
        raise SystemExit(__doc__)
    problems = []
    try:
        plan, api = read_plan(), Api(dry='--kuru' in command)
        problems = api.problems
        if command[0] == 'derleme':
            attach_build(api, plan, command[1])
        elif command[0] == 'gonder':
            submit(api, plan, command[1])
        else:
            {'durum': status, 'doldur': fill, 'deneme': open_testing}[command[0]](api, plan)
    except Problem as problem:
        problems.append(str(problem))
    for problem in problems:
        say('##vso[task.logissue type=error]' + ' '.join(problem.split()))
    raise SystemExit(1 if problems else 0)


if __name__ == '__main__':
    main(sys.argv[1:])
