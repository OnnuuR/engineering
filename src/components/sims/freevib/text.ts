import { formatNumber, joinValue } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { FIRST_AMPLITUDE, freevibSim } from '@/lib/sim/freevib.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { LabelTexts } from './labels';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken geçiş anı, hızlar ve salınımın süresi (kapının cevabı) hiçbirinde
 * yazılmaz; statik çökme açık kalır.
 */
export const HIDDEN = '—';
const text = (q: SimQuantities, id: string): string => formatById(freevibSim, q, id);
const FIRST = joinValue({ value: formatNumber(FIRST_AMPLITUDE, 0), unit: 'mm' });

export interface ReadoutRow {
  id: 'amplitude' | 'arrival' | 'speed' | 'omega' | 'freq' | 'period' | 'sag';
  label: string;
  /** Kilitliyken geçişin simgesi yazılmaz: T/4 cevabı sezdirirdi. */
  symbol: string;
  /** İki kütlenin ayrı değerleri ya da ikisinin ortak değeri */
  values: readonly [string, string] | readonly [string];
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const shown = (id: string): string => (locked ? HIDDEN : text(q, id));
  return [
    { id: 'amplitude', label: 'Genlik', symbol: 'A', values: [FIRST, text(q, 'a')] },
    { id: 'arrival', label: 'Dengeden ilk geçiş', symbol: locked ? '' : 'T/4', values: [shown('arrival'), shown('arrival')] },
    { id: 'speed', label: 'En büyük hız', symbol: 'Aωₙ', values: [shown('speed1'), shown('speed2')] },
    { id: 'omega', label: 'Doğal açısal frekans', symbol: 'ωₙ', values: [shown('omega')] },
    { id: 'freq', label: 'Doğal frekans', symbol: 'fₙ', values: [shown('freq')] },
    { id: 'period', label: 'Periyot', symbol: 'T', values: [shown('period')] },
    { id: 'sag', label: 'Statik çökme', symbol: 'δ', values: [text(q, 'sag')] },
  ];
}

/** Tuvalin yazıları. `slow`: hareket oynuyor. */
export const sceneTexts = (q: SimQuantities, locked: boolean, slow: boolean): LabelTexts => ({
  sag: text(q, 'sag'),
  live: locked ? null : { freq: text(q, 'freq'), period: text(q, 'period'), quarter: text(q, 'arrival') },
  slow: slow && !locked,
});

const SCENERY = 'Aynı tavana asılı bir boş yay ve iki özdeş kütle-yay; sağda kütlelerin denge konumundan uzaklığının zaman grafiği.';

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return `${SCENERY} Yayların statik çökmesi ${text(q, 'sag')}. Okumalar tahminden sonra görünür.`;
  return (
    `${SCENERY} Birinci kütlenin genliği ${FIRST}, ikincininki ${text(q, 'a')}. İki eğri denge çizgisini ` +
    `aynı anlarda keser, ilk kez ${text(q, 'arrival')} sonra. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `Kütle ${text(q, 'm')}, yay katsayısı ${text(q, 'k')}, ikinci kütlenin genliği ${text(q, 'a')}`;
  if (locked) return `${head}: statik çökme ${text(q, 'sag')}.`;
  return (
    `${head}: doğal frekans ${text(q, 'freq')}, statik çökme ${text(q, 'sag')}. İki kütle de dengeden ilk kez ` +
    `${text(q, 'arrival')} sonra geçer; en büyük hızları ${text(q, 'speed1')} ve ${text(q, 'speed2')}.`
  );
}
