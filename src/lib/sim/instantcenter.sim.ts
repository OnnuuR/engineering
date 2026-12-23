import { WHEEL_RADIUS, centerDepth, distanceToCenter, regimeOf, spokePoint, streakLength, velocityAt } from '@/lib/physics/instantcenter';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Ani dönme merkezi: yolda giden telli tekerin, yerde duran makineyle çekilmiş tek karesi (`physics/instantcenter.ts`).
 * Öğrenci tekerin açısal hızını, göbeğin süratini ve çemberdeki P noktasının yerini seçer.
 *
 * Yarıçap 0,50 m, sürat 0,5 m/s adımlı, açısal hız 1 rad/s adımlıdır: her süratin yuvarlanma karşılığı (ω = v/r)
 * kaydırıcıdadır. 17 × 11 × 25 = 4675 durum. Teker hep sağa gider ve saat yönünde döner.
 */
const RANGES = {
  omega: { min: 0, max: 16, step: 1 },
  v: { min: 1, max: 6, step: 0.5 },
  phi: { min: 0, max: 360, step: 15 },
} satisfies Record<string, NumberRange>;

export interface InstantcenterParams {
  /** Tekerin saat yönündeki açısal hızı [rad/s] */
  omega: number;
  /** Göbeğin sürati [m/s] */
  v: number;
  /** P'nin çemberdeki yeri [°]: tepeden, dönme yönünde */
  phi: number;
}

const DEFAULTS: InstantcenterParams = { omega: 0, v: 5, phi: 90 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseInstantcenterParams(params: SimParams): InstantcenterParams {
  const read = (id: keyof InstantcenterParams, ok: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || !ok(value)) throw new TypeError(`instantcenter: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { omega: read('omega', (x) => x >= 0), v: read('v', (x) => x > 0), phi: read('phi', () => true) };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): InstantcenterParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const pick = (id: keyof InstantcenterParams) => {
    const value = patch[id];
    return settle(isFiniteNumber(value) ? value : base[id], RANGES[id]);
  };
  return { omega: pick('omega'), v: pick('v'), phi: pick('phi') };
}

/** P'nin çemberdeki yeri, sözle ("önde, göbekten aşağıda"). Açı tepeden, dönme yönünde. */
export function rimPlace(phi: number): string {
  const angle = ((phi % 360) + 360) % 360;
  if (angle === 0) return 'tepede';
  if (angle === 180) return 'yere değen noktada';
  const side = angle < 180 ? 'önde' : 'arkada';
  if (angle % 180 === 90) return `${side}, göbek yüksekliğinde`;
  return `${side}, göbekten ${angle < 90 || angle > 270 ? 'yukarıda' : 'aşağıda'}`;
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const instantcenterSim: SimDefinition = {
  key: 'instantcenter',
  params: [
    {
      id: 'omega',
      ...number('Tekerin açısal hızı', 'ω', 'rad/s', 0),
      valueText: (value) => (value === 0 ? 'sıfır, teker dönmüyor' : `${Math.round(value)}\u202frad/s, saat yönünde`),
    },
    { id: 'v', ...number('Göbeğin sürati', 'v', 'm/s', 1) },
    {
      id: 'phi',
      ...number("P'nin çemberdeki yeri", 'φ', '°', 0),
      hint: 'φ tepeden başlar, dönme yönünde artar.',
      valueText: (value) => `${Math.round(value)}°, ${rimPlace(value)}`,
    },
  ],
  quantities: {
    omega: number('Tekerin açısal hızı', 'ω', 'rad/s', 0),
    v: number('Göbeğin sürati', 'v', 'm/s', 1),
    phi: number("P'nin çemberdeki yeri", 'φ', '°', 0),
    /** Teker dönmüyorsa C yoktur: uzaklıklar sonsuzdur ve "—" yazılır. */
    depth: number("C'nin göbeğe uzaklığı", '|CG|', 'm', 2),
    pDistance: number("P'nin C'ye uzaklığı", '|CP|', 'm', 2),
    topDistance: number("Üst noktanın C'ye uzaklığı", '', 'm', 2),
    bottomDistance: number("Değme noktasının C'ye uzaklığı", '', 'm', 2),
    /** Yere göre süratler; değme noktasının yönünü `backward` söyler */
    pSpeed: number("P'nin sürati", '', 'm/s', 1),
    top: number('Üst noktanın sürati', '', 'm/s', 1),
    bottom: number('Değme noktasının sürati', '', 'm/s', 1),
    /** Fotoğraftaki izler: tel ucunun 1/50 s'lik pozda aldığı yol */
    topStreak: number('Tepedeki tel ucunun izi', '', 'mm', 0),
    bottomStreak: number('Yere değen tel ucunun izi', '', 'mm', 0),
    /** Kaymadan yuvarlanıyor: değme noktası o an durur */
    rolling: { kind: 'flag', label: 'Kaymadan yuvarlanıyor', symbol: '' },
    /** Değme noktası geriye kayıyor (patinaj): C tekerin içindedir */
    backward: { kind: 'flag', label: 'Değme noktası geriye kayıyor', symbol: '' },
    /** P göbekten yavaş; süratleri eşitse değildir */
    slower: { kind: 'flag', label: 'P göbekten yavaş', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (Object.hasOwn(RANGES, id)) return RANGES[id as keyof typeof RANGES];
    throw new Error(`instantcenter: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { omega, v, phi } = parseInstantcenterParams(params);
    const [p, top, bottom] = [spokePoint(phi), [0, WHEEL_RADIUS], [0, -WHEEL_RADIUS]] as const;
    const speed = (at: readonly [number, number]) => Math.hypot(...velocityAt(at, v, omega));
    const regime = regimeOf(v, omega);
    return {
      omega,
      v,
      phi,
      depth: centerDepth(v, omega),
      pDistance: distanceToCenter(p, v, omega),
      topDistance: distanceToCenter(top, v, omega),
      bottomDistance: distanceToCenter(bottom, v, omega),
      pSpeed: speed(p),
      top: speed(top),
      bottom: speed(bottom),
      topStreak: 1000 * streakLength(top, v, omega),
      bottomStreak: 1000 * streakLength(bottom, v, omega),
      rolling: regime === 'rolling',
      backward: regime === 'spinning',
      slower: speed(p) < v - 1e-9,
    };
  },
};
