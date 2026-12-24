import { formatById } from '@/lib/sim/display';
import { cutOf, merchantSim, type MerchantParams } from '@/lib/sim/merchant.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
const text = (q: SimQuantities, id: string): string => formatById(merchantSim, q, id);

/** Kilitliyken tabloda gizlenen değerin yerine */
export const HIDDEN = '—';

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scene = 'Takım sola doğru keser; önündeki tabaka kayma düzleminde dilim dilim kayıp talaş olur.';
  if (locked) return `${scene} Kuvvetler ve Merchant dairesi tahminden sonra çizilir.`;
  return (
    `${scene} Kayma açısı ${text(q, 'phi')}, talaş kalınlığı ${text(q, 'chip')}. Yanında Merchant dairesi: çapı bileşke ` +
    `kuvvet, ${text(q, 'resultant')}. Kesme ve itme, kayma düzlemi, takım yüzü: üç dik üçgenin köşesi de dairenin üstünde. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities): string {
  return (
    `Kesilmemiş kalınlık ${text(q, 'depth')}, talaş kalınlığı ${text(q, 'chip')}, kayma açısı ${text(q, 'phi')}. ` +
    `Kesme kuvveti ${text(q, 'cutting')}, itme kuvveti ${text(q, 'thrust')}, bileşke ${text(q, 'resultant')}.`
  );
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

const ROWS = ['cutting', 'thrust', 'shear', 'planeNormal', 'friction', 'normal', 'resultant', 'phi', 'chip', 'ratio'] as const;

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return ROWS.map((id) => {
    const { label, symbol } = merchantSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : text(q, id) };
  });
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: MerchantParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    cut: cutOf(p),
    rake: (p.rake * Math.PI) / 180,
    depth: p.depth,
    locked,
    phi: `φ = ${text(q, 'phi')}`,
    chip: `t_c = ${text(q, 'chip')}`,
    cutting: `F_c = ${text(q, 'cutting')}`,
    resultant: `R = ${text(q, 'resultant')}`,
  };
}
