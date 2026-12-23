import { G } from './constants';
import { amplitudeRatio, phaseAngle } from './resonance';

/**
 * Tek diskli esnek mil, DÜZGÜN DÖNÜŞ. İki ucu mafsallı milin ortasındaki diskin kütle merkezi G, milin merkezinden
 * e kadar uzaktadır (kaçıklık). Sabit eksenlerde, mil merkezinin konumu z için:
 *
 *   m·z″ + c·z′ + k·z = m·e·ω²·(ağır yan yönündeki birim vektör)
 *
 * Kararlı çözümde mil, eğilmesi y sabit kalan bir kavisle ω hızında dolanır (savrulma); kavis ağır yanın φ gerisindedir.
 * Kuvvet, hızın karesiyle büyüdüğü için y/e, Rezonans sayfasındaki genlik oranı M'nin q² katıdır; φ oradaki faz
 * açısıdır. q = ω/ω_kr o sayfadaki frekans oranı r'dir. Milin kütlesi, diskin yatması (jiroskop etkisi) ve yatakların
 * esnekliği modelde yoktur.
 */
export interface ShaftInput {
  /** Milin çapı [m] */
  diameter: number;
  /** Yatak aralığı [m] */
  span: number;
  /** Elastisite modülü [Pa] */
  modulus: number;
}

/** Milin ortasındaki eğilme rijitliği k = 48EI/L³ [N/m], I = πd⁴/64. */
export function midStiffness({ diameter, span, modulus }: ShaftInput): number {
  return (48 * modulus * Math.PI * diameter ** 4) / 64 / span ** 3;
}

/** Kritik açısal hız ω_kr = √(k/m) [rad/s] */
export const criticalOmega = (stiffness: number, mass: number): number => Math.sqrt(stiffness / mass);

/** Açısal hızdan devir sayısına [d/dk] */
export const toRpm = (omega: number): number => (omega * 30) / Math.PI;

/** Diskin ağırlığının durgun mile yaptırdığı sehim δ = mg/k [m] */
export const staticSag = (stiffness: number, mass: number): number => (mass * G) / stiffness;

export interface Whirl {
  /** Eğilme bölü kaçıklık, y/e */
  bend: number;
  /** Ağır yanın kavis yönünden ileriliği φ [rad], 0..π; duran milde kavis yoktur, NaN */
  lead: number;
  /** Kütle merkezinin dönme ekseninden uzaklığı bölü kaçıklık, OG/e */
  offset: number;
}

/** Düzgün dönüşte kavisin boyu, ağır yanın yeri ve kütle merkezinin eksene uzaklığı; q hız oranı, ζ sönüm oranı. */
export function whirl(q: number, zeta: number): Whirl {
  if (q === 0) return { bend: 0, lead: Number.NaN, offset: 1 };
  const bend = q * q * amplitudeRatio({ r: q, zeta });
  const lead = phaseAngle({ r: q, zeta });
  return { bend, lead, offset: Math.hypot(bend + Math.cos(lead), Math.sin(lead)) };
}

/**
 * Ortasından yüklü, iki ucu mafsallı milin elastik eğrisi: soldaki yataktan `xi`·L uzaktaki sehim bölü ortadaki sehim.
 */
export function elasticCurve(xi: number): number {
  const x = Math.min(xi, 1 - xi);
  return 3 * x - 4 * x ** 3;
}
