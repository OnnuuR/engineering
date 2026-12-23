import { formatNumber, joinValue } from '@/lib/format';
import { tensionRatio } from '@/lib/physics/capstan';
import { capstanSim, type CapstanParams } from '@/lib/sim/capstan.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { thingOf } from './things';

/** Görünümün metinleri (saf): çizimin yazıları, tablo ve ekran okuyucu özeti. Sayılar modelin biçimiyle yazılır. */
export const HIDDEN = '—';

/** Açıklama listesi; `swatch` görünümün stilindeki renk anahtarıdır. */
export const LEGEND: ReadonlyArray<{ swatch: string; text: string }> = [
  { swatch: 'rope', text: 'Halat: çekme büyüdükçe kalınlaşır (kalınlık logaritmik)' },
  { swatch: 'factor', text: 'Sarımın yanındaki sayı: o turun çekmeyi kaç katına çıkardığı' },
  { swatch: 'load', text: 'Yük: halat kaymadan tutulan en büyük ağırlık' },
];

/** Bir yazının yazılışları, uzundan kısaya: sığan ilki çizilir. */
export type Variants = readonly [string, ...string[]];
export interface StageTexts {
  hand: Variants;
  /** Sarımların çarpanları, yükten ele doğru; yarım kalan tur sondadır */
  factors: Array<{ text: string; half: boolean }>;
  /** Halat yükten 1, 2 … tur uzakta, babanın önünden geçerken oradaki çekme (elin ve yükün değeri hariç) */
  between: string[];
  load: Variants;
  mass: Variants;
  thing: Variants;
}

const factor = (value: number): string => `×${formatNumber(value, 1)}`;

export function stageTexts({ turns, mu }: CapstanParams, q: SimQuantities): StageTexts {
  const whole = Math.floor(turns);
  const [hand, load] = [formatById(capstanSim, q, 'hand'), formatById(capstanSim, q, 'load')];
  const { text } = thingOf(q.mass as number);
  const pullAt = (turn: number) => formatById(capstanSim, { ...q, load: (q.load as number) / (q.perTurn as number) ** turn }, 'load');
  return {
    hand: [`T₁ = ${hand}`, hand],
    factors: [
      ...Array.from({ length: whole }, () => ({ text: factor(q.perTurn as number), half: false })),
      ...(turns > whole ? [{ text: factor(tensionRatio(mu, Math.PI)), half: true }] : []),
    ],
    between: Array.from({ length: Math.ceil(turns) - 1 }, (_, i) => pullAt(i + 1)),
    load: [`T₂ = ${load}`, load],
    mass: [formatById(capstanSim, q, 'mass')],
    thing: [text, text.replace(/ kadar$/u, ''), text.split(' ').at(-2)!],
  };
}

export interface ReadoutRow {
  id: string;
  name: string;
  symbol: string;
  value: string;
}

/** Kilitliyken kapının sorduğu artışı ele veren okumalar gizlidir; bir turun yükünü soru zaten söyler. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, name: string, gated = false): ReadoutRow => ({
    id,
    name,
    symbol: capstanSim.quantities[id]!.symbol,
    value: gated && locked ? HIDDEN : formatById(capstanSim, q, id),
  });
  return [
    row('beta', 'Sarım açısı'),
    row('contact', 'Babaya değen halat'),
    row('hand', 'Elin çekmesi'),
    row('perTurn', 'Bir turun çarpanı', true),
    row('ratio', 'Çekmelerin oranı', true),
    row('friction', 'En büyük sürtünme', true),
    row('mass', 'Yükün kütle karşılığı'),
    row('load', 'En büyük yük'),
  ];
}

const turnsText = (turns: number): string => (turns === 0.5 ? 'yarım tur' : `${formatNumber(turns, 1, true)} tur`);

/** Çizimin sözle karşılığı; ekran okuyucunun duyurusu da budur. */
export function stageLabel({ turns, mu, d }: CapstanParams, q: SimQuantities, locked: boolean): string {
  const text = (id: string) => formatById(capstanSim, q, id);
  const scene =
    `Rıhtımdaki babaya halat ${turnsText(turns)} sarılı. Baba ${joinValue({ value: formatNumber(d, 0), unit: 'cm' })} çapında, ` +
    `sürtünme katsayısı ${formatNumber(mu, 2)}. El boştaki ucu ${text('hand')} ile çekiyor; öbür uçta bir yük asılı.`;
  const load = `Halat kaymadan tutulan en büyük yük ${text('load')}: ${text('mass')}, ${thingOf(q.mass as number).text}.`;
  if (locked) return `${scene} ${load} Turların çarpanı tahminden sonra çizilir.`;
  return `${scene} ${load} Her tam tur çekmeyi ${text('perTurn')} katına çıkarır; babaya değen halat ${text('contact')}.`;
}
