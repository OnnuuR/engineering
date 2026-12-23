import { classify, type Kind } from '@/lib/physics/fourbar';
import { formatById } from '@/lib/sim/display';
import { fourbarSim, parseLinkage } from '@/lib/sim/fourbar.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca çubuk boyları söylenir. */
const NONE = '—';
const text = (q: SimQuantities, id: string): string => formatById(fourbarSim, q, id);

export const KIND_TEXT: Readonly<Record<Kind, string>> = {
  'crank-rocker': 'Krank-sarkaç',
  'rocker-crank': 'Krank-sarkaç',
  'double-crank': 'Çift krank',
  'double-rocker': 'Çift sarkaç',
  'triple-rocker': 'Üçlü sarkaç',
  'change-point': 'Değişim noktalı',
};

const kindOf = ({ a, b, c, d }: SimQuantities): string => KIND_TEXT[classify(parseLinkage({ a: a!, b: b!, c: c!, d: d! }))];

export interface ReadoutRow {
  id: 'kind' | 'inputSweep' | 'outputSweep' | 'transmission' | 'extremes' | 'middles';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: Exclude<ReadoutRow['id'], 'kind'>): ReadoutRow => {
    const { label, symbol } = fourbarSim.quantities[id]!;
    return { id, label, symbol, value: locked ? NONE : text(q, id) };
  };
  return [
    { id: 'kind', label: 'Mekanizmanın türü', symbol: '', value: locked ? NONE : kindOf(q) },
    row('inputSweep'),
    row('outputSweep'),
    row('transmission'),
    row('extremes'),
    row('middles'),
  ];
}

export const CHANGE_POINT_TEXT =
  'İki toplam eşit: çubuklar bir an aynı doğruya dizilir. Zincir oradan iki yoldan birine sapabilir; çizim birini gösterir.';

const setting = (q: SimQuantities): string =>
  `Giriş ${text(q, 'a')}, biyel ${text(q, 'b')}, çıkış ${text(q, 'c')}, sabit çubuk ${text(q, 'd')}`;
const moves = (q: SimQuantities, id: 'inputSweep' | 'outputSweep'): string => (q[id] === 360 ? 'tam tur döner' : `${text(q, id)} salınır`);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scenery = `Dört mafsalla bağlı dört çubuk. ${setting(q)}.`;
  if (locked) return `${scenery} Hareket ve değerler tahminden sonra görünür.`;
  const heavier = q.changePoint ? 'Terazi dengede.' : (q.extremes as number) > (q.middles as number) ? 'Terazi en kısa ile en uzunun yanına eğik.' : 'Terazi öbür ikisinin yanına eğik.';
  return `${scenery} Giriş ${moves(q, 'inputSweep')}, çıkış ${moves(q, 'outputSweep')}. ${heavier} Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${setting(q)}.`;
  return `${setting(q)}: ${kindOf(q).toLocaleLowerCase('tr')}. Giriş ${moves(q, 'inputSweep')}, çıkış ${moves(q, 'outputSweep')}; en küçük aktarma açısı ${text(q, 'transmission')}.`;
}
