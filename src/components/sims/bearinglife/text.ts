import { BEARINGLIFE_RANGES, BEARINGS, bearinglifeSim } from '@/lib/sim/bearinglife.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { formatNumber } from '@/lib/format';
import { onRuler } from './geometry';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca pano ve boş cetvel anlatılır; hiçbir değer yazılmaz. */
const NONE = '—';
export const say = (q: SimQuantities, id: string): string => formatById(bearinglifeSim, q, id);

interface ReadoutRow {
  id: 'ratio' | 'life' | 'lifeHours' | 'turned' | 'failed';
  label: string;
  symbol: string;
  value: string;
}

export const readoutRows = (q: SimQuantities, locked: boolean): ReadoutRow[] =>
  (['ratio', 'life', 'lifeHours', 'turned', 'failed'] as const).map((id) => {
    const { label, symbol } = bearinglifeSim.quantities[id]!;
    return { id, label, symbol, value: locked ? NONE : say(q, id) };
  });

const counts = (q: SimQuantities): string => {
  if (q.failed === 0) return `${BEARINGS} rulmanın hepsi çalışıyor`;
  if (q.running === 0) return `${BEARINGS} rulmanın hepsi yorulmuş`;
  return `yorulmuş rulman ${say(q, 'failed')}, çalışan ${say(q, 'running')}`;
};
const end = formatNumber(BEARINGLIFE_RANGES.elapsed.max, 0);

/** Tuvalin adı */
export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scenery = `${BEARINGS} eş rulmanlık pano ve altında 0 ile ${end} saat arasını gösteren zaman cetveli.`;
  if (locked) return `${scenery} Yorulanlar, L₁₀ bayrağı ve imleç tahminden sonra çizilir.`;
  const flag = onRuler(q.lifeHours as number) ? `L₁₀ bayrağı ${say(q, 'lifeHours')} noktasında` : `L₁₀ bayrağı cetvele sığmıyor, ${say(q, 'lifeHours')}`;
  return `${scenery} Panoda ${counts(q)}. İmleç ${say(q, 'elapsed')} noktasında, ${flag}.`;
}

/** Değerler durulunca okunan özet; üç kontrolü de söyler. */
export function summaryText(q: SimQuantities, locked: boolean): string {
  const setting = `Yük ${say(q, 'load')}, devir sayısı ${say(q, 'speed')}`;
  if (locked) return `${setting}.`;
  return `${setting}: L₁₀ ömrü ${say(q, 'life')}, ${say(q, 'lifeHours')}. ${say(q, 'elapsed')} sonunda ${counts(q)}.`;
}
