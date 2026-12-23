import { formatById } from '@/lib/sim/display';
import { ROOM, refrigerationSim } from '@/lib/sim/refrigeration.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(refrigerationSim, q, id);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Düşey ekseni sıcaklık olan bir ısı asansörü. Solda dolabın içi, sağda, daha yüksekte mutfak birer kattır. Akışkanın yolu tahminden sonra çizilir.';
  const [inside, kitchen] = [`${ROOM.fridge}\u202f°C`, `${ROOM.kitchen}\u202f°C`];
  return (
    `Düşey ekseni sıcaklık olan bir ısı asansörü. Solda ısı, dolabın ${inside}'lik içinden aşağıya, ${say(q, 'tb')}'deki buharlaştırıcıya akar. ` +
    `Ortada kompresör akışkanı ${say(q, 'ty')}'deki kondensere çıkarır. Sağda ısı kondenserden aşağıya, ${kitchen}'deki mutfağa akar. ` +
    'Kısılma vanası akışkanı geri indirir. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const given = `Buharlaşma ${say(q, 'tb')}, yoğuşma ${say(q, 'ty')}, kompresör verimi ${say(q, 'eta')}`;
  return locked ? `${given}.` : `${given}: dolaptan alınan ${say(q, 'ql')} için iş ${say(q, 'w')}, mutfağa verilen ısı ${say(q, 'qh')}, COP ${say(q, 'cop')}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string): ReadoutRow => {
    const { label, symbol } = refrigerationSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : say(q, id) };
  };
  return ['cop', 'carnot', 'ql', 'w', 'qh', 'lift', 'low', 'high', 't2'].map(row);
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(q: SimQuantities, locked: boolean): SceneState {
  return {
    tb: q.tb as number,
    ty: q.ty as number,
    w: q.w as number,
    texts: locked ? null : { tb: say(q, 'tb'), ty: say(q, 'ty'), ql: say(q, 'ql'), w: say(q, 'w'), qh: say(q, 'qh'), cop: say(q, 'cop') },
  };
}
