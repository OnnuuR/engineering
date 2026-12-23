import { actualMobility, restPhase, type Chain } from '@/lib/physics/mobility';

/** Hareketin yeri ve ait olduğu zincir */
export interface Run {
  chain: Chain;
  phase: number;
}

/** Bir çevrimin süresi [s]: kilitli, tek motorlu ve iki motorlu zincir */
export const SECONDS_PER_TURN = [6, 6, 9] as const;

const same = (a: Chain, b: Chain): boolean => a.ring === b.ring && a.brace === b.brace && a.parallel === b.parallel;
/** Tek motorlu zincirlerde `phase` girişin açısıdır. */
const driven = (chain: Chain): boolean => actualMobility(chain) === 1;

/**
 * Bir karelik ilerleme. Zincirler değerleriyle karşılaştırılır: gösteri her karede yeni ama eşit bir zincir yazar,
 * hareket onunla kesilmez. Tek motorlu iki zincir arasında girişin açısı korunur; öbür değişmelerde ve durağan sayfada
 * (`still`) duran kareden başlanır. `seconds`: geçen süre; hareket durdurulmuşsa 0.
 */
export function advance(run: Run | null, chain: Chain, seconds: number, still: boolean): Run {
  if (still || !run) return { chain, phase: restPhase(chain) };
  if (!same(run.chain, chain)) return { chain, phase: driven(run.chain) && driven(chain) ? run.phase : restPhase(chain) };
  return { chain, phase: run.phase + (2 * Math.PI * seconds) / SECONDS_PER_TURN[actualMobility(chain) as 0 | 1 | 2] };
}
