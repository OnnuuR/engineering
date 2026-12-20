import { FLUIDS } from './fluids';

/**
 * Joukowski kanadı çevresinde iki boyutlu, sıkıştırılamaz, sürtünmesiz, dönümsüz (potansiyel) akış.
 * DOM'dan bağımsızdır; her işlev saftır (aynı girdi, aynı çıktı; rastgelelik yok).
 *
 * Dönüşüm düzleminde (ζ) merkezi ζc = −m + i·n, yarıçapı a = |1 − ζc| olan daire, firar kenarına
 * karşılık gelen ζ = 1 noktasından geçer. z = ζ + 1/ζ daireyi kanada götürür: m kalınlığı, n kamburluğu
 * verir. Bu "ham" düzlemde veter yataydır, serbest akım V hızıyla α hücum açısında gelir:
 *
 *   w(ζ) = V[(ζ − ζc)e^{−iα} + a²e^{iα}/(ζ − ζc)] + (iΓ/2π)·ln(ζ − ζc)
 *
 * Kutta koşulu (firar kenarında hız sonlu): dw/dζ = 0, ζ = 1'de  ⇒  Γ = 4πaV·sin(α + β),
 * β = atan(n/(1 + m)); sıfır taşıma açısı −β. Kutta-Joukowski: L′ = ρVΓ (açıklığın metresi başına).
 *
 * Sahne koordinatları: uzunluklar veter (c) ile, hızlar V ile boyutsuz; hücum kenarı orijinde, akış
 * +x yönünde yatay, kanat burnu yukarı α kadar dönük. Zaman V·t/c birimindedir.
 */

export type ProfileId = 'cambered' | 'symmetric' | 'inverted';
export const PROFILE_IDS: readonly ProfileId[] = ['cambered', 'symmetric', 'inverted'];

export interface Profile {
  readonly id: ProfileId;
  /** Kalınlık parametresi m (ζ birimleri) */
  readonly m: number;
  /** Kamburluk parametresi n; sırtüstü kanat kamburlunun aynasıdır (−n) */
  readonly n: number;
}

/** m = 0,1: kalınlık veterin yaklaşık %11,8'i. n, kamburlu kanadın sıfır taşıma açısını tam −4° yapar. */
const M = 0.1;
const ZERO_LIFT_DEG = 4;
const N_CAMBER = (1 + M) * Math.tan((ZERO_LIFT_DEG * Math.PI) / 180);
export const PROFILES: Readonly<Record<ProfileId, Profile>> = {
  cambered: { id: 'cambered', m: M, n: N_CAMBER },
  symmetric: { id: 'symmetric', m: M, n: 0 },
  inverted: { id: 'inverted', m: M, n: -N_CAMBER },
};

/** Tünelin sabitleri: hava (deponun değerleri: ρ 1,2 kg/m³, ses hızı 343 m/s), 30 m/s, 1 m veter. */
export const AIR = FLUIDS.air;
export const SPEED = 30;
export const CHORD = 1;
/** Dinamik basınç ½ρV² [Pa]: 540 Pa */
export const DYNAMIC_PRESSURE = 0.5 * AIR.density * SPEED * SPEED;

export const rad = (deg: number): number => (deg * Math.PI) / 180;

// ------------------------------------------------------------------ karmaşık sayılar

export type C = [number, number];
const add = (p: C, q: C): C => [p[0] + q[0], p[1] + q[1]];
const mul = (p: C, q: C): C => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const div = (p: C, q: C): C => {
  const d = q[0] * q[0] + q[1] * q[1];
  return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d];
};
const csqrt = ([x, y]: C): C => {
  const r = Math.hypot(x, y);
  return [Math.sqrt((r + x) / 2), Math.sign(y || 1) * Math.sqrt(Math.max(0, (r - x) / 2))];
};
const joukowski = (zeta: C): C => add(zeta, div([1, 0], zeta));

// ------------------------------------------------------------------ geometri

export interface Geometry {
  readonly profile: Profile;
  /** Dairenin merkezi ζc ve yarıçapı a */
  readonly center: C;
  readonly a: number;
  /** Sıfır taşıma açısının eksisi β [rad] */
  readonly beta: number;
  /** Hücum kenarının (kanadın en soldaki noktası) daire açısı ve ham x'i */
  readonly thetaLe: number;
  readonly xLe: number;
  /** Ham düzlemde veter: firar kenarı z = 2'den hücum kenarına */
  readonly chordRaw: number;
}

const circlePoint = (center: C, a: number, th: number): C => [center[0] + a * Math.cos(th), center[1] + a * Math.sin(th)];

const geometryCache = new Map<ProfileId, Geometry>();

export function geometry(id: ProfileId): Geometry {
  const hit = geometryCache.get(id);
  if (hit) return hit;
  const profile = PROFILES[id];
  const center: C = [-profile.m, profile.n];
  const a = Math.hypot(1 + profile.m, profile.n);
  const beta = Math.atan2(profile.n, 1 + profile.m);
  // Hücum kenarı: kanadın en soldaki noktası, yani x(θ)'nın burun çevresindeki tek durağan noktası.
  // dz/dθ = (1 − 1/ζ²)·i·a·e^{iθ}; gerçel kısmının işaret değiştirdiği yer ikiye bölmeyle (makine duyarlılığı).
  const dxAt = (th: number): number => {
    const zeta = circlePoint(center, a, th);
    const inv2 = div([1, 0], mul(zeta, zeta));
    return mul([1 - inv2[0], -inv2[1]], [-a * Math.sin(th), a * Math.cos(th)])[0];
  };
  let lo = Math.PI / 2;
  let hi = (3 * Math.PI) / 2;
  for (let i = 0; i < 200 && hi - lo > 1e-15; i++) {
    const mid = (lo + hi) / 2;
    if (dxAt(mid) < 0) lo = mid;
    else hi = mid;
  }
  const thetaLe = (lo + hi) / 2;
  const xAt = (th: number) => joukowski(circlePoint(center, a, th))[0];
  const xLe = xAt(thetaLe);
  const g: Geometry = { profile, center, a, beta, thetaLe, xLe, chordRaw: 2 - xLe };
  geometryCache.set(id, g);
  return g;
}

/** En büyük kalınlık / veter (dikey kesitlerde üst ile alt yüzey arası). */
export function thicknessRatio(id: ProfileId, samples = 4000): number {
  const g = geometry(id);
  const pts: C[] = [];
  for (let k = 0; k < samples; k++) pts.push(joukowski(circlePoint(g.center, g.a, (2 * Math.PI * k) / samples)));
  let best = 0;
  for (let i = 1; i < 200; i++) {
    const x = g.xLe + (g.chordRaw * i) / 200;
    const ys: number[] = [];
    for (let k = 0; k < samples; k++) {
      const p = pts[k]!;
      const q = pts[(k + 1) % samples]!;
      if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) ys.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]));
    }
    if (ys.length >= 2) best = Math.max(best, Math.max(...ys) - Math.min(...ys));
  }
  return best / g.chordRaw;
}

// ------------------------------------------------------------------ dolaşım ve taşıma

/** Kutta koşulunun dolaşımı, ham birimlerde (V = 1, b = 1). */
const circulationRaw = (g: Geometry, alpha: number): number => 4 * Math.PI * g.a * Math.sin(alpha + g.beta);

/** Taşıma katsayısı c_l = 2Γ/(Vc) = 8πa·sin(α + β)/c. */
export function liftCoefficient(id: ProfileId, alphaDeg: number): number {
  const g = geometry(id);
  return (2 * circulationRaw(g, rad(alphaDeg))) / g.chordRaw;
}

/** Dolaşım Γ [m²/s]: c_l·V·c/2. */
export const circulation = (id: ProfileId, alphaDeg: number): number => (liftCoefficient(id, alphaDeg) * SPEED * CHORD) / 2;

/** Taşıma L′ = ρV∞Γ [N/m]. */
export const liftPerSpan = (id: ProfileId, alphaDeg: number): number => AIR.density * SPEED * circulation(id, alphaDeg);

// ------------------------------------------------------------------ yüzey: hız, basınç, uzunluk

/** Daire açısı θ'daki yüzey noktası (ham düzlem) ve oradaki hız / V (Kutta koşuluyla; firar kenarında limit). */
function surfaceSample(g: Geometry, alpha: number, th: number): { z: C; speed: number } {
  const zeta = circlePoint(g.center, g.a, th);
  const inv2 = div([1, 0], mul(zeta, zeta));
  const jac = Math.hypot(1 - inv2[0], -inv2[1]);
  // |dw/dζ| = 2V|sin(θ − α) + sin(α + β)| dairenin üzerinde
  return { z: joukowski(zeta), speed: (2 * Math.abs(Math.sin(th - alpha) + Math.sin(alpha + g.beta))) / jac };
}

/**
 * Yüzey basıncının kapalı eğri integrali (dış normal, −∮p·n ds), serbest akıma dik ve paralel
 * bileşenler: taşıma ve sürükleme katsayıları. Kutta-Joukowski'nin bağımsız sınaması (sürükleme 0).
 */
export function pressureForce(id: ProfileId, alphaDeg: number, samples = 4000): { cl: number; cd: number } {
  const g = geometry(id);
  const alpha = rad(alphaDeg);
  const pts: C[] = [];
  for (let k = 0; k <= samples; k++) pts.push(joukowski(circlePoint(g.center, g.a, -g.beta + (2 * Math.PI * k) / samples)));
  let fx = 0;
  let fy = 0;
  for (let k = 0; k < samples; k++) {
    // Parçanın ortasındaki basınç; parça dairenin saat yönü tersine dolaşılır, dış normal (dy, −dx).
    const mid = surfaceSample(g, alpha, -g.beta + (2 * Math.PI * (k + 0.5)) / samples);
    const cp = 1 - mid.speed ** 2;
    const dx = pts[k + 1]![0] - pts[k]![0];
    const dy = pts[k + 1]![1] - pts[k]![1];
    fx -= cp * dy;
    fy -= cp * -dx;
  }
  // Ham düzlemde serbest akım (cos α, sin α) yönünde; taşıma ona dik (−sin α, cos α).
  const lift = -fx * Math.sin(alpha) + fy * Math.cos(alpha);
  const drag = fx * Math.cos(alpha) + fy * Math.sin(alpha);
  return { cl: lift / g.chordRaw, cd: drag / g.chordRaw };
}

const peakMemo = new Map<string, number>();

/** Yüzeydeki en büyük hız / V (Mach denetimi). */
export function peakSpeedRatio(id: ProfileId, alphaDeg: number, samples = 7200): number {
  const key = `${id}|${alphaDeg}|${samples}`;
  let v = peakMemo.get(key);
  if (v === undefined) {
    const g = geometry(id);
    v = 0;
    for (let k = 0; k < samples; k++) v = Math.max(v, surfaceSample(g, rad(alphaDeg), (2 * Math.PI * (k + 0.5)) / samples).speed);
    peakMemo.set(key, v);
  }
  return v;
}

/** Yüzeydeki en büyük Mach sayısı. */
export const peakMach = (id: ProfileId, alphaDeg: number): number => (peakSpeedRatio(id, alphaDeg) * SPEED) / AIR.soundSpeed;

/**
 * Üst yüzey boyunca hız / V, hücum kenarından firar kenarına: her örnekte veter boyunca konum (x/c, hücum
 * kenarından) ve hız. Firar kenarının kendisi (0/0 limiti) örneklenmez.
 */
export function upperSurfaceSpeeds(id: ProfileId, alphaDeg: number, samples = 400): Array<{ x: number; speed: number }> {
  const g = geometry(id);
  const out: Array<{ x: number; speed: number }> = [];
  for (let k = 0; k < samples; k++) {
    const th = g.thetaLe + ((-g.beta - g.thetaLe) * k) / samples;
    const { z, speed } = surfaceSample(g, rad(alphaDeg), th);
    out.push({ x: (z[0] - g.xLe) / g.chordRaw, speed });
  }
  return out;
}

/**
 * Üst ve alt yüzeyin uzunluğu (veter birimi): firar kenarından (θ = −β) hücum kenarına iki yandan,
 * yay uzunluğu öğesi |dz/dζ|·a·dθ'nın Simpson integraliyle. Yüzey düzgün olduğundan küçük `n` de
 * aynı sonuca yakınsar.
 */
export function surfaceLengths(id: ProfileId, n = 2000): { upper: number; lower: number } {
  const g = geometry(id);
  const ds = (th: number) => {
    const zeta = circlePoint(g.center, g.a, th);
    const inv2 = div([1, 0], mul(zeta, zeta));
    return Math.hypot(1 - inv2[0], -inv2[1]) * g.a;
  };
  const simpson = (from: number, to: number): number => {
    const m = n % 2 === 0 ? n : n + 1;
    const h = (to - from) / m;
    let sum = ds(from) + ds(to);
    for (let k = 1; k < m; k++) sum += (k % 2 ? 4 : 2) * ds(from + k * h);
    return (Math.abs(h) * sum) / 3;
  };
  return { upper: simpson(-g.beta, g.thetaLe) / g.chordRaw, lower: simpson(g.thetaLe, 2 * Math.PI - g.beta) / g.chordRaw };
}

/** Yol oranı s_üst / s_alt. */
export function pathRatio(id: ProfileId, n = 2000): number {
  const { upper, lower } = surfaceLengths(id, n);
  return upper / lower;
}

const etMemo = new Map<ProfileId, number>();

/**
 * Eşit geçiş süresi "kuramı" (NASA'nın Incorrect Lift Theory #1) bu kanatta: iki yandan aynı anda
 * varmak için kısa yoldan V, uzun yoldan V·(uzun/kısa) hızla gidilir; hız farkı Bernoulli ile basınca,
 * veterle çarpılınca taşımaya çevrilir: c_l = (uzun/kısa)² − 1, işareti uzun yolun bulunduğu yandan
 * (üstteyse yukarı). Tanım ayna simetriktir: sırtüstü kanadınki kamburlununkinin eksisidir. Hücum
 * açısına bağlı değildir; simetrik kanatta sıfırdır.
 */
export function equalTransitLiftCoefficient(id: ProfileId): number {
  let v = etMemo.get(id);
  if (v === undefined) {
    const { upper, lower } = surfaceLengths(id);
    const long = Math.max(upper, lower);
    const short = Math.min(upper, lower);
    v = Math.sign(upper - lower) * ((long / short) ** 2 - 1);
    etMemo.set(id, v);
  }
  return v;
}

// ------------------------------------------------------------------ firar kenarına varış farkı

const gapMemo = new Map<string, number>();

/**
 * Yüzeye yapışık iki zerrenin firar kenarına varış farkı (alt − üst; artı: üstteki önce varır),
 * V·Δt/c birimi: bölen akım çizgisinin iki yanından bırakılan zerre çiftinin yüzeye yaklaşma limiti.
 * Hücum kenarındaki durma noktasında iki yolun süresi de logaritmik olarak sonsuza gider; iki yanda
 * aynı ε kesmesiyle farkları sonludur ve ε'dan bağımsızdır (birim testi). Daire üzerinde
 * ds/|u| = |dz/dζ|²·a·dθ / |dw/dζ|, |dw/dζ| = 2V|sin(θ − α) + sin(α + β)|.
 */
export function surfaceArrivalGap(id: ProfileId, alphaDeg: number, samples = 20000, eps = 1e-4): number {
  const key = `${id}|${alphaDeg}|${samples}|${eps}`;
  let v = gapMemo.get(key);
  if (v === undefined) {
    v = surfaceArrivalGapRaw(geometry(id), rad(alphaDeg), samples, eps);
    gapMemo.set(key, v);
  }
  return v;
}

function surfaceArrivalGapRaw(g: Geometry, alpha: number, samples: number, eps: number): number {
  const sab = Math.sin(alpha + g.beta);
  // Ön durma noktası: sin(θ − α) = −sin(α + β)  ⇒  θs = π + 2α + β
  const ths = Math.PI + 2 * alpha + g.beta;
  const integrand = (th: number): number => {
    const zeta = circlePoint(g.center, g.a, th);
    const inv2 = div([1, 0], mul(zeta, zeta));
    const j2 = (1 - inv2[0]) ** 2 + inv2[1] ** 2;
    return (j2 * g.a) / (2 * Math.abs(Math.sin(th - alpha) + sab));
  };
  // Tekil uca logaritmik ölçekte yaklaşan orta nokta kuralı: u = ln|θ − θs|, ε'da kesilir.
  const integrate = (from: number, to: number): number => {
    const sign = Math.sign(to - from);
    const u0 = Math.log(Math.abs(to - from));
    const u1 = Math.log(eps);
    let sum = 0;
    for (let k = 0; k < samples; k++) {
      const d = Math.exp(u0 + ((k + 0.5) * (u1 - u0)) / samples);
      sum += integrand(to - sign * d) * d;
    }
    return (sum * Math.abs(u1 - u0)) / samples;
  };
  const upper = integrate(-g.beta, ths);
  const lower = integrate(2 * Math.PI - g.beta, ths);
  return (lower - upper) / g.chordRaw;
}

/** Varış farkı [ms] (artı: üstteki önce). */
export const arrivalGapMs = (id: ProfileId, alphaDeg: number): number =>
  ((surfaceArrivalGap(id, alphaDeg) * CHORD) / SPEED) * 1000;

/**
 * Uzak alandaki kopukluk (çok uzaktan bırakılıp çok uzakta ölçülen zerre çifti): Γ/(V·c) = c_l/2,
 * V·Δt/c birimi. Yüzeye yakın fark bundan küçüktür.
 */
export const farArrivalGap = (id: ProfileId, alphaDeg: number): number => liftCoefficient(id, alphaDeg) / 2;

// ------------------------------------------------------------------ akış alanı

/** Sahne koordinatlarında akış alanı: hız / V ve akım fonksiyonu. Gövdenin içi için hız `null`. */
export interface Field {
  readonly id: ProfileId;
  readonly alphaDeg: number;
  readonly geometry: Geometry;
  velocity(x: number, y: number): C | null;
  /** Akım fonksiyonu ψ/(V·c) */
  stream(x: number, y: number): number;
  /** Ön durma noktasından geçen (bölen) akım çizgisinin ψ değeri */
  readonly psiDivide: number;
  /** Kanadın ana hattı: firar kenarından başlayıp üst yüzey, hücum kenarı, alt yüzey */
  outline(samples: number): C[];
  /** Firar kenarı */
  readonly te: C;
}

export function field(id: ProfileId, alphaDeg: number): Field {
  const g = geometry(id);
  const alpha = rad(alphaDeg);
  const s = g.chordRaw;
  const zc = g.center;
  const gam = circulationRaw(g, alpha);
  const eMinus: C = [Math.cos(alpha), -Math.sin(alpha)];
  const ePlus: C = [Math.cos(alpha), Math.sin(alpha)];
  const a2 = g.a * g.a;
  // Ham düzlemde akış e^{iα} yönünde gelir; sahneye dönmek için e^{−iα} ile çarpılır (burun yukarı).
  const toScene = (z: C): C => mul([(z[0] - g.xLe) / s, z[1] / s], eMinus);
  const toRaw = (p: C): C => {
    const q = mul(p, ePlus);
    return [q[0] * s + g.xLe, q[1] * s];
  };
  // Ters dönüşüm: ζ² − zζ + 1 = 0'ın dairenin dışındaki kökü; iki kök de içerideyse nokta kanadın içindedir.
  const invert = (z: C): { zeta: C; inside: boolean } => {
    const disc = csqrt([z[0] * z[0] - z[1] * z[1] - 4, 2 * z[0] * z[1]]);
    const r1: C = [(z[0] + disc[0]) / 2, (z[1] + disc[1]) / 2];
    const r2: C = [(z[0] - disc[0]) / 2, (z[1] - disc[1]) / 2];
    const d1 = Math.hypot(r1[0] - zc[0], r1[1] - zc[1]);
    const d2 = Math.hypot(r2[0] - zc[0], r2[1] - zc[1]);
    return { zeta: d1 >= d2 ? r1 : r2, inside: Math.max(d1, d2) < g.a };
  };
  // ψ = Im w = Im[(ζ′e^{−iα} + a²e^{iα}/ζ′)] + (Γ/2π)·ln|ζ′|, ζ′ = ζ − ζc
  const psiOfZeta = (zeta: C): number => {
    const zp: C = [zeta[0] - zc[0], zeta[1] - zc[1]];
    return mul(zp, eMinus)[1] + div([a2 * ePlus[0], a2 * ePlus[1]], zp)[1] + (gam / (2 * Math.PI)) * Math.log(Math.hypot(zp[0], zp[1]));
  };
  const psiDivide = psiOfZeta(circlePoint(zc, g.a, Math.PI + 2 * alpha + g.beta)) / s;
  return {
    id,
    alphaDeg,
    geometry: g,
    te: toScene([2, 0]),
    psiDivide,
    stream(x, y) {
      return psiOfZeta(invert(toRaw([x, y])).zeta) / s;
    },
    velocity(x, y) {
      const { zeta, inside } = invert(toRaw([x, y]));
      if (inside) return null;
      const zp: C = [zeta[0] - zc[0], zeta[1] - zc[1]];
      // dw/dζ = e^{−iα} − a²e^{iα}/ζ′² + iΓ/(2πζ′); dz/dζ = 1 − 1/ζ²; u − iv = (dw/dζ)/(dz/dζ)
      const t1 = div([a2 * ePlus[0], a2 * ePlus[1]], mul(zp, zp));
      const t2 = div([0, gam / (2 * Math.PI)], zp);
      const dw: C = [eMinus[0] - t1[0] + t2[0], eMinus[1] - t1[1] + t2[1]];
      const inv2 = div([1, 0], mul(zeta, zeta));
      const conjVel = div(dw, [1 - inv2[0], -inv2[1]]);
      return mul([conjVel[0], -conjVel[1]], eMinus);
    },
    outline(samples) {
      const out: C[] = [];
      for (let k = 0; k <= samples; k++) out.push(toScene(joukowski(circlePoint(zc, g.a, -g.beta + (2 * Math.PI * k) / samples))));
      return out;
    },
  };
}

// ------------------------------------------------------------------ zerre taşıma

/** Adımın en çok kaç kez yarılanabileceği (gövdeye yaklaşan zerre için). */
const MAX_HALVINGS = 12;

function rk4(f: Field, p: C, dt: number): C | null {
  const v1 = f.velocity(p[0], p[1]);
  if (!v1) return null;
  const v2 = f.velocity(p[0] + (dt / 2) * v1[0], p[1] + (dt / 2) * v1[1]);
  if (!v2) return null;
  const v3 = f.velocity(p[0] + (dt / 2) * v2[0], p[1] + (dt / 2) * v2[1]);
  if (!v3) return null;
  const v4 = f.velocity(p[0] + dt * v3[0], p[1] + dt * v3[1]);
  if (!v4) return null;
  const q: C = [p[0] + (dt / 6) * (v1[0] + 2 * v2[0] + 2 * v3[0] + v4[0]), p[1] + (dt / 6) * (v1[1] + 2 * v2[1] + 2 * v3[1] + v4[1])];
  return f.velocity(q[0], q[1]) ? q : null;
}

/**
 * Zerreyi dt kadar taşır (RK4). Bir ara nokta ya da sonuç gövdenin içine düşerse adım yarılanıp iki
 * yarım adım atılır (en çok `MAX_HALVINGS` kez): zerre gövdeye girmez ve burunda takılmaz. Yine de
 * olmazsa zerre yerinde kalır (birim testi 63 durumda bunun hiç olmadığını sınar).
 */
export function advect(f: Field, p: C, dt: number, depth = 0): C {
  const q = rk4(f, p, dt);
  if (q) return q;
  if (depth >= MAX_HALVINGS) return p;
  return advect(f, advect(f, p, dt / 2, depth + 1), dt / 2, depth + 1);
}

/** Duman darbesinin ve akım çizgilerinin bırakıldığı dikey çizgi (hücum kenarının 1,2 veter önü). */
export const RELEASE_X = -1.2;

/** Bölen akım çizgisinin RELEASE_X'teki y'si: ψ(X, y) = ψ_bölen (ψ dikey çizgide y ile artar). */
export function divideY(f: Field): number {
  let lo = -1;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f.stream(RELEASE_X, mid) > f.psiDivide) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Bölen akım çizgisinin δ üstünden ve altından bırakılan iki zerrenin firar kenarının x'ini geçiş
 * zamanı farkı (alt − üst), V·Δt/c birimi. δ → 0'da `surfaceArrivalGap`'e yakınsar (birim testi).
 */
export function pairArrivalGap(f: Field, delta: number, dt = 0.002): number {
  const yd = divideY(f);
  const xLine = f.te[0];
  const time = (y: number): number => {
    let p: C = [RELEASE_X, y];
    for (let k = 0; k < 1_000_000; k++) {
      const q = advect(f, p, dt);
      if (q[0] >= xLine) return (k + (xLine - p[0]) / (q[0] - p[0])) * dt;
      p = q;
    }
    return Number.NaN;
  };
  return time(yd - delta) - time(yd + delta);
}

/** Duman darbesinin biçimi: zerre sayısı (bölen çizgide zerre yok), yarı boy (veter), zaman adımı (c/V), en çok adım. */
export interface SmokeOptions {
  count: number;
  half: number;
  dt: number;
  maxSteps: number;
}
export const SMOKE: Readonly<SmokeOptions> = { count: 50, half: 0.9, dt: 0.0125, maxSteps: 600 };
/** Bölen akım çizgisine en yakın zerrenin uzaklığı (veter) */
export const SMOKE_NEAREST = 0.004;
/** Kahraman karesi: iki yüzey zerresinden geride kalanı firar kenarını bu kadar (veter) geçtiği an. */
export const HERO_DX = 0.02;

export interface Smoke {
  /** Zerrelerin başlangıç y'leri (RELEASE_X'te), aşağıdan yukarı */
  readonly y0: readonly number[];
  /** Bölen akım çizgisinin başlangıç y'si: altındakiler kanadın altından geçer */
  readonly yDivide: number;
  /** positions[k][j]: j. zerrenin k·dt anındaki konumu */
  readonly positions: readonly (readonly C[])[];
  readonly dt: number;
  /** Bölen çizginin hemen üstündeki zerrenin sırası (hemen altındaki `iUpper − 1`) */
  readonly iUpper: number;
  /** Kahraman adımı: iki yüzey zerresinden geride kalanı firar kenarını `HERO_DX` geçmiş */
  readonly heroStep: number;
}

/** Başlangıç y'leri: bölen çizginin iki yanında, kanada yakın sık (karesel aralık). */
function smokeStart(yd: number, count: number, half: number): number[] {
  const side = count / 2;
  const y0: number[] = [];
  for (let j = 1; j <= side; j++) {
    const u = j / side;
    const d = Math.max(half * u * u, SMOKE_NEAREST);
    y0.push(yd - d, yd + d);
  }
  return y0.sort((p, q) => p - q);
}

/**
 * Duman darbesinin parça parça hesabı (saf, belirlenimli): `advance(n)` en çok n adım taşır ve iş
 * bitince `true` döner. Görünüm bunu boşta kalınan anlarda küçük parçalarla ilerletir; hesaplanmamış
 * bir durum istenirse `result()` işi bir kerede bitirir. Darbe kahraman adımında durur.
 */
export interface SmokeJob {
  advance(steps: number): boolean;
  readonly done: boolean;
  result(): Smoke;
}

export function smokeJob(f: Field, opts: Partial<SmokeOptions> = {}): SmokeJob {
  const { count, half, dt, maxSteps } = { ...SMOKE, ...opts };
  const yDivide = divideY(f);
  const y0 = smokeStart(yDivide, count, half);
  const iUpper = y0.findIndex((y) => y > yDivide);
  const positions: C[][] = [y0.map((y) => [RELEASE_X, y] as C)];
  const target = f.te[0] + HERO_DX;
  let done = false;
  const job: SmokeJob = {
    get done() {
      return done;
    },
    advance(n) {
      for (let i = 0; i < n && !done; i++) {
        const next = positions.at(-1)!.map((p) => advect(f, p, dt));
        positions.push(next);
        if (Math.min(next[iUpper]![0], next[iUpper - 1]![0]) >= target || positions.length > maxSteps) done = true;
      }
      return done;
    },
    result() {
      while (!done) job.advance(64);
      return { y0, yDivide, positions, dt, iUpper, heroStep: positions.length - 1 };
    },
  };
  return job;
}

/** Duman darbesini bir kerede hesaplar. */
export const smoke = (f: Field, opts: Partial<SmokeOptions> = {}): Smoke => smokeJob(f, opts).result();

/**
 * Soluk akım çizgileri (aşağı sapmayı gösterir): RELEASE_X'ten bırakılan zerrelerin yolu, iri adımla.
 * Gövdeye yaklaşan adım yarılanır (`advect`): hiçbir çizgi burunda takılmaz.
 */
export function streamlines(f: Field, ys: readonly number[], dt = 0.04, steps = 100): C[][] {
  return ys.map((y) => {
    const path: C[] = [[RELEASE_X, y]];
    for (let k = 0; k < steps; k++) path.push(advect(f, path.at(-1)!, dt));
    return path;
  });
}
