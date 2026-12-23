import { formatById } from '@/lib/sim/display';
import { gyroscopeSim } from '@/lib/sim/gyroscope.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { SPIN_SLOWDOWN } from './loop';

/** Görünümün metinleri (saf). Kapı kilitliyken dolanmanın değerleri (kapının cevabı) yazılmaz. */
const text = (q: SimQuantities, id: string): string => formatById(gyroscopeSim, q, id);

const HIDDEN = '—';

/** Açıklama listesi; `swatch` hem görünümün stilindeki renk anahtarı hem çizimin rengidir (`renderer.ts`). */
export const LEGEND = [
  { swatch: 'spin', text: `Teker: 2,5\u202fkg, yarıçapı 0,28\u202fm; ok dönme yönünü gösterir, dönmesi ${SPIN_SLOWDOWN} kat yavaş çizilir` },
  { swatch: 'momentum', text: 'Açısal momentum H: boyu dönme hızıyla orantılı' },
  {
    swatch: 'push',
    text: "Ağırlık; üstten bakışta momenti M: yönü mille birlikte döner. Boyalı dilim, mil sağdayken başlayan 1\u00a0saniyedir; yayı, M'nin ok ucunu ittiği yoldur",
  },
  { swatch: 'support', text: 'Mafsalın tepkisi' },
  { swatch: 'tick', text: 'Çentikler: ok ucunun her saniye vardığı yer' },
] as const;

export type SwatchId = (typeof LEGEND)[number]['swatch'];

export interface SceneTexts {
  side: string;
  dial: string;
  support: readonly [string, string, string];
  weight: readonly [string, string, string];
  sweep: readonly [string, string];
  turn: readonly [string, string];
}

export const sceneTexts = (q: SimQuantities): SceneTexts => ({
  side: 'yandan',
  dial: 'üstten',
  support: ['mafsal', text(q, 'weight'), 'yukarı'],
  weight: ['ağırlık', text(q, 'weight'), 'aşağı'],
  sweep: ['1 saniyede', text(q, 'sweep')],
  turn: ['bir tur', text(q, 'turn')],
});

/** Dolanmanın yönü, sözle. */
const directionOf = (q: SimQuantities): string => (q.clockwise ? 'saat yönünde' : 'saat yönünün tersine');

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, value = text(q, id)): ReadoutRow => {
    const { label, symbol } = gyroscopeSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : value };
  };
  return [
    row('moment'),
    row('rate'),
    row('sweep'),
    row('turn'),
    { id: 'direction', label: 'Dolanma yönü, üstten', symbol: '', value: locked ? HIDDEN : directionOf(q) },
  ];
}

/** H okunun yönü, çizildiği yere göre: ok hep mafsaldan başlar. Tanımdaki seçeneklerin adlarıyla aynı söz. */
const arrowSide = (q: SimQuantities): string => (q.clockwise ? 'tekerin tersine' : 'tekere doğru');

/** Tuvalin sözle karşılığı. */
export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scene =
    'İki bakış. Yandan: bir direğin tepesindeki mafsala tek ucundan oturan yatay mil ve milin üstünde dönen teker; ' +
    'milin öbür ucu boşta. Üstten: aynı mil ve teker.';
  if (locked) return `${scene} Bir ok tekerin dönme yönünü gösteriyor; öbür oklar ve değerler tahminden sonra görünür.`;
  return (
    `${scene} Açısal momentum oku ${arrowSide(q)} bakıyor. Ağırlığın momenti ucunu yana itiyor; ok bir saniyede ` +
    `${text(q, 'sweep')} dönüyor, mil ${directionOf(q)} dolanıyor. Çentikler ok ucunun her saniye vardığı yeri gösterir.`
  );
}

/** Ekran okuyucunun, değerler durulunca duyduğu özet: her kontrolü ve sonucunu söyler. */
export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `Teker ${text(q, 'omega')} ile dönüyor, mafsala uzaklığı ${text(q, 'd')}, H oku ${arrowSide(q)} bakıyor`;
  if (locked) return `${head}.`;
  return (
    `${head}. Ağırlığın momenti ${text(q, 'moment')}. Mil üstten bakınca ${directionOf(q)} dolanıyor: ` +
    `bir saniyede ${text(q, 'sweep')}, bir tur ${text(q, 'turn')}.`
  );
}
