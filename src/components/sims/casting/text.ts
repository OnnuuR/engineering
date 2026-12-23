import { castingSim, type CastingParams } from '@/lib/sim/casting.sim';
import { cavityPlace } from '@/lib/physics/casting';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablolar ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(castingSim, q, id);
const placeOf = (q: SimQuantities) => cavityPlace(q.ratio as number);

const PLACE = { plate: 'levhada', riser: 'besleyicide', unsure: 'yeri kesin değil' } as const;

/** O andaki durum: katı payları, bütün metal katıysa boşluğun yeri */
function progress(q: SimQuantities): string {
  const past = `${say(q, 'time')} geçti`;
  if (!q.done) {
    const riser = q.d === 0 ? '' : `, besleyicinin ${say(q, 'riserSolid')} kadarı`;
    return `${past}: levhanın ${say(q, 'plateSolid')} kadarı${riser} katı.`;
  }
  const place = placeOf(q);
  return `${past}: bütün metal katı. ${place === 'unsure' ? 'Çekme boşluğunun yeri kesin değil: modül oranı 1 ile 1,2 arasında.' : `Çekme boşluğu ${PLACE[place]}.`}`;
}

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const plate = `kalınlığı ${say(q, 't')} olan levha`;
  if (locked) return `Kum kalıpta birbirinden ayrı iki döküm: ${plate} ve çapı ile boyu ${say(q, 'd')} olan silindir. İkisi de bütünüyle sıvı.`;
  const riser = q.d === 0 ? 'besleyicisi yok' : `üstünde çapı ${say(q, 'd')} olan besleyici`;
  return `Kum kalıpta kesit: ${plate}, ${riser}. ${progress(q)}`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `Levhanın kalınlığı ${say(q, 't')}, silindirin çapı ${say(q, 'd')}.`;
  const riser = q.d === 0 ? 'Besleyici yok.' : `Besleyicinin çapı ${say(q, 'd')}, katılaşma süresi ${say(q, 'riserTime')}.`;
  return `Levhanın kalınlığı ${say(q, 't')}, katılaşma süresi ${say(q, 'plateTime')}. ${riser} ${progress(q)}`;
}

/** Yan yana iki sütun: hacim ile yüzeyden modüle, modülden süreye */
export interface PairRow {
  id: string;
  label: string;
  symbol: string;
  sub: string;
  plate: string;
  riser: string;
}

export function pairRows(q: SimQuantities, locked: boolean): PairRow[] {
  const row = (id: 'Volume' | 'Surface' | 'Modulus' | 'Time', label: string, symbol: string, sub = ''): PairRow => {
    // Kapı hacimleri söyler; yüzey, modül ve süre cevabı verir.
    const secret = locked && id !== 'Volume';
    return {
      id,
      label,
      symbol,
      sub,
      plate: secret ? HIDDEN : say(q, `plate${id}`),
      riser: secret || q.d === 0 ? HIDDEN : say(q, `riser${id}`),
    };
  };
  return [row('Volume', 'Hacim', 'V'), row('Surface', 'Soğuyan yüzey', 'A'), row('Modulus', 'Katılaşma modülü', 'M'), row('Time', 'Katılaşma süresi', 't', 's')];
}

export interface SingleRow {
  id: string;
  label: string;
  value: string;
}

export function singleRows(q: SimQuantities, locked: boolean): SingleRow[] {
  return [
    { id: 'shrink', label: 'Levhada eksilen hacim', value: locked ? HIDDEN : say(q, 'shrink') },
    { id: 'ratio', label: 'Modül oranı, besleyici / levha', value: locked || q.d === 0 ? HIDDEN : say(q, 'ratio') },
    { id: 'place', label: 'Çekme boşluğu', value: locked ? HIDDEN : PLACE[placeOf(q)] },
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: CastingParams, q: SimQuantities, locked: boolean): SceneState {
  const captions = (name: string, id: 'plate' | 'riser') => [
    `${name}: M = ${say(q, `${id}Modulus`)}, süre ${say(q, `${id}Time`)}`,
    `${name}: süre ${say(q, `${id}Time`)}`,
  ];
  return {
    ...p,
    solid: { plate: (q.plateSolid as number) / 100, riser: (q.riserSolid as number) / 100 },
    minutes: { plate: q.plateTime as number, riser: q.riserTime as number },
    place: placeOf(q),
    done: q.done === true,
    locked,
    captions: { plate: captions('Levha', 'plate'), riser: p.d === 0 ? ['Besleyici yok'] : captions('Besleyici', 'riser') },
  };
}
