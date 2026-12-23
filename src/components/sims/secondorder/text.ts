import type { SecondOrder } from '@/lib/physics/secondorder';
import { formatById } from '@/lib/sim/display';
import { STRING_HEIGHT, secondorderSim } from '@/lib/sim/secondorder.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { GHOST_OMEGA } from './geometry';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladığı iki değer söylenir; sonuçlar tek tiredir. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(secondorderSim, q, id);
/** "yok" yalnızca ζ ≥ 1 için yazılır: ζ = 0,95'te aşım %0,01'dir, "%0" yazılır. */
const overshoots = (q: SimQuantities): boolean => Number(q.zeta) < 1;
const overshootLabel = (q: SimQuantities): string => (overshoots(q) ? `${say(q, 'overshoot')} aşım` : 'aşım yok');

export interface ReadoutRow {
  id: 'peak' | 'overshoot' | 'peakTime' | 'settling';
  label: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return (['peak', 'overshoot', 'peakTime', 'settling'] as const).map((id) => {
    const missing = !overshoots(q) && (id === 'overshoot' || id === 'peakTime');
    return { id, label: secondorderSim.quantities[id]!.label, value: locked ? HIDDEN : missing ? 'yok' : say(q, id) };
  });
}

const settings = (q: SimQuantities): string => `Doğal açısal frekans ${say(q, 'omega')}, sönüm oranı ${say(q, 'zeta')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return "Boş bir yükseklik ve zaman grafiği: yerde bir drone, 1 metrede hedef çizgisi, onun üstünde gergin bir ip. Drone'un izi ve okumalar tahminden sonra görünür.";
  const way = overshoots(q)
    ? `Drone'un izi hedefi aşar ve ${say(q, 'peakTime')} sonra ${say(q, 'peak')} yükseklikte tepe yapar; tepe ipin ${Number(q.peak) > STRING_HEIGHT ? 'üstündedir' : 'altındadır'}.`
    : "Drone'un izi hedefe alttan yaklaşır ve onu aşmaz.";
  const ghost = `Soluk iz, aynı sönüm oranıyla doğal açısal frekansı 1\u202frad/s olan drone'undur${overshoots(q) ? '; iki tepe aynı yüksekliktedir' : ''}.`;
  return `${way} ${q.omega === GHOST_OMEGA ? '' : `${ghost} `}${settings(q)}: oturma süresi ${say(q, 'settling')}.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${settings(q)}.`;
  const top = overshoots(q) ? `aşım ${say(q, 'overshoot')}, en yüksek nokta ${say(q, 'peak')}, tepe zamanı ${say(q, 'peakTime')}` : 'aşım yok';
  return `${settings(q)}: ${top}, oturma süresi ${say(q, 'settling')}.`;
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: SecondOrder, q: SimQuantities, locked: boolean): SceneState {
  return { ...p, locked, texts: { overshoot: overshootLabel(q), settling: say(q, 'settling') } };
}
