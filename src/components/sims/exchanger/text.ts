import { formatNumber, joinValue } from '@/lib/format';
import type { Arrangement } from '@/lib/physics/exchanger';
import { formatById } from '@/lib/sim/display';
import { exchangerOf, exchangerSim, type ExchangerParams } from '@/lib/sim/exchanger.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(exchangerSim, q, id);
const IDS = {
  parallel: { heat: 'heatPar', hotOut: 'hotOutPar', coldOut: 'coldOutPar', mean: 'meanPar', eff: 'effPar' },
  counter: { heat: 'heatCtr', hotOut: 'hotOutCtr', coldOut: 'coldOutCtr', mean: 'meanCtr', eff: 'effCtr' },
} as const satisfies Record<Arrangement, unknown>;

/** İki çıkış, sözle; tabloda aynı yazılan iki sıcaklık "aynı sıcaklıkta" okunur. */
function outlets(q: SimQuantities, kind: Arrangement): string {
  const [hot, cold] = [say(q, IDS[kind].hotOut), say(q, IDS[kind].coldOut)];
  return hot === cold ? `iki su da yaklaşık ${hot}'de çıkıyor` : `sıcak su ${hot}'de, soğuk su ${cold}'de çıkıyor`;
}

/** Ters akışta soğuk çıkış ile sıcak çıkışın karşılaştırması; tablonun yazdığı sayılardan */
function verdict(q: SimQuantities): string {
  const gap = Math.round((q.coldOutCtr as number) * 10) / 10 - Math.round((q.hotOutCtr as number) * 10) / 10;
  if (Math.abs(gap) < 0.05) return 'Ters akışta iki çıkış aynı sıcaklıkta.';
  const size = joinValue({ value: formatNumber(Math.abs(gap), 1), unit: '°C' });
  return `Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından ${size} daha ${gap > 0 ? 'sıcak' : 'soğuk'} çıkıyor.`;
}

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scene = `Aynı duvar iki düzende, alanı ${say(q, 'area')}. Aynı yönlü akışta iki su da soldan girer; ters akışta sıcak su soldan, soğuk su sağdan girer. Girişler ${say(q, 'hotIn')} ve ${say(q, 'coldIn')}.`;
  if (locked) return scene;
  return `${scene} Aynı yönlü akışta ${outlets(q, 'parallel')}. Ters akışta ${outlets(q, 'counter')}. ${verdict(q)} Geçen ısı aynı yönlü akışta ${say(q, 'heatPar')}, ters akışta ${say(q, 'heatCtr')}.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const setup = `Alan ${say(q, 'area')}, soğuk suyun debisi ${say(q, 'cold')}`;
  if (locked) return `${setup}.`;
  return `${setup}: geçen ısı aynı yönlü akışta ${say(q, 'heatPar')}, ters akışta ${say(q, 'heatCtr')}. ${verdict(q)}`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  sub: string;
  /** Aynı yönlü ve ters akışın hücreleri; iki düzende ortak olan satırda bir öğe */
  values: string[];
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: keyof (typeof IDS)['parallel'], label: string, symbol = '', sub = ''): ReadoutRow => ({
    id, label, symbol, sub, values: (['parallel', 'counter'] as const).map((kind) => (locked ? HIDDEN : say(q, IDS[kind][id]))),
  });
  return [
    row('heat', 'Geçen ısı', 'Q'),
    row('hotOut', 'Sıcak suyun çıkışı'),
    row('coldOut', 'Soğuk suyun çıkışı'),
    row('mean', 'Logaritmik ortalama fark', 'ΔT', 'lm'),
    row('eff', 'Etkenlik', 'ε'),
    { id: 'ntu', label: 'Geçiş birimi sayısı', symbol: 'NTU', sub: '', values: [say(q, 'ntu')] },
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: ExchangerParams, q: SimQuantities, locked: boolean): SceneState {
  const both = (id: keyof (typeof IDS)['parallel']) => ({ parallel: say(q, IDS.parallel[id]), counter: say(q, IDS.counter[id]) });
  const heats = both('heat');
  return {
    exchanger: exchangerOf(p),
    locked,
    texts: {
      names: { parallel: ['Aynı yönlü akış', 'Aynı yönlü'], counter: ['Ters akış', 'Ters akış'] },
      heats: { parallel: [`${heats.parallel} geçiyor`, heats.parallel], counter: [`${heats.counter} geçiyor`, heats.counter] },
      hotIn: say(q, 'hotIn'),
      coldIn: say(q, 'coldIn'),
      hotOut: both('hotOut'),
      coldOut: both('coldOut'),
      area: `alan ${say(q, 'area')}`,
    },
  };
}
