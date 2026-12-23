import { tieUnits } from '@/lib/format';
import { ROOM_T } from '@/lib/physics/ironcarbon';
import { MARTENSITE_START, startTime, structureAfter, type Structure } from '@/lib/physics/ttt';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Ötektoid çeliğin TTT diyagramı: ince parça banyoya bir anda iner, orada bekler, istenirse suya atılır. Sıcaklığın üst
 * sınırı 727 °C'nin hemen altıdır (östenit orada kararsızdır), alt sınırı suyunkidir.
 */
export const TEMP_RANGE: NumberRange = { min: ROOM_T, max: 720, step: 5 };
const HOLDS = ['1', '10', '100', '1000'] as const;
export type Hold = (typeof HOLDS)[number];

export interface TttParams {
  /** Banyonun sıcaklığı [°C] */
  temp: number;
  /** Banyoda geçen süre [s]; seçenekli kontrol olduğu için metin */
  hold: Hold;
  /** Banyodan sonra suya at */
  quench: boolean;
}

const DEFAULTS: TttParams = { temp: 700, hold: '10', quench: false };

const isTemp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isHold = (value: unknown): value is Hold => HOLDS.includes(value as Hold);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseTttParams(params: SimParams): TttParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`ttt: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { temp: isTemp(p.temp) ? p.temp : bad('temp'), hold: isHold(p.hold) ? p.hold : bad('hold'), quench: isBoolean(p.quench) ? p.quench : bad('quench') };
}

/** Parçanın indiği son sıcaklık [°C] */
export const finalTemp = ({ temp, quench }: TttParams): number => (quench ? Math.min(temp, ROOM_T) : temp);
export const structureOf = (p: TttParams): Structure => structureAfter({ temp: p.temp, time: Number(p.hold), final: finalTemp(p) });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const tttSim: SimDefinition = {
  key: 'ttt',
  params: [
    {
      id: 'temp', kind: 'number', label: 'Banyo sıcaklığı', symbol: 'T', unit: '°C', digits: 0,
      hint: 'Çelik %0,76 karbonlu. Parça çok ince ve başta bütünüyle östenit.',
    },
    {
      id: 'hold', kind: 'choice', label: 'Banyoda geçen süre', symbol: 't',
      options: HOLDS.map((value) => ({ value, label: tieUnits(`${value} s`) })),
      hint: 'Süre yalnızca banyoda işler: banyoya ve suya iniş bir anda sayılır.',
    },
    { id: 'quench', kind: 'toggle', label: tieUnits(`Banyodan sonra ${ROOM_T} °C'lik suya at`), symbol: '' },
  ],
  quantities: {
    temp: number('Banyo sıcaklığı', 'T', '°C', 0),
    time: number('Banyoda geçen süre', 't', 's', 0),
    start: number('Dönüşümün başlama süresi', 't_b', 's', 1),
    pearlite: number('Perlitin payı', '', '%', 1),
    bainite: number('Beynitin payı', '', '%', 1),
    martensite: number('Martenzitin payı', 'W_M', '%', 1),
    austenite: number('Kalan östenitin payı', '', '%', 1),
    final: number('Parçanın son sıcaklığı', 'T_son', '°C', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id !== 'temp') throw new Error(`ttt: "${id}" sayısal bir parametre değil`);
    return TEMP_RANGE;
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, sıcaklığı aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    return {
      temp: toRange([patch.temp, previous?.temp].find(isTemp) ?? DEFAULTS.temp, TEMP_RANGE),
      hold: [patch.hold, previous?.hold].find(isHold) ?? DEFAULTS.hold,
      quench: [patch.quench, previous?.quench].find(isBoolean) ?? DEFAULTS.quench,
    };
  },
  /** M_s'nin altında başlama süresi yoktur (martenzit beklemez): sonsuz verilir, "—" yazılır. */
  solve(params): SimQuantities {
    const p = parseTttParams(params);
    const { product, transformed, martensite, austenite } = structureOf(p);
    return {
      temp: p.temp, time: Number(p.hold), start: p.temp < MARTENSITE_START ? Infinity : startTime(p.temp),
      pearlite: product === 'perlit' ? 100 * transformed : 0, bainite: product === 'beynit' ? 100 * transformed : 0,
      martensite: 100 * martensite, austenite: 100 * austenite, final: finalTemp(p),
    };
  },
};
