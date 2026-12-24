import { cyclePath, saturation, solveRankine } from '@/lib/physics/rankine';
import { formatById } from '@/lib/sim/display';
import { DRY_LIMIT, rankineSim, type RankineParams } from '@/lib/sim/rankine.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(rankineSim, q, id);
export const isWet = (q: SimQuantities): boolean => (q.x4 as number) < DRY_LIMIT;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Boş bir doyma kubbesi ve pompa, kazan, türbin, kondenserden oluşan çevrim şeması. Çevrim ve enerji okları tahminden sonra çizilir.';
  return (
    `T-s diyagramında doyma kubbesinin üstünde Rankine çevrimi: türbin girişi ${say(q, 't3')}, kondenser ${say(q, 'tk')}. ` +
    'Yanında dört elemanlı şema; enerji oklarının kalınlığı enerjiyle orantılı, pompanınki kıl kadar ince. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const given = `Kazan ${say(q, 'pb')}, türbin girişi ${say(q, 't3')}, kondenser ${say(q, 'pk')}`;
  if (locked) return `${given}.`;
  return (
    `${given}: Rankine verimi ${say(q, 'efficiency')}, Carnot verimi ${say(q, 'carnot')}. Türbin çıkışının kuruluk derecesi ${say(q, 'x4')}` +
    `${isWet(q) ? '; su damlaları kanatları aşındırır.' : '.'}`
  );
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
    row('efficiency', 'Rankine verimi', 'η'),
    row('carnot', 'Carnot verimi', 'η_C'),
    row('x4', 'Kuruluk derecesi', 'x₄', `${say(q, 'x4')}${isWet(q) ? ' (kanat aşınır)' : ''}`),
    row('wt', 'Türbin işi', 'w_t'),
    row('wp', 'Pompa işi', 'w_p'),
    row('qin', 'Alınan ısı', 'q_g'),
    row('qout', 'Atılan ısı', 'q_ç'),
    row('tm', 'Isı alırken ortalama', 'T_m'),
    row('tk', 'Kondenserin sıcaklığı', 'T_k'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: RankineParams, q: SimQuantities, locked: boolean): SceneState {
  const { s1, s3 } = solveRankine(p);
  const number = (id: string) => q[id] as number;
  return {
    t3: p.t3, tm: number('tm'), tk: number('tk'), s1, s3, sg: saturation(p.pk).sg, wet: isWet(q),
    qin: number('qin'), wt: number('wt'), qout: number('qout'), wp: number('wp'), efficiency: number('efficiency'), carnot: number('carnot'),
    path: cyclePath(p),
    texts: locked
      ? null
      : {
          t3: say(q, 't3'),
          tm: say(q, 'tm'),
          tk: say(q, 'tk'),
          x4: `x₄ ${say(q, 'x4')}`,
          qin: `q_g ${say(q, 'qin')}`,
          wt: `w_t ${say(q, 'wt')}`,
          qout: `q_ç ${say(q, 'qout')}`,
          wp: `w_p ${say(q, 'wp')}`,
          efficiency: say(q, 'efficiency'),
          carnot: say(q, 'carnot'),
        },
  };
}
