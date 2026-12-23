import { formatNumber, joinValue } from '@/lib/format';
import type { Plate } from '@/lib/physics/couple';
import { coupleSim, placeText } from '@/lib/sim/couple.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf): çizimin satırları, tablo ve ekran okuyucu özeti. Sayılar modelin biçimiyle yazılır. */
export const HIDDEN = '—';

const text = (q: SimQuantities, id: string): string => (Number.isFinite(q[id]) ? formatById(coupleSim, q, id) : HIDDEN);
const abs = (q: SimQuantities, id: string): string => formatById(coupleSim, { ...q, [id]: Math.abs(q[id] as number) }, id);
const bare = (value: number): string => formatNumber(value, 1, true);

/** Açıklama listesi; `swatch` görünümün stilindeki renk anahtarıdır. */
export const LEGEND: ReadonlyArray<{ swatch: string; text: string }> = [
  { swatch: 'strip', text: 'Şerit: eni moment kolu, boyu kuvvet, alanı moment' },
  { swatch: 'load', text: 'Kuvvet F ve kesikli etki çizgisi' },
  { swatch: 'plus', text: '+ saat yönünün tersine döndürür' },
  { swatch: 'minus', text: '− saat yönünde döndürür, düşülür' },
  { swatch: 'reaction', text: 'Cıvatanın levhaya uyguladığı karşılık' },
];

/** Bir satırın yazılışları, uzundan kısaya: sığan ilki çizilir. */
export type Variants = readonly [string, ...string[]];
export interface RowTexts {
  right: Variants;
  /** Soldaki kuvvetin momenti; o kuvvet yoksa cıvatanın karşı kuvveti */
  left: Variants;
  total: Variants;
}

export function rowTexts(q: SimQuantities): RowTexts {
  const product = (arm: string, moment: string): Variants => [`${text(q, 'force')} × ${text(q, arm)} = ${abs(q, moment)}`, abs(q, moment)];
  const [first, second] = [q.mRight as number, q.mLeft as number];
  const total = `M = ${text(q, 'm')}`;
  if (!Number.isFinite(second)) {
    return { right: product('armRight', 'mRight'), left: [`cıvatanın karşı kuvveti: ${text(q, 'resultant')}`, `cıvata: ${text(q, 'resultant')}`], total: [total] };
  }
  const sum = `M = ${bare(first)} ${second < 0 ? '−' : '+'} ${bare(Math.abs(second))} = ${text(q, 'm')}`;
  return { right: product('armRight', 'mRight'), left: product('armLeft', 'mLeft'), total: [sum, total] };
}

export interface ReadoutRow {
  id: string;
  name: string;
  force: string;
  /** Kuvvetin yönü; ok işareti tabloda, sözcük ekran okuyucuda */
  way: '' | 'yukarı' | 'aşağı';
  arm: string;
  moment: string;
}

/** Kilitliyken kapının sorduğu momentler ve kollar gizlidir. */
export function readoutRows(p: Plate, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const shown = (value: string) => (locked ? HIDDEN : value);
  const force = text(q, 'force');
  return [
    { id: 'right', name: 'Sağdaki', force, way: 'yukarı', arm: shown(text(q, 'armRight')), moment: shown(text(q, 'mRight')) },
    { id: 'left', name: 'Soldaki', force: p.pair ? force : HIDDEN, way: p.pair ? 'aşağı' : '', arm: shown(text(q, 'armLeft')), moment: shown(text(q, 'mLeft')) },
    { id: 'total', name: 'Toplam', force: shown(text(q, 'resultant')), way: p.pair || locked ? '' : 'yukarı', arm: '', moment: shown(text(q, 'm')) },
  ];
}

const turnText = (value: number): string => (value > 0 ? 'saat yönünün tersine' : 'saat yönünde');
const momentText = (q: SimQuantities, id: string): string => (q[id] === 0 ? 'sıfır' : `${abs(q, id)} ${turnText(q[id] as number)}`);

/** Çizimin sözle karşılığı; ekran okuyucunun duyurusu da budur. */
export function stageLabel(p: Plate, q: SimQuantities, locked: boolean): string {
  const forces = p.pair
    ? `Sağında yukarı, solunda aşağı ${text(q, 'force')}'luk iki eşit kuvvet var; etki çizgilerinin arası ${text(q, 'd')}.`
    : `Tek kuvvet var: ortanın ${joinValue({ value: formatNumber(p.d / 2, 2), unit: 'm' })} sağında, yukarı ${text(q, 'force')}.`;
  const scene = `Duvara tek cıvatayla tutturulmuş levha. ${forces} Cıvata ${placeText(p.x)}.`;
  if (locked) return `${scene} Momentler tahminden sonra çizilir.`;
  const parts = p.pair
    ? `Cıvataya göre momentler: sağdakinin ${momentText(q, 'mRight')}, soldakinin ${momentText(q, 'mLeft')}; toplam ${momentText(q, 'm')}. Cıvata kuvvet karşılamaz, yalnızca bu momenti karşılar.`
    : `Kuvvetin cıvataya göre momenti ${momentText(q, 'm')}. Cıvata ayrıca ${text(q, 'resultant')}'luk kuvveti karşılar.`;
  return `${scene} ${parts}`;
}
