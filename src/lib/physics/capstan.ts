import { G } from './constants';

/**
 * Halat babasına sarılı halat: kaymanın eşiğinde iki uçtaki çekmenin oranı (halat ve kayış bağıntısı). Halat
 * ağırlıksız ve bükülgendir, sürtünme katsayısı değdiği her yerde aynıdır. Açılar radyandır, kuvvetler [N].
 */

/** Elin boştaki uçtaki çekmesi T₁ [N]; sabittir. */
export const HAND_PULL = 100;

export interface Wrap {
  /** Tur sayısı; bir tur 2π */
  turns: number;
  /** Halat ile baba arasındaki sürtünme katsayısı */
  mu: number;
  /** Babanın çapı [m] */
  diameter: number;
}

/** Sarım açısı β [rad]. */
export const wrapAngle = (turns: number): number => 2 * Math.PI * turns;

/** Kaymanın eşiğinde büyük çekmenin küçüğe oranı: T₂/T₁ = e^(μβ). Çap girmez. */
export const tensionRatio = (mu: number, angle: number): number => Math.exp(mu * angle);

export interface WrapSolution {
  /** Sarım açısı β [rad] */
  angle: number;
  /** T₂/T₁ ve tek bir tam turun çarpanı */
  ratio: number;
  perTurn: number;
  /** Kaymadan tutulabilen en büyük yük T₂ [N] ve ağırlığı o kadar olan kütle [kg] */
  load: number;
  mass: number;
  /** Babanın halata uygulayabildiği en büyük sürtünme, T₂ − T₁ [N] */
  friction: number;
  /** Halatın babaya değen boyu [m] */
  contact: number;
}

export function solveWrap({ turns, mu, diameter }: Wrap): WrapSolution {
  const angle = wrapAngle(turns);
  const ratio = tensionRatio(mu, angle);
  const load = HAND_PULL * ratio;
  return {
    angle,
    ratio,
    perTurn: tensionRatio(mu, wrapAngle(1)),
    load,
    mass: load / G,
    friction: load - HAND_PULL,
    contact: (angle * diameter) / 2,
  };
}
