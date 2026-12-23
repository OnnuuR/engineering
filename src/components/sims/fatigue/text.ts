import { formatNumber, joinValue } from '@/lib/format';
import { cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { formatById } from '@/lib/sim/display';
import { SPEED, START, fatigueSim, type FatigueParams } from '@/lib/sim/fatigue.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
/** Dayanma sınırını aşmayan genliğin ömrü: tabloda, çizimde ve özette aynı söz */
export const ENDLESS = 'bitmez';

const NAMES: Readonly<Record<MaterialId, string>> = { steel: 'çelik', aluminium: 'alüminyum' };
const say = (q: SimQuantities, id: string): string => formatById(fatigueSim, q, id);

/** Çevrim sayısı, en çok üç anlamlı basamakla: "163 bin", "5,2 milyon" */
export function countText(cycles: number): string {
  if (!Number.isFinite(cycles)) return ENDLESS;
  if (cycles < 999_500) return joinValue({ value: formatNumber(cycles / 1e3, 0), unit: 'bin' });
  return joinValue({ value: formatNumber(cycles / 1e6, cycles < 9.95e6 ? 1 : 0), unit: 'milyon' });
}
export const lifeText = (cycles: number): string => (Number.isFinite(cycles) ? `${countText(cycles)} çevrim` : ENDLESS);

/** Milin bu ömrü bitirdiği süre: dakika, saat ya da gün */
export function timeText(minutes: number): string {
  if (!Number.isFinite(minutes)) return ENDLESS;
  const [value, digits, unit] =
    minutes < 600 ? [minutes, minutes < 9.95 ? 1 : 0, 'dk'] : minutes < 6000 ? [minutes / 60, 0, 'saat'] : [minutes / 1440, 0, 'gün'];
  return joinValue({ value: formatNumber(value as number, digits as number), unit: unit as string });
}

const cyclesOf = (p: FatigueParams): number => cyclesToFailure(p.material, p.amplitude);
const rowText = (when: string, p: FatigueParams): string =>
  `${when}, ${say(fatigueSim.solve({ ...p }), 'amplitude')}: ${timeText(cyclesOf(p) / SPEED)}`;

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: FatigueParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    ...p,
    locked,
    texts: {
      end: countText(cyclesOf(locked ? START : p)),
      first: rowText('ilk', START),
      now: rowText('şimdi', p),
      limit: `σ_D ${say(q, 'limit')}`,
      other: NAMES[p.material === 'steel' ? 'aluminium' : 'steel'],
    },
  };
}

export function stageLabel(p: FatigueParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Boş bir S-N diyagramı ve altında doğrusal bir ölçek. Yalnızca ilk fitil çizili; eğri ve öbür fitiller tahminden sonra görünür.';
  const cycles = cyclesOf(p);
  const end = Number.isFinite(cycles) ? `${lifeText(cycles)} sonra biter` : 'bitmez, sağ kenardan çıkar';
  return (
    `S-N diyagramı, ${NAMES[p.material]}: genliği ${say(q, 'amplitude')} olan fitil ${end}. ` +
    'Çeliğin eğrisi bir milyon çevrimde yatar, alüminyumunki hep iner. ' +
    `Altta iki fitil doğrusal ölçekte: ${rowText('ilk', START)}; ${rowText('şimdi', p)}.`
  );
}

export function summaryText(p: FatigueParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Şimdiki fitilin boyu tahminden sonra görünür.';
  const cycles = cyclesOf(p);
  const head = `${NAMES[p.material].replace(/^./u, (c) => c.toLocaleUpperCase('tr'))}, gerilme genliği ${say(q, 'amplitude')}`;
  if (!Number.isFinite(cycles)) return `${head}: ömür ${ENDLESS}, parça yorulmayla kırılmaz.`;
  return `${head}: ömür ${lifeText(cycles)}, ${SPEED}\u202fd/dk'da ${timeText(cycles / SPEED)}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: FatigueParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, value = say(q, id)): ReadoutRow => {
    const { label, symbol } = fatigueSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : value };
  };
  return [
    row('amplitude'),
    row('life', lifeText(cyclesOf(p))),
    row('minutes', timeText(cyclesOf(p) / SPEED)),
    row('limit', Number.isNaN(q.limit) ? 'yok' : undefined),
    row('yield'),
    row('ultimate'),
  ];
}
