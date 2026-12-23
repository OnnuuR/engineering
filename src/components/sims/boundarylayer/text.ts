import type { LayerKind } from '@/lib/physics/boundarylayer';
import { boundarylayerSim, flowOf, type BoundarylayerParams } from '@/lib/sim/boundarylayer.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(boundarylayerSim, q, id);
const IDS = {
  laminar: { at: 'xLam', climb: 'climbLam', loss: 'lossLam', thick: 'thickLam', separates: 'lamSeparates' },
  turbulent: { at: 'xTurb', climb: 'climbTurb', loss: 'lossTurb', thick: 'thickTurb', separates: 'turbSeparates' },
} as const satisfies Record<LayerKind, unknown>;

/** Türbülanslı ayrılmanın bağıntısı yaklaşıktır: sayısı "≈" ile yazılır. */
const about = (kind: LayerKind, text: string): string => (kind === 'turbulent' ? `≈\u202f${text}` : text);
const separates = (q: SimQuantities, kind: LayerKind): boolean => q[IDS[kind].separates] === true;

/** İki tabakanın ne yaptığı, sözle */
function outcome(q: SimQuantities): string {
  if (q.k === 0) return 'Basınç levha boyunca sabit, iki tabaka da ayrılmıyor';
  const [lam, turb] = [separates(q, 'laminar'), separates(q, 'turbulent')];
  if (!lam) return 'İki tabaka da levhanın sonuna dek yapışık';
  const first = `Laminer tabaka ${say(q, 'xLam')} sonra ayrılıyor`;
  return turb ? `${first}, türbülanslı tabaka yaklaşık ${say(q, 'xTurb')} sonra` : `${first}, türbülanslı tabaka ayrılmıyor`;
}

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scene = 'Aynı havada iki levha: üsttekinin sınır tabakası laminer, alttakininki zımpara şeridiyle türbülanslı. Hız okları yüzeyin dibinde kısa, tabakanın kenarında uzun.';
  if (locked) return `${scene} Altta basınç çizgisi düz.`;
  const back = separates(q, 'laminar') ? ' Ayrılma noktasından sonra en alttaki oklar geriye bakar.' : '';
  return `${scene} ${outcome(q)}.${back} Altta basınç tepesi: levhanın sonunda artış ${say(q, 'rise')}.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `Hava ${say(q, 'v')}, basınç levha boyunca sabit.`;
  return `Yokuş ${say(q, 'k')}, hava ${say(q, 'v')}. ${outcome(q)}. Levhanın sonunda basınç artışı ${say(q, 'rise')}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  sub: string;
  /** İki tabakanın hücreleri; tek değerli satırda bir öğe */
  values: string[];
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const each = (cell: (kind: LayerKind) => string): string[] => (['laminar', 'turbulent'] as const).map((kind) => (locked ? HIDDEN : cell(kind)));
  const reading = (id: 'climb' | 'loss') => each((kind) => (separates(q, kind) ? about(kind, say(q, IDS[kind][id])) : HIDDEN));
  return [
    { id: 'at', label: 'Ayrılma noktası', symbol: 'x', sub: 'a', values: each((kind) => (separates(q, kind) ? about(kind, say(q, IDS[kind].at)) : 'yok')) },
    { id: 'climb', label: 'Oraya dek basınç artışı', symbol: '', sub: '', values: reading('climb') },
    { id: 'loss', label: 'Dış hızın oraya dek azalan payı', symbol: '', sub: '', values: reading('loss') },
    { id: 'rise', label: 'Levhanın sonunda basınç artışı', symbol: '', sub: '', values: [say(q, 'rise')] },
    { id: 're', label: 'Levhanın sonunda', symbol: 'Re', sub: '', values: [say(q, 're')] },
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: BoundarylayerParams, q: SimQuantities, locked: boolean, compact: boolean): SceneState {
  const flow = { ...flowOf(p), ...(locked ? { slope: 0 } : {}) };
  const both = (text: (kind: LayerKind) => string) => ({ laminar: text('laminar'), turbulent: text('turbulent') });
  return {
    flow,
    texts: {
      names: compact ? { laminar: 'Laminer', turbulent: 'Türbülanslı' } : { laminar: 'Laminer sınır tabaka', turbulent: 'Türbülanslı sınır tabaka' },
      states: both((kind) => {
        if (flow.slope === 0) return `kalınlık ${say(q, IDS[kind].thick)}`;
        return separates(q, kind) ? `ayrılma ${about(kind, say(q, IDS[kind].at))}` : 'ayrılma yok';
      }),
      climbs: both((kind) => about(kind, say(q, IDS[kind].climb))),
      hill: 'Basınç artışı',
      end: flow.slope === 0 ? 'yok' : `en çok ${say(q, 'rise')}`,
    },
  };
}
