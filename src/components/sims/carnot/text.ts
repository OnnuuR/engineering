import type { Step } from '@/lib/physics/carnot';
import { carnotSim, type CarnotParams } from '@/lib/sim/carnot.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(carnotSim, q, id);
const both = (q: SimQuantities, id: 'th' | 'tl'): string => `${say(q, id)} (${say(q, `${id}C`)})`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Sıcak kaynağa değen, içinde gaz olan bir piston-silindir ve boş bir sıcaklık-entropi diyagramı. Çevrim tahminden sonra çizilir.';
  return (
    `Solda dört adımdan geçen piston-silindir, yanında T-s diyagramında bir dikdörtgen. Dikdörtgenin üst kenarı ${say(q, 'th')}, ` +
    `çevrimin alt kenarı ${say(q, 'tl')}; altında 0\u202fK'ye inen şerit atılan ısıdır. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const given = `Sıcak kaynak ${say(q, 'th')}, soğuk kaynak ${say(q, 'tl')}, alınan ısı ${say(q, 'qh')}`;
  return locked ? `${given}.` : `${given}: iş ${say(q, 'w')}, atılan ısı ${say(q, 'ql')}, Carnot verimi ${say(q, 'efficiency')}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('efficiency', 'Carnot verimi', 'η_C'),
    row('w', 'İş', 'W'),
    row('ql', 'Atılan ısı', 'Q_L'),
    row('qh', 'Alınan ısı', 'Q_H'),
    row('th', 'Sıcak kaynak', 'T_H', both(q, 'th')),
    row('tl', 'Soğuk kaynak', 'T_L', both(q, 'tl')),
    row('ds', 'Entropi değişimi', 'ΔS'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: CarnotParams, q: SimQuantities, step: Step, locked: boolean, compact: boolean): SceneState {
  const long = (name: string) => (compact ? '' : `${name} `);
  return {
    ...p,
    ds: q.ds as number,
    ql: q.ql as number,
    w: q.w as number,
    step,
    texts: locked
      ? null
      : {
          th: say(q, 'th'),
          tl: say(q, 'tl'),
          ds: `ΔS = ${say(q, 'ds')}`,
          qh: `${long('alınan ısı')}Q_H ${say(q, 'qh')}`,
          ql: `${long('atılan ısı')}Q_L ${say(q, 'ql')}`,
          w: `${long('iş')}W ${say(q, 'w')}`,
          efficiency: `η_C = ${say(q, 'efficiency')}`,
        },
  };
}
