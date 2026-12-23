import { brakeOver, kineticEnergy, stoppingDistance, type Approach } from '@/lib/physics/workenergy';
import { MASS, REFERENCE, WORK_RANGES, approachesOf, type WorkParams } from '@/lib/sim/workenergy.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: alt alta iki şerit, ortak yol ekseni. Her şeridin üst kenarında metre başına bir enerji çubuğu
 * durur. İki ölçek de sabittir ve iki araba için ortaktır: yol 80 m'yi, enerji 90 km/h'nin 375 kJ'ünü sığdırır. Bu
 * yüzden iki rampa hep paralel çizilir. Arabalar ölçekli değildir; konumu ön tampon söyler.
 */
export interface Band {
  /** Çubukların tabanı, yani şeridin üst kenarı [px] */
  base: number;
  /** Bu bandın okumalarının üst kenarı [px] */
  top: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Sürat okumasının yazı boyu [px] */
  bigFont: number;
  /** Fren çizgisinin yeri [px], yolun [px/m] ve enerjinin [px/kJ] ölçeği */
  x0: number;
  perMetre: number;
  perKj: number;
  /** Sürat okunun ölçeği [px/(km/h)] */
  perKmh: number;
  car: { length: number; height: number };
  /** Şeridin yüksekliği [px] */
  lane: number;
  upper: Band;
  lower: Band;
  /** Okumaların sol ve sağ kenarı [px]: telefonda iki kenar, geniş ekranda sağ sütun */
  text: { left: number; right: number };
}

const kj = (kmh: number): number => kineticEnergy(MASS, kmh / 3.6) / 1000;
const ROAD = WORK_RANGES.x.max;
export const AXIS_TICKS = [0, 20, 40, 60, 80] as const;
const UPPER_KJ = kj(REFERENCE);
const LOWER_KJ = kj(WORK_RANGES.v.max);
/** Yol ekseninin yazıları ve alttaki çubukların üstünde engel yazısına ayrılan satır [px] */
const AXIS = 20;
const NOTE = 18;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const roomy = width >= 700;
  const pad = compact ? 8 : 12;
  const car = compact ? { length: width < 300 ? 30 : 36, height: 15 } : { length: roomy ? 62 : 50, height: roomy ? 25 : 20 };
  const lane = compact ? 34 : 42;
  const column = compact ? 0 : roomy ? 184 : 150;
  const x0 = pad + car.length + (roomy ? 30 : 0);
  // Telefonda okumalar çubukların üstünde iki satırdır; geniş ekranda sağ sütunda durur.
  const head = compact ? 36 : 8;
  const gap = compact ? 6 : 10;
  const used = 2 * head + 2 * lane + gap + NOTE + AXIS;
  const perKj = (height - used) / (UPPER_KJ + LOWER_KJ);
  const upper = { top: 0, base: head + UPPER_KJ * perKj };
  const lowerTop = upper.base + lane + gap;
  return {
    width,
    height,
    compact,
    font: compact ? 12 : 13,
    bigFont: compact ? 15 : roomy ? 24 : 19,
    x0,
    perMetre: (width - column - x0 - (compact ? 14 : 10)) / ROAD,
    perKj,
    perKmh: car.length / 80,
    car,
    lane,
    upper,
    lower: { top: lowerTop, base: lowerTop + head + NOTE + LOWER_KJ * perKj },
    text: compact ? { left: pad, right: width - pad } : { left: width - column + 14, right: width - pad },
  };
}

export const roadX = (l: Layout, metres: number): number => l.x0 + metres * l.perMetre;

export interface Bar {
  /** Yoldaki yeri [px] */
  x: number;
  /** Kalan enerjinin ve baştaki enerjinin yüksekliği [px] */
  left: number;
  full: number;
  /** Araba bu metreyi geçti mi */
  passed: boolean;
}

interface Notch {
  x: number;
  passed: boolean;
}

/** Bir arabanın çizimi [px]. Çubuklar ve rampa fren çizgisinden durma noktasına kadardır. */
export interface Run {
  band: Band;
  /** Ön tamponun yeri ve o yerdeki çubuk */
  now: Bar;
  bars: Bar[];
  ramp: readonly [top: { x: number; left: number }, end: { x: number; left: number }];
  /** Sürat her 10 km/h düştüğünde yola konan çentikler */
  notches: Notch[];
  /** Sürat okunun boyu; duran arabada 0 */
  arrow: number;
}

function runOf(l: Layout, band: Band, approach: Approach, x: number): Run {
  const stop = stoppingDistance(approach);
  const start = kineticEnergy(approach.mass, approach.speed);
  const high = (joules: number): number => (joules / 1000) * l.perKj;
  const now = brakeOver(approach, x);
  const barAt = (metres: number): Bar => ({
    x: roadX(l, metres),
    left: high(brakeOver(approach, metres).energy),
    full: high(start),
    passed: metres <= now.travelled,
  });
  const kmh = approach.speed * 3.6;
  const notches = Array.from({ length: Math.floor(kmh / 10 + 1e-9) }, (_, i): Notch => {
    // F·x = ½m(v₁² − v²): süratin 10'ar km/h düştüğü yerler
    const metres = (start - kineticEnergy(approach.mass, (kmh - 10 * (i + 1)) / 3.6)) / approach.force;
    return { x: roadX(l, metres), passed: metres <= now.travelled + 1e-9 };
  });
  return {
    band,
    now: barAt(now.travelled),
    bars: Array.from({ length: Math.floor(stop) + 1 }, (_, metres) => barAt(metres)),
    ramp: [
      { x: l.x0, left: high(start) },
      { x: roadX(l, stop), left: 0 },
    ],
    notches,
    arrow: now.speed * 3.6 * l.perKmh,
  };
}

/** İki araba ve engel: engel, üstteki arabanın durduğu yerdedir. */
export function sceneOf(l: Layout, params: WorkParams): { upper: Run; lower: Run; obstacle: number } {
  const { upper, lower } = approachesOf(params);
  return {
    upper: runOf(l, l.upper, upper, params.x),
    lower: runOf(l, l.lower, lower, params.x),
    obstacle: roadX(l, stoppingDistance(upper)),
  };
}
