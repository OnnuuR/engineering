import { sectionOf, stressAt } from '@/lib/physics/flexure';
import { formatById } from '@/lib/sim/display';
import { flexureSim, type FlexureParams } from '@/lib/sim/flexure.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(flexureSim, q, id);

const sectionText = (p: FlexureParams, q: SimQuantities): string =>
  p.h === 0
    ? 'Kesit yalnız levha, 100 × 20\u202fmm'
    : `Kesit 100 × 20\u202fmm levha ve altında ${say(q, 'b')} kalın, ${say(q, 'h')} yüksek gövde`;

const stressText = (p: FlexureParams, q: SimQuantities): string =>
  p.moment === 0 ? 'Moment yok, gerilme yok' : `Alt yüzde çekme ${say(q, 'tension')}, üst yüzde basma ${say(q, 'compression')}`;

export function stageLabel(p: FlexureParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Alt yüzü çekilecek biçimde eğilen levhanın yandan görünüşü ve altında kesiti. Gerilme dağılımı tahminden sonra çizilir.';
  const wings = p.moment === 0 ? '' : ' Gerilme tarafsız eksende sıfırdan başlar, iki yüze doğru düz bir çizgiyle büyür.';
  return `Eğilen kirişin yandan görünüşü, altında kesiti ve gerilme dağılımı. ${sectionText(p, q)}. ${stressText(p, q)}.${wings} Değerler tabloda.`;
}

export function summaryText(p: FlexureParams, q: SimQuantities, locked: boolean): string {
  const given = `${sectionText(p, q)}. Moment ${say(q, 'moment')}`;
  if (locked) return `${given}.`;
  return `${given}. ${stressText(p, q)}. Tarafsız eksen üst yüzden ${say(q, 'centroid')} aşağıda, yüksekliğin ortası ${say(q, 'middle')} aşağıda.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export const readoutRows = (q: SimQuantities, locked: boolean): ReadoutRow[] =>
  ['tension', 'compression', 'centroid', 'offset', 'c', 'inertia', 'modulus', 'area'].map((id) => {
    const { label, symbol } = flexureSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : say(q, id) };
  });

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: FlexureParams, q: SimQuantities, locked: boolean): SceneState {
  const plate = sectionOf({ b: p.b, h: 0 });
  return {
    ...p,
    section: sectionOf(p),
    tension: q.tension as number,
    compression: q.compression as number,
    plain: stressAt(plate, p.moment, plate.depth),
    locked,
    texts: { moment: `M = ${say(q, 'moment')}`, tension: `çekme ${say(q, 'tension')}`, compression: `basma ${say(q, 'compression')}` },
  };
}
