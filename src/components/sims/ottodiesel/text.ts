import { cycleCurves, solveCycle, type CycleKind, type GasState, type Point } from '@/lib/physics/ottodiesel';
import { formatById } from '@/lib/sim/display';
import { ottodieselSim, type OttoDieselParams } from '@/lib/sim/ottodiesel.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { CycleScene, SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(ottodieselSim, q, id);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Boş bir basınç-hacim diyagramı ve iki boş verim çubuğu. Çevrimler tahminden sonra çizilir.';
  return (
    `Basınç-hacim diyagramında üst üste iki çevrim. Otto dik bir duvarla ${say(q, 'p3O')} basınca çıkıp sivri biter; Diesel ` +
    `${say(q, 'p3D')} basınçta düz bir çatıyla kesilir. Altta en büyük hacim Otto için ${say(q, 'ro')}, Diesel için ${say(q, 'rd')} eşit ` +
    'dilime bölünmüş, hava ilk dilime sıkışmış. Verim çubuklarının değerleri tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const given = `Sıkıştırma oranı Otto'da ${say(q, 'ro')}, Diesel'de ${say(q, 'rd')}; alınan ısı ${say(q, 'q')}`;
  if (locked) return `${given}.`;
  return `${given}. Verim Otto'da ${say(q, 'etaO')}, Diesel'de ${say(q, 'etaD')}; net iş Otto'da ${say(q, 'wO')}, Diesel'de ${say(q, 'wD')}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  otto: string;
  diesel: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, otto: string, diesel: string): ReadoutRow =>
    locked ? { id, label, symbol, otto: HIDDEN, diesel: HIDDEN } : { id, label, symbol, otto, diesel };
  const pair = (id: string, label: string, symbol: string) => row(id, label, symbol, say(q, `${id}O`), say(q, `${id}D`));
  return [
    row('r', 'Sıkıştırma oranı', 'r', say(q, 'ro'), say(q, 'rd')),
    pair('eta', 'Verim', 'η'),
    pair('w', 'Net iş', 'w_net'),
    pair('qout', 'Atılan ısı', 'q_ç'),
    pair('t2', 'Sıkışan havanın sıcaklığı', 'T₂'),
    pair('p3', 'En yüksek basınç', 'P₃'),
    row('cutoff', 'Kesme oranı', 'r_k', 'yok', say(q, 'cutoff')),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: OttoDieselParams, q: SimQuantities, locked: boolean): SceneState {
  if (locked) return { cycles: null };
  const scene = (kind: CycleKind, r: number, slices: string, efficiency: string): CycleScene => {
    const cycle = solveCycle(kind, { r, q: p.q });
    const at = ({ v, p: pressure }: GasState): Point => [v, pressure];
    const [c1, c2, c3, c4] = cycle.corners;
    return { r, efficiency: 100 * cycle.efficiency, corners: [at(c1), at(c2), at(c3), at(c4)], ...cycleCurves(cycle), texts: { slices, efficiency } };
  };
  return {
    cycles: {
      otto: scene('otto', p.ro, `Otto: ${say(q, 'ro')} dilim`, say(q, 'etaO')),
      diesel: scene('diesel', p.rd, `Diesel: ${say(q, 'rd')} dilim`, say(q, 'etaD')),
    },
  };
}
