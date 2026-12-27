"""Karlı çam dalları, süsler ve küçük lambalar: dal-sol.png, dal-sag.png."""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter
from cizici import Tampon, birim, yumusak, gurultu, srgb, dogrusal, Golge, kose_karanligi, kucult, yaz, UZAK

S = 4
ISIK = np.array([-0.42, -0.74, 0.52])
A3 = lambda *v: np.array(v, 'float32')

# Eğriler [x0,y0,z0, kontrol, x1,y1,z1]; lambalar [x, y, parlaklık]; süsler x, y, r, ipin başladığı y, tür
TARIF = {
    'dal-sol': dict(tohum=4217, w=330, h=212,
        arka=[[-30, -14, -40, 110, 14, -40, 250, 26, -36], [-24, 14, -44, 44, 66, -40, 74, 150, -36]],
        on=[[-26, 26, 0, 34, 84, 6, 44, 164, 14], [-30, 6, 4, 84, 58, 10, 172, 100, 18], [-24, -14, 2, 136, 0, 8, 288, 46, 14]],
        sus=[(158, 162, 27, 92, 'kirmizi'), (240, 106, 18, 40, 'altin')],
        lamba=[(34, 34, 1.0), (92, 72, 0.75), (128, 26, 0.6), (188, 46, 1.0), (262, 43, 0.65), (50, 124, 0.85)], tel=[(5, 0, 1), (2, 3, 4)]),
    'dal-sag': dict(tohum=9931, w=340, h=204,
        arka=[[372, -10, -40, 230, 10, -40, 92, 18, -36], [366, 20, -44, 300, 70, -40, 284, 150, -36]],
        on=[[370, 30, 0, 316, 80, 6, 310, 160, 14], [374, 0, 4, 254, 48, 10, 178, 84, 18], [368, -18, 2, 200, -6, 8, 52, 36, 14]],
        sus=[(184, 124, 22, 74, 'altin'), (268, 168, 24, 70, 'bordo'), (104, 86, 14, 34, 'kirmizi')],
        lamba=[(68, 32, 0.6), (142, 30, 0.95), (222, 62, 0.8), (258, 20, 0.65), (300, 58, 1.0), (312, 128, 0.75)], tel=[(0, 1, 3), (2, 4, 5)]),
}


def egri(p, t):
    p = np.asarray(p, float); u = 1 - t[..., None]; t = t[..., None]
    return u * u * p[0:3] + 2 * u * t * p[3:6] + t * t * p[6:9], birim(2 * u * (p[3:6] - p[0:3]) + 2 * t * (p[6:9] - p[3:6]))


def uzunluk(p):
    q = egri(p, np.linspace(0, 1, 20))[0]
    return np.linalg.norm(np.diff(q, axis=0), axis=1).sum()


class Cizim:
    def __init__(self, o):
        self.o = o; self.rng = np.random.default_rng(o['tohum']); self.W, self.H = o['w'] * S, o['h'] * S

    def r(self, a, b, n=None):
        return self.rng.uniform(a, b, n)

    def yan(self, p, t, yon, aci, boy, sark):
        q, T = egri(p, np.array([t])); q, T = q[0], T[0]
        B = birim(np.cross(T, [0, 0, 1.0])); d = birim(T * np.cos(aci) + yon * B * np.sin(aci) + [0, 0, self.r(-0.35, 0.5)])
        d2 = birim(d + T * 0.45)
        return np.concatenate([q, q + d * boy * 0.5, q + d * boy * 0.5 + d2 * boy * 0.5 + [0, sark, 0]])

    def surgunler(self, p, boy):
        L = uzunluk(p); n = int(L / 21); hepsi = [(p, 1.0)]
        for i in range(n):
            t = 0.05 + 0.87 * (i + 0.3 * self.r(0, 1)) / n
            b = boy * (1 - 0.6 * t) * self.r(0.8, 1.16); s = self.yan(p, t, 1 if i % 2 else -1, self.r(0.62, 0.92), b, self.r(3, 10)); hepsi.append((s, 0.94))
            if b > 40:
                hepsi += [(self.yan(s, 0.40, 1, 0.7, b * 0.46, 4), 0.88), (self.yan(s, 0.52, -1, 0.7, b * 0.42, 3), 0.86)]
        return hepsi

    def igneler(self, tp, p, boy, sik):
        """Sürgünün çevresine sarılı iğneler: üstte ve yanlarda sık, uca doğru öne yatık."""
        r = self.r; L = uzunluk(p); n = int(L * sik)
        t = np.clip((np.arange(n) + r(0, 1, n)) / n, 0, 1) ** 0.96; q, T = egri(p, t)
        U = birim(np.array([0, -1.0, 0.25]) - (T @ np.array([0, -1.0, 0.25]))[:, None] * T); B = np.cross(T, U)
        fi = r(-np.pi, np.pi, n); fi = fi - 0.38 * np.sin(fi); ac = np.radians(r(38, 66, n)) * (1 - 0.55 * t ** 3)
        d = birim(T * np.cos(ac)[:, None] + (U * np.cos(fi)[:, None] + B * np.sin(fi)[:, None]) * np.sin(ac)[:, None])
        l = boy * r(0.74, 1.08, n) * (1 - 0.32 * t ** 5) * (0.75 + 0.25 * np.minimum(t / 0.06, 1)); kiv = birim(T - 0.15 * np.array([0, -1.0, 0]))
        M, K = int(boy * S * 1.15), 7; s = np.linspace(0, 1, M)[None, :, None]; u = np.linspace(-0.94, 0.94, K)[None, None, :, None]
        ton = r(0, 1, n); surgun = r(0, 1)
        k0 = A3(0.011, 0.034, 0.016) * (1 - 0.35 * surgun) + A3(0.012, 0.038, 0.027) * 0.35 * surgun
        k1 = np.where(ton[:, None] < 0.13, A3(0.092, 0.110, 0.034), np.where(ton[:, None] < 0.45, A3(0.034, 0.086, 0.055), A3(0.040, 0.098, 0.036)))
        for a in range(0, n, 1500):
            g = slice(a, a + 1500); D = d[g][:, None] + 0.22 * s * kiv[g][:, None]; P = q[g][:, None] + l[g][:, None, None] * s * D; D = birim(D)
            yan = birim(np.cross(D, [0, 0, 1.0])); on = np.cross(yan, D); on *= np.sign(on[..., 2:] + 1e-6)
            en = (0.78 * np.minimum(1, 6 * s + 0.45) * np.sqrt(np.clip(1.02 - s ** 2.6, 0, 1)))[..., None]
            P = P[:, :, None] + yan[:, :, None] * u * en; N = yan[:, :, None] * u + on[:, :, None] * np.sqrt(1 - u * u)
            c = (k0 + (k1[g][:, None] - k0) * s ** 0.8 * r(0.55, 1.1, len(P))[:, None, None])[:, :, None] * (1 + 0.35 * (np.abs(u) < 0.2))
            tp.bas(P[..., 0] * S, P[..., 1] * S, P[..., 2].astype('float32'), N.astype('float32'), c.astype('float32'))
        gt = np.linspace(0, 1, int(L * S)); q, T = egri(p, gt); u = np.linspace(-1, 1, 13)[None, :, None]; yan = birim(np.cross(T, [0, 0, 1.0]))[:, None]
        kal = (1.25 * (1 - 0.6 * gt))[:, None, None]; P = q[:, None] + yan * u * kal; N = yan * u + A3(0, 0, 1) * np.sqrt(1 - u * u)
        tp.bas(P[..., 0] * S, P[..., 1] * S, P[..., 2].astype('float32'), N.astype('float32'), A3(0.10, 0.058, 0.032))

    def kar_topla(self, p, oran):
        """Yatık sürgünlerin yalnız üst yüzüne, öbek öbek duran kar küreleri."""
        r = self.r; L = uzunluk(p); n = int(L * 5); t = r(0.02, 0.97, n); q, T = egri(p, t); fz = r(0, 9)
        yat = np.clip(1.25 - 1.25 * np.abs(T[:, 1]), 0, 1)
        v = np.sin(t * L / 11 + fz) * 0.55 + np.sin(t * L / 4.7 + fz * 2.3) * 0.30 + r(-0.18, 0.18, n)
        k = v + 0.6 * yat > 1.18 - oran; q, T, v = q[k], T[k], v[k]; m = len(q); orta = np.clip((v + 0.6 * yat[k] - 1.18 + oran) / 0.45, 0, 1)
        d = self.rng.normal(0, 1, m) * (0.45 + 0.55 * orta); R = (1.1 + 2.3 * orta) * r(0.75, 1.3, m)
        q = q + np.column_stack([r(-2.2, 2.2, m) - T[:, 1] * d * 2.5, -2.0 - 3.2 * orta * r(0.2, 1, m) + 1.9 * d * np.abs(T[:, 0]) * (1 - 0.35 * (d < 0)), 5 + 1.5 * d + r(0, 1.5, m)])
        return np.column_stack([q, R])

    def kar_yuzu(self, top):
        """Küreler tek yüzeyde erir: derinlik yumuşatılır, silüet eşiklenir."""
        W, H = self.W, self.H; t = Tampon(W, H); y, x = np.mgrid[-1:1:33j, -1:1:33j]; ic = x * x + y * y < 1; x, y = x[ic], y[ic]; h = np.sqrt(1 - x * x - y * y)
        for a in range(0, len(top), 2000):
            q = top[a:a + 2000]; R = q[:, 3:]
            t.bas((q[:, :1] + x * R) * S, (q[:, 1:2] + y * R * 0.86) * S, (q[:, 2:3] + h * R).astype('float32'), A3(0, 0, 1), A3(1, 1, 1))
        z = t.kare('z'); m = (z > UZAK).astype(float); s = 0.95 * S
        a = gaussian_filter(m, s); zz = np.where(m > 0, z, 0)
        for s2 in (1.3 * S, 0.8 * S):
            zz = gaussian_filter(zz * m, s2) / np.maximum(gaussian_filter(m, s2), 1e-4)
        ort = yumusak(0.40, 0.60, a); zz = zz + 5.0 * S / 4 * np.sqrt(np.clip(gaussian_filter(m, 1.5 * S), 0, 1))
        zz = zz + 0.10 * gurultu(self.rng, (H, W), 1.7) + 0.16 * gurultu(self.rng, (H, W), 5)
        gy, gx = np.gradient(gaussian_filter(zz, 1.1) * S)
        N = birim(np.dstack([-gx, -gy, np.full_like(gx, 1.15)]))
        return zz, ort, N

    def isikla(self, tp, lambalar, kar=None, arka=False):
        """Pencereden soğuk gün ışığı, üstten gök, alttan odanın sıcaklığı, lambalardan yakın ışık."""
        H, W = self.H, self.W; z = tp.kare('z').copy(); N = tp.kare('n').copy(); c = tp.kare('c').copy(); e = tp.kare('e').copy(); ort = np.zeros((H, W))
        dolu = z > UZAK
        if kar:
            kz, ka, kN = kar; ust = (ka > 0.02) & (kz > z + 0.9); ort = np.where(ust, ka, 0); z = np.where((ort > 0.5) | (~dolu & (ort > 0.02)), kz, z); dolu |= ort > 0.02
        y, x = np.mgrid[:H, :W] / S; P = np.dstack([x, y, np.where(dolu, z, 0)]).reshape(-1, 3)
        g = np.zeros(H * W, 'float32'); D = P[dolu.ravel()]; G = Golge(ISIK, 0.5, D.min(0), D.max(0)); G.ekle(D); g[dolu.ravel()] = G.bak(D, 1.6, 1.1, self.rng); g = g.reshape(H, W); ao = kose_karanligi(z, dolu, (2 * S, 5 * S, 11 * S), 1.5)
        if kar:
            toz = np.clip(gaussian_filter(np.roll(ka, 2 * S, 0), 4 * S) * 2.2, 0, 1) * yumusak(-0.2, 0.7, -N[..., 1]) * yumusak(0.2, 1.3, gurultu(self.rng, (H, W), 1.8) + 0.3)
            c = c + (A3(0.80, 0.84, 0.90) - c) * (0.8 * toz)[..., None]
        L = birim(ISIK); yari = birim(L + [0, 0, 1])

        def renk(N, c, kar):
            nl = np.einsum('hwi,i', N, L)[..., None]; g1, a1 = g[..., None], ao[..., None]; ust = 0.5 - 0.5 * N[..., 1:2]
            if kar:
                dif = np.clip(nl * 0.84 + 0.16, 0, 1) ** 1.2 * (0.36 + 0.64 * g1)
                son = A3(1.0, 1.0, 1.0) * 1.45 * dif + A3(0.15, 0.26, 0.48) * (0.36 + 0.50 * ust) * (0.35 + 0.65 * a1)
            else:
                par = np.clip(np.einsum('hwi,i', N, yari), 0, 1)[..., None] ** 26
                son = c * (A3(3.3, 3.4, 3.5) * np.clip(nl, 0, 1) * g1 + A3(0.50, 0.66, 0.90) * (0.15 + 0.85 * ust) * a1 + A3(0.50, 0.31, 0.17) * (1 - ust) * a1) + A3(0.9, 0.98, 1.1) * 0.085 * par * g1 * a1
            for lx, ly, k in lambalar:
                D = np.dstack([lx - x, ly - y, 15 - z]); d2 = (D ** 2).sum(-1, keepdims=True); w = np.clip((N * D).sum(-1, keepdims=True) / np.sqrt(d2) * 0.7 + 0.3, 0, 1)
                son = son + c * A3(1.0, 0.50, 0.17) * (k * (210 if kar else 2300) * w / (d2 + 70)) * (0.35 + 0.65 * a1)
            return son
        im = renk(N, c, False) + e
        if arka:
            im *= 0.42
        if kar:
            o = ort[..., None]; im = im * (1 - o) + renk(kN, A3(1, 1, 1) * np.ones((H, W, 1)), True) * o
        return im, dolu.astype(float), z


def ortam(d, bulanik):
    """Süslerin yansıttığı çevre: üst solda geniş yumuşak ışık, tepede çam karanlığı, altta kar aydınlığı, uzakta sıcak lambalar."""
    x, y, z = d[..., 0], d[..., 1], d[..., 2]

    def s(a, b, v):
        w = bulanik if b > a else -bulanik
        return yumusak(a - w, b + w, v)
    az = np.arctan2(x, z + 1e-6); cam = -0.30 + (0.09 * np.sin(9 * az + 1) + 0.06 * np.sin(23 * az)) * (1 - min(1, 4 * bulanik))
    c = A3(0.085, 0.105, 0.15) * (0.35 + 0.65 * s(-0.6, 0.3, y))[..., None] + A3(0.12, 0.058, 0.022) * (s(-0.1, 1, z) * s(-0.2, 0.7, y))[..., None]
    c = c * (0.16 + 0.84 * s(-0.10, 0.10, y - cam))[..., None]
    ufuk = np.exp(-((y - 0.16 - 0.04 * np.sin(7 * x)) / (0.13 + bulanik)) ** 2) * s(0.7, -0.4, z); c = c + A3(0.62, 0.76, 1.0) * ufuk[..., None] * 0.8
    L = birim(np.array([-0.60, -0.56, 0.57])); T1 = birim(np.cross(L, [0.45, 1, 0.1])); T2 = np.cross(L, T1); a, b, on = d @ T1, d @ T2, d @ L
    kutu = s(0.46, 0.20, np.abs(a)) * s(0.24, 0.06, np.abs(b + 0.40 * a * a)) * (on > 0); c = c + A3(1.0, 1.05, 1.13) * (9.0 / (1 + 16 * bulanik)) * kutu[..., None]
    for px, py, pz, r, k in ((0.74, 0.10, 0.62, 0.05, 6), (0.92, 0.24, 0.10, 0.045, 5), (0.30, 0.52, 0.78, 0.035, 4), (-0.38, 0.30, 0.86, 0.03, 3), (0.80, -0.50, 0.2, 0.05, 6), (0.52, 0.80, 0.25, 0.05, 5), (-0.70, 0.66, 0.2, 0.045, 5), (0.40, -0.10, 0.90, 0.025, 2.5)):
        u = birim(np.array([px, py, pz])); w = 1 - d @ u; g = r + bulanik * 0.7
        c = c + A3(1.0, 0.56, 0.22)[None] * (k * (r / g) ** 1.3 * np.exp(-(w * 2 / g ** 2) ** 2))[..., None]
    return c


BOYA = {'kirmizi': (A3(0.92, 0.030, 0.035), A3(0.34, 0.004, 0.008), 0.03, 0), 'bordo': (A3(0.52, 0.012, 0.045), A3(0.13, 0.002, 0.010), 0.16, 0), 'altin': (A3(1.0, 0.62, 0.22), A3(0.34, 0.17, 0.045), 0.10, 14)}


def sus(tp, x, y, r, tur, z0):
    """Cam küre: boya altından yansıma + dış cilada fresnel. Dilimli tür boyuna oluklu üflenmiş camdır."""
    met, boya, puruz, dilim = BOYA[tur]; n = int(r * S * 1.02) + 2; Y, X = np.mgrid[-n:n + 1, -n:n + 1] / (r * S); d2 = X * X + Y * Y; ic = d2 < 1; X, Y = X[ic], Y[ic]; Z = np.sqrt(1 - X * X - Y * Y)
    N = np.column_stack([X, Y, Z]); duz = N
    if dilim:
        # Eksen izleyiciye hafif eğik: oluklar tepede birleşir
        ek = birim(np.array([0.10, 0.97, 0.22])); e1 = birim(np.cross(ek, [0, 0, 1.0])); e2 = np.cross(ek, e1); bo = np.arctan2(N @ e1, N @ e2); yuk = np.sqrt(np.clip(1 - (N @ ek) ** 2, 0, 1))
        te = np.cos(bo)[:, None] * e1 - np.sin(bo)[:, None] * e2; N = birim(N + te * (0.30 * np.sin(bo * dilim) * yuk)[:, None])
    R = 2 * N[:, 2:] * N - A3(0, 0, 1); F = 0.075 + 0.925 * (1 - np.clip(N[:, 2:], 0, 1)) ** 4.2
    dif = np.clip(N @ birim(ISIK) * 0.7 + 0.3, 0, 1)[:, None]; alt = np.exp(-((X - 0.25) ** 2 + (Y - 0.5) ** 2) / 0.22)[:, None]
    c = boya * (0.04 + 0.70 * dif ** 1.8) + met * A3(1.0, 0.62, 0.34) * 0.16 * alt + met * ortam(R, puruz) * 0.92 + ortam(2 * duz[:, 2:] * duz - A3(0, 0, 1), 0.02) * F * 0.55
    c *= (0.35 + 0.65 * yumusak(-1.02, -0.30, Y))[:, None] * (0.45 + 0.55 * Z[:, None] ** 0.6)
    tp.bas(x * S + X * r * S, y * S + Y * r * S, (z0 + Z * r * 0.4).astype('float32'), duz.astype('float32'), A3(0, 0, 0), c.astype('float32'))
    # Metal başlık, halka, ip
    w, h = r * 0.27, r * 0.24; ty = y - r - h * 0.55; U, V = np.meshgrid(np.linspace(-1, 1, int(w * S * 3)), np.linspace(0, 1, int(h * S * 2)))
    nz = np.sqrt(np.clip(1 - U * U, 0, 1)); oluk = 0.35 * np.sin(np.arcsin(U) * 18); Nc = birim(np.dstack([U + oluk * nz, np.full_like(U, -0.12), nz + 0.05])); Rc = 2 * Nc[..., 2:] * Nc - A3(0, 0, 1)
    cc = A3(1.0, 0.72, 0.34) * (0.05 + ortam(Rc, 0.22) * 1.1) * (0.6 + 0.4 * nz[..., None]) * (1 - 0.55 * yumusak(0.75, 1, V)[..., None])
    tp.bas((x + U * w * (0.9 + 0.1 * V)) * S, (ty + V * h + 0.10 * h * nz) * S, (z0 + nz * w).astype('float32'), A3(0, 0, 1), A3(0, 0, 0), cc.astype('float32'))
    f, q = np.meshgrid(np.linspace(0, 2 * np.pi, 160), np.linspace(-1, 1, 7)); hr = max(1.7, r * 0.10)
    tp.bas((x + np.cos(f) * (hr + q * 0.42)) * S, (ty - hr * 0.7 + np.sin(f) * (hr + q * 0.42)) * S, np.full(f.shape, z0 + 1, 'float32'), A3(0, 0, 1), A3(0, 0, 0), (A3(0.80, 0.52, 0.22) * (0.25 + 0.75 * np.sqrt(1 - q * q) * (0.6 - 0.4 * np.sin(f + 0.6)))[..., None]).astype('float32'))
    return ty - hr * 1.6


def ip(tp, x, y0, y1, z):
    Y, q = np.meshgrid(np.arange(y0, y1, 0.2), np.linspace(-1, 1, 3))
    tp.bas((x + q * 0.30) * S, Y * S, np.full(Y.shape, z, 'float32'), A3(0, 0, 1), A3(0, 0, 0), (A3(0.42, 0.29, 0.14) * (0.7 + 0.3 * np.sin(Y * 5))[..., None]).astype('float32'))


def kablo(tp, lambalar):
    """Lambaları bağlayan ince koyu kablo; iğnelerin arasında yer yer kaybolur."""
    q = np.array([(a, b - 3.5, 10) for a, b, _ in lambalar], float); t = np.linspace(0, len(q) - 1.001, 4000); i = t.astype(int); f = (t - i)[:, None]
    p = q[i] * (1 - f) + q[i + 1] * f; p[:, 1] += 10 * np.sin(np.pi * f[:, 0]); p[:, 2] += 5 * np.cos(2 * np.pi * f[:, 0]) - 3
    u = np.linspace(-1, 1, 7)[None, :, None]; N = A3(0, 1, 0) * u + A3(0, 0, 1) * np.sqrt(1 - u * u); P = p[:, None] + A3(0.15, 0.55, 0) * u
    tp.bas(P[..., 0] * S, P[..., 1] * S, P[..., 2].astype('float32'), N.astype('float32'), A3(0.018, 0.034, 0.022))


def aksam_dali(px, guc=0.25, lamba=0.34):
    """Dal, arkasındaki karanlık ekrana uyar: yaprak ve kar koyulaşıp maviye döner, toplar biraz canlı kalır, lambalar kısılır ama sıcak kalır."""
    d = dogrusal(px[..., :3]); r, g, b = d[..., 0], d[..., 1], d[..., 2]; Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    kisit = lambda v: np.clip(v, 0, 1)[..., None]
    sicak = kisit((np.minimum(r, g) - b * 1.9) * 3.2) * kisit((Y - 0.18) * 3)
    top = np.maximum(kisit((r - np.maximum(g, b) * 2.2) * 4), kisit((r - g * 1.18) * 9) * kisit((g - b * 1.5) * 9))
    kar = kisit((np.minimum(np.minimum(r, g), b) - 0.22) * 5)
    bas = (1.15 * guc / (1 + 0.45 * Y))[..., None]
    dal = d * bas * A3(0.90, 1.0, 1.06)
    dal = dal * (1 - kar) + dal * A3(0.736, 0.846, 1.03) * kar
    son = dal * (1 - top) + d * bas * 1.55 * top
    son = son * (1 - sicak) + d * lamba * A3(1.0, 0.86, 0.62) * sicak
    return np.dstack([srgb(son), px[..., 3]])


def ciz(ad):
    o = TARIF[ad]; c = Cizim(o); W, H = c.W, c.H; lam = o['lamba']
    ark = Tampon(W, H)
    for p in o['arka']:
        for s, k in c.surgunler(p, 58):
            c.igneler(ark, s, 16 * k, 3.0)
    on, kure = Tampon(W, H), []
    for p in o['on']:
        for s, k in c.surgunler(p, 58):
            c.igneler(on, s, 15.5 * k, 4.4); kure.append(c.kar_topla(s, 0.33))
    for t in o['tel']:
        kablo(on, [lam[i] for i in t])
    im0, a0, _ = c.isikla(ark, [(x, y, k * 0.8) for x, y, k in lam], arka=True)
    bul = [gaussian_filter(im0[..., i] * a0, 1.0 * S) for i in range(3)]; a0b = gaussian_filter(a0, 1.0 * S); im0 = np.dstack(bul) / np.maximum(a0b, 1e-4)[..., None]
    im1, a1, z1 = c.isikla(on, lam, c.kar_yuzu(np.concatenate(kure)))
    im0 *= (1 - 0.62 * gaussian_filter(np.roll(a1, (5 * S, 2 * S), (0, 1)), 3.5 * S))[..., None]
    a = a1 + a0b * (1 - a1); im = (im1 * a1[..., None] + im0 * (a0b * (1 - a1))[..., None]) / np.maximum(a, 1e-4)[..., None]
    # Süsler: ip dalın arkasından iner, küre öndedir
    for x, y, r, iy, tur in o['sus']:
        t = Tampon(W, H); ust = sus(t, x, y, r, tur, 60); ip(t, x, iy, ust + 0.6, 20); te, tz = t.kare('e'), t.kare('z')
        m = (tz > UZAK) & ((tz > 30) | (z1 < 17)); im[m] = te[m]; a = np.where(m, 1, a)
    # Sönük lamba: küçük ampul ve dar parıltı; büyük hale ayrı görseldir
    Y, X = (np.mgrid[:H, :W] + 0.5) / S
    ek, sk = np.zeros((H, W)), np.zeros((H, W))
    for x, y, k in lam:
        d = np.hypot(X - x, Y - y); ek += k * (0.55 * np.exp(-(d / 2.6) ** 2) + 0.16 * np.exp(-(d / 6.5) ** 2)); sk = np.maximum(sk, np.exp(-(np.hypot((X - x) / 1.5, (Y - y) / 1.9)) ** 4) * (0.55 + 0.45 * k))
    im = 1 - np.exp(-1.25 * im); isik = A3(1.0, 0.60, 0.24) * 1.5; ag = np.clip(ek, 0, 1); yeni = a + ag * (1 - a)
    im = (im * a[..., None] + isik * ek[..., None]) / np.maximum(yeni, 1e-4)[..., None]; a = yeni
    im = im * (1 - sk[..., None]) + A3(1.0, 0.86, 0.58) * sk[..., None]; a = np.maximum(a, sk)
    yaz(ad + '.png', aksam_dali(kucult(srgb(im), a, S)), 256)


if __name__ == '__main__':
    for ad in sys.argv[1:] or TARIF:
        ciz(ad)
