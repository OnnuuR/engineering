import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { TUBE, againstAir, manometerText, type ManometerParams } from '@/lib/sim/manometer.sim';
import type { ManometerLiquid } from '@/lib/physics/manometer';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneTexts } from './geometry';

/**
 * Görünümün metinleri (saf). Kapının cevabı gazın basıncının havanınkine göre yönüdür: kilitliyken ne basınçlar ne
 * yüzeylerin farkı yazılır.
 */
const HIDDEN = '—';
const NAMES: Readonly<Record<ManometerLiquid, string>> = { water: 'su', oil: 'yağ', mercury: 'cıva' };

/** Yüzeylerin birbirine göre durumu; tablonun son satırı ve özet bunu yazar. */
export function verdictOf(q: SimQuantities): string {
  if (q.spills === true) return 'Sıvı açık uçtan taşıyor';
  if (q.rightHigher === true) return 'Sağdaki yüzey yukarıda';
  if (q.leftHigher !== true) return 'İki yüzey aynı düzeyde';
  return Number.isFinite(q.len) ? 'Soldaki yüzey yukarıda' : 'Soldaki yüzey, açık kolun ağzından da yukarıda';
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

/** İlk dört satır yürüyüşün hesabıdır: gazın basıncı, inerken eklenen, çıkarken çıkan, vardığın yer. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const signed = (sign: string, id: string): string => (q.spills === true ? HIDDEN : `${sign}${manometerText(q, id)}`);
  const row = (id: string, label: string, symbol: string, value = manometerText(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('p', 'Tanktaki gazın basıncı', 'p'),
    row('down', 'Soldaki yüzeyden dibe inerken', '', signed('+', 'down')),
    row('up', 'Dipten sağdaki yüzeye çıkarken', '', signed('−', 'up')),
    row('end', 'Sağdaki yüzeyde, havada', '', q.spills === true ? HIDDEN : ZERO),
    row('level', 'Yatay çizginin iki ucunda', ''),
    row('h', 'Yüzeylerin düşey farkı', 'h'),
    row('len', 'Eğik kol boyunca uzunluk', 'L'),
    row('verdict', 'Durum', '', verdictOf(q)),
  ];
}

const pressure = (value: number): string => joinValue({ value: formatNumber(value, 1), unit: 'kPa' });
const ZERO = pressure(0);

/** Modelin sabit tuttukları; tablonun altında durur. Yürüyüşün iki satırı bunlarla elle bulunabilir. */
export const CONSTANTS = tieUnits(
  `Basınçlar gösterge basıncıdır; gazın kendi sütunu ihmal edilir. Kollar ${TUBE.arm} mm boyunda ve eş kesitlidir. Dik kolda, basınçlar eşitken her kolda ${TUBE.arm / 2} mm sıvı durur; dirsek bunun ${TUBE.bend} mm altına iner. Eğik kolda ve dirsekte yüzey boruya dik çizilir; gerçekte yataydır, düzeyi borunun ortasından okunur.`,
);

export const sceneTexts = (q: SimQuantities): SceneTexts => ({
  p: manometerText(q, 'p'),
  level: manometerText(q, 'level'),
  h: manometerText(q, 'h'),
  length: manometerText(q, 'len'),
  tilt: manometerText(q, 'tilt'),
});

/** Dalgıcın o an ne yaptığı ve göstergesinin buna ne dediği */
export type Pace = 'gas' | 'down' | 'up' | 'level' | 'open';
const PACES: Readonly<Record<Pace, string>> = {
  gas: 'gazda: değişmiyor',
  down: 'iniyor: artıyor',
  up: 'çıkıyor: azalıyor',
  level: 'çizgide basınç eşit',
  open: 'açık yüzey: sıfır',
};
/** Dalgıcın göstergesi: değer ve altındaki söz. Sıvı taşarken dalgıç ve okuma yoktur. */
export const panelTexts = (reading: number, pace: Pace): [value: string, note: string] =>
  Number.isFinite(reading) ? [pressure(reading), PACES[pace]] : [HIDDEN, 'sıvı taşıyor: okuma yok'];

const setup = (q: SimQuantities, { fluid }: ManometerParams): string =>
  `U borulu manometre: sol kolun ucunda gaz tankı, sağ kolun ucunda hava, içinde ${NAMES[fluid]}. Açık kolun eğimi ${manometerText(q, 'tilt')}.`;

/** Yüzeylerin yeri ve ölçüleri, cümleyle */
function reading(q: SimQuantities): string {
  const say = (id: string) => manometerText(q, id);
  if (q.spills === true) return 'Bu basınç kolun ölçebileceğinden büyük: sıvı açık uçtan taşıyor, okuma yok.';
  if (q.rightHigher !== true && q.leftHigher !== true) return `İki yüzey aynı düzeyde, ikisinde de basınç ${say('level')}.`;
  const upper = q.rightHigher === true ? 'Sağdaki yüzey soldakinden' : 'Soldaki yüzey sağdakinden';
  const lower = q.rightHigher === true ? 'Soldaki' : 'Sağdaki';
  // Dik kolda uzunluk h'nin kendisidir; soldaki yüzey kolun ağzını aşınca ölçülemez.
  const along = q.tilt === 90 ? '' : Number.isFinite(q.len) ? ` Aynı fark eğik kol boyunca ${say('len')}.` : ' Soldaki yüzey açık kolun ağzından da yukarıda: fark kol boyunca ölçülemez.';
  return `${upper} ${say('h')} yukarıda.${along} ${lower} yüzeyin düzeyinde iki kolda da basınç ${say('level')}.`;
}

/** Tuvalin adı */
export function stageLabel(q: SimQuantities, params: ManometerParams, locked: boolean): string {
  if (locked) return `${setup(q, params)} Basınçlar ve yüzeylerin farkı tahminden sonra çizilir.`;
  return `${setup(q, params)} Gazın basıncı ${againstAir(params.p)}. ${reading(q)}`;
}

/** Değerler durulunca okunan özet; üç kontrolün üçü de geçer. */
export function summaryText(q: SimQuantities, params: ManometerParams, locked: boolean): string {
  const head = `Manometrede ${NAMES[params.fluid]}, açık kolun eğimi ${manometerText(q, 'tilt')}, gazın basıncı ${againstAir(params.p)}.`;
  return locked ? `${setup(q, params)}` : `${head} ${reading(q)}`;
}

export const LEGEND = [
  { swatch: 'water', text: 'Su' },
  { swatch: 'oil', text: 'Yağ' },
  { swatch: 'mercury', text: 'Cıva' },
  { swatch: 'level', text: 'Yatay çizgi: aynı sıvıda aynı düzey, iki dalgıcın göstergesi aynı' },
  { swatch: 'height', text: 'h: iki yüzeyin düşey farkı' },
  { swatch: 'length', text: 'L: aynı fark, eğik kol boyunca' },
] as const;
