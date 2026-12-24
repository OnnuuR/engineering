import { formatById } from '@/lib/sim/display';
import { heated } from '@/lib/physics/phasechange';
import { PHASE_NAMES, phasechangeSim, type PhasechangeParams } from '@/lib/sim/phasechange.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { MIXTURE, type SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

/** Karışımda hacim payı %100'e yuvarlanabilir; silindirde hâlâ su varken "%100,0" yazılmaz. */
const NEARLY_ALL = 99.95;

const say = (q: SimQuantities, id: string): string => formatById(phasechangeSim, q, id);
const volumeShare = (q: SimQuantities): string =>
  (q.steamVolume as number) >= NEARLY_ALL && Number.isFinite(q.x) ? '> %99,9' : say(q, 'steamVolume');
const phaseName = (p: PhasechangeParams): string => PHASE_NAMES[heated(p.p, p.q).phase];
const diagramName = (p: PhasechangeParams): string => (p.diagram === 'tv' ? 'T-v' : 'P-v');

export function stageLabel(p: PhasechangeParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `Boş bir ${diagramName(p)} diyagramı, tam altında boş bir silindir, en altta kütle ve hacim için iki boş şerit. Isıtma tahminden sonra çizilir.`;
  return (
    `${diagramName(p)} diyagramında ısıtılan suyun yolu; nokta ${say(q, 't')}, ${say(q, 'p')} ve ${say(q, 'v')} durumunda: ${phaseName(p)}. ` +
    'Altındaki silindirde piston noktayla aynı hizadadır. ' +
    `İki şeritte buharın payı: kütlede ${say(q, 'steamMass')}, hacimde ${volumeShare(q)}.`
  );
}

export function summaryText(p: PhasechangeParams, q: SimQuantities, locked: boolean): string {
  const given = `${diagramName(p)} diyagramı, basınç ${say(q, 'p')}, verilen ısı ${say(q, 'q')}`;
  if (locked) return `${given}.`;
  return `${given}: ${phaseName(p)}, ${say(q, 't')}, ${say(q, 'v')}. Buharın kütle payı ${say(q, 'steamMass')}, hacim payı ${volumeShare(q)}.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: PhasechangeParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('phase', 'Durum', '', phaseName(p)),
    row('t', 'Sıcaklık', 'T'),
    row('v', 'Özgül hacim', 'v'),
    row('x', 'Kuruluk derecesi', 'x'),
    row('steamMass', 'Buharın kütle payı', ''),
    row('steamVolume', 'Buharın hacim payı', '', volumeShare(q)),
    row('tsat', 'Doyma sıcaklığı', 'T_d'),
    row('vf', 'Doymuş sıvı', 'v_f'),
    row('vg', 'Doymuş buhar', 'v_g'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: PhasechangeParams, q: SimQuantities, locked: boolean): SceneState {
  const { phase, v, steamMass, steamVolume } = heated(p.p, p.q);
  return {
    ...p, phase, v, steamMass, steamVolume,
    texts: locked
      ? null
      : {
          level: p.diagram === 'tv' ? `T ${say(q, 't')}` : `P ${say(q, 'p')}`,
          phase: phase === 'mixture' ? MIXTURE : PHASE_NAMES[phase],
          pressure: `P ${say(q, 'p')}`,
          v: `v ${say(q, 'v')}`,
          mass: `Kütle: buhar ${say(q, 'steamMass')}${phase === 'mixture' ? ` (x ${say(q, 'x')})` : ''}`,
          volume: `Hacim: buhar ${volumeShare(q)}`,
        },
  };
}
