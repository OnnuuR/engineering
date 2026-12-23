import type { InvoluteParams } from '@/lib/sim/involute.sim';
import { involuteSim } from '@/lib/sim/involute.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca eksen aralığı yazılır; oran kapının cevabıdır. Kavrama
 * oranı 1'in altındayken çevrim oranı yoktur: tek tire.
 */
const NONE = '—';
const text = (q: SimQuantities, id: string): string => formatById(involuteSim, q, id);

export interface ReadoutRow {
  id: 'ratio' | 'angle' | 'contactRatio' | 'backlash' | 'center';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: ReadoutRow['id'], open = false): ReadoutRow => {
    const { label, symbol } = involuteSim.quantities[id]!;
    return { id, label, symbol, value: locked && !open ? NONE : text(q, id) };
  };
  return [row('ratio'), row('angle'), row('contactRatio'), row('backlash'), row('center', true)];
}

export const GAPPED_TEXT = 'Kavrama oranı 1\'in altında: bir çift, sonraki değmeden ayrılıyor. Dişler arada boşta kalır ve vurur; çevrim oranı sabit değildir.';

const setting = (q: SimQuantities): string => `${text(q, 'z1')} ve ${text(q, 'z2')} diş, eksen aralığı ${text(q, 'center')}`;

export function stageLabel(q: SimQuantities, view: InvoluteParams['view'], locked: boolean): string {
  const scenery = `Yan yana iki dişli (${setting(q)}): bir pencerede bütünü, öbüründe değme bölgesi yakından.`;
  if (locked) return `${scenery} Kavrama hattı ve değerler tahminden sonra görünür.`;
  const drawing =
    view === 'rope'
      ? 'Dişlerin yerinde temel daireler ve aralarında gergin bir ip var. İpin düğümlerinde iki evolvent birbirine değer.'
      : 'Dişler, iki temel dairenin ortak teğeti olan kavrama hattı üstünde değer; itiş okları bu doğru boyuncadır.';
  return `${scenery} ${drawing} Hat, eksenler doğrusuna dik yönle ${text(q, 'angle')} açı yapar. Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, view: InvoluteParams['view'], locked: boolean): string {
  const drawing = view === 'rope' ? 'İp çizimi. ' : '';
  if (locked) return `${drawing}${setting(q)}.`;
  const ratio = q.gapped ? 'dişler arada boşta kalıyor, sabit çevrim oranı yok' : `çevrim oranı ${text(q, 'ratio')}`;
  return `${drawing}${setting(q)}: ${ratio}, kavrama açısı ${text(q, 'angle')}, kavrama oranı ${text(q, 'contactRatio')}.`;
}
