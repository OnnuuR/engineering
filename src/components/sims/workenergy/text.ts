import { formatNumber, tieUnits } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { workenergySim } from '@/lib/sim/workenergy.sim';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin hiçbir sonucu yazılmaz; yalnızca iki geliş sürati açıktır. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(workenergySim, q, id);

/** Arabaların adı geldikleri sürattir; tuvalde ve tabloda aynıdır. */
const nameOf = (q: SimQuantities, id: 'reference' | 'v'): string => `${formatNumber(q[id] as number, 0)} ile gelen`;

const speedText = (q: SimQuantities, car: 'Upper' | 'Lower'): string => (q[`stopped${car}`] ? 'durdu' : say(q, `speed${car}`));

/** Alttakinin engeldeki sürati; 50 km/h'den yavaş gelen araba oraya varmadan durur. */
const impactText = (q: SimQuantities): string => (q.reaches || q.v === q.reference ? say(q, 'impact') : 'varmaz');

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  upper: string;
  lower: string;
}

export const readoutHeads = (q: SimQuantities): [upper: string, lower: string] => [`Üstteki: ${nameOf(q, 'reference')}`, `Alttaki: ${nameOf(q, 'v')}`];

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, upper = say(q, `${id}Upper`), lower = say(q, `${id}Lower`)): ReadoutRow => ({
    id,
    label,
    symbol,
    upper: locked ? HIDDEN : upper,
    lower: locked ? HIDDEN : lower,
  });
  return [
    row('speed', 'Sürat', 'v', speedText(q, 'Upper'), speedText(q, 'Lower')),
    row('share', 'Süratten kalan', ''),
    row('energy', 'Kinetik enerji', '½mv²'),
    row('work', 'Frenin işi', 'U'),
    row('stop', 'Durma yolu', 'd'),
    row('impact', 'Engeldeki sürat', '', say({ ...q, impact: 0 }, 'impact'), impactText(q)),
  ];
}

/** Tablonun altındaki satır: formüldeki F. İki arabada aynıdır; kN olarak kuvvet, metre başına kJ olarak iştir. */
export const forceLine = (q: SimQuantities): string => `Fren kuvveti iki arabada da F = μmg = ${say(q, 'force')}: her metrede ${say(q, 'perMetre')} alır.`;

/** Tuvalde bir arabanın okumaları; kilitliyken yalnızca adı. */
export interface Reading {
  name: string;
  speed: string;
  energy: string;
}
export function readings(q: SimQuantities, locked: boolean): { upper: Reading; lower: Reading } {
  const of = (id: 'reference' | 'v', car: 'Upper' | 'Lower'): Reading => ({
    name: nameOf(q, id),
    speed: locked ? '' : speedText(q, car),
    energy: locked ? '' : say(q, `energy${car}`),
  });
  return { upper: of('reference', 'Upper'), lower: of('v', 'Lower') };
}

/** Ortak yol engele vardıktan sonra, alttakinin engeldeki hâli. */
export function obstacleNote(q: SimQuantities, locked: boolean): string {
  if (locked || !q.passed) return '';
  if (q.reaches) return `engelde ${say(q, 'impact')}`;
  return q.v === q.reference ? 'engelde durdu' : 'varmadan durdu';
}

export const LEGEND = [
  { swatch: 'energy', text: 'Kalan kinetik enerji: her metrede bir çubuk' },
  { swatch: 'taken', text: 'Frenin aldığı enerji' },
  { swatch: 'speed', text: tieUnits('Sürat: ok; her çentikte 10 km/h düşer') },
  { swatch: 'obstacle', text: 'Engel: üstteki arabanın durduğu yer' },
] as const;
/** Lejantın renksiz son satırı: sahne bir yarış değildir, yol (x) iki araba için ortaktır. */
export const SAME_POINT = 'İki araba aynı anda değil, aynı noktada çizilir; duran araba yerinde kalır';

const going = (q: SimQuantities, car: 'Upper' | 'Lower'): string => (q[`stopped${car}`] ? 'durdu' : `${say(q, `speed${car}`)} ile gidiyor`);
/** Duran araba kendi durma yolundadır; ortak yol (x) yalnızca giden arabanın yeridir. */
const placeOf = (q: SimQuantities, car: 'Upper' | 'Lower'): string => `çizgiden ${say(q, q[`stopped${car}`] ? `stop${car}` : 'x')} ötede ${going(q, car)}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const cars = `Alt alta iki yolda iki özdeş araba; üstteki ${say(q, 'reference')}, alttaki ${say(q, 'v')} ile fren çizgisine geldi.`;
  if (locked) return `${cars} Engel, üstteki arabanın duracağı yerde. Enerji çubukları ve değerler tahminden sonra çizilir.`;
  return (
    `${cars} Üstteki ${placeOf(q, 'Upper')}, alttaki ${placeOf(q, 'Lower')}. ` +
    'Her metredeki çubuğun alt parçası kalan kinetik enerji, üst parçası frenin aldığıdır; iki arabada da çubuklar metre başına aynı miktar kısalır. ' +
    'Engel, üstteki arabanın durduğu yerde. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `Yol ${say(q, 'x')}, sürtünme katsayısı ${say(q, 'mu')}`;
  if (locked) return `${head}; alttaki araba ${say(q, 'v')} ile geliyor.`;
  return (
    `${head}: ${say(q, 'reference')} ile gelen ${going(q, 'Upper')}; alttaki ${say(q, 'v')} ile geldi, ${going(q, 'Lower')}, ` +
    `kinetik enerjisi ${say(q, 'energyLower')}. Durma yolları ${say(q, 'stopUpper')} ve ${say(q, 'stopLower')}.`
  );
}
