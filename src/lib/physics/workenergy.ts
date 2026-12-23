import { G } from './constants';

/**
 * Düz ve yatay yolda sabit kuvvetle frenleyen araba, iş-enerji ilkesiyle: ½mv₁² − F·x = ½mv₂². Zaman ve ivme hesaba
 * girmez. Enerjisi biten araba durur ve yerinde kalır; fren onu geri itmez.
 */
export interface Approach {
  /** Kütle [kg], fren çizgisindeki sürat [m/s] ve fren kuvvetinin büyüklüğü [N] */
  mass: number;
  speed: number;
  force: number;
}

export interface Passage {
  /** Fren çizgisinden beri gidilen yol [m]; durma yolunu geçmez */
  travelled: number;
  /** Frenin işi [J]: harekete ters olduğu için eksi ya da sıfır */
  work: number;
  /** Kalan kinetik enerji [J] ve sürat [m/s] */
  energy: number;
  speed: number;
  stopped: boolean;
}

/** Kinetik enerji [J]: ½mv² */
export const kineticEnergy = (mass: number, speed: number): number => (mass * speed * speed) / 2;

/** Lastiğin tutunma sınırındaki fren kuvveti [N]: μmg */
export const gripForce = (mu: number, mass: number): number => mu * mass * G;

/** Bütün kinetik enerjinin gittiği yol [m]: F·d = ½mv₁² */
export const stoppingDistance = ({ mass, speed, force }: Approach): number => kineticEnergy(mass, speed) / force;

/** Araba, fren çizgisinden `x` metre sonra (o yere varmadan durduysa durduğu yerde). */
export function brakeOver(approach: Approach, x: number): Passage {
  const { mass, speed, force } = approach;
  const stop = stoppingDistance(approach);
  if (x >= stop) return { travelled: stop, work: -force * stop, energy: 0, speed: 0, stopped: true };
  const work = -force * x;
  const energy = kineticEnergy(mass, speed) + work;
  return { travelled: x, work, energy, speed: Math.sqrt((2 * energy) / mass), stopped: false };
}
