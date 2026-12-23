import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { whirlSim, type WhirlParams } from '@/lib/sim/whirl.sim';
import type { Place, SceneState } from './labels';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken eğilme, açı ve kütle merkezinin uzaklığı yazılmaz: ağır yanın yeri
 * kapının cevabıdır. Duran milde kavis yoktur; açı tek tiredir.
 */
const NONE = '—';
const say = (q: SimQuantities, id: string): string => (Number.isFinite(q[id]) ? formatById(whirlSim, q, id) : NONE);

/** "Dik" sayılan açının 90 dereceden en çok sapması [°] */
const ACROSS = 10;

export function placeOf(lead: number): Place | null {
  if (!Number.isFinite(lead)) return null;
  if (Math.abs(lead - 90) <= ACROSS) return 'across';
  return lead < 90 ? 'out' : 'in';
}

const PLACE: Readonly<Record<Place, string>> = { out: 'kavisin dış yanında', across: 'kavise dik yönde', in: 'kavisin iç yanında' };

export function sceneState({ speed, diameter, span }: WhirlParams, q: SimQuantities, locked: boolean): SceneState {
  const lead = q.lead as number;
  return {
    locked, speed, diameter, span,
    critical: q.criticalSpeed as number,
    bend: q.bend as number,
    lead: (lead * Math.PI) / 180,
    place: placeOf(lead),
    texts: { speed: say(q, 'speed'), critical: say(q, 'criticalSpeed'), bend: say(q, 'bend'), lead: say(q, 'lead') },
  };
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

const OPEN_ROWS = ['stiffness', 'criticalSpeed', 'ratio'] as const;
const GATED_ROWS = ['bend', 'offset', 'lead'] as const;

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, hidden: boolean): ReadoutRow => {
    const { label, symbol } = whirlSim.quantities[id]!;
    return { id, label, symbol, value: hidden ? NONE : say(q, id) };
  };
  return [...OPEN_ROWS.map((id) => row(id, false)), ...GATED_ROWS.map((id) => row(id, locked))];
}

export const NEAR_TEXT = 'Kritik hıza çok yakın: mil geniş bir kavisle dolanıyor, yataklar zorlanıyor. Makine, hız oranı 0,80 ile 1,20 arasındayken çalıştırılmaz.';

/** Eğilme ve ağır yanın yeri, tek cümlede */
function motionOf(q: SimQuantities): string {
  const place = placeOf(q.lead as number);
  if (!place) return 'Mil duruyor ve düz.';
  const bend = say(q, 'bend');
  return `${bend === '0,00' ? 'Mil neredeyse düz dönüyor' : `Eğilme kaçıklığın ${bend} katı`}, ağır yan ${PLACE[place]}.`;
}

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scenery = `Yandan ve uçtan bakış: iki yatak arasında, ortasında disk taşıyan mil. Devir sayısı ${say(q, 'speed')}, kritik hız ${say(q, 'criticalSpeed')}.`;
  return `${scenery} ${locked ? 'Ağır yan ve değerler tahminden sonra görünür.' : motionOf(q)}`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const setting = `Devir sayısı ${say(q, 'speed')}, mil çapı ${say(q, 'diameter')}, yatak aralığı ${say(q, 'span')}: kritik hız ${say(q, 'criticalSpeed')}, hız oranı ${say(q, 'ratio')}.`;
  if (locked) return setting;
  return `${setting} ${motionOf(q)}${q.near === true ? ` ${NEAR_TEXT}` : ''}`;
}
