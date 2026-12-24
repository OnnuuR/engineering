import { SHEETS, type SheetId } from '@/lib/physics/springback';
import { SHEET_NAMES, sheetQuantity, springbackSim, type SheetQuantity, type SpringbackParams } from '@/lib/sim/springback.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(springbackSim, q, id);
const upper = (name: string): string => name.charAt(0).toLocaleUpperCase('tr') + name.slice(1);
/** Tablonun sütun başlıkları ve tuvaldeki satırların adları */
export const SHEET_HEADS = SHEETS.map((sheet) => upper(SHEET_NAMES[sheet]));

const angles = (q: SimQuantities): string => SHEETS.map((sheet) => `${SHEET_NAMES[sheet]} ${say(q, sheetQuantity(sheet, 'Angle'))}`).join(', ');
const tool = (q: SimQuantities): string => `Kalıbın bükme açısı ${say(q, 'die')}, yarıçapı ${say(q, 'radius')}.`;

function progress(p: SpringbackParams, q: SimQuantities): string {
  if (p.release === 0) return `Yük duruyor: üç sac da kalıpta, üst üste, ${say(q, 'die')} bükülü.`;
  const load = p.release === 100 ? 'Yükün tamamı kalktı, kalıp açık' : `Yükün %${p.release} kadarı bırakıldı`;
  return `${load}. Sacların bükme açısı: ${angles(q)}.`;
}

export function stageLabel(p: SpringbackParams, q: SimQuantities, locked: boolean): string {
  const scene = 'Sacın bir kolu tutucunun altında yatay, öbürü kalıbın üstünden aşağı bükülü; arkada iletki.';
  if (locked) return `${scene} Üç sac aynı kalıpta, üst üste, ${say(q, 'die')} bükülü. Yük kalkınca vardıkları açılar tahminden sonra çizilir.`;
  return `${scene} ${tool(q)} ${progress(p, q)}`;
}

export function summaryText(p: SpringbackParams, q: SimQuantities, locked: boolean): string {
  return locked ? `${tool(q)} Üç sac kalıpta.` : `${tool(q)} ${progress(p, q)}`;
}

export interface ReadoutRow {
  id: SheetQuantity;
  label: string;
  symbol: string;
  cells: readonly string[];
}

/** Birim satırın başlığındadır: üç sayı sütunu en dar telefona da sığar. Yüzde ve derece sayıya bitişiktir. */
const ROWS: ReadonlyArray<readonly [id: SheetQuantity, label: string, symbol: string]> = [
  ['Modulus', 'Elastisite modülü', 'E (GPa)'],
  ['Yield', 'Akma dayanımı', 'σ_akma (MPa)'],
  ['Share', 'Elastik pay', 'σ_akma/E'],
  ['Radius', 'Bükme yarıçapı', 'R (mm)'],
  ['Angle', 'Bükme açısı', 'θ'],
  ['Back', 'Geri yaylanma', 'θ_k\u00a0−\u00a0θ'],
];

/** Her sac bir sütundur. Kapı kapalıyken bütün hücreler gizlidir. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const cell = (sheet: SheetId, id: SheetQuantity) => say(q, sheetQuantity(sheet, id)).replace(/\u202f.+$/u, '');
  return ROWS.map(([id, label, symbol]) => ({ id, label, symbol, cells: SHEETS.map((sheet) => (locked ? HIDDEN : cell(sheet, id))) }));
}

/** Tuvalin durumu; yazılan açılar tablonun metniyle aynıdır. */
export function sceneState(p: SpringbackParams, q: SimQuantities, locked: boolean): SceneState {
  const bend = (sheet: SheetId) => ({ angle: q[sheetQuantity(sheet, 'Angle')] as number, radius: q[sheetQuantity(sheet, 'Radius')] as number });
  // Dar tuvalde geniş yazıyla uzun ad sığmaz.
  const names = (sheet: SheetId, i: number) => (sheet === 'strong' ? [SHEET_HEADS[i]!, 'Dayanımlı çelik'] : [SHEET_HEADS[i]!]);
  return {
    die: { angle: p.die, radius: p.radius },
    released: p.release / 100,
    sheets: { steel: bend('steel'), strong: bend('strong'), aluminium: bend('aluminium') },
    locked,
    rows: [
      { id: 'die', names: ['Kalıp'], value: say(q, 'die') },
      ...SHEETS.map((sheet, i) => ({ id: sheet, names: names(sheet, i), value: say(q, sheetQuantity(sheet, 'Angle')) })),
    ],
  };
}
