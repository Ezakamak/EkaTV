"""Kış gecesi: ay ışığında karlı vadi, ışığı yanan köy, iki yanda çamlar. gece.jpg, 1280x720.
Dünya metre cinsindendir; bakış noktası başlangıçta, y aşağı, z izleyiciye doğru (uzaktaki nesnenin z'si eksi)."""
import io, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from cizici import Tampon, birim, yumusak, gurultu, srgb, Golge, kose_karanligi, OUT, UZAK

S = 1 if 'hizli' in sys.argv else 2
W, H, F, UFUK = 1280 * S, 720 * S, 1400 * S, 250 * S
AY = np.array([0.42, -0.40, -0.62])
AY_YER = (905, 132)
rng = np.random.default_rng(2027)
A3 = lambda *v: np.array(v, 'float32')
KAR = A3(0.80, 0.84, 0.90)
YOL = lambda d: 5.5 + 9.0 * np.sin((d - 30) / 31.0) - 0.035 * (d - 30)

# --- Arazi: 0,5 m gözenekli yükseklik haritası (x -260..260, uzaklık 10..620) ---
G = 0.5
gx, gd = np.arange(-260, 260, G), np.arange(10, 620, G)
def arazi():
    X, D = np.meshgrid(gx, gd); n = lambda s: gurultu(rng, X.shape, s / G)
    yan = yumusak(0, 1, (np.abs(X + 4) - 0.16 * D) / (0.32 * D))
    e = -11.2 + 1.2 * n(26) * yumusak(20, 60, D) + 0.30 * n(8) + 0.055 * n(2.6) + 0.012 * n(0.8)
    e += 6.0 * yumusak(125, 235, D) + 4 * yumusak(235, 420, D) + yan * (3.0 * yumusak(60, 130, D) + 15 * yumusak(130, 260, D) + 24 * yumusak(230, 430, D))
    e += 3.6 * n(38) * yumusak(170, 320, D) + 1.2 * n(12) * yumusak(170, 300, D)
    u = (X - YOL(D)) / 1.0; e += (-0.30 * np.exp(-(u / 0.75) ** 2) + 0.12 * np.exp(-((np.abs(u) - 1.5) / 0.5) ** 2)) * yumusak(150, 120, D) * (1 + 0.25 * n(1.2))
    return e.astype('float32')
E = arazi()
def yer(x, d, a=None):
    v = map_coordinates(E if a is None else a, [np.atleast_1d(d - 10.0) / G, np.atleast_1d(x + 260.0) / G], order=1, mode='nearest')
    return v if np.ndim(x) else float(v[0])

tp = Tampon(W, H)
gol = Golge(AY, 0.10, (-110, -40, -260), (110, 14, -20))
isiklar = []   # x, y, z, güç, yön (duvar normali ya da None)


def bas(P, N, c, e=None):
    z = P[..., 2]; k = F / np.maximum(-z, 1); q = P.reshape(-1, 3); gol.ekle(q[q[:, 2] > -260])
    tp.bas(W / 2 + P[..., 0] * k, UFUK + P[..., 1] * k, z.astype('float32'), N.astype('float32'), c, e)


def zemin():
    """Her sütunda önden arkaya yürür; satırın ilk gördüğü uzaklığı bulur."""
    d = np.geomspace(20, 600, 2600); u = (np.arange(W) + 0.5 - W / 2) / F
    py = UFUK - F * yer(d[:, None] * u, np.broadcast_to(d[:, None], (d.size, W))) / d[:, None]
    m = np.minimum.accumulate(py, 0); sat = np.arange(H) + 0.5; Z = np.full((H, W), 0.0)
    for i in range(W):
        k = np.searchsorted(-m[:, i], -sat); g = np.clip(k, 1, d.size - 1); a, b = m[g - 1, i], m[g, i]
        f = np.clip((a - sat) / np.maximum(a - b, 1e-6), 0, 1); Z[:, i] = np.where(k < d.size, d[g - 1] + (d[g] - d[g - 1]) * f, 0)
    v = Z > 0; X = Z * u; dx, dd = np.gradient(E, G)[1], np.gradient(E, G)[0]
    n = birim(np.dstack([-yer(X, Z, dx), -np.ones_like(Z), yer(X, Z, dd)]))
    gol.ekle(np.dstack([X, (sat[:, None] - UFUK) * Z / F, -Z])[v & (Z < 260)]); q = v.ravel(); tp.z[q] = -Z.ravel()[q]; tp.n[q] = n.reshape(-1, 3)[q]; tp.c[q] = KAR


# --- Çam: katlı, uçları sarkık yelpaze dallar; her dalın üstünde öbek kar ---
def cam(x, d, boy, yogun=1.0, karli=0.62):
    y0 = -yer(x, d); px = d / F; kat = max(9, int(boy * 1.9)); hepsi = []; yakin = d < 100
    hs = (np.arange(kat) + rng.random(kat) * 0.6) / kat; R0 = boy * rng.uniform(0.20, 0.25)
    for h in hs:
        r = R0 * (1 - h) ** 0.82 + 0.05 * boy * 0.4; a = 6 + int(4 * (1 - h)); f0 = rng.random() * 7
        for i in range(a):
            fi = f0 + 2 * np.pi * (i + 0.5 * rng.random()) / a; l = r * rng.uniform(0.66, 1.22); hepsi.append((h, fi, l))
    for h, fi, l in hepsi:
        h = np.clip(h + rng.normal(0, 0.4) / kat, 0, 0.985); m = max(3, int(l * 5)); n = int(np.clip((3.2 if yakin else 1.5) * yogun * l * l / px ** 2, 80, 160000)); egim = rng.uniform(0.42, 0.80)
        k = rng.integers(0, m, n); s0 = ((k + 0.5) / m) ** 0.85; yan = np.where(rng.random(n) < 0.5, -1, 1); no = k * 2 + (yan > 0); tb = 0.48 * l * (1.06 - s0) * rng.uniform(0.7, 1.2, 2 * m)[no]; v = rng.random(n) ** 0.8
        orta = rng.random(n) < 0.16; s0 = np.where(orta, rng.random(n), s0); v = np.where(orta, 0, v); sac = 0.055 + 0.030 * l
        al = l * s0 + 0.72 * tb * v + sac * rng.standard_normal(n) * 0.7; yy = yan * 0.70 * tb * v + sac * rng.standard_normal(n) * 0.7; u = al / l
        sark = l * (0.06 + egim * u - 0.20 * u ** 3) + 0.35 * tb * v ** 2
        lob = rng.normal(0, 0.85 if yakin else 0.55, 2 * m)[no] + 0.5 * np.sin(v * 5 + no) + 0.45 * rng.standard_normal(n); kar = lob + 2.0 * karli - 1.0 > 0.25
        kal = np.where(kar, 0.05 + 0.13 * np.clip(lob + 0.6, 0, 1.6) * rng.random(n) ** 0.5, -0.30 * rng.random(n) ** 1.4) * min(1.5, boy / 8)
        cf, sf = np.cos(fi), np.sin(fi); P = np.column_stack([x + cf * al - sf * yy, y0 - h * boy * 0.95 - 0.05 * boy + sark - kal, -d + sf * al + cf * yy])
        N = np.column_stack([cf * 0.5 - sf * yy / l, np.full(n, -1.0), sf * 0.5 + cf * yy / l]) + (0.22 if yakin else 0.40) * rng.standard_normal((n, 3)); N[~kar] = N[~kar] * [1, 0.35, 1]
        c = np.where(kar[:, None], KAR * 0.95, A3(0.036, 0.060, 0.044) * rng.uniform(0.5, 1.8, n)[:, None]).astype('float32')
        if yakin:   # yakındaki çamda iğneler tek tek seçilir
            q = np.flatnonzero(~kar)[::5]; w = np.column_stack([cf * 0.72 - sf * yan[q] * 0.70, np.full(q.size, 0.35), sf * 0.72 + cf * yan[q] * 0.70]) + 0.62 * rng.standard_normal((q.size, 3)); g = np.linspace(0, 1, 12)[:, None, None]
            uz = rng.uniform(0.10, 0.24, (q.size, 1)); bas(P[q] + birim(w) * uz * g, np.broadcast_to(birim(N[q]), (12, q.size, 3)), (c[q] * (0.55 + 1.1 * g)).astype('float32')); P, N, c = P[kar], N[kar], c[kar]
        bas(P, birim(N), c)
    n = 4000; t = rng.random(n); a = rng.random(n) * 7; r = 0.018 * boy * (1.1 - t)
    bas(np.column_stack([x + r * np.cos(a), y0 - t * boy, -d + r * np.sin(a)]), np.column_stack([np.cos(a), 0 * a, np.sin(a)]), A3(0.035, 0.024, 0.018))


# --- Ev ---
class Ev:
    def __init__(self, x, d, en, boy, duvar, aci, yanan, cati, renk):
        self.o = np.array([x, -yer(x, d) + 0.15, -d], float); self.px = d / F; c, s = np.cos(aci), np.sin(aci)
        self.U, self.V = np.array([c, 0, -s]), np.array([s, 0, c]); self.en, self.boy, self.duvar, self.cati, self.renk, self.yanan = en, boy, duvar, cati, renk, yanan
        self.kur()

    def yuz(self, p0, a, b, la, lb, renk, e=None, nor=None, sik=0.62, mask=None, pur=0.0):
        """p0 köşesinden a,b yönlerinde la x lb dikdörtgen; renk ve e (s,t) işlevi olabilir."""
        na, nb = int(la / self.px / sik) + 2, int(lb / self.px / sik) + 2; s, t = np.meshgrid((np.arange(na) + 0.5) / na * la, (np.arange(nb) + 0.5) / nb * lb)
        n = nor if nor is not None else np.cross(a, b); P = p0 + s[..., None] * a + t[..., None] * b
        if mask is not None:
            m = mask(s, t); P, s, t = P[m], s[m], t[m]
        c = renk(s, t) if callable(renk) else renk; N = np.broadcast_to(birim(np.asarray(n, float)), P.shape)
        if pur:
            N = birim(N + pur * rng.standard_normal(P.shape))
        bas(P, N, c, e(s, t) if callable(e) else e)

    def kutu(self, m, bu, bv, bh, renk, ust=None):
        """m tabanının ortası; üstü isteğe bağlı karlı küçük kutu (baca, direk, kapı sundurması)."""
        U, V, Y = self.U, self.V, np.array([0, -1.0, 0]); p = m - U * bu / 2 + V * bv / 2
        self.yuz(p, U, Y, bu, bh, renk, nor=V); self.yuz(p + U * bu, -V, Y, bv, bh, renk, nor=U); self.yuz(p, -V, Y, bv, bh, renk, nor=-U)
        self.yuz(p + Y * bh, U, -V, bu, bv, renk if ust is None else ust, nor=Y)

    def pencere(self, p, a, n, w, h, acik):
        Y = np.array([0, -1.0, 0]); q = p + n * 0.05; kasa = A3(0.055, 0.036, 0.024); ton = rng.uniform(0.75, 1.15); per = rng.uniform(0.10, 0.30); kis = rng.random() < 0.35
        self.yuz(p - a * 0.10 - Y * 0.10 + n * 0.03, a, Y, w + 0.2, h + 0.2, kasa, nor=n, sik=0.5)
        self.yuz(p - a * 0.16 - Y * 0.10 + n * 0.12, a, Y, w + 0.32, 0.12, KAR, nor=Y, sik=0.4)
        def cam_(s, t):
            u, v = s / w, t / h; cita = (np.abs(u - 0.5) < 0.030) | (np.abs(v - 0.62) < 0.022)
            perde = yumusak(per + 0.03, per - 0.03, np.abs(np.abs(u - 0.5) - 0.5) + 0.05 * np.sin(v * 9))
            g = (0.50 + 0.65 * np.exp(-((u - 0.5) ** 2 / 0.10 + (v - 0.72) ** 2 / 0.16))) * (1 - 0.38 * perde) * (0.75 if kis else 1)
            return (A3(1.0, 0.50, 0.165) * ton + A3(0, 0.10, 0.10) * (g > 0.9)[..., None]) * (g * np.where(cita, 0.05, 1))[..., None] * 2.6
        self.yuz(q, a, Y, w, h, A3(0.01, 0.012, 0.016), cam_ if acik else None, nor=n, sik=0.5)
        if acik:
            isiklar.append((*(q + a * w / 2 + Y * h * 0.5 + n * 0.25), 1.5 * w * h * ton, n))

    def kur(self):
        U, V, Y, o = self.U, self.V, np.array([0, -1.0, 0]), self.o; en, boy, dv = self.en, self.boy, self.duvar; ch = en / 2 * self.cati
        siva = [A3(0.46, 0.41, 0.34), A3(0.40, 0.31, 0.22), A3(0.36, 0.36, 0.35), A3(0.17, 0.105, 0.065)][self.renk]; ahsap = A3(0.075, 0.046, 0.030); k = o - U * en / 2 + V * boy / 2
        def doku(s, t):
            g = 0.86 + 0.10 * np.sin(s * 3.1 + t) * np.sin(t * 2.3) + 0.10 * rng.random(s.shape)
            if self.renk == 3:
                g = g * (0.62 + 0.38 * yumusak(0.0, 0.18, np.abs((t / 0.28) % 1 - 0.5) + 0.05))
            tas = (t < 0.75)[..., None]; bo = (np.abs(t - dv * 0.52) < 0.07) | (s < 0.12) | (s > en - 0.12) & (s < en)
            return (np.where(tas, A3(0.19, 0.185, 0.18) * (0.7 + 0.5 * (np.sin(s * 9 + np.floor(t * 4) * 2) > -0.6))[..., None], np.where(bo[..., None], ahsap, siva)) * g[..., None]).astype('float32')
        # Duvarlar: üçgen alınlıklı iki yüz (±V), saçaklı iki yüz (±U)
        for yon in (1, -1):
            p = k if yon == 1 else k + U * en - V * boy
            self.yuz(p, U * yon, Y, en, dv + ch, doku, nor=V * yon, mask=lambda s, t: t < dv + ch * (1 - np.abs(s - en / 2) / (en / 2)))
            p = k + U * en if yon == 1 else k - V * boy
            self.yuz(p, -V * yon, Y, boy, dv, doku, nor=U * yon)
        # Çatı karı: kalın, kenarı yuvarlak, yüzeyi hafif dalgalı; altında ahşap saçak
        sac = 0.65; yl = np.hypot(en / 2, ch); tl = yl * (1 + sac / (en / 2)); kk = 0.34
        for yon in (1, -1):
            a = birim(-U * yon * en / 2 + Y * ch); nn = birim(U * yon * ch + Y * en / 2); p = o + Y * (dv + ch) - a * tl + V * (boy / 2 + sac)
            nb = int((boy + 2 * sac) / self.px / 0.6); na = int(tl / self.px / 0.6); s, t = np.meshgrid((np.arange(na) + 0.5) / na * tl, (np.arange(nb) + 0.5) / nb * (boy + 2 * sac))
            f1 = rng.random() * 9; dal = 0.05 * np.sin(s * 1.7 + f1) * np.sin(t * 1.3 + f1); u = np.minimum(s / 0.34, 1); v = np.minimum(np.minimum(t, boy + 2 * sac - t) / 0.30, 1)
            kal = kk * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1)) * np.sqrt(np.clip(1 - (1 - v) ** 2, 0, 1)) + dal * u * v
            N = nn + (-a) * ((1 - u) * 1.4)[..., None] + V * (np.where(t < boy / 2, 1, -1) * (1 - v) * 1.4)[..., None] + 0.05 * rng.standard_normal(s.shape + (3,)); P = p + s[..., None] * a - t[..., None] * V + kal[..., None] * nn
            bas(P, birim(N), KAR)
            for g in np.linspace(0.05, 1, 9):   # saçak altı ve kar kenarının dikey yüzü
                kenar = np.linspace(0, tl, na); bas(p + kenar[:, None] * a + nn * (kk * 0.7 * g), birim(np.broadcast_to(V, (na, 3)) + nn * g), KAR * 0.95)
            self.yuz(p - nn * 0.10, a, -V, tl, boy + 2 * sac, ahsap, nor=-nn); self.yuz(p - nn * 0.16 + V * 0.01, a, nn, tl, 0.18, ahsap * 1.3, nor=V)
            self.yuz(p - nn * 0.16, V * -1, nn, boy + 2 * sac, 0.18, ahsap * 1.3, nor=-a)
        # Pencereler
        kat = 2 if dv > 4 else 1
        for i in range(kat):
            ty = 1.15 + i * 2.55
            for yuzu, (p, a, n, uz) in enumerate(((k, U, V, en), (k + U * en, -V, U, boy), (k - V * boy, V, -U, boy))):
                m = max(1, int(uz / 2.7)); bosluk = uz / m
                for j in range(m):
                    if i == 0 and yuzu == 0 and j == m // 2 and m > 1:
                        kp = p + a * (bosluk * (j + 0.5) - 0.5) + n * 0.04; self.yuz(kp, a, Y, 1.0, 2.05, A3(0.11, 0.055, 0.030), nor=n)
                        isiklar.append((*(kp + a * 0.5 + Y * 2.35 + n * 0.35), 1.6, None)); self.yuz(kp + a * 0.42 + Y * 2.30 + n * 0.25, a, Y, 0.16, 0.24, A3(0, 0, 0), A3(1, 0.62, 0.26) * 5, nor=n, sik=0.4); continue
                    self.pencere(p + a * (bosluk * (j + 0.5) - 0.48) + Y * ty, a, n, 0.96, 1.25, rng.random() < self.yanan)
        if kat == 2 or ch > 2:
            self.pencere(k + U * (en / 2 - 0.4) + Y * (dv + ch * 0.22), U, V, 0.8, 0.95, rng.random() < self.yanan * 0.8)
        b = o + U * en * 0.22 + V * boy * 0.12 + Y * (dv + ch * 0.45); self.kutu(b, 0.62, 0.62, ch * 0.55 + 1.15, A3(0.20, 0.13, 0.10)); t = b + Y * (ch * 0.55 + 1.15); self.kutu(t, 0.78, 0.78, 0.22, KAR, KAR); self.baca = t


def direk(x, d, boy, lamba=False):
    e = Ev.__new__(Ev); e.px = d / F; e.U, e.V = np.array([1.0, 0, 0]), np.array([0, 0, 1.0]); b = np.array([x, -yer(x, d) + 0.1, -d], float); Y = np.array([0, -1.0, 0])
    k = 0.07 if lamba else 0.13
    e.kutu(b, k * 1.5, k * 1.5, boy, A3(0.05, 0.038, 0.03) if lamba else A3(0.19, 0.145, 0.115)); e.kutu(b + Y * boy, 0.36 if lamba else 0.24, 0.36 if lamba else 0.24, 0.15, KAR, KAR)
    if lamba:
        e.yuz(b + Y * (boy - 0.36) + np.array([-0.13, 0, 0.18]), e.U, Y, 0.26, 0.34, A3(0, 0, 0), A3(1.0, 0.64, 0.28) * 9, nor=e.V, sik=0.4); isiklar.append((x, b[1] - boy + 0.35, -d + 0.1, 7.5, None))


zemin()
#       x     d    en  boy duvar açı  yanan çatı renk
EVLER = [(-31, 128, 8.4, 9.5, 5.2, 0.35, 0.75, 0.70, 0), (-17.5, 141, 7.4, 9, 2.9, -0.50, 0.85, 0.80, 3), (-5.5, 126, 7.8, 9, 5.2, 0.55, 0.8, 0.66, 1), (6.5, 150, 8.6, 10, 5.3, -0.25, 0.7, 0.62, 0), (20.5, 133, 7.6, 10, 2.9, 0.42, 0.9, 0.82, 3),
         (33.5, 146, 8.6, 9, 5.2, -0.55, 0.75, 0.66, 2), (-42, 160, 8, 9, 2.9, -0.3, 0.8, 0.8, 1), (-24, 172, 8.2, 9, 5.2, 0.3, 0.6, 0.66, 2), (-8, 178, 7.6, 9, 2.9, -0.6, 0.7, 0.8, 0), (17, 181, 8.2, 9, 5.2, 0.5, 0.7, 0.66, 1), (44, 176, 8, 9, 2.9, 0.2, 0.8, 0.8, 3),
         (-52, 200, 8, 9, 5.2, 0.4, 0.6, 0.66, 0), (-33, 212, 8, 9, 2.9, -0.3, 0.7, 0.8, 1), (30, 210, 8, 9, 5.2, -0.4, 0.6, 0.66, 0), (56, 214, 8, 9, 2.9, 0.4, 0.7, 0.8, 1)]
evler = [Ev(*e) for e in EVLER]
for x, d in ((-11.5, 112), (12.5, 121), (27, 158), (-27, 152)):
    direk(x, d, 3.6, True)
for d in np.arange(54, 104, 3.1):
    x = YOL(d) + 2.7; direk(x, d, 1.05)
    x2, d2 = YOL(d + 3.1) + 2.7, d + 3.1
    if d < 102:
        t = np.linspace(0, 1, 260)[:, None]
        for h in (0.45, 0.82):
            a, b = np.array([x, -yer(x, d) - h, -d]), np.array([x2, -yer(x2, d2) - h, -d2]); q = np.linspace(0, 1, 7)[None, :, None]
            P = (a + (b - a) * t)[:, None] + np.array([0, 0.14, 0]) * q; bas(P, np.broadcast_to(np.array([0, 0, 1.0]), P.shape), np.where(q < 0.45, KAR, A3(0.15, 0.115, 0.09)).astype('float32'))
# Yanlardaki çamlar, köy içi ağaçlar, yamaç ormanı
for x, d, b in ((-28.5, 58, 13.5), (-22.5, 66, 9.0), (-33, 76, 13), (-25.6, 88, 8.5), (29.5, 60, 12.5), (24.2, 70, 8.0), (36, 80, 13.5), (30.5, 92, 9.5), (-18.7, 73, 3.2), (20.5, 63, 2.8), (37, 52, 12), (45, 60, 14), (41, 70, 11)):
    cam(x, d, b, 1, 0.55)
for x, d, b in ((-37, 137, 8), (-24.5, 133, 6.5), (0.5, 140, 7), (27, 140, 6), (13, 160, 8), (-13, 160, 7), (40, 152, 8.5), (-48, 150, 9), (50, 165, 10), (-16, 186, 9), (6, 192, 9), (38, 196, 10), (-44, 186, 9)):
    cam(x, d, b, 0.8)
yog = gurultu(rng, E.shape, 14 / G); aday = 0
while aday < 420:
    d = rng.uniform(215, 540); x = rng.uniform(-0.52, 0.52) * d
    if abs(x) > 255 or yog[int((d - 10) / G), int((x + 260) / G)] + 1.6 * (abs(x) / d - 0.22) * (1 if d < 330 else 0.4) < 0.25:
        continue
    cam(x, d, rng.uniform(7, 13), 0.55, 0.50); aday += 1

# --- Işık ---
z = tp.kare('z'); N = tp.kare('n').astype(float); c = tp.kare('c'); dolu = z > UZAK; D = np.where(dolu, -z, 1e4)
Yp, Xp = np.mgrid[:H, :W] + 0.5; P = np.dstack([(Xp - W / 2) * D / F, (Yp - UFUK) * D / F, -D])
on = dolu & (D < 258); g = np.ones((H, W))
g[on] = gol.bak(P[on], 0.20, 0.55, rng, 12)
L = birim(AY); nl = np.clip(np.einsum('hwi,i', N, L), 0, 1)
ekz = np.where(dolu, np.log(np.maximum(D, 1)) * -400 * S, 0); ao = kose_karanligi(ekz, dolu, (3 * S, 8 * S, 20 * S), 0.9)
ust = 0.5 - 0.5 * N[..., 1]
im = c * (A3(0.60, 0.74, 1.0) * 0.58 * (nl * g)[..., None] + A3(0.040, 0.070, 0.150) * ((0.30 + 0.70 * ust) * (0.25 + 0.75 * ao))[..., None])
sicak = np.zeros((H, W, 3), 'float32')
for x, y, zz, k, yon in isiklar:
    r = 15 if yon is not None else 20; q = F / -zz; x0, x1 = int(max(0, W / 2 + (x - r) * q)), int(min(W, W / 2 + (x + r) * q)); y0, y1 = int(max(0, UFUK + (y - r) * q)), int(min(H, UFUK + (y + r) * q))
    if x0 >= x1 or y0 >= y1:
        continue
    p = P[y0:y1, x0:x1]; dv = np.array([x, y, zz]) - p; d2 = (dv ** 2).sum(-1); u = dv / np.sqrt(d2)[..., None]; w = np.clip((N[y0:y1, x0:x1] * u).sum(-1) * 0.85 + 0.15, 0, 1) * np.clip(1 - d2 / r ** 2, 0, 1) ** 2
    if yon is not None:
        w = w * (0.16 + 0.84 * np.clip(-(u @ yon) + 0.05, 0, 1))
    sicak[y0:y1, x0:x1] += (k * w / (d2 + 1.2))[..., None]
im = im + c * sicak * A3(1.0, 0.47, 0.155) * 2.0 * (0.4 + 0.6 * ao)[..., None] + tp.kare('e')

# --- Gökyüzü, ay, yıldızlar, uzak dağlar ---
yy = Yp / S; xx = Xp / S; h = np.clip(yy / 262, 0, 1)
gok = A3(0.0060, 0.0145, 0.046) + (A3(0.046, 0.088, 0.180) - A3(0.0060, 0.0145, 0.046)) * (h ** 2.1)[..., None]
am = np.hypot(xx - AY_YER[0], yy - AY_YER[1]); bulut = gurultu(rng, (180, 320), (4, 20)) * 0.6 + gurultu(rng, (180, 320), (1.8, 8)) * 0.4
bulut = yumusak(-0.2, 2.2, map_coordinates(bulut, [yy / 4, xx / 4], order=1, mode='nearest')) * yumusak(20, 110, yy)
gok += A3(0.55, 0.68, 0.90) * (0.10 * np.exp(-am / 26) + 0.045 * np.exp(-am / 95) + 0.016 * np.exp(-am / 260))[..., None] * (1 + 0.8 * bulut)[..., None] + A3(0.016, 0.024, 0.040) * bulut[..., None]
yl = np.zeros((H, W)); n = 620; sx, sy = rng.random(n) * W, rng.random(n) ** 1.25 * 235 * S; pr = 0.030 * rng.pareto(1.5, n) + 0.05
for x, y, k in zip(sx, sy, np.minimum(pr, 1.1)):
    a, b = int(x), int(y); yl[b, a] += k
yil = (gaussian_filter(yl, 0.50 * S) * S * S * 1.6 + gaussian_filter(np.where(yl > 0.5, yl, 0), 1.3 * S) * S * S * 1.2) * yumusak(245, 120, yy) * yumusak(18, 90, am) * (1 - 0.7 * bulut)
gok += yil[..., None] * A3(0.86, 0.93, 1.0)
R = 15.5; mu, mv = (xx - AY_YER[0]) / R, (yy - AY_YER[1]) / R; mr = np.hypot(mu, mv); leke = gurultu(rng, (H, W), 4.2 * S); ay = yumusak(1.05, 0.93, mr) * (0.92 - 0.34 * yumusak(0, 1.5, leke + 0.5 * mu)) * np.sqrt(np.clip(1.15 - mr ** 2 * 0.45, 0, 1))
gok = gok * (1 - yumusak(1.03, 0.95, mr))[..., None] + A3(1.10, 1.07, 0.98) * ay[..., None]
def sirt(taban, oct_):
    v = np.zeros(W)
    for s_, a_ in oct_:
        v += a_ * gurultu(rng, W, s_ * S)
    return taban - v
for taban, koyu, okt in ((205, A3(0.030, 0.050, 0.092), ((90, 13), (28, 6), (9, 2.2), (3, 0.7))), (226, A3(0.021, 0.035, 0.066), ((120, 11), (34, 5), (10, 1.6), (2, 0.8)))):
    r = sirt(taban, okt) - 16 * yumusak(200, 620, np.abs(np.arange(W) / S - 620)); m = yumusak(-0.7, 0.7, yy - r)[..., None]
    des = gurultu(rng, (H, W), (9 * S, 5 * S)) * 0.6 + gurultu(rng, (H, W), (3 * S, 2 * S)) * 0.4; des = map_coordinates(des, [Yp, (Xp + 1.1 * Yp) % (W - 1)], order=1, mode='wrap')
    isik = np.clip(0.55 + 0.42 * des, 0, 1.4) * np.exp(-(yy - r) / 34)
    renk = koyu + A3(0.050, 0.070, 0.105) * isik[..., None]; renk = renk + (A3(0.050, 0.083, 0.145) - renk) * yumusak(0, 60, yy - r)[..., None] * 0.75; gok = gok * (1 - m) + renk * m
# Pus: uzaklıkla ve vadi tabanında
sis = 1 - np.exp(-np.clip(D - 90, 0, None) / 520); sis = np.where(dolu, sis, 0)[..., None]; pus = A3(0.030, 0.052, 0.100) + A3(0.05, 0.065, 0.085) * np.exp(-np.abs(xx - AY_YER[0]) / 260)[..., None] * 0.35
im = np.where(dolu[..., None], im * (1 - sis) + pus * sis, gok)
# Baca dumanı: yükseldikçe genişler, sağa kayar
for e in evler[:9:2] + evler[9:11]:
    b = e.baca; q = F / -b[2]; x0, y0 = W / 2 + b[0] * q, UFUK + (b[1] - 0.2) * q; t = np.clip((y0 - Yp) / (13 * q), 0, 1.2); mer = x0 - q * (1.0 * t + 3.8 * t ** 1.8) + q * 0.35 * np.sin(t * 9 + b[0]) * t
    en = q * (0.22 + 1.5 * t); a = np.exp(-((Xp - mer) / en) ** 2) * (Yp < y0) * yumusak(0, 0.04, t) * np.clip(1 - t, 0, 1) ** 1.6 * (0.75 + 0.35 * gurultu(rng, (H, W), 2.5 * S)); a = np.clip(0.75 * a, 0, 0.7) * (D > -b[2] - 0.6)
    im = im * (1 - a[..., None]) + (A3(0.105, 0.135, 0.20)) * a[..., None]

# --- Objektif: ışıkların taşması, kenar kararması, ton, ince gren ---
par = np.clip(im - 0.55, 0, 6); tasma = np.zeros_like(im)
for s_, k in ((1.6, 0.30), (5, 0.16), (16, 0.10), (48, 0.05)):
    for i in range(3):
        tasma[..., i] += k * gaussian_filter(par[..., i], s_ * S)
im = im + tasma; im *= (1 - 0.30 * np.clip(((xx - 640) / 760) ** 2 + ((yy - 360) / 520) ** 2 - 0.35, 0, 1.2))[..., None] * (1 - 0.50 * yumusak(400, 720, yy))[..., None]
im = im.reshape(720, S, 1280, S, 3).mean((1, 3)); im = srgb(1 - np.exp(-1.9 * im))
gren = gaussian_filter(rng.standard_normal((720, 1280)), 0.6); gren /= gren.std()
im = im * 255 + 0.8 * gren[..., None] + rng.random((720, 1280, 3)) - 0.5
im = Image.fromarray(np.clip(im + 0.5, 0, 255).astype('uint8'))
# Gökyüzünde ve karda basamak görünmesin diye alçak frekanslar ince nicelenir, bütçe yüksek frekanslardan kısılır
f = np.add.outer(np.arange(8), np.arange(8)).ravel()
for k in np.arange(0.6, 12, 0.1):
    b = io.BytesIO(); im.save(b, 'JPEG', qtables=[[int(v) for v in np.clip(1 + k * f ** 1.35, 1, 255)], [int(v) for v in np.clip(1 + 2.2 * k * f ** 1.3, 1, 255)]], optimize=True, subsampling='4:2:0')
    if b.tell() <= 117500:
        break
open(OUT + 'gece.jpg', 'wb').write(b.getvalue()); print('gece.jpg', b.tell(), 'k', round(k, 1))
