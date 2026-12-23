import { EUTECTOID_T, phasesAt, sharesAt, structureAt, type Phase } from '@/lib/physics/ironcarbon';
import { formatById } from '@/lib/sim/display';
import { ironcarbonSim, type IroncarbonParams } from '@/lib/sim/ironcarbon.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { RegionId, SceneEnd, SceneState, Tone } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(ironcarbonSim, q, id);
const SHARE_ID: Record<Phase, string> = { ferrit: 'ferrite', östenit: 'austenite', sementit: 'cementite' };
const SYMBOL: Record<Phase, string> = { ferrit: 'α', östenit: 'γ', sementit: 'Fe₃C' };

/** Kararlı fazların adları: "ferrit + östenit" */
export const regionName = (p: IroncarbonParams): string => phasesAt(p).map(({ phase }) => phase).join(' + ');

/** Tanelerin sınırında, perlitten önce (östenitin içinden) ayrılmış faz ve yapıdaki payı */
const beforeText = (p: IroncarbonParams, q: SimQuantities): string =>
  (q.before as number) > 0 ? `${structureAt(p).shell} ${say(q, 'before')}` : 'yok';

export function stageLabel(p: IroncarbonParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Demir-karbon diyagramının çelik bölgesi ve boş bir mikroyapı çerçevesi. Çalışma noktası, tahterevalli ve mikroyapı tahminden sonra çizilir.';
  const [, right] = phasesAt(p);
  const cut = right?.phase === 'sementit' ? `; sementitin ucu ${say(q, 'right')} karbonda, çizimin dışında` : '';
  const line = right
    ? `Noktadan yatay bağ çizgisi geçiyor${cut}. Altındaki tahterevalli bütün çizgidir, dayanağı alaşımın bileşiminde.`
    : 'Nokta tek fazlı bölgede; bağ çizgisi yok.';
  return `Demir-karbon diyagramında çalışma noktası: ${say(q, 'c')} karbon, ${say(q, 't')}; bölge ${regionName(p)}. ${line} Yanında şematik mikroyapı. Değerler tabloda.`;
}

export function summaryText(p: IroncarbonParams, q: SimQuantities, locked: boolean): string {
  const given = `${say(q, 'c')} karbon, ${say(q, 't')}`;
  if (locked) return `${given}.`;
  const shares = phasesAt(p).map(({ phase }) => `${phase} ${say(q, SHARE_ID[phase])}`).join(', ');
  return `${given}: ${shares}.${(q.pearlite as number) > 0 ? ` Yapının ${say(q, 'pearlite')} kadarı perlit.` : ''}`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: IroncarbonParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('region', 'Kararlı fazlar', '', regionName(p)),
    row('tie', 'Çizginin uçlarında karbon', '', phasesAt(p).length === 2 ? `${say(q, 'left')} ve ${say(q, 'right')}` : 'çizgi yok'),
    row('ferrite', 'Ferritin payı', 'α'),
    row('austenite', 'Östenitin payı', 'γ'),
    row('cementite', 'Sementitin payı', 'Fe₃C'),
    row('before', 'Perlitten önce ayrılan', '', beforeText(p, q)),
    row('pearlite', 'Perlitin payı', ''),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: IroncarbonParams, q: SimQuantities, locked: boolean): SceneState {
  if (locked) return null;
  const shares = sharesAt(p);
  const phases = phasesAt(p);
  const end = (i: 0 | 1): SceneEnd => {
    const { phase, c } = phases[i]!;
    return { phase, c, share: shares[phase], shareText: say(q, SHARE_ID[phase]), carbonText: say(q, i === 0 ? 'left' : 'right') };
  };
  const structure = structureAt(p);
  const below = p.t < EUTECTOID_T;
  // 727 °C'nin altında yapı iki parçadır: önce ayrılan faz ve perlit. Üstünde (ve perlitsiz ferritte) fazların kendisidir.
  // Tahterevallideki pay perlitin içindekini de sayar: aynı ad iki değer taşımasın diye önce ayrılan faz "ilk" yazılır.
  const parts: Array<{ tone: Tone; text: string }> =
    below && structure.core > 0
      ? [...(structure.core < 1 ? [{ tone: structure.shell, text: `ilk ${beforeText(p, q)}` }] : []), { tone: 'text', text: `perlit ${say(q, 'pearlite')}` }]
      : phases.map(({ phase }) => ({ tone: phase, text: `${phase} ${say(q, SHARE_ID[phase])}` }));
  return {
    ...p,
    carbonText: say(q, 'c'),
    region: regionName(p),
    regionId: phases.map(({ phase }) => SYMBOL[phase]).join('+') as RegionId,
    ends: phases.length === 2 ? [end(0), end(1)] : [end(0)],
    structure,
    parts,
  };
}
