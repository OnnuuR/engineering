import { formatNumber, tieUnits } from '@/lib/format';
import { V1, processPath, solveBoundaryWork } from '@/lib/physics/boundarywork';
import { boundaryworkSim, toInput, type BoundaryWorkParams } from '@/lib/sim/boundarywork.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { TILE, tiles } from './geometry';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(boundaryworkSim, q, id);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'P-V diyagramında gazın başlangıç ve bitiş durumunu gösteren iki çivi, üstünde bir piston-silindir. Aradaki yol ve altındaki karolar tahminden sonra çizilir.';
  return (
    `P-V diyagramında iki çivi: başlangıç ${say(q, 'p1')}, ${say(q, 'v1')}; bitiş ${say(q, 'p2')}, ${say(q, 'v2')}. ` +
    `Aradaki yolun altı ${say(q, 'w')} iş gösteren karolarla dolu. Altta aynı karolar bir çubukta dizili. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const given = `Başlangıç ${say(q, 'p1')}, bitiş ${say(q, 'v2')} ve ${say(q, 'p2')}`;
  if (locked) return `${given}.`;
  return (
    `${given}, yüksek basınçta genişleme payı ${say(q, 'f')}: bu yolun işi ${say(q, 'w')}. ` +
    `En üst yolun işi ${say(q, 'wTop')}, sabit sıcaklıkta ${say(q, 'wIso')}.`
  );
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('w', 'Bu yolun işi', 'W'),
    row('wTop', 'En üst yolun işi', 'W_üst'),
    row('wIso', 'Sabit sıcaklıkta iş', 'W_T'),
    row('wNet', 'En üst yoldan gidip bu yoldan dönünce net iş', 'W_net'),
    row('p1', 'Başlangıç', 'P₁, V₁', `${say(q, 'p1')}, ${say(q, 'v1')}`),
    row('p2', 'Bitiş', 'P₂, V₂', `${say(q, 'p2')}, ${say(q, 'v2')}`),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: BoundaryWorkParams, q: SimQuantities, locked: boolean): SceneState {
  const input = toInput(p);
  const solved = solveBoundaryWork(input);
  const { full, missing } = tiles(p.p1, p.v2, solved);
  return {
    p1: p.p1,
    v2: p.v2,
    p2: solved.p2,
    w: solved.w,
    wTop: solved.wTop,
    wIso: solved.wIso,
    path: processPath(input),
    full,
    missing,
    texts: locked
      ? null
      : {
          p1: say(q, 'p1'),
          p2: say(q, 'p2'),
          v1: formatNumber(V1, 2),
          v2: say(q, 'v2'),
          work: `bu yolun işi W = ${say(q, 'w')}`,
          top: `en üst yol ${say(q, 'wTop')}`,
          iso: `sabit sıcaklık ${say(q, 'wIso')}`,
          tile: tieUnits(`${TILE.work} kJ`),
        },
  };
}
