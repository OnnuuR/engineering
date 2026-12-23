import { closingTime, overswing, peakRatio, swingTime, type Door } from '@/lib/physics/doorcloser';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Sönüm rejimleri: 90° açılıp durgun bırakılan, yaylı ve sönümleyicili salon kapısı (`physics/doorcloser.ts`). Öğrenci
 * sönüm oranını ve doğal açısal frekansı seçer; J, c ve k sonuca yalnızca bu ikisi olarak girer.
 *
 * Aralıklar: ζ 0,1-3 (sönümsüz kapı hiç durmaz), ωₙ 1-3 rad/s. ζ'nın adımı 0,02'dir: gösteri sıçramadan akar, en çabuk
 * kapanan 0,68 ve sınırın kendisi 1 kaydırıcıda vardır. 146 × 21 = 3066 durum, hepsinde model geçerlidir.
 */
const RANGES = {
  zeta: { min: 0.1, max: 3, step: 0.02 },
  wn: { min: 1, max: 3, step: 0.1 },
} as const satisfies Record<keyof Door, NumberRange>;
type Id = keyof typeof RANGES;
export const DOORCLOSER_RANGES: Readonly<Record<Id, Readonly<NumberRange>>> = RANGES;

const DEFAULTS: Door = { zeta: 0.2, wn: 2 };
const IDS = Object.keys(RANGES) as Id[];

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler: ζ = 1 tam 1'dir. */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseDoorcloserParams(params: SimParams): Door {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`doorcloser: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { zeta: read('zeta'), wn: read('wn') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): Door {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { zeta: next('zeta'), wn: next('wn') };
}

const number = (label: string, symbol: string, unit: string | undefined, digits: number) =>
  ({ kind: 'number', label, symbol, ...(unit ? { unit } : {}), digits }) as const;

export const doorcloserSim: SimDefinition = {
  key: 'doorcloser',
  params: [
    { id: 'zeta', kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', unit: '', digits: 2, hint: 'Sönümün kritik sönüme oranı.' },
    {
      id: 'wn', kind: 'number', label: 'Doğal açısal frekans', symbol: 'ωₙ', unit: 'rad/s', digits: 1,
      hint: 'Yay sertleşince büyür; sönümleyici de ζ aynı kalacak biçimde ayarlanır.',
    },
  ],
  quantities: {
    zeta: number('Sönüm oranı', 'ζ', undefined, 2),
    wn: number('Doğal açısal frekans', 'ωₙ', 'rad/s', 1),
    /** Öbür yanda en çok açıldığı açı; ζ ≥ 1 ise 0 */
    over: number('Öbür yana taşma', '', '°', 0),
    /** Aynı yandaki bir tepenin öncekine oranı; ζ ≥ 1 ise tepe yoktur (NaN) */
    ratio: number('Art arda tepelerin oranı', '', '%', 0),
    /** Aynı yandaki iki tepe arası; ζ ≥ 1 ise salınım yoktur (NaN) */
    swing: number('Bir salınımın süresi', '', 's', 2),
    closing: number('Kapanma süresi', '', 's', 2),
    /** Aynı ωₙ ile ζ = 1'deki kapanma süresi */
    critical: number('Kritik sönümle kapanma', '', 's', 2),
    /** Kapanma süresinin kritik sönümdekine oranı; ωₙ'ye bağlı değildir */
    relative: number('Kapanma süresinin kritik sönümdekine oranı', '', undefined, 2),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const known = IDS.find((candidate) => candidate === id);
    if (!known) throw new Error(`doorcloser: "${id}" sayısal bir parametre değil`);
    return RANGES[known];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const door = parseDoorcloserParams(params);
    const ratio = peakRatio(door.zeta);
    const closing = closingTime(door);
    const critical = closingTime({ ...door, zeta: 1 });
    return {
      ...door,
      over: overswing(door.zeta),
      ratio: ratio === null ? Number.NaN : 100 * ratio,
      swing: swingTime(door) ?? Number.NaN,
      closing,
      critical,
      relative: closing / critical,
    };
  },
};
