import { partsPerHour } from '@/lib/physics/toollife';
import { formatById } from '@/lib/sim/display';
import { PATH, RANGES, toollifeSim, type ToollifeParams } from '@/lib/sim/toollife.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(toollifeSim, q, id);

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: ToollifeParams, q: SimQuantities, locked: boolean): SceneState {
  const best = q.bestSpeed as number;
  return {
    ...p, locked,
    life: q.life as number, cut: q.cutTime as number, parts: q.parts as number,
    best: { speed: best, parts: partsPerHour(best, p.change, PATH) },
    texts: { life: say(q, 'life'), change: say(q, 'change'), cut: say(q, 'cutTime'), idle: say(q, 'changeTime'), parts: say(q, 'parts'), best: say(q, 'bestSpeed') },
  };
}

/** Noktanın bayrağa göre yeri; tepeye en yakın kaydırıcı basamağı tepe sayılır. */
function placeOf({ speed }: ToollifeParams, q: SimQuantities): string {
  const gap = speed - (q.bestSpeed as number);
  if (Math.abs(gap) <= RANGES.speed.step / 2) return 'tepede';
  return gap < 0 ? 'tepenin solunda' : 'tepenin sağında';
}

export function stageLabel(p: ToollifeParams, q: SimQuantities, locked: boolean): string {
  const hour =
    `Ortalama bir saatin şeridi, kesme hızı ${say(q, 'speed')}: takım ömrü ${say(q, 'life')}, uç değiştirme süresi ${say(q, 'change')}. ` +
    `Saatin toplamında kesme ${say(q, 'cutTime')}, uç değiştirme ${say(q, 'changeTime')}.`;
  if (locked) return `${hour} Çıkan parça ve eğri tahminden sonra çizilir.`;
  return `${hour} Çıkan parça ${say(q, 'parts')}. Hız-parça eğrisinin tepesinde ${say(q, 'bestSpeed')} yazan bir bayrak var; nokta ${placeOf(p, q)}.`;
}

export function summaryText(p: ToollifeParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Çıkan parça tahminden sonra görünür.';
  return (
    `Kesme hızı ${say(q, 'speed')}, uç değiştirme süresi ${say(q, 'change')}: takım ömrü ${say(q, 'life')}, ` +
    `saatte çıkan parça ${say(q, 'parts')}. En çok parçayı veren hız ${say(q, 'bestSpeed')}.`
  );
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

const ROWS = ['life', 'cutTime', 'changeTime', 'parts', 'bestSpeed', 'bestLife'] as const;

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return ROWS.map((id) => {
    const { label, symbol } = toollifeSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : say(q, id) };
  });
}
