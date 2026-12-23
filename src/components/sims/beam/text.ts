import { formatById } from '@/lib/sim/display';
import { beamOf, beamSim, type BeamParams } from '@/lib/sim/beam.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(beamSim, q, id);

/** Kesimdeki V; tekil yükün tam altında iki değeri birden ("8,0 → −4,0 kN"). */
function shearText(q: SimQuantities): string {
  if (q.shear === q.shearAfter) return say(q, 'shear');
  return `${say(q, 'shear').replace(/\s*kN$/u, '')} → ${say(q, 'shearAfter')}`;
}

const LOAD_TEXT = {
  spread: (q: SimQuantities) => `boydan boya ${say(q, 'spread')} yayılı yük`,
  point: (q: SimQuantities) => `soldan ${say(q, 'a')} uzakta ${say(q, 'point')} tekil yük`,
  both: (q: SimQuantities) => `boydan boya ${say(q, 'spread')} yayılı yük ve soldan ${say(q, 'a')} uzakta ${say(q, 'point')} tekil yük`,
} as const;

/** V'nin yönü sözle: işaret kuralını ekran okuyucu da duyar. */
function shearSaid(q: SimQuantities): string {
  const way = (id: 'shear' | 'shearAfter') => ((q[id] as number) > 0 ? 'artı' : (q[id] as number) < 0 ? 'eksi' : 'sıfır');
  if (q.shear !== q.shearAfter) return `Kesme kuvveti yükün solunda ${say(q, 'shear')}, sağında ${say(q, 'shearAfter')}`;
  return way('shear') === 'sıfır' ? 'Kesme kuvveti sıfır' : `Kesme kuvveti ${say(q, 'shear')}, işareti ${way('shear')}`;
}

export function stageLabel(p: BeamParams, q: SimQuantities, locked: boolean): string {
  const scene = `İki ucundan basit mesnetli kirişte ${LOAD_TEXT[p.load](q)}.`;
  if (locked) return `${scene} Altında kesme kuvveti diyagramı: solda artı, sağda eksi. Eğilme momenti diyagramı tahminden sonra çizilir.`;
  return (
    `${scene} Kesim soldan ${say(q, 'x')} uzakta. ${shearSaid(q)}. ` +
    `Eğilme momenti, kesime kadar boyanan alan kadar: ${say(q, 'moment')}.`
  );
}

export function summaryText(p: BeamParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `Kirişte ${LOAD_TEXT[p.load](q)} var.`;
  return `Kirişte ${LOAD_TEXT[p.load](q)}. Kesim ${say(q, 'x')} uzakta: ${shearSaid(q).replace('Kesme', 'kesme')}, eğilme momenti ${say(q, 'moment')}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  sub: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, sub = '', value = say(q, id)): ReadoutRow => ({ id, label, symbol, sub, value });
  // Kilitliyken M'yi söyleyen üç satır boştur; V ile tepkiler çizimde de durur.
  const secret = (id: string, label: string, symbol = '') => row(id, label, symbol, '', locked ? HIDDEN : say(q, id));
  return [
    row('shear', 'Kesme kuvveti', 'V', '', shearText(q)),
    secret('area', 'Boyanan alan'),
    secret('moment', 'Eğilme momenti', 'M'),
    secret('peak', 'Kirişteki en büyük M'),
    row('ra', 'Sol tepki', 'R', 'A'),
    row('rb', 'Sağ tepki', 'R', 'B'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. Dar tuvalde yalnızca simgeler yazılır. */
export function sceneState(p: BeamParams, q: SimQuantities, locked: boolean, compact: boolean): SceneState {
  const name = (long: string, symbol: string) => (compact ? symbol : `${long} ${symbol}`);
  return {
    beam: beamOf(p),
    x: p.x,
    locked,
    texts: {
      point: `P = ${say(q, 'point')}`,
      spread: `w = ${say(q, 'spread')}`,
      left: say(q, 'ra'),
      right: say(q, 'rb'),
      shear: locked ? name('Kesme kuvveti', 'V (kN)') : `${name('Kesme kuvveti', 'V')} = ${shearText(q)}`,
      moment: `${name('Eğilme momenti', 'M')} = ${locked ? '?' : say(q, 'moment')}`,
    },
  };
}
