import { STEEL, ceilingAt, fatigueSafety, holds, splitCycle, yieldSafety, type Cycle } from '@/lib/physics/goodman';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Goodman diyagramı: ortalama gerilme (`mean`), gerilme genliği (`amplitude`) ve düzeltilmiş dayanma sınırı
 * (`endurance`), hepsi MPa. Çelik sabittir (σ_ç = 600, σ_akma = 400 MPa). İki emniyet ayrı hesaplanır, küçük olanı
 * geçerlidir.
 */
export interface GoodmanParams extends Cycle {
  endurance: number;
}

const RANGES: Readonly<Record<keyof GoodmanParams, NumberRange>> = {
  mean: { min: 0, max: 400, step: 10 },
  amplitude: { min: 10, max: 250, step: 10 },
  // Üst uç, çekme dayanımının yarısıdır: cilalı, çentiksiz numune.
  endurance: { min: 100, max: 300, step: 10 },
};
const IDS = ['mean', 'amplitude', 'endurance'] as const;
const DEFAULTS: GoodmanParams = { mean: 0, amplitude: 50, endurance: 200 };

/** Tahmin kapısının iki parçası: A ±180, B 200 ile 300 MPa arasında */
export const PARTS = { A: splitCycle(180, -180), B: splitCycle(300, 200) } as const;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseGoodmanParams(params: SimParams): GoodmanParams {
  const read = (id: keyof GoodmanParams, least: number): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && value >= least) return value;
    throw new TypeError(`goodman: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  // Genlik ve dayanma sınırı bölen ve bölünendir: sıfırda emniyet tanımsızdır.
  return { mean: read('mean', 0), amplitude: read('amplitude', Number.MIN_VALUE), endurance: read('endurance', Number.MIN_VALUE) };
}

const stress = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'MPa', digits: 0 }) as const;
const safety = (label: string, symbol: string) => ({ kind: 'number', label, symbol, digits: 2 }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const goodmanSim: SimDefinition = {
  key: 'goodman',
  params: [
    { id: 'mean', kind: 'number', label: 'Ortalama gerilme', symbol: 'σ_m', unit: 'MPa', digits: 0 },
    { id: 'amplitude', kind: 'number', label: 'Gerilme genliği', symbol: 'σ_a', unit: 'MPa', digits: 0 },
    { id: 'endurance', kind: 'number', label: 'Dayanma sınırı', symbol: 'σ_D', unit: 'MPa', digits: 0 },
  ],
  quantities: {
    mean: stress('Ortalama gerilme', 'σ_m'),
    amplitude: stress('Gerilme genliği', 'σ_a'),
    endurance: stress('Dayanma sınırı', 'σ_D'),
    peak: stress('En büyük gerilme', 'σ_m + σ_a'),
    trough: stress('En küçük gerilme', 'σ_m − σ_a'),
    ceiling: stress('Bu ortalamada tavan', ''),
    yield: stress('Akma dayanımı', 'σ_akma'),
    ultimate: stress('Çekme dayanımı', 'σ_ç'),
    fatigueSafety: safety('Yorulma emniyeti', 'S_yorulma'),
    yieldSafety: safety('Akma emniyeti', 'S_akma'),
    safety: safety('Geçerli emniyet', 'S'),
    fatigues: flag('Parça yorulur'),
    yields: flag('Parça ilk çevrimde akar'),
  },
  highlights: [],
  // Akan parçada gerilmeler ilk çevrimden sonra yeniden dağılır: yorulma emniyeti orada tek başına bir şey söylemez.
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['yields'],
    affected: [],
    note: 'Simülasyondaki parça şu an ilk çevrimde akıyor: yorulma emniyeti orada tek başına güvenli dedirtmez.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`goodman: "${id}" sayısal bir parametre değil`);
    return RANGES[id as keyof GoodmanParams];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof GoodmanParams): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return Object.fromEntries(IDS.map((id) => [id, pick(id)]));
  },
  solve(params): SimQuantities {
    const { mean, amplitude, endurance } = parseGoodmanParams(params);
    const cycle = { mean, amplitude };
    const [fatigue, first] = [fatigueSafety(cycle, endurance), yieldSafety(cycle)];
    return {
      mean,
      amplitude,
      endurance,
      peak: mean + amplitude,
      trough: mean - amplitude,
      ceiling: ceilingAt(mean, endurance),
      yield: STEEL.yield,
      ultimate: STEEL.ultimate,
      fatigueSafety: fatigue,
      yieldSafety: first,
      safety: Math.min(fatigue, first),
      fatigues: !holds(fatigue),
      yields: !holds(first),
    };
  },
};
