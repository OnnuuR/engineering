import { axisPoint, type SceneState } from './geometry';
import type { Pace } from './text';

/**
 * Dalgıcın yürüyüşü (saf): tanktan gelen gazın içinden iner, soldaki yüzeyden suya girer, dipten geçer, sağ kolda çıkar ve
 * açık yüzeyde durur; sonra baştan başlar. Yatay çizginin iki ucunda ve yüzeyde kısa süre bekler. Durum bir bacağın sırası
 * ve o bacağın ne kadarının yüründüğüdür: kontrol oynayınca yüzeyler yer değiştirir, dalgıç aynı bacakta kalır.
 */
export interface Walk {
  leg: number;
  /** Bacağın yürünmüş payı, 0-1 */
  done: number;
}
export const START: Walk = { leg: 0, done: 0 };

interface Leg {
  from: number;
  to: number;
  /** Beklenen bacakta süre [s]; yürünende 0 */
  hold: number;
  pace: 'gas' | 'walk' | 'level' | 'open';
}

/** Yürüyüş hızı eksen boyunca [mm/s]; gazın içinden daha hızlı geçer. */
const SPEED = { gas: 260, walk: 120 } as const;

export function legsOf({ at }: SceneState): Leg[] {
  const walk = (from: number, to: number, pace: Leg['pace'] = 'walk'): Leg => ({ from, to, hold: 0, pace });
  const wait = (place: number, hold: number, pace: Leg['pace']): Leg => ({ from: place, to: place, hold, pace });
  return [
    walk(0, at.leftSurface, 'gas'),
    walk(at.leftSurface, at.leftEnd),
    wait(at.leftEnd, 0.9, 'level'),
    walk(at.leftEnd, at.rightEnd),
    wait(at.rightEnd, 1.5, 'level'),
    walk(at.rightEnd, at.rightSurface),
    wait(at.rightSurface, 1.5, 'open'),
  ];
}

const secondsOf = ({ from, to, hold, pace }: Leg): number => hold || (to - from) / (pace === 'gas' ? SPEED.gas : SPEED.walk);

/** `seconds` sonraki durum */
export function advance({ leg, done }: Walk, legs: readonly Leg[], seconds: number): Walk {
  let rest = seconds;
  for (let i = 0; i < 2 * legs.length; i++) {
    const whole = secondsOf(legs[leg]!);
    const need = (1 - done) * whole;
    if (rest < need) return { leg, done: done + rest / whole };
    rest -= need;
    [leg, done] = [(leg + 1) % legs.length, 0];
  }
  return { leg, done };
}

/** Dalgıcın eksendeki yeri [mm] ve ne yaptığı */
export function whereabouts({ leg, done }: Walk, legs: readonly Leg[], tilt: number): { s: number; pace: Pace } {
  const { from, to, pace } = legs[leg]!;
  const s = from + (to - from) * done;
  if (pace !== 'walk') return { s, pace };
  return { s, pace: axisPoint(tilt, s + 1)[1] < axisPoint(tilt, s)[1] ? 'down' : 'up' };
}
