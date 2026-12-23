import { GHOST_WATER } from './geometry';
import type { SceneState } from './labels';
import { formatById } from '@/lib/sim/display';
import { firstorderSim, type FirstorderParams } from '@/lib/sim/firstorder.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladığı üç değer söylenir; sonuçlar tek tiredir. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(firstorderSim, q, id);

export interface ReadoutRow {
  id: 'temp' | 'progress' | 'remaining' | 'rate' | 'initialRate' | 'half';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return (['temp', 'progress', 'remaining', 'rate', 'initialRate', 'half'] as const).map((id) => {
    const { label, symbol } = firstorderSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : say(q, id) };
  });
}

const settings = (q: SimQuantities): string => `Su ${say(q, 'water')}, zaman sabiti ${say(q, 'tau')}, geçen süre ${say(q, 'time')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Boş bir sıcaklık ve zaman grafiği, yanında suya daldırılmış bir termometre. Eğri ve okumalar tahminden sonra görünür.';
  return (
    'Termometrenin sıcaklığı zamanla suyun sıcaklığına yaklaşır: eğri başta dik, sona doğru yatıktır. ' +
    "Suyun sıcaklığından aşağı beş sarkıt iner; boyları zaman sabitinin katlarında kalan farktır, her biri öncekinin %37'sidir. " +
    `Bayrak ${say(q, 'tau')} anındadır; başlangıç teğeti suyun sıcaklığına orada varır.` +
    (q.water === GHOST_WATER ? ' ' : ` Soluk eğri aynı termometrenin ${GHOST_WATER}\u202f°C'lik sudaki cevabıdır. `) +
    `${settings(q)}: sıcaklık ${say(q, 'temp')}.`
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${settings(q)}.`;
  return `${settings(q)}: sıcaklık ${say(q, 'temp')}, alınan yol ${say(q, 'progress')}, kalan fark ${say(q, 'remaining')}.`;
}

/** Tuvalin durumu; yazılan değerler tablonun ve kaydırıcıların metniyle aynıdır. */
export function sceneState(p: FirstorderParams, q: SimQuantities, locked: boolean): SceneState {
  return { ...p, locked, texts: { water: say(q, 'water'), tau: say(q, 'tau'), time: say(q, 'time'), temp: say(q, 'temp') } };
}
