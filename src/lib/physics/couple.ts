/**
 * Düzlemde kuvvetin bir noktaya göre momenti ve kuvvet çifti. Eksen x sağa, y yukarı; saat yönünün tersi artıdır.
 * Levha rijit ve ağırlıksızdır: yalnızca kuvvetlerin etki çizgileri önemlidir, uygulama noktaları değil.
 */
export interface Point {
  /** [m] */
  x: number;
  y: number;
}
export interface Force extends Point {
  /** Kuvvetin uygulandığı nokta `x`, `y`; bileşenleri [N] */
  fx: number;
  fy: number;
}

/** İki kuvvetin de büyüklüğü [N]; sabittir. */
export const FORCE = 50;

/** Kuvvetin `at` noktasına göre momenti [N·m]. */
export const momentAbout = (force: Force, at: Point): number => (force.x - at.x) * force.fy - (force.y - at.y) * force.fx;

/** `at` noktasının kuvvetin etki çizgisine dik uzaklığı (moment kolu) [m]. */
export const armOf = (force: Force, at: Point): number => Math.abs(momentAbout(force, at)) / Math.hypot(force.fx, force.fy);

/** Levhanın durumu. Uzaklıklar levhanın ortasından ölçülür [m]. */
export interface Plate {
  /** Cıvatanın yeri; sağ artı */
  x: number;
  /** İki etki çizgisinin arası; sağdaki kuvvet d/2'de, soldaki −d/2'dedir */
  d: number;
  /** Soldaki kuvvet var mı; yoksa yalnızca sağdaki etkir */
  pair: boolean;
}

/** Levhaya etkiyen kuvvetler: sağdaki yukarı, soldaki (varsa) aşağı. */
export function forcesOn({ d, pair }: Plate): { right: Force; left: Force | null } {
  return { right: { x: d / 2, y: 0, fx: 0, fy: FORCE }, left: pair ? { x: -d / 2, y: 0, fx: 0, fy: -FORCE } : null };
}

export interface ForceEffect {
  /** Moment kolu [m] ve cıvataya göre moment [N·m] */
  arm: number;
  moment: number;
}
export interface PlateSolution {
  right: ForceEffect;
  left: ForceEffect | null;
  /** Bileşke [N], yukarı artı. Cıvata eşit ve zıt kuvveti uygular. */
  resultant: number;
  /** Kuvvetlerin cıvataya göre toplam momenti [N·m]. Cıvata eşit ve zıt momenti uygular. */
  moment: number;
}

export function solvePlate(plate: Plate): PlateSolution {
  const bolt = { x: plate.x, y: 0 };
  const { right, left } = forcesOn(plate);
  const effect = (force: Force): ForceEffect => ({ arm: armOf(force, bolt), moment: momentAbout(force, bolt) });
  const all = left ? [right, left] : [right];
  return {
    right: effect(right),
    left: left && effect(left),
    resultant: all.reduce((sum, force) => sum + force.fy, 0),
    moment: all.reduce((sum, force) => sum + momentAbout(force, bolt), 0),
  };
}
