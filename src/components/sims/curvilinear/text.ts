import { curvilinearSim, type Axes, type CurvilinearParams } from '@/lib/sim/curvilinear.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { Tone } from './labels';

/** Görünümün metinleri (saf). Kapı kilitliyken okumaların ve bileşenlerin hiçbiri yazılmaz: cevap r̈'dedir. */
const text = (q: SimQuantities, id: string): string => formatById(curvilinearSim, q, id);

export const HIDDEN = '—';

/** Çizimdeki üç gösterge, yukarıdan aşağıya; çubukları aynı ölçektedir. */
export const GAUGES = [
  { id: 'at', name: 'sürat göstergesi: v̇', tone: 't' },
  { id: 'rDotDot', name: 'radar: r̈', tone: 'r' },
  { id: 'total', name: 'arabanın ivmesi: a', tone: 'arrow' },
] as const satisfies ReadonlyArray<{ id: string; name: string; tone: Tone }>;

export const gaugeValue = (q: SimQuantities, id: string): string => text(q, id);

type Line = { text: string; tone: Tone };

/** Okun seçili eksenlerdeki iki parçası, renkleriyle. */
export function bandLines(q: SimQuantities, axes: Axes): [Line, Line] {
  return axes === 'nt'
    ? [
        { text: `teğetsel = ${text(q, 'at')}`, tone: 't' },
        { text: `normal = ${text(q, 'an')}`, tone: 'n' },
      ]
    : [
        { text: `radyal = ${text(q, 'radial')}`, tone: 'r' },
        { text: `enine = ${text(q, 'transverse')}`, tone: 'θ' },
      ];
}

export interface ReadoutRow {
  id: string;
  label: string;
  /** Simge: taban, alt simge ve gerisi (a_t = v̇) */
  symbol: { base: string; sub?: string; rest?: string };
  value: string;
}

/** Tablo iki takımı birden yazar: üstte yola, altta radara göre; toplam ikisinin de altındadır. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: ReadoutRow['symbol']): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : text(q, id) });
  return [
    row('at', 'Teğetsel ivme', { base: 'a', sub: 't', rest: ' = v̇' }),
    row('an', 'Normal ivme', { base: 'a', sub: 'n', rest: ' = v²/ρ' }),
    row('rDotDot', 'Uzaklığın ikinci türevi', { base: 'r̈' }),
    row('spin', 'Eksenlerin dönmesi', { base: 'r·ω²' }),
    row('radial', 'Radyal ivme', { base: 'a', sub: 'r', rest: ' = r̈ − r·ω²' }),
    row('transverse', 'Enine ivme', { base: 'a', sub: 'θ' }),
    row('total', 'Toplam ivme', { base: 'a' }),
  ];
}

const place = (p: CurvilinearParams, q: SimQuantities): string => `Araba ${q.curve ? 'virajda' : 'düz yolda'}, yolun ${text(q, 's')} noktasında; sürati ${text(q, 'v')}${p.at === 0 ? ' ve sabit' : p.at > 0 ? ', artıyor' : ', azalıyor'}`;
const absolute = (q: SimQuantities, id: string): string => text({ ...q, [id]: Math.abs(q[id] as number) }, id);
/** Sıfırdan farklı parça, yönü sözle: "geriye 4,00 m/s²" */
const part = (q: SimQuantities, id: string, plus: string, minus: string): string => {
  const value = absolute(q, id);
  return /[1-9]/.test(value.split('\u202f')[0]!) ? `${(q[id] as number) > 0 ? plus : minus} ${value}` : 'sıfır';
};

const parts = (q: SimQuantities, axes: Axes): string =>
  axes === 'nt'
    ? `teğetsel parça ${part(q, 'at', 'ileriye', 'geriye')}, normal parça ${part(q, 'an', 'virajın içine', '')}`
    : `radyal parça ${part(q, 'radial', 'radardan dışa', 'radara doğru')}, enine parça ${part(q, 'transverse', 'açının arttığı yöne', 'açının azaldığı yöne')}`;

export function stageLabel(p: CurvilinearParams, q: SimQuantities, locked: boolean): string {
  const scene = 'Kuş bakışı bir yol: önce düz, sonra sola viraj. Yolun kıyısında arabayı izleyen bir radar var.';
  if (locked) return `${scene} Göstergeler ve ivme oku tahminden sonra görünür.`;
  const arrow = text(q, 'total') === text({ ...q, total: 0 }, 'total') ? 'Arabanın üstünde ivme oku yok' : `Arabanın üstündeki ivme oku ${p.axes === 'nt' ? 'yola' : 'radara'} göre iki parçaya bölünmüş`;
  return `${scene} ${place(p, q)}. ${arrow}. Değerler tabloda.`;
}

export function summaryText(p: CurvilinearParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `${place(p, q)}.`;
  const reading = part(q, 'rDotDot', 'artı', 'eksi');
  return `${place(p, q)}. Toplam ivme ${text(q, 'total')}: ${parts(q, p.axes)}. Radarda uzaklığın ikinci türevi ${reading}.`;
}
