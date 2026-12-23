import { bowRadius } from '@/lib/physics/dislocation';
import { formatNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { dislocationSim, type DislocationParams } from '@/lib/sim/dislocation.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(dislocationSim, q, id);
const ropeText = (q: SimQuantities): string => (q.passes === true ? 'geçer' : 'durur');
const densityText = ({ density }: DislocationParams): string => `1\u202fmm³'te ${formatNumber(density, 0)}\u202fkm`;

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: DislocationParams, q: SimQuantities, locked: boolean, sweep = 1): SceneState {
  return {
    ...p, locked, sweep,
    strength: q.strength as number,
    passes: q.passes === true,
    texts: { density: [densityText(p), say(q, 'density')], stress: say(q, 'stress'), strength: say(q, 'strength'), rope: ropeText(q) },
  };
}

/** İpin nerede olduğu; üç hâl çizimdekilerdir. */
function whereRope({ stress }: DislocationParams, q: SimQuantities): string {
  if (q.passes === true) return 'ip geçer, pencere baştan başa boyalı';
  return Number.isFinite(bowRadius(stress)) ? 'ip durur, ağaçlara takılı' : 'ip durur, ağaçlara varmadan düz yatıyor';
}

export function stageLabel(p: DislocationParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Kayma düzlemine tepeden bakış: sık bir orman ve önünde duran bir ip. Gerilme ve dayanım tahminden sonra çizilir.';
  return (
    `Kayma düzlemine tepeden bakış: ${densityText(p)} dislokasyon, ağaç aralığı ${say(q, 'spacing')}. ` +
    `Uygulanan gerilme ${say(q, 'stress')}, akma dayanımı ${say(q, 'strength')}: ${whereRope(p, q)}.`
  );
}

export function summaryText(p: DislocationParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Akma dayanımı ve ipin geçip geçmediği tahminden sonra görünür.';
  return `${densityText(p)} dislokasyon, gerilme ${say(q, 'stress')}: akma dayanımı ${say(q, 'strength')}, ip ${ropeText(q)}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, value: string, label = dislocationSim.quantities[id]!.label): ReadoutRow => ({
    id, label, symbol: dislocationSim.quantities[id]!.symbol, value: locked ? HIDDEN : value,
  });
  return [row('strength', say(q, 'strength')), row('passes', ropeText(q), 'İp'), row('spacing', say(q, 'spacing')), row('share', say(q, 'share'))];
}
