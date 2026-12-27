"""Kart örtüleri, birikinti, taneler, hale, kıvılcım, nota."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from cizici import aksam, birim, yumusak, gurultu, kucult, srgb, yaz
rng = np.random.default_rng(27)
S = 4
A3 = lambda *v: np.array(v, float)


def egri(W, *oct_):
    y = np.zeros(W)
    for sig, amp in oct_:
        y += amp * gurultu(rng, W + 8 * int(sig * S), sig * S)[4 * int(sig * S):][:W]
    return y


def isikla(ust, alt, H, W):
    """ust/alt: karın her sütundaki üst ve alt kenarı (S kat piksel). Yastık kesitli yüzey dallardaki karla aynı ışığı alır."""
    y = np.arange(H)[:, None] + 0.5; kal = np.maximum(alt - ust, 1e-3); m = np.clip(y - ust + 0.5, 0, 1) * np.clip(alt - y + 0.5, 0, 1) * (kal > 0.4 * S)
    t = np.clip((y - ust) / kal, 0, 1); yuk = np.where(t < 0.62, np.sqrt(np.clip(1 - (1 - t / 0.62) ** 2, 0, 1)), 1 - 0.30 * ((t - 0.62) / 0.38) ** 2) * np.minimum(kal, 9 * S) * 0.95 * (m > 0)
    yuk = gaussian_filter(yuk, 1.0 * S) + (0.42 * gurultu(rng, (H, W), (4 * S, 6 * S)) + 0.24 * gurultu(rng, (H, W), 1.5 * S) + 0.05 * gurultu(rng, (H, W), 0.5 * S)) * S * 0.55
    gy, gx = np.gradient(yuk); N = birim(np.dstack([-gx, -gy, np.full_like(gx, 0.85)])); L = birim(A3(-0.42, -0.74, 0.52))
    dif = np.clip(N @ L * 0.84 + 0.16, 0, 1)[..., None] ** 1.2; go = (0.5 - 0.5 * N[..., 1:2]); alti = (1 - 0.34 * t ** 2.4)[..., None]
    c = 1.48 * dif * alti + A3(0.15, 0.26, 0.48) * (0.36 + 0.50 * go) * alti + A3(0.045, 0.026, 0.012) * (t ** 3)[..., None]
    return srgb(1 - np.exp(-1.25 * c)), m


def ortu(ad, w, noktalar):
    """Kartın üst kenarına (görselde y=taban) oturan kar. noktalar: (x oranı, kalınlık px); aralar yumuşak bağlanır."""
    h, taban = 26, 17; W, H = w * S, h * S; x = (np.arange(W) + 0.5) / S; nx, nk = np.array(noktalar, float).T
    kal = gaussian_filter1d(np.interp(x, nx * w, nk), 5 * S, mode='nearest'); uc = np.clip(np.minimum((x - nx[0] * w) / 7, (nx[-1] * w - x) / 7), 0, 1); uc = np.sqrt(1 - (1 - uc) ** 2)
    kal = np.maximum(kal * (1 + egri(W, (26, 0.10), (9, 0.10), (3.5, 0.055))), 1.0) * uc; kal = np.minimum(kal, 12.5 + 0.2 * (kal - 12.5))
    sark = np.clip(0.9 + 0.13 * kal + egri(W, (13, 1.1), (5, 0.7), (2, 0.25)), 0.4, 5.5) * uc ** 0.5
    rgb, m = isikla((taban - kal) * S, (taban + sark) * S, H, W)
    g = gaussian_filter(np.roll(m, int(1.8 * S), 0), 1.5 * S) * 0.50; g[:taban * S] = 0   # karın karta düşen gölgesi
    g *= (yumusak(0, 5, x) * yumusak(w, w - 5, x)); a = m + g * (1 - m); rgb = (rgb * m[..., None] + A3(0.02, 0.022, 0.035) * (g * (1 - m))[..., None]) / np.maximum(a, 1e-4)[..., None]
    yaz(ad, aksam(kucult(rgb, a, S), 0.40, (0.94, 1.0, 1.08)), 64)


def birikinti(ad, w=1280, h=84):
    """Ekranın altındaki ince kar; ortada 24 px'i geçmez, köşelerde yumuşakça yükselir."""
    W, H = w * S, h * S; x = np.linspace(0, 1, W); kose = 27 * np.exp(-(x / 0.050) ** 1.25) + 21 * np.exp(-((1 - x) / 0.042) ** 1.2)
    kal = 14 + 3.2 * np.sin(x * 6.1 + 0.9) + 1.6 * np.sin(x * 14.3 + 2) + kose + egri(W, (60, 1.0), (16, 0.45), (5, 0.18)); ust = H - kal * S
    y = np.arange(H)[:, None] + 0.5; m = np.clip(y - ust + 0.5, 0, 1); d = (y - ust) / S
    kaba = gurultu(rng, (H, W), (5 * S, 26 * S)); orta = gurultu(rng, (H, W), (1.6 * S, 5 * S)); ince = gurultu(rng, (H, W), 0.45 * S); eg = np.gradient(gaussian_filter1d(ust, 14 * S))
    i = 0.64 - 0.0060 * d + 0.55 * np.clip(-eg, -0.5, 0.5) + 0.045 * kaba + 0.026 * orta + 0.016 * ince + 0.24 * np.exp(-d / 2.2) + 0.10 * np.exp(-d / 9)
    c0, c1 = A3(84, 100, 132) / 255, A3(240, 245, 252) / 255; a = m * (0.35 + 0.65 * yumusak(0, 2.0, d))
    yaz(ad, aksam(kucult(c0 + (c1 - c0) * np.clip(i, 0, 1)[..., None], a, S)), 64)


def saydam(ad, rgb, a, renk):
    yaz(ad, np.dstack([np.broadcast_to(rgb, a.shape + (3,)), a]), renk)


def izgara(n, k=8):
    y, x = (np.mgrid[:n * k, :n * k] + 0.5) / k - n / 2
    return x, y, lambda a: a.reshape(n, k, n, k).mean((1, 3))


def taneler():
    x, y, ort = izgara(7); th = np.arctan2(y, x); saydam('tane-1.png', A3(0.97, 0.985, 1), ort(yumusak(2.35, 1.35, np.hypot(x, y * 1.08) / (1 + 0.10 * np.sin(3 * th + 1)))) * 0.95, 32)
    # Orta: birbirine tutunmuş birkaç kristalin öbeği
    x, y, ort = izgara(13); a = np.zeros_like(x)
    for dx, dy, r in ((-0.9, -0.4, 2.7), (1.3, 0.5, 2.3), (0.1, 1.8, 1.7), (0.5, -2.0, 1.5), (-2.3, 1.1, 1.2)):
        a = 1 - (1 - a) * (1 - 0.80 * yumusak(r * 1.35, r * 0.35, np.hypot(x - dx, y - dy)))
    saydam('tane-2.png', A3(0.96, 0.98, 1), ort(a) * 0.95, 48)
    # Büyük: cama yakın, netlik dışında; kenarı belirsiz, daire gibi durmaz
    x, y, ort = izgara(28); d = np.hypot(x, y * 1.06) / 14 / (1 + 0.07 * np.sin(3 * np.arctan2(y, x) + 0.6)); saydam('tane-3.png', A3(0.90, 0.945, 1), ort(yumusak(1.0, 0, d) ** 1.35 * 0.62), 64)


def hale(n=64):
    x, y, ort = izgara(n, 4); d = np.hypot(x, y) / (n / 2); son = yumusak(1, 0.55, d); a = (0.62 * np.exp(-(d / 0.13) ** 2) + 0.34 * np.exp(-(d / 0.30) ** 1.6) + 0.10 * np.exp(-(d / 0.62) ** 2)) * son
    t = np.exp(-(d / 0.13) ** 2); a, t = ort(a), ort(t)[..., None]
    a = a + (rng.random(a.shape) - 0.5) / 255; saydam('hale.png', A3(1.0, 0.70, 0.36) * (1 - t) + A3(1.0, 0.93, 0.76) * t, np.clip(a, 0, 1), 128)


def kivilcim(n=220, boy=150):
    """Maytap: merkezden saçılan, kendi içinde çatallanan ince ışık izleri. Ekranda durduğu boya küçültülerek yazılır."""
    W = n * S; isik = np.zeros((W, W)); uc = np.zeros((W, W)); c = W / 2
    def iz(x, y, a, l, g, kiv, dus, hedef):
        m = max(4, int(l * S * 1.5)); t = np.linspace(0, 1, m); aa = a + kiv * t; px = x + np.cumsum(np.cos(aa)) * l * S / m; py = y + np.cumsum(np.sin(aa)) * l * S / m + dus * S * t ** 2
        p = g * np.sin(np.pi * np.clip(t * 0.96 + 0.04, 0, 1)) ** 0.7 * (0.75 + 0.25 * np.sin(t * 40 + a * 9)); ix, iy = px.astype(int), py.astype(int); k = (ix >= 0) & (iy >= 0) & (ix < W) & (iy < W); np.add.at(hedef, (iy[k], ix[k]), p[k])
        return px[-1], py[-1], aa[-1]
    for i in range(175):
        a = rng.random() * 2 * np.pi; l = 100 * rng.beta(2.2, 2.0) * (1 - 0.12 * np.sin(a)); r0 = rng.uniform(0.02, 0.35) * l; g = rng.uniform(0.35, 1.0)
        x, y, b = iz(c + np.cos(a) * r0 * S, c + np.sin(a) * r0 * S, a, (l - r0) * 0.92, g, rng.normal(0, 0.12), rng.uniform(0, 6), isik)
        if rng.random() < 0.42:
            for j in range(rng.integers(3, 7)):
                iz(x, y, b + rng.uniform(-2.2, 2.2), rng.uniform(2.5, 8), g * 0.85, rng.normal(0, 0.3), 0.6, uc)
    isik = gaussian_filter(isik, 0.33 * S) * 2.1 * S; uc = gaussian_filter(uc, 0.30 * S) * 2.0 * S; y, x = (np.mgrid[:W, :W] + 0.5 - c) / S; d = np.hypot(x, y)
    top = isik + uc; e = top + 0.5 * gaussian_filter(top, 1.6 * S) + 2.2 * np.exp(-(d / 4.5) ** 2) + 0.55 * np.exp(-(d / 15) ** 1.4) + 0.10 * np.exp(-(d / 42) ** 1.6); e = e.reshape(n, S, n, S).mean((1, 3)); d = d.reshape(n, S, n, S).mean((1, 3))
    e *= yumusak(110, 96, d); a = 1 - np.exp(-1.15 * e); k = yumusak(0.45, 0.98, a * (1.12 - 0.0042 * d))[..., None]
    rgb = A3(1.0, 0.66, 0.30) * (1 - k) + A3(1.0, 0.965, 0.86) * k; kat = lambda v: np.asarray(Image.fromarray(v.astype('float32')).resize((boy, boy), Image.LANCZOS))
    al = np.clip(kat(a), 0, 1); saydam('kivilcim.png', np.dstack([kat(rgb[..., i] * a) for i in range(3)]) / np.maximum(al, 1e-3)[..., None], al, 64)


def nota():
    """İki sekizlik: yatık baş, dik sap, kalın kiriş."""
    k = 16; im = Image.new('L', (20 * k, 22 * k), 0); d = ImageDraw.Draw(im)
    for cx, cy in ((4.4, 17.9), (14.4, 15.9)):
        t = Image.new('L', im.size, 0); ImageDraw.Draw(t).ellipse(((cx - 3.5) * k, (cy - 2.55) * k, (cx + 3.5) * k, (cy + 2.55) * k), fill=255); im.paste(255, (0, 0), t.rotate(24, center=(cx * k, cy * k), resample=3))
    d.polygon([(v[0] * k, v[1] * k) for v in ((6, 4), (18, 1.6), (18, 5.6), (6, 8))], fill=255)
    for x, y0, y1 in ((6, 4.6, 17.4), (16, 2.4, 15.4)):
        d.rectangle((x * k, y0 * k, (x + 2) * k - 1, y1 * k), fill=255)
    a = np.asarray(im.resize((20, 22), Image.BOX), float) / 255; saydam('nota.png', A3(251, 241, 223) / 255, a, 32)


if __name__ == '__main__':
    # Dar kartlar: her biri ayrı bir öykü; aralarında aynı boşluk düzeni yok
    ortu('kar-1.png', 177, [(0, 6), (0.18, 10.5), (0.45, 8.5), (0.72, 6), (1, 8)])
    ortu('kar-2.png', 177, [(0, 9), (0.22, 11.5), (0.46, 8), (0.60, 6), (0.73, 5)])
    ortu('kar-3.png', 177, [(0.21, 4.5), (0.36, 7), (0.60, 9), (0.82, 12), (1, 8)])
    ortu('kar-4.png', 177, [(0, 5), (0.20, 7), (0.38, 4.5), (0.56, 7), (0.78, 12), (0.93, 9), (1, 6)])
    ortu('kar-5.png', 177, [(0.07, 5), (0.24, 8), (0.46, 12), (0.66, 9), (0.90, 5)])
    ortu('kar-g1.png', 372, [(0, 8), (0.10, 11.5), (0.27, 8.5), (0.46, 5.5), (0.63, 9), (0.80, 11), (1, 7)])
    ortu('kar-g2.png', 372, [(0, 7), (0.14, 10), (0.30, 12), (0.46, 8), (0.60, 6.5), (0.71, 5)])
    ortu('kar-g3.png', 372, [(0.24, 4.5), (0.34, 7.5), (0.50, 7), (0.66, 11), (0.81, 9), (0.92, 12), (1, 8.5)])
    birikinti('birikinti.png'); taneler(); hale(); kivilcim(); nota()
