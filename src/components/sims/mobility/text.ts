import { formatById } from '@/lib/sim/display';
import { mobilitySim, parseChain } from '@/lib/sim/mobility.sim';
import type { SimParams, SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca zincir anlatılır, sayım ve iz söylenmez. */
const NONE = '—';
const text = (q: SimQuantities, id: string): string => formatById(mobilitySim, q, id);

const SHAPES = ['nokta', 'çizgi', 'leke'] as const;
const MOTORS = ['kilitli', 'tek motor', 'iki motor'] as const;
const actualOf = (q: SimQuantities): 0 | 1 | 2 => q.actual as 0 | 1 | 2;

/** İz ve ölçüsü: çizginin uzunluğu cm, lekenin alanı cm² */
export function traceText(q: SimQuantities): string {
  const shape = SHAPES[actualOf(q)];
  if (shape === 'çizgi') return `${shape}, ${text(q, 'traceLength')}`;
  return shape === 'leke' ? `${shape}, ${text(q, 'traceArea')}` : shape;
}

export interface ReadoutRow {
  id: 'links' | 'joints' | 'brought' | 'taken' | 'mobility' | 'trace';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: Exclude<ReadoutRow['id'], 'trace'>): ReadoutRow => {
    const { label, symbol } = mobilitySim.quantities[id]!;
    return { id, label, symbol, value: locked ? NONE : text(q, id) };
  };
  return [
    row('links'),
    row('joints'),
    row('brought'),
    row('taken'),
    row('mobility'),
    { id: 'trace', label: 'Kalemin izi', symbol: '', value: locked ? NONE : traceText(q) },
  ];
}

/** Tuvalin yazıları: başlık ve alt alta çıkarma */
export interface SceneText {
  title: string;
  brought: string;
  taken: string;
  rest: string;
}

export const sceneText = (q: SimQuantities): SceneText => ({
  title: `Kalemin izi: ${SHAPES[actualOf(q)]}, ${MOTORS[actualOf(q)]}`,
  brought: `${(q.links as number) - 1} hareketli çubuk × 3 = ${text(q, 'brought')}`,
  taken: `${text(q, 'joints')} mafsal × 2 = ${text(q, 'taken')}`,
  rest: `F = ${text(q, 'brought')} − ${text(q, 'taken')} = ${text(q, 'mobility')}`,
});

export const SPECIAL_TEXT =
  'Sayım 0 diyor, mekanizma yürüyor: ara çubuk öbürlerine eşit ve paralel olduğu için yeni bir kısıt getirmez. Formül boylara bakmaz.';

/** Zincirin sözle anlatımı: kontrollerin seçtiği */
function chainText(params: SimParams): string {
  const { ring, brace, parallel } = parseChain(params);
  const names = ['Üç', 'Dört', 'Beş'];
  return `${names[ring - 3]} çubuklu halka${parallel ? ', kollar eşit ve paralel' : ''}${brace ? ', ara çubuk takılı' : ''}`;
}

const motionText = (q: SimQuantities): string => {
  if (actualOf(q) === 0) return 'mekanizma kilitli, kalem tek noktada durur';
  return `kalem ${actualOf(q) === 1 ? 'çizgi çizer' : 'leke bırakır'}, ${MOTORS[actualOf(q)]} gerekir`;
};

export function stageLabel(params: SimParams, q: SimQuantities, locked: boolean): string {
  const scenery = `Mafsallarla bağlı çubuklar; biyelin ortasında bir kalem. ${chainText(params)}.`;
  if (locked) return `${scenery} Kalemin izi ve sayım tahminden sonra görünür.`;
  return `${scenery} Sonuç: ${motionText(q)}. Sayım: ${sceneText(q).rest}.`;
}

export function summaryText(params: SimParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `${chainText(params)}.`;
  const count = `${text(q, 'links')} uzuv, ${text(q, 'joints')} mafsal, F = ${text(q, 'mobility')}`;
  return `${chainText(params)}: ${count}; ${motionText(q)}.${q.special ? ' Sayım 0 olduğu hâlde mekanizma yürüyor.' : ''}`;
}
