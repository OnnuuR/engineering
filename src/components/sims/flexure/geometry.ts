import { curvatureOf, type Section } from '@/lib/physics/flexure';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte eğilen kiriş parçasının yandan görünüşü, altında kesit ve yanında gerilme
 * kelebeği. Kesit ile kelebeğin düşey ölçeği aynıdır, kesit gerçek biçimindedir. Ölçekler tuvalden gelir,
 * duruma bağlı değildir.
 */
/** Izgaradaki en yüksek kesit ve levhanın genişliği [mm] */
export const DEPTH_FULL = 120;
const WIDTH_FULL = 100;
/** Kanatların tam boyu [MPa]: en büyük basma yalnız levhada (150), en büyük çekme b = 10, h = 11 iken (217,5) */
export const COMPRESSION_FULL = 150;
export const TENSION_FULL = 218;
/** Yandan görünüşteki parçanın boyu ve dik çizgilerinin aralığı [mm]; eğriliğin çizimdeki büyütmesi */
export const BEAM_LENGTH = 340;
export const LINE_PITCH = 20;
export const CURVATURE_SCALE = 30;
/** En çok eğilen parçada (yalnız levha, 1000 N·m) uçların ortaya göre yükselmesi [mm] */
const RISE_FULL = 32;

/** Yandan görünüşün üstünde başlık, kesitin üstünde ve altında yazı satırı; moment oklarının yan payı [px] */
const TITLE = 24;
const ABOVE = 24;
const BELOW = 22;
const ARROW_SPACE = 30;

export type Point = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Yandan görünüş: ortadaki üst yüz noktası ve mm başına piksel */
  beam: { x: number; top: number; k: number };
  /** Kesit: levhanın sol üst köşesi ve mm başına piksel */
  section: { x: number; top: number; s: number };
  /** Kelebek: gerilmenin sıfır olduğu düşey çizgi, MPa başına piksel ve tarafsız eksenin sağ ucu */
  wing: { x0: number; p: number; right: number };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [pad, gap] = compact ? [5, 8] : [18, 26];
  const free = height - TITLE - ABOVE - BELOW;
  const s = Math.min((0.28 * width) / WIDTH_FULL, (0.54 * free) / DEPTH_FULL);
  const k = Math.min((width - 2 * ARROW_SPACE) / BEAM_LENGTH, (free - DEPTH_FULL * s) / (DEPTH_FULL + RISE_FULL));
  const p = (width - 2 * pad - gap - WIDTH_FULL * s) / (COMPRESSION_FULL + TENSION_FULL);
  return {
    width,
    height,
    font: compact ? 12 : 13,
    beam: { x: width / 2, top: TITLE + RISE_FULL * k, k },
    section: { x: pad, top: height - BELOW - DEPTH_FULL * s, s },
    wing: { x0: pad + WIDTH_FULL * s + gap + COMPRESSION_FULL * p, p, right: width - pad },
  };
}

/** Kesitte ve kelebekte, üst yüzden `depth` mm aşağının y'si */
export const depthY = (l: Layout, depth: number): number => l.section.top + depth * l.section.s;
/** Gerilmenin x'i: çekme (artı) sağda, basma (eksi) solda */
export const stressX = (l: Layout, stress: number): number => l.wing.x0 + stress * l.wing.p;

/**
 * Yandan görünüşte bir nokta: `along` ortadan tarafsız eksen boyunca uzaklık, `depth` üst yüzden derinlik [mm].
 * Dik kesitler düz kalır ve tarafsız eksene dik döner; alt yüzü çeken momentte uçlar yukarı kalkar.
 */
export function beamPoint(l: Layout, section: Section, moment: number, along: number, depth: number): Point {
  const kappa = CURVATURE_SCALE * curvatureOf(section, moment);
  const angle = kappa * along;
  const [x, rise] = kappa === 0 ? [along, 0] : [Math.sin(angle) / kappa, (1 - Math.cos(angle)) / kappa];
  const up = section.centroid - depth;
  return [l.beam.x + l.beam.k * (x - up * Math.sin(angle)), l.beam.top + l.beam.k * (section.centroid - rise - up * Math.cos(angle))];
}

const STEPS = 34;
/** Parçanın `depth` derinliğindeki lifi, soldan sağa */
export const fibre = (l: Layout, section: Section, moment: number, depth: number): Point[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => beamPoint(l, section, moment, (i / STEPS - 0.5) * BEAM_LENGTH, depth));

/** Uçtaki moment okunun yayı: dış yandan yukarı döner (soldaki saat yönünde, sağdaki tersine). */
export function momentArc(l: Layout, section: Section, moment: number, side: -1 | 1): Point[] {
  const [x, y] = beamPoint(l, section, moment, (side * BEAM_LENGTH) / 2, section.depth / 2);
  const radius = 13;
  return Array.from({ length: 9 }, (_, i) => {
    const angle = 1.05 - (i / 8) * 2.1;
    return [x + side * (3 + radius * Math.cos(angle)), y + radius * Math.sin(angle)];
  });
}
