import { formatById } from '@/lib/sim/display';
import { isolationSim } from '@/lib/sim/isolation.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin söylediği hiçbir şey yazılmaz. */
const text = (q: SimQuantities, id: string): string => formatById(isolationSim, q, id);

export const HIDDEN = '—';

/** Tuvaldeki iki yazının değeri; tablodakiyle aynı biçimdedir. */
export const transText = (q: SimQuantities): string => text(q, 'trans');

export interface ReadoutRow {
  id: 'trans' | 'region' | 'reference' | 'peak';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const rows: ReadoutRow[] = [
    { id: 'trans', label: 'İletilebilirlik', symbol: 'T', value: transText(q) },
    { id: 'region', label: 'Bölge', symbol: '', value: q.isolates ? 'r > √2: yalıtır' : 'r < √2: büyütür' },
    { id: 'reference', label: 'Soluk eğri (ζ = 0,20)', symbol: '', value: text(q, 'reference') },
    { id: 'peak', label: 'Eğrinin tepesi', symbol: '', value: `${text(q, 'peakTrans')} (r = ${text(q, 'peakR')})` },
  ];
  return locked ? rows.map((row) => ({ ...row, value: HIDDEN })) : rows;
}

/** Ayağın yaptığı, sözle. Bölgeyi r belirler; sınırın hemen altında "1,00 katı, büyütür" denmez. */
function verdict(q: SimQuantities): string {
  if (q.isolates) return 'ayak yalıtır';
  return transText(q) === '1,00' ? 'ayak yalıtım sınırının hemen altında' : 'ayak sarsıntıyı büyütür';
}

const state = (q: SimQuantities): string => `Frekans oranı ${text(q, 'r')}, sönüm oranı ${text(q, 'zeta')}`;
const amplitude = (q: SimQuantities): string => `cihazın genliği zemininkinin ${transText(q)} katı, ${verdict(q)}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) {
    return 'Düşey sarsılan zemin, üstünde yay ve sönümleyici; yanında zeminin genlik çubuğu ve boş iletilebilirlik eksenleri. Okumalar tahminden sonra görünür.';
  }
  // Sönüm oranı 0,20 iken iki eğri üst üstedir; "kesişir" yanlış olurdu.
  const curves =
    text(q, 'zeta') === '0,20'
      ? 'İletilebilirlik eğrisi, sönüm oranı 0,20 olan soluk eğriyle üst üstedir'
      : 'İletilebilirlik eğrisi, sönüm oranı 0,20 olan soluk eğriyi yalıtım sınırında keser';
  return `Yay ve sönümleyici üstünde duran mikroskop ve düşey sarsılan zemin. ${state(q)}: ${amplitude(q)}. ${curves}: frekans oranı √2, iletilebilirlik 1. Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  return locked ? `${state(q)}.` : `${state(q)}: ${amplitude(q)}. Eğrinin tepesi ${text(q, 'peakTrans')}.`;
}
