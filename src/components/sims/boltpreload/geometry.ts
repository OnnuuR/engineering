import { BOLT_RANGES, jointOf, type BoltParams } from '@/lib/sim/boltpreload.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte cıvatalı iki parçanın kesiti, altta iki kuvvet çubuğu. Bütün ölçekler sabittir ve aralığın
 * en büyük durumundan gelir. Esneme abartılıdır, ama kendi içinde tutarlıdır: ezilme F_p/k_p, boşluk ayrılmadan sonraki
 * uzamadır; ikisi de aynı ölçekle çizilir.
 */
export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Çubukların değer yazısının boyu */
  strong: number;
  /** Cıvatanın ekseni ve parçaların birleştiği düzlem */
  cx: number;
  cy: number;
  /** Gövdenin, deliğin ve başın (somunun) yarı genişliği; başın, somunun ve diş ucunun boyu */
  bolt: { shank: number; hole: number; head: number; headH: number; nutH: number; tail: number };
  /** Parçaların yarı uzunluğu ve her birinin sıkılmamış kalınlığı */
  half: number;
  thick: number;
  /** 1 kN'un cıvatayı uzattığı yolun çizimi, 1 kN basmanın şişkinliği, 1 kN dış yükün ok boyu [px] */
  perStretch: number;
  perBulge: number;
  perLoad: number;
  /** Dış yük oklarının eksene uzaklığı; aralarına, başın üstüne P'nin yazısı sığar */
  arrowX: number;
  /** Kuvvet çubukları: sıfırın yeri, kN başına piksel, ilk çubuğun üstü, çubuk boyu ve arası */
  bars: { x: number; perKn: number; top: number; h: number; gap: number };
  /** Yazı satırlarının düşey ortaları */
  rows: { above: number; below: number; axis: number };
}

/** Kuvvet ekseninin sonu: aralıktaki en büyük çekme [kN] */
const { load, preload, ratio } = BOLT_RANGES;
export const FORCE_MAX = jointOf({ load: load.max, preload: preload.max, ratio: ratio.min }).bolt;
export const TICK = 10;
/** Açık boşluk en az bu kadar çizilir: eşiğin hemen ötesi de görünsün [px] */
const MIN_GAP = 3;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [font, strong, pad, h] = compact ? [12, 13, 12, 16] : [13, 15, 16, 20];
  const axis = height - font / 2 - 5;
  const below = axis - (font + strong) / 2 - 4;
  const gap = 3;
  const top = below - strong / 2 - 8 - 2 * h - gap;
  const above = top - strong / 2 - 7;
  /** Kesite kalan yer */
  const cy = (above - strong / 2 - 6) / 2;
  const [thick, perStretch] = compact ? [36, 0.6] : [46, 0.8];
  const bolt = compact ? { shank: 13, hole: 15, head: 28, headH: 17, nutH: 19, tail: 8 } : { shank: 20, hole: 23, head: 44, headH: 25, nutH: 28, tail: 11 };
  return {
    width,
    height,
    font,
    strong,
    cx: width / 2,
    cy,
    bolt,
    half: Math.min(width / 2 - 8, 340),
    thick,
    perStretch,
    perBulge: compact ? Math.min(1.6, (width / 2 - 8 - bolt.head) / preload.max) : 2.6,
    perLoad: (cy - 6 - thick - (load.max * perStretch) / 2) / load.max,
    arrowX: bolt.head + (compact ? 23 : 32),
    bars: { x: pad, perKn: (width - 2 * pad) / FORCE_MAX, top, h, gap },
    rows: { above, below, axis },
  };
}

export const forceX = (l: Layout, kn: number): number => l.bars.x + kn * l.bars.perKn;

type Point = readonly [x: number, y: number];

export interface Section {
  /** Üst parçanın üstü ve altı, alt parçanın üstü ve altı; bitişikken ortadaki ikisi aynıdır */
  top: number;
  upper: number;
  lower: number;
  bottom: number;
  /** Yastığın iki yanı (sol, sağ); basma yoksa boş */
  cushion: Point[][];
  /** Dış yükten önceki yastığın iki yanı; değişmediyse boş */
  before: Point[][];
  /** Dış yük okları: kuyruk parçanın yüzeyinde, uç dışarıda */
  arrows: Array<{ x: number; from: number; to: number }>;
}

/** Yastığın dış kenarı: başın altından başlar, ortada basmayla orantılı şişer. */
function sides(l: Layout, clamp: number, top: number, bottom: number): Point[][] {
  if (clamp <= 0) return [];
  const { hole, head } = l.bolt;
  const steps = 16;
  return [-1, 1].map((side) => [
    [l.cx + side * hole, top],
    ...Array.from({ length: steps + 1 }, (_, i): Point => {
      const t = i / steps;
      return [l.cx + side * (head + clamp * l.perBulge * 4 * t * (1 - t)), top + t * (bottom - top)];
    }),
    [l.cx + side * hole, bottom],
  ]);
}

export function sectionOf(l: Layout, p: BoltParams): Section {
  const { clamp, gap } = jointOf(p);
  const apart = gap > 0 ? Math.max(MIN_GAP, gap * l.perStretch) : 0;
  const thick = l.thick - ((clamp / p.ratio) * l.perStretch) / 2;
  const [upper, lower] = [l.cy - apart / 2, l.cy + apart / 2];
  const [top, bottom] = [upper - thick, lower + thick];
  const reach = p.load * l.perLoad;
  return {
    top,
    upper,
    lower,
    bottom,
    cushion: sides(l, clamp, top, bottom),
    before: p.load > 0 ? sides(l, p.preload, top, bottom) : [],
    arrows: reach > 0 ? [-1, 1].flatMap((side) => [{ x: l.cx + side * l.arrowX, from: top, to: top - reach }, { x: l.cx + side * l.arrowX, from: bottom, to: bottom + reach }]) : [],
  };
}
