import { TURN_AT, WIND_SPEED, cornerDistance, hasTurned, linesCoincide, puffAt } from '@/lib/physics/streakline';
import { tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Üç çizgi: haritada bir baca, onu taşıyan rüzgâr ve o anki duman (`physics/streakline.ts`). İki kaydırıcı vardır:
 * geçen süre t ve rüzgârın 10. saniyede döndüğü açı θ. Rüzgârın hızı ve dönüş anı sabittir; ikisini kaydırıcının
 * ipucu ve çizimdeki rüzgâr günlüğü söyler.
 */
const T_RANGE: NumberRange = { min: 0, max: 20, step: 0.1 };
const TURN_RANGE: NumberRange = { min: 0, max: 180, step: 15 };
export const LAST = T_RANGE.max;

export interface StreaklineParams {
  t: number;
  turn: number;
}

const DEFAULTS: StreaklineParams = { t: 0, turn: 90 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseStreaklineParams(params: SimParams): StreaklineParams {
  const bad = (id: string): never => {
    throw new TypeError(`streakline: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { t = DEFAULTS.t, turn = DEFAULTS.turn } = params;
  return {
    t: isFiniteNumber(t) && t >= 0 ? t : bad('t'),
    turn: isFiniteNumber(turn) ? turn : bad('turn'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): StreaklineParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    t: settle(isFiniteNumber(patch.t) ? patch.t : base.t, T_RANGE),
    turn: settle(isFiniteNumber(patch.turn) ? patch.turn : base.turn, TURN_RANGE),
  };
}

const NAMED: Readonly<Record<number, string>> = { 0: 'doğuya', 45: 'kuzeydoğuya', 90: 'kuzeye', 135: 'kuzeybatıya', 180: 'batıya' };
/** Doğudan `turn` derece dönmüş yön, yönelme hâliyle: "kuzeye", "doğu ile kuzey arasına". */
export const headingTo = (turn: number): string => NAMED[turn] ?? `${turn < 90 ? 'doğu ile kuzey' : 'kuzey ile batı'} arasına`;

const metres = (label: string) => ({ kind: 'number', label, symbol: '', unit: 'm', digits: 1 }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const streaklineSim: SimDefinition = {
  key: 'streakline',
  params: [
    {
      id: 't',
      kind: 'number',
      label: 'Geçen süre',
      symbol: 't',
      unit: 's',
      digits: 1,
      valueText: (value) => `${value.toFixed(1).replace('.', ',')}\u202fs, ${hasTurned(value) ? 'ikinci' : 'ilk'} rüzgâr esiyor`,
      hint: tieUnits(`Rüzgârın hızı hep ${WIND_SPEED} m/s; yönünü yalnızca ${TURN_AT}. saniyede değiştirir.`),
    },
    {
      id: 'turn',
      kind: 'number',
      label: 'Rüzgârın döndüğü açı',
      symbol: 'θ',
      unit: '°',
      digits: 0,
      valueText: (value) => `${value}°, ${value === 0 ? 'rüzgâr dönmez' : `ikinci rüzgâr ${headingTo(value)} eser`}`,
      hint: 'İlk rüzgâr doğuya eser. 0° hiç dönmez, 90° kuzeye, 180° geri eser.',
    },
  ],
  quantities: {
    t: { kind: 'number', label: 'Geçen süre', symbol: 't', unit: 's', digits: 1 },
    turn: { kind: 'number', label: 'Rüzgârın döndüğü açı', symbol: 'θ', unit: '°', digits: 0 },
    speed: { kind: 'number', label: 'Rüzgârın hızı', symbol: 'V', unit: 'm/s', digits: 0 },
    /** Bacadan uca duman boyunca; ilk topun aldığı yol da bu kadardır (aynı iki parça, ters sırada) */
    length: metres('Dumanın boyu'),
    /** Rüzgâr dönerken çıkan topun bacadan uzaklığı; dönüşten önce 0 */
    corner: metres('Dumanın köşesinin bacadan uzaklığı'),
    distance: metres('İlk topun bacadan uzaklığı'),
    turned: flag('Rüzgâr döndü'),
    together: flag('Üç çizgi üst üste'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 't') return T_RANGE;
    if (id === 'turn') return TURN_RANGE;
    throw new Error(`streakline: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { t, turn } = parseStreaklineParams(params);
    return {
      t,
      turn,
      speed: WIND_SPEED,
      length: WIND_SPEED * t,
      corner: cornerDistance(t),
      distance: Math.hypot(...puffAt(0, t, turn)),
      turned: hasTurned(t) && turn !== 0,
      together: linesCoincide(t, turn),
    };
  },
};
