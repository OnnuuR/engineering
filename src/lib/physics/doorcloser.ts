/**
 * Sönümlü serbest titreşim: iki yana açılabilen, yaylı ve sönümleyicili bir kapı kanadı.
 *
 *   J·θ″ + c·θ′ + k·θ = 0,  θ(0) = θ₀, θ′(0) = 0
 *
 * θ kapının kapalı konumdan (denge) açıklığıdır; açıldığı yan artı, öbür yan eksidir. ωₙ = √(k/J) ve ζ = c/(2√(kJ));
 * öteleme yapan kütle-yayda J'nin yerini m alır (`physics/resonance.ts` ile aynı tanım). Sönüm momenti hızla
 * orantılıdır, kapı durgun bırakılır. Açılar derece, süreler saniye cinsindendir.
 */
export const RELEASE_ANGLE = 90;
/** Kapanmış sayılan açıklık [°]: kapı bu bandın içinde kaldığı andan sonra kapanmıştır. */
export const CLOSED_BAND = 5;

export interface Door {
  /** Sönüm oranı ζ */
  zeta: number;
  /** Doğal açısal frekans ωₙ [rad/s] */
  wn: number;
}

export type Regime = 'under' | 'critical' | 'over';

function check({ zeta, wn }: Door): void {
  if (!Number.isFinite(zeta) || zeta <= 0) throw new RangeError(`doorcloser: ζ > 0 olmalı (gelen: ${zeta})`);
  if (!Number.isFinite(wn) || wn <= 0) throw new RangeError(`doorcloser: ωₙ > 0 olmalı (gelen: ${wn})`);
}

/** Kritik sönüm c_kr = 2√(kJ) [N·m·s/rad]: salınımı tam bitiren sönümleyici katsayısı. */
export const criticalDamping = (k: number, inertia: number): number => 2 * Math.sqrt(k * inertia);

export const regimeOf = (zeta: number): Regime => (zeta < 1 ? 'under' : zeta === 1 ? 'critical' : 'over');

/** θ/θ₀; `s` boyutsuz zamandır (ωₙt). Biçim yalnızca ζ'ya bağlıdır. */
export function shapeAt(zeta: number, s: number): number {
  check({ zeta, wn: 1 });
  if (zeta === 1) return (1 + s) * Math.exp(-s);
  if (zeta < 1) {
    const root = Math.sqrt(1 - zeta * zeta);
    return Math.exp(-zeta * s) * (Math.cos(root * s) + (zeta / root) * Math.sin(root * s));
  }
  // İki gerçek kök; yavaş olan beklemeyi belirler. Çarpımları 1'dir: küçük kök fark alınmadan bulunur.
  const fast = zeta + Math.sqrt(zeta * zeta - 1);
  const slow = 1 / fast;
  return (fast * Math.exp(-slow * s) - slow * Math.exp(-fast * s)) / (fast - slow);
}

/** Bırakıldıktan `t` saniye sonra kapının açıklığı θ [°] */
export function angleAt(door: Door, t: number): number {
  check(door);
  if (!Number.isFinite(t) || t < 0) throw new RangeError(`doorcloser: t ≥ 0 olmalı (gelen: ${t})`);
  return RELEASE_ANGLE * shapeAt(door.zeta, door.wn * t);
}

/** Sönümlü açısal frekans ω_d = ωₙ√(1 − ζ²) [rad/s]; ζ ≥ 1 ise salınım yoktur (`null`). */
export function dampedAngular(door: Door): number | null {
  check(door);
  return door.zeta < 1 ? door.wn * Math.sqrt(1 - door.zeta * door.zeta) : null;
}

/** Aynı yandaki art arda iki tepe arasındaki süre 2π/ω_d [s]; ζ ≥ 1 ise `null` */
export function swingTime(door: Door): number | null {
  const omega = dampedAngular(door);
  return omega === null ? null : (2 * Math.PI) / omega;
}

/** Yarım salınımda tepenin küçülme oranı e^(−πζ/√(1−ζ²)); ζ ≥ 1 ise 0 */
const halfSwingRatio = (zeta: number): number => (zeta < 1 ? Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)) : 0);

/** Öbür yana taşma [°]: kapının öbür yanda en çok açıldığı açı. ζ ≥ 1 ise kapı öbür yana geçmez (0). */
export function overswing(zeta: number): number {
  check({ zeta, wn: 1 });
  return RELEASE_ANGLE * halfSwingRatio(zeta);
}

/** Aynı yandaki bir tepenin öncekine oranı e^(−2πζ/√(1−ζ²)); ζ ≥ 1 ise tepe yoktur (`null`). */
export function peakRatio(zeta: number): number | null {
  check({ zeta, wn: 1 });
  return zeta < 1 ? halfSwingRatio(zeta) ** 2 : null;
}

/** Art arda iki tepenin oranından (küçük/büyük) sönüm oranı: logaritmik azalmanın tersi */
export function dampingFromPeaks(ratio: number): number {
  const decrement = -Math.log(ratio);
  return decrement / Math.hypot(2 * Math.PI, decrement);
}

/** `falls` işlevinin [from, to] aralığında `level` düzeyine indiği yer: aralıkta tek yönlü azalır. */
function bisect(falls: (s: number) => number, from: number, to: number, level: number): number {
  let [low, high] = [from, to];
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (falls(mid) > level) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Kapanma süresi [s]: kapının ±5° bandına son girişi. ζ ≥ 1'de açıklık hep azalır, giriş tektir. ζ < 1'de bandı aşan
 * son tepeden sonraki yarım salınımda aranır: orada açıklık bir sonraki (bandın içindeki) tepeye dek tek yönlüdür.
 */
export function closingTime(door: Door): number {
  check(door);
  const { zeta, wn } = door;
  const level = CLOSED_BAND / RELEASE_ANGLE;
  if (zeta >= 1) {
    let end = 4;
    while (shapeAt(zeta, end) > level) end *= 2;
    return bisect((s) => shapeAt(zeta, s), 0, end, level) / wn;
  }
  const half = Math.PI / Math.sqrt(1 - zeta * zeta);
  const last = Math.ceil(Math.log(level) / Math.log(halfSwingRatio(zeta))) - 1;
  const side = last % 2 === 0 ? 1 : -1;
  return bisect((s) => side * shapeAt(zeta, s), last * half, (last + 1) * half, level) / wn;
}

export interface Peak {
  /** Bırakıldıktan sonraki an [s] */
  t: number;
  /** Açıklık [°]; öbür yandaki tepe eksidir */
  angle: number;
}

/** Bırakıldıktan sonraki tepeler, iki yanda sırayla, `until` anına dek. ζ ≥ 1 ise boş. */
export function peaksOf(door: Door, until: number): Peak[] {
  const omega = dampedAngular(door);
  const peaks: Peak[] = [];
  if (omega === null) return peaks;
  const ratio = halfSwingRatio(door.zeta);
  for (let n = 1; (n * Math.PI) / omega <= until; n++) peaks.push({ t: (n * Math.PI) / omega, angle: RELEASE_ANGLE * (-ratio) ** n });
  return peaks;
}
