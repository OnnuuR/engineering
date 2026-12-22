import { amplitudePeak, amplitudeRatio, phaseAngle } from '@/lib/physics/resonance';
import { RESONANCE_R_RANGE, RESONANCE_ZETA_RANGE } from '@/lib/sim/resonance.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: solda (telefonda üstte) kütle-yay-sönümleyici ve faz kadranı, sağda (telefonda
 * altta) ortak frekans eksenli genlik ve faz eğrileri. Ölçekler sabittir: kütlenin yer değiştirmesi ve
 * genlik eğrisi aralığın en büyük genlik oranına göre ölçeklenir, frekans ya da sönüm değişince oynamaz.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu [px] */
  font: number;
  /** Kütlenin düşey ekseni, denge çizgisi, zemin [px] */
  mass: { cx: number; eq: number; ground: number; halfW: number; halfH: number; arm: number };
  /** Kütlenin en büyük genliği [px] (aralığın en büyük genlik oranı) ve kuvvet okunun tam boyu [px] */
  reach: number;
  force: number;
  dial: { cx: number; cy: number; radius: number };
  amplitude: Rect;
  phase: Rect;
}

/** Aralığın en büyük genlik oranı: en küçük sönümün tepesi (≈ 5,03) */
export const MAX_RATIO = amplitudePeak(RESONANCE_ZETA_RANGE.min)!.ratio;
/** Genlik ekseninin üst ucu */
export const RATIO_AXIS = 5.5;
export const R_AXIS = RESONANCE_R_RANGE.max;

/** Kütle sütununda, genlik dışındaki yükseklikler: üstte yazı, altta yayın en kısa boyu ve zemin */
const HEAD = 26;
const SPRING_MIN = 24;
const FOOT = 12;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const halfH = compact ? 16 : 22;
  const top = compact ? Math.round(height * 0.44) : height;
  const left = compact ? width : Math.round(width * 0.44);
  const column = left / 2;
  const reach = Math.min(120, (top - HEAD - 2 * halfH - SPRING_MIN - FOOT) / 2);
  const used = HEAD + 2 * reach + 2 * halfH + SPRING_MIN + FOOT;
  const y0 = (top - used) / 2;
  const eq = y0 + HEAD + reach + halfH;
  // Dar sütunda kütle küçülür: yanındaki oka ve yayın adına yer kalır.
  const halfW = Math.min(compact ? 26 : 34, column / 2 - 36);
  const plotX = (compact ? 0 : left) + 38;
  const plotW = width - plotX - 12;
  const plotTop = compact ? top + 12 : 16;
  /** Altta frekans sayıları ve eksenin adı */
  const plotBottom = height - 2 * font - 14;
  const gap = 14;
  const amplitudeH = Math.round((plotBottom - plotTop - gap) * 0.6);
  const radius = Math.min(column / 2 - 10, (top - 2 * font - 26) / 2, 84);
  return {
    width,
    height,
    compact,
    font,
    mass: { cx: column / 2, eq, ground: eq + halfH + reach + SPRING_MIN, halfW, halfH, arm: halfW + 14 },
    reach,
    force: reach * 0.75,
    dial: { cx: column * 1.5, cy: top / 2 - font / 2 - 4, radius },
    amplitude: { x: plotX, y: plotTop, w: plotW, h: amplitudeH },
    phase: { x: plotX, y: plotTop + amplitudeH + gap, w: plotW, h: plotBottom - plotTop - amplitudeH - gap },
  };
}

export const plotXOf = (rect: Rect, r: number): number => rect.x + (r / R_AXIS) * rect.w;
export const ratioY = (rect: Rect, ratio: number): number => rect.y + rect.h * (1 - ratio / RATIO_AXIS);
export const phaseY = (rect: Rect, degrees: number): number => rect.y + rect.h * (1 - degrees / 180);

export interface Curves {
  amplitude: Array<readonly [number, number]>;
  phase: Array<readonly [number, number]>;
}

/** İki eğri aynı frekans noktalarında; r = 1 ve tepe örneklerin arasındadır. */
export function curvesOf(l: Layout, zeta: number): Curves {
  const peak = amplitudePeak(zeta);
  const rs = Array.from({ length: 176 }, (_, i) => (i * R_AXIS) / 175);
  rs.push(1, ...(peak ? [peak.r] : []));
  rs.sort((a, b) => a - b);
  return {
    amplitude: rs.map((r) => [plotXOf(l.amplitude, r), ratioY(l.amplitude, amplitudeRatio({ r, zeta }))] as const),
    phase: rs.map((r) => [plotXOf(l.phase, r), phaseY(l.phase, (phaseAngle({ r, zeta }) * 180) / Math.PI)] as const),
  };
}

/** Ekranda doğal frekans [rad/s]: iki saniyede bir tur. Kuvvet r katı hızla döner. */
export const SCREEN_NATURAL = Math.PI;
/** Durağan karede kütlenin ibresi tepeden bu kadar öncedir [rad]: iki ok da görünür. */
const STILL_LEAD = Math.PI / 6;
/** Durağan karenin (hareket azaltılmışken) kuvvet açısı */
export const stillAngle = (phase: number): number => phase - STILL_LEAD;

export interface Motion {
  /** Yukarı artı: kütlenin kayması ve kuvvet oku [px] */
  displacement: number;
  force: number;
  /** Kadran ibrelerinin açısı [rad]: saat 12'den, saat yönünde */
  forceHand: number;
  massHand: number;
  /** Kütlenin gidip geldiği aralığın yarısı [px] */
  envelope: number;
}

/** Kuvvetin `angle` açısındaki an: F ∝ cos θ, x ∝ M·cos(θ − φ). `phase` radyandır. */
export function motionAt(l: Layout, ratio: number, phase: number, angle: number): Motion {
  const envelope = (l.reach * ratio) / MAX_RATIO;
  return {
    displacement: envelope * Math.cos(angle - phase),
    force: l.force * Math.cos(angle),
    forceHand: angle,
    massHand: angle - phase,
    envelope,
  };
}

/** Kısa ibrenin (kütle) boyu, uzun ibreye (kuvvet) oranı */
export const MASS_HAND = 0.7;
export const handTip = (l: Layout, angle: number, scale: number): readonly [number, number] => [
  l.dial.cx + Math.sin(angle) * l.dial.radius * scale,
  l.dial.cy - Math.cos(angle) * l.dial.radius * scale,
];
