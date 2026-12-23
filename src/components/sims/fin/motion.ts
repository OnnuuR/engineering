import { finSim, type FinParams } from '@/lib/sim/fin.sim';
import { restStrips, type Layout, type Strip } from './geometry';

/**
 * Kesme ve birleştirme: parça sayısı değişince şeridin bölümleri yeni yerlerine kayar, sonra ısınır (ya da soğur).
 * Kayan parça duvara varana dek eski sıcaklığını taşır. Bir zaman hesabı değil, iki sürekli rejim arasında bir
 * canlandırmadır; hareket azaltılmışken hiç oynamaz.
 */
export const MOTION_MS = 1400;
/** Kaymanın bittiği ve ısınmanın başladığı an, sürenin payı olarak */
const SLIDE_END = 0.6;
const WARM_START = 0.55;

export interface Recut {
  /** Kesmeden önceki parça sayısı */
  before: number;
  /** Geçen sürenin payı, 0-1 */
  progress: number;
}

export interface Moment {
  strips: Strip[];
  /** Çubuğun gösterdiği ısı [W] */
  heat: number;
}

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const between = (progress: number, from: number, to: number): number => ease(Math.min(1, Math.max(0, (progress - from) / (to - from))));
const blend = (a: number, b: number, t: number): number => a + (b - a) * t;

export function momentOf(l: Layout, params: FinParams, recut: Recut | null): Moment {
  const heat = finSim.solve({ ...params }).heat as number;
  const after = restStrips(l, params);
  if (!recut) return { strips: after, heat };
  const old = { ...params, pieces: recut.before };
  const before = restStrips(l, old);
  const [slide, warm] = [between(recut.progress, 0, SLIDE_END), between(recut.progress, WARM_START, 1)];
  const cuts = [...new Set([...before, ...after].flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
  const strips = cuts.slice(1).flatMap((to, i): Strip[] => {
    const from = cuts[i]!;
    if (to - from < 1e-6) return [];
    const middle = (from + to) / 2;
    const [a, b] = [before, after].map((strips) => strips.find((strip) => strip.from < middle && middle < strip.to)!) as [Strip, Strip];
    const at = (strip: Strip) => strip.x + (from - strip.from) * l.perCm;
    return [
      {
        x: blend(at(a), at(b), slide),
        y: blend(a.y, b.y, slide),
        from,
        to,
        share: (address) => blend(a.share(address), b.share(address), warm),
        arrows: b.arrows.filter((address) => address >= from && address < to),
      },
    ];
  });
  return { strips, heat: blend(finSim.solve({ ...old }).heat as number, heat, warm) };
}
