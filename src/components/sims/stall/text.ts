import { CRITICAL_ANGLE } from '@/lib/physics/stall';
import { alphaText } from '@/lib/sim/airfoil.sim';
import { formatById } from '@/lib/sim/display';
import { stallSim, type StallParams } from '@/lib/sim/stall.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(stallSim, q, id);
const alphaOf = (q: SimQuantities): number => q.alpha as number;

/** Kanadın kritik açıya göre yeri */
function stateText(q: SimQuantities): string {
  if (q.stalled) return 'perdöviteste';
  return alphaOf(q) === CRITICAL_ANGLE ? 'kritik açıda' : 'kritik açının altında';
}

function tuftText(q: SimQuantities): string {
  const up = q.tufts as number;
  return up === 0 ? 'on ipliğin hepsi yüzeye yatık' : `firar kenarından başlayarak on iplikten ${up} tanesi ayakta`;
}

const carries = (q: SimQuantities): boolean => (q.lift as number) >= (q.weight as number);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scene = `Yandan görülen simetrik bir kanat kesiti: ${alphaText(alphaOf(q))}, hava soldan geliyor. Üst yüzünde ${tuftText(q)}.`;
  if (locked) return `${scene} Okumalar tahminden sonra görünür.`;
  const place = q.stalled ? 'tepenin sağında' : alphaOf(q) === CRITICAL_ANGLE ? 'tepede' : 'tepenin solunda';
  const arrow = alphaOf(q) === 0 ? 'Taşıma sıfır, ok yok' : `Taşıma oku ağırlık çizgisini ${carries(q) ? 'geçiyor' : 'geçemiyor'}`;
  return `${scene} ${arrow}. Taşıma katsayısı eğrisi kritik açıya dek yükselir, sonra düşer; nokta ${place}.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `Kanatta ${alphaText(alphaOf(q))}, hava ${say(q, 'v')}`;
  if (locked) return `${head}.`;
  return `${head}: kanat ${stateText(q)}, taşıma ${say(q, 'lift')}, ${say(q, 'weight')} ağırlığa ${carries(q) ? 'yetiyor' : 'yetmiyor'}; ${tuftText(q)}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  /** Alt simge ve ardından gelen yazı */
  sub: string;
  after: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, value: string, symbol = '', sub = '', after = ''): ReadoutRow => ({ id, label, symbol, sub, after, value });
  const reading = (text: string): string => (locked ? HIDDEN : text);
  return [
    row('lift', 'Taşıma', reading(say(q, 'lift')), 'L′'),
    row('weight', 'Ağırlık', say(q, 'weight'), 'W′'),
    row('cl', 'Taşıma katsayısı', reading(say(q, 'cl')), 'c', 'l'),
    row('xa', 'Ayrılma noktası', reading(say(q, 'xa')), 'x', 'a', '/c'),
    row('state', 'Kanat', reading(stateText(q))),
    row('carry', 'Bu açıda ağırlığı taşıyan hız', reading(Number.isFinite(q.carry as number) ? say(q, 'carry') : 'yok')),
    row('fixed', 'Veter, hava yoğunluğu', '1\u202fm; 1,2\u202fkg/m³'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState({ alpha, v }: StallParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    alpha,
    speed: v,
    lift: locked ? null : (q.lift as number),
    texts: {
      wind: [`hava ${say(q, 'v')}`, say(q, 'v')],
      lift: `taşıma ${say(q, 'lift')}`,
      weight: `ağırlık ${say(q, 'weight')}`,
      angle: `hücum açısı ${say(q, 'alpha')}`,
      curve: ['Taşıma katsayısı', 'Katsayı'],
      state: locked || alpha < CRITICAL_ANGLE ? '' : stateText(q),
      critical: `kritik açı ${CRITICAL_ANGLE}°`,
    },
  };
}
