"""Ortak çizici: derinlik tamponuna nokta basar, sonra ışığı, gölgeyi ve köşe karanlığını hesaplar.
Eksenler: x sağ, y aşağı, z izleyiciye doğru. Renkler doğrusal ışık uzayındadır."""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
import imagequant

OUT = os.path.join(os.environ.get('CIKTI') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'apps', 'ekatv', 'assets'), '')
os.makedirs(OUT, exist_ok=True)
UZAK = -1e6


def birim(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def yumusak(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gurultu(rng, bicim, sigma):
    v = gaussian_filter(rng.standard_normal(bicim), sigma, mode='wrap')
    return v / v.std()


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x < 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


def dogrusal(s):
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def aksam(px, guc=0.60, renk=(0.95, 1.0, 1.06)):
    """Gündüz ışığında çizilen karı ana ekranın akşam karanlığına indirir. px: 0-1 sRGB, dördüncü kanal saydamlık."""
    return np.dstack([srgb(dogrusal(px[..., :3]) * guc * np.array(renk)), px[..., 3]])


class Tampon:
    """n normal, c yüzey rengi, e kendi ışığı. Aynı piksele düşen noktalardan izleyiciye en yakını kalır."""
    def __init__(self, W, H):
        self.W, self.H = W, H
        self.z = np.full(W * H, UZAK, 'float32')
        self.n = np.zeros((W * H, 3), 'float32'); self.c = np.zeros((W * H, 3), 'float32'); self.e = np.zeros((W * H, 3), 'float32')

    def bas(self, x, y, z, n, c, e=None):
        """x, y tampon pikseli; n, c, e son ekseni 3 olan, z ile aynı biçime yayılabilen diziler."""
        b = z.shape
        ix = np.floor(np.broadcast_to(x, b)).ravel().astype('int32'); iy = np.floor(np.broadcast_to(y, b)).ravel().astype('int32')
        sec = np.flatnonzero((ix >= 0) & (iy >= 0) & (ix < self.W) & (iy < self.H))
        if not sec.size:
            return
        k = iy[sec] * self.W + ix[sec]; zz = z.ravel()[sec]
        on = zz > self.z[k]; sec, k, zz = sec[on], k[on], zz[on]
        o = np.argsort(zz, kind='stable'); son = np.full(self.W * self.H, -1, 'int64') if k.size > 50000 else None
        if son is not None:
            son[k[o]] = o; q = np.flatnonzero(son >= 0); w = son[q]
        else:
            k2, i2 = np.unique(k[o][::-1], return_index=True); q, w = k2, o[::-1][i2]
        s = sec[w]; self.z[q] = zz[w]
        for hedef, v in ((self.n, n), (self.c, c), (self.e, e)):
            hedef[q] = 0 if v is None else np.broadcast_to(v, b + (3,)).reshape(-1, 3)[s]

    def kare(self, ad):
        a = getattr(self, ad)
        return a.reshape(self.H, self.W, *a.shape[1:])


class Golge:
    """L yönünden bakan derinlik haritası. adim: gözenek, yari: gölge kenarının yumuşaklığı."""
    def __init__(self, L, adim, kose0, kose1):
        self.L = birim(np.asarray(L, float)); self.a = birim(np.cross(self.L, [0.31, 0.2, 0.93])); self.b = np.cross(self.L, self.a); self.adim = adim
        k = np.array([[x, y, z] for x in (kose0[0], kose1[0]) for y in (kose0[1], kose1[1]) for z in (kose0[2], kose1[2])], float)
        self.u0, self.v0 = (k @ self.a).min(), (k @ self.b).min(); self.W = int(np.ptp(k @ self.a) / adim) + 2; self.H = int(np.ptp(k @ self.b) / adim) + 2
        self.harita = np.full(self.W * self.H, UZAK, 'float32')

    def yer(self, P):
        return (P @ self.a - self.u0) / self.adim, (P @ self.b - self.v0) / self.adim, (P @ self.L).astype('float32')

    def ekle(self, P):
        u, v, d = self.yer(P); m = (u >= 0) & (v >= 0) & (u < self.W) & (v < self.H)
        np.maximum.at(self.harita, v[m].astype(int) * self.W + u[m].astype(int), d[m])

    def bak(self, P, yari, pay, rng, ornek=10):
        u, v, d = self.yer(P); top = np.zeros(len(P), 'float32')
        for i in range(ornek):
            r = yari / self.adim * np.sqrt((i + 0.5) / ornek); t = i * 2.39996 + rng.random(len(P)) * 0.9
            uu = np.clip(u + r * np.cos(t), 0, self.W - 1).astype(int); vv = np.clip(v + r * np.sin(t), 0, self.H - 1).astype(int)
            top += d + pay + r * self.adim * 0.6 > self.harita[vv * self.W + uu]
        return top / ornek


def kose_karanligi(z, dolu, olcekler, guc):
    """Çevresi kendisinden öndeyse nokta karanlıkta kalır."""
    k = np.zeros_like(z)
    taban = np.where(dolu, z, z[dolu].min() if dolu.any() else 0)
    for s in olcekler:
        k += np.clip((gaussian_filter(taban, s) - z) / (s * 1.6), 0, 1.6)
    return np.exp(-guc * k / len(olcekler))


def kucult(rgb, a, S):
    """rgb 0-1 (sRGB), a 0-1; S kat büyük çizimi saydamlıkla ağırlıklı ortalar."""
    H, W = a.shape; im = np.dstack([rgb * a[..., None], a]).reshape(H // S, S, W // S, S, 4).mean((1, 3)); al = im[..., 3:]
    return np.dstack([im[..., :3] / np.maximum(al, 1e-4), al])


def yaz(ad, im, renk):
    """0-1 RGBA diziyi paletli, saydam PNG olarak yazar."""
    a = np.clip(im * 255 + 0.5, 0, 255).astype('uint8'); a[a[..., 3] < 3] = 0
    imagequant.quantize_pil_image(Image.fromarray(a, 'RGBA'), dithering_level=0.7, max_colors=renk, min_quality=0, max_quality=100).save(OUT + ad, optimize=True)
