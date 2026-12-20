import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { walljetSim } from '@/lib/sim/walljet.sim';

/**
 * Görünümün metinleri (saf): tuvalin ekran okuyucu adı, durulunca okunan özet, tablo satırları ve
 * tuvale yazılan değerler. Tablo, tuval ve özet aynı biçimlendirmeyi kullanır (`formatById`).
 * Kapı kilitliyken yüzeydeki fark ve net kuvvet (kapının cevabı) hiçbirinde yazılmaz.
 */
const text = (q: SimQuantities, id: string): string => formatById(walljetSim, q, id);

/** Kilitliyken tabloda gizlenen değerin yerine (Pitot sayfasının tablosu gibi). */
export const HIDDEN = '—';

const SCENERY = 'Yassı bir ağızdan çıkan hava jeti önce düz bir levhanın, sonra eğri bir bölümün üstünden akıyor ve levhanın ucunda teğet ayrılıyor.';

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return `${SCENERY} Okumalar tahminden sonra görünür.`;
  return (
    `Yassı bir ağızdan ${text(q, 'v')} ile çıkan hava jeti önce düz bir levhanın, sonra yarıçapı ${text(q, 'r')} olan ` +
    'eğri bir bölümün üstünden akıyor ve levhanın ucunda teğet ayrılıyor. Düz bölümde ok yok; eğri bölümde yüzeyden ' +
    'dışarı turuncu oklar, levhanın altından jete doğru pembe ok. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities): string {
  return `Eğri bölümde yüzey çevreden ${text(q, 'deltaP')} düşük; levhaya jete doğru ${text(q, 'force')} net kuvvet.`;
}

export interface ReadoutRow {
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return [
    { label: 'Yüzeyde basınç düşüşü', symbol: 'Δp', value: locked ? HIDDEN : text(q, 'deltaP') },
    { label: 'Levhaya net kuvvet', symbol: 'F', value: locked ? HIDDEN : text(q, 'force') },
    { label: 'Jetin dönme açısı', symbol: 'θ', value: text(q, 'turn') },
    { label: 'Kalınlık / yarıçap', symbol: 't/R', value: text(q, 'thinRatio') },
  ];
}

/** Tuvale yazılan değer yazıları: tablonun metniyle aynı. */
export function sceneTexts(q: SimQuantities): { vText: string; dpText: string; fText: string } {
  return { vText: `V = ${text(q, 'v')}`, dpText: `Δp = ${text(q, 'deltaP')}`, fText: `F = ${text(q, 'force')}` };
}
