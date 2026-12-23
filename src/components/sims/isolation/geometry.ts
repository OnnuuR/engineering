import { ISOLATION_LIMIT, baseLag, transmissibility, transmissibilityPeak } from '@/lib/physics/isolation';
import { ISOLATION_RANGES, REFERENCE_ZETA, type IsolationParams } from '@/lib/sim/isolation.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: yaylı ayaklar üstündeki cihaz ve sarsılan zemin, iki genlik çubuğu, iletilebilirlik eğrisi.
 * Telefonda cihaz ile çubuklar üstte, eğri altta; genişte üçü yan yana ve çubuklar eğrinin tabanına oturur.
 *
 * İki ölçek vardır, ikisi de sabittir. `unit`, iletilebilirliğin bir biriminin boyudur ve eğride de çubuklarda da
 * aynıdır: zeminin çubuğu tam T = 1 kadardır. `shake`, zeminin sahnedeki genliğidir; cihaz onun T katı oynar.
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
  /** T = 1'in boyu [px]: eğride ve çubuklarda */
  unit: number;
  /** Sahnenin düşey ekseni; denge konumunda tablanın altı ve zeminin üstü [px]; tablanın yarı eni, cihazın boyu */
  mount: { cx: number; plate: number; floor: number; halfW: number; device: number };
  /** Zeminin sahnedeki genliği [px] */
  shake: number;
  /** Genlik çubukları: ortak taban, iki eksen, yarı en */
  bars: { base: number; floorX: number; deviceX: number; halfW: number };
  /** Eğrinin çerçevesi: altı T = 0, üstü `T_AXIS`; solu r = 0, sağı `R_AXIS` */
  plot: Rect;
}

export const R_AXIS = ISOLATION_RANGES.r.max;
/** T ekseninin üst ucu */
export const T_AXIS = 2.8;
/** Aralığın en büyük iletilebilirliği: en küçük sönümün tepesi (≈ 2,73) */
export const MAX_TRANS = transmissibilityPeak(REFERENCE_ZETA).ratio;
/** Yayın en büyük boy değişimi bölü zeminin genliği: r²·M'nin en küçük sönümdeki tepesi (≈ 2,55) */
export const MAX_STRETCH = 1 / (2 * REFERENCE_ZETA * Math.sqrt(1 - REFERENCE_ZETA ** 2));

/** Eğrinin üstünde "büyütür / yalıtır" şeridi */
export const BAND = 18;
/** Yayın ve sönümleyicinin eksene uzaklığı, tablanın yarı eninin katı */
export const LEG = 0.62;
export const PLATE = 8;
export const SLAB = 12;
/** Yayın en kısa boyu */
const SPRING_MIN = 12;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  /** Eğrinin altında frekans sayıları ve eksenin adı */
  const foot = 2 * font + 14;
  // Çubukların üstünde değer, altında ad
  const head = font + 10;
  const name = font + 9;
  const gap = 8;
  const unit = compact ? (height - head - name - gap - BAND - foot) / (MAX_TRANS + T_AXIS) : (height - 8 - BAND - foot) / T_AXIS;
  const plotH = unit * T_AXIS;
  const plotBottom = height - foot;
  const base = compact ? head + unit * MAX_TRANS : plotBottom;

  const left = Math.round(width * (compact ? 0.6 : 0.33));
  const pitch = compact ? 46 : 52;
  const floorX = left + (compact ? (width - left - pitch) / 2 : 32);
  const plotX = compact ? 26 : floorX + pitch + 58;

  const device = compact ? 66 : Math.min(160, height * 0.36);
  const travel = 1 + MAX_TRANS + MAX_STRETCH;
  const fixed = device + SPRING_MIN + SLAB + 8;
  // Zemin en aşağıdayken de adların satırının üstünde kalır.
  const shake = Math.min(26, (base - fixed) / travel);
  const y0 = (base - fixed - shake * travel) / 2 + 4;
  const plate = y0 + shake * MAX_TRANS + device;
  return {
    width,
    height,
    compact,
    font,
    unit,
    mount: { cx: left / 2, plate, floor: plate + SPRING_MIN + shake * MAX_STRETCH, halfW: Math.min(92, left / 2 - 26), device },
    shake,
    bars: { base, floorX, deviceX: floorX + pitch, halfW: compact ? 11 : 13 },
    plot: { x: plotX, y: plotBottom - plotH, w: width - plotX - 12, h: plotH },
  };
}

export const rX = (l: Layout, r: number): number => l.plot.x + (r / R_AXIS) * l.plot.w;
export const transY = (l: Layout, trans: number): number => l.plot.y + l.plot.h - trans * l.unit;

export type Curve = Array<readonly [number, number]>;

/** Bir sönümün eğrisi; tepe ve bütün eğrilerin ortak noktası (r = √2) örneklerin arasındadır. */
export function curveOf(l: Layout, zeta: number): Curve {
  const rs = Array.from({ length: 176 }, (_, i) => (i * R_AXIS) / 175);
  rs.push(ISOLATION_LIMIT, transmissibilityPeak(zeta).r);
  rs.sort((a, b) => a - b);
  return rs.map((r) => [rX(l, r), transY(l, transmissibility({ r, zeta }))] as const);
}

/** Ekranda doğal frekans [rad/s]: iki saniyede bir tur (Rezonans sayfasındaki gibi). Zemin r katı hızla sarsılır. */
export const SCREEN_NATURAL = Math.PI;

/** Hareketin başladığı açı: zemin denge konumundan geçiyor, sahne durağan kareden sıçramaz. */
export const START_ANGLE = -Math.PI / 2;

export interface Motion {
  /** Denge konumundan yukarı [px] */
  floor: number;
  device: number;
}

/** Hareket azaltılmışken ve kapı kilitliyken: ikisi de denge konumundadır. */
export const STILL: Motion = { floor: 0, device: 0 };

/** Zeminin `angle` açısındaki an: y ∝ cos θ, x ∝ T·cos(θ − ψ). */
export function motionAt(l: Layout, params: IsolationParams, angle: number): Motion {
  return {
    floor: l.shake * Math.cos(angle),
    device: l.shake * transmissibility(params) * Math.cos(angle - baseLag(params)),
  };
}
