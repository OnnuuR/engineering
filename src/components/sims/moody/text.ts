import { formatById } from '@/lib/sim/display';
import { flowOf, moodySim, type MoodyParams } from '@/lib/sim/moody.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
const FLUID_NAMES = { su: 'Su', yag: 'Yağ' } as const;

const say = (q: SimQuantities, id: string): string => formatById(moodySim, q, id);
export const regimeName = (q: SimQuantities): string => (q.turbulent ? 'türbülanslı' : 'laminer');
const setting = (p: MoodyParams, q: SimQuantities): string => `${FLUID_NAMES[p.fluid]} ${say(q, 'v')}, duvarın pürüzü ${say(q, 'eps')}`;

export function stageLabel(p: MoodyParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Boru duvarına tutulmuş bir büyüteç ve boş bir Moody diyagramı. Akış, eğriler ve değerler tahminden sonra çizilir.';
  const near = q.turbulent
    ? `duvarda ${say(q, 'sublayer')} kalınlığında sakin bir tabaka, üstünde çevrintiler var`
    : 'görünen her yerde akış sakin, çevrinti yok';
  return (
    `${setting(p, q)}. Büyüteçte ${near}. Yanındaki Moody diyagramında akışın noktası ${q.turbulent ? 'borunun türbülanslı eğrisinde' : '64/Re doğrusunda'}: ` +
    `Re ${say(q, 're')}, f ${say(q, 'f')}. Basınç farkı ${say(q, 'dp')}.`
  );
}

export function summaryText(p: MoodyParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `${setting(p, q)}.`;
  return `${setting(p, q)}: akış ${regimeName(q)}, Re ${say(q, 're')}. Sürtünme katsayısı ${say(q, 'f')}, basınç farkı ${say(q, 'dp')}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, value = say(q, id)): ReadoutRow => {
    const { label, symbol } = moodySim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : value };
  };
  return [
    row('re'),
    { id: 'regime', label: 'Akışın türü', symbol: '', value: locked ? HIDDEN : regimeName(q) },
    row('sublayer', q.turbulent ? say(q, 'sublayer') : 'tüm kesit'),
    row('relRough'),
    row('f'),
    row('head'),
    row('dp'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: MoodyParams, q: SimQuantities, locked: boolean): SceneState {
  const { re, turbulent, f } = flowOf(p);
  return {
    turbulent, re, f, eps: p.eps, relRough: q.relRough as number, sublayer: q.sublayer as number,
    texts: locked
      ? null
      : {
          regime: turbulent ? 'Türbülanslı' : 'Laminer',
          dp: `Δp ${say(q, 'dp')}`,
          calm: turbulent ? `viskoz alt tabaka ${say(q, 'sublayer')}` : 'çevrinti yok',
          f: `f ${say(q, 'f')}`,
          re: `Re ${say(q, 're')}`,
        },
  };
}
