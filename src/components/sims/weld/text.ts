import { tieUnits } from '@/lib/format';
import { COOLING, SPEED, tailLength } from '@/lib/physics/weld';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { weldOf, weldSim, type WeldParams } from '@/lib/sim/weld.sim';
import { quickness } from './geometry';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(weldSim, q, id);

/** İşaretin renk şeridindeki yeri, sözle */
function placeOf(q: SimQuantities): string {
  const quick = quickness(q.t85 as number);
  if (quick >= 0.75) return 'sert uca yakın';
  if (quick >= 0.5) return 'sert yarıda';
  return quick > 0.25 ? 'yumuşak yarıda' : 'yumuşak uca yakın';
}

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const plate = `${say(q, 't')} kalınlığında levha`;
  if (locked) return `Üstten bakış: ${plate}, üst yüzünde sağa ilerleyen ark. Altta levhanın kesiti. Kuyruk ve ITAB tahminden sonra çizilir.`;
  return tieUnits(
    `Üstten bakış: ${plate}; ark sağa ilerliyor, sıcak kuyruğu solunda. ${COOLING.from} ile ${COOLING.to} °C arasındaki parçanın boyu ${say(q, 'trail')}. ` +
      `Kesit: dikişin genişliği ${say(q, 'bead')}, iki yanında ${say(q, 'haz')} genişliğinde ITAB. Soğuma süresi ${say(q, 't85')}; renk şeridinde işaret ${placeOf(q)}.`,
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const settings = `Levha ${say(q, 't')}, ısı girdisi ${say(q, 'heat')}, ön ısıtma sıcaklığı ${say(q, 't0')}`;
  if (locked) return `${settings}.`;
  return `${settings}: soğuma süresi ${say(q, 't85')}, ITAB'ın genişliği ${say(q, 'haz')}. Renk şeridinde işaret ${placeOf(q)}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

const ROWS = ['t85', 'trail', 'haz', 'bead'] as const;

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return ROWS.map((id) => {
    const { label, symbol } = weldSim.quantities[id]!;
    return { id, label: tieUnits(label), symbol, value: locked ? HIDDEN : say(q, id) };
  });
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: WeldParams, q: SimQuantities, locked: boolean): SceneState {
  const weld = weldOf(p);
  const bead = (q.bead as number) / 2;
  return {
    weld,
    behind: { from: tailLength(weld, COOLING.from), to: tailLength(weld, COOLING.to) },
    bead,
    outer: bead + (q.haz as number),
    t85: q.t85 as number,
    locked,
    texts: { t: say(q, 't'), t85: say(q, 't85'), haz: say(q, 'haz'), speed: `${SPEED}\u202fmm/s` },
  };
}
