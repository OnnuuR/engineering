import { LEIDENFROST, ONSET, PEAK, Q_MAX, nucleateFlux, atExcess, type Regime } from '@/lib/physics/boiling';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: ısıtılan yüzey ile üstündeki su ve log-log kaynama eğrisi. Eksenler sabittir. Kabarcıkların
 * ve buhar filminin yeri durumdan belirlenimli olarak çıkar; boyları ölçekli değildir.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Su: üst kenarı su yüzeyi, alt kenarı ısıtılan yüzey */
  water: Rect;
  slab: Rect;
  plot: Rect;
}

export const X_AXIS = { min: 1, max: 3000, ticks: [1, 10, 100, 1000] } as const;
/** [kW/m²] */
export const Y_AXIS = { min: 0.3, max: 3000, ticks: [1, 10, 100, 1000] } as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 600 ? 12 : 13;
  const slabH = 30;
  const right = compact ? width - 6 : Math.round(width * 0.42);
  const waterY = 46;
  const slabY = compact ? Math.round(height * 0.32) : height - 62;
  const plotX = compact ? 50 : right + 62;
  const plotY = compact ? slabY + slabH + 44 : 46;
  return {
    width,
    height,
    font,
    water: { x: 6, y: waterY, w: right - 6, h: slabY - waterY },
    slab: { x: 6, y: slabY, w: right - 6, h: slabH },
    plot: { x: plotX, y: plotY, w: width - 10 - plotX, h: height - 38 - plotY },
  };
}

const along = (value: number, { min, max }: { min: number; max: number }): number => Math.log(value / min) / Math.log(max / min);
export const excessX = (l: Layout, excess: number): number => l.plot.x + l.plot.w * along(excess, X_AXIS);
/** `flux` kW/m² cinsindendir. */
export const fluxY = (l: Layout, flux: number): number => l.plot.y + l.plot.h * (1 - along(flux, Y_AXIS));
export const place = (l: Layout, excess: number, flux: number): Pixel => [excessX(l, excess), fluxY(l, flux)];

/** Eğrinin üç parçası: tepeye kadar, geçiş (iki ucu bağlayan düz çizgi) ve film kolu */
const sample = (from: number, to: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => from * (to / from) ** (i / n));
const points = (excesses: number[]) => excesses.map((excess) => [excess, atExcess(excess).flux / 1000] as const);
export const CURVE = {
  low: [...points([X_AXIS.min, ONSET]), ...points(sample(ONSET, PEAK * (1 - 1e-12), 12).slice(1))],
  transition: [[PEAK, Q_MAX / 1000] as const, ...points([LEIDENFROST])],
  film: points(sample(LEIDENFROST, 2200, 40)),
};

/** Durağan, tekrarlanabilir dağınıklık: 0 ile 1 arasında */
const jitter = (n: number): number => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

export interface Bubble {
  x: number;
  y: number;
  r: number;
}

/** Yüzeye yapışık buhar: `from`-`to` arasında `height` boyunda bir örtü parçası */
export interface Patch {
  from: number;
  to: number;
  height: number;
}

export interface Vapour {
  bubbles: Bubble[];
  patches: Patch[];
}

/** Kesintisiz filmin en kalın yeri [px]; su alçaksa ince, yüksekse kalın çizilir. */
export const filmHeight = (l: Layout): number => Math.min(24, Math.max(13, l.water.h * 0.09));
const CELLS = 7;

/** Yüzeyin buharla örtülü payı: tepede 0, Leidenfrost noktasında ve film kolunda 1 */
export function coverage(excess: number, regime: Regime): number {
  if (regime === 'film') return 1;
  return regime === 'transition' ? Math.log(excess / PEAK) / Math.log(LEIDENFROST / PEAK) : 0;
}

export function vapourOf(l: Layout, excess: number, flux: number, regime: Regime): Vapour {
  const { water } = l;
  const floor = water.y + water.h;
  const bubbles: Bubble[] = [];
  const patches: Patch[] = [];
  const add = (x: number, y: number, r: number) => {
    const top = water.y + r + 3;
    if (y >= top && y + r <= floor + 0.01) bubbles.push({ x: Math.min(water.x + water.w - r - 1, Math.max(water.x + r + 1, x)), y, r });
  };
  if (regime === 'nucleate') {
    // Akı arttıkça hem çekirdek sayısı hem her çekirdekten kalkan kabarcık artar: tek tekten su yüzeyine varan sütunlara.
    const strength = Math.log(flux / nucleateFlux(ONSET)) / Math.log(Q_MAX / nucleateFlux(ONSET));
    const sites = 3 + Math.round(strength ** 2 * 10);
    const reach = strength ** 3 * (water.h - 6);
    for (let i = 0; i < sites; i++) {
      const x = water.x + ((i + 0.25 + 0.5 * jitter(i)) / sites) * water.w;
      const start = strength < 0.75 ? jitter(40 + i) * 0.45 * water.h * (i % 3 === 0 ? 0 : 1) : 0;
      let y = floor;
      for (let k = 0; k === 0 || floor - y < reach; k++) {
        const r = Math.min(7, 2.5 + 0.3 * k + 2 * strength);
        add(x + (jitter(90 + i * 11 + k) - 0.5) * 5, y - r - start, r);
        y -= 2 * r + 2 + 4 * jitter(i * 7 + k);
      }
    }
  }
  if (regime === 'transition') {
    const cover = coverage(excess, regime);
    const cell = water.w / CELLS;
    for (let i = 0; i < CELLS; i++) {
      const wide = cell * cover;
      const from = water.x + i * cell + (cell - wide) * jitter(i + 3);
      patches.push({ from, to: from + wide, height: 7 + 9 * jitter(i + 20) });
      const r = 4 + 4 * jitter(i + 60);
      const rise = water.h * (0.25 + 0.55 * jitter(i + 70));
      add(from + wide / 2, floor - rise - r, r);
      // Açık kalan yerde su yüzeye değer, küçük kabarcıklar kalkar.
      const open = from + wide + (cell - wide) * 0.5;
      if (cell - wide > 8) for (let k = 0; k < 3; k++) add(open, floor - 3 - k * 9, 3);
    }
  }
  if (regime === 'film') {
    const film = filmHeight(l);
    patches.push({ from: water.x, to: water.x + water.w, height: film });
    const domes = 4;
    for (let i = 0; i < domes; i++) {
      const x = water.x + ((i + 0.5) / domes) * water.w;
      const r = film * 0.6;
      add(x, floor - film - 8 - r - (i % 2) * 8, r);
      if (i % 2 === 1) add(x, floor - film - water.h * 0.5, r + 1);
    }
  }
  return { bubbles, patches };
}
