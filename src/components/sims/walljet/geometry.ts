import { ARC_LENGTH, JET_THICKNESS, solveWallJet } from '@/lib/physics/walljet';
import { WALLJET_RADIUS_RANGE, WALLJET_SPEED_RANGE } from '@/lib/sim/walljet.sim';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Eğri levhayı izleyen jetin geometrisi (saf; tuval bilmez). Uzunluklar milimetre, orijin yayın başı
 * (düz bölümün sonu), y yukarı. Ölçek (px/mm) yalnızca tuval boyutuna bağlıdır; yarıçapa ya da hıza
 * bağlı DEĞİLDİR. Basınç okları ve kuvvet oku da sabit ölçeklidir: ok boyu büyüklükle orantılı,
 * sıfırı fiziksel (ok yok), tam ölçek aralığın en büyük durumu (V en büyük, R en küçük).
 *
 * Levhanın eğri bölümü her yarıçapta aynı yay uzunluğundadır (L = 40 mm); jet levhanın ucunda teğet
 * ayrılır ve düz bir çizgi olarak tuvalin dışına çıkar.
 */
export const T_MM = JET_THICKNESS * 1000;
export const L_MM = ARC_LENGTH * 1000;

const extreme = solveWallJet({ speed: WALLJET_SPEED_RANGE.max, radius: WALLJET_RADIUS_RANGE.min / 1000 });
/** Pa: V 30 m/s, R 35 mm (154,29 Pa) */
export const DP_FULL_SCALE = extreme.deltaP;
/** mN: V 30 m/s, R 35 mm (292,05 mN) */
export const F_FULL_SCALE = extreme.force * 1000;

/** Yay boyunca basınç oku sayısı */
export const DP_ARROWS = 5;
/** Ayrılan jetin çizilen boyu [mm]: tuvalin dışına taşar, tuval keser. */
const EXIT_MM = 200;
/** Tuval kenarında bırakılan pay [px] */
const MARGIN = 6;
/** Basınç oklarının tam ölçeği, tuval yüksekliğinin oranı; kuvvet okununki */
const DP_FULL_OF_HEIGHT = 0.52;
const F_FULL_OF_HEIGHT = 0.3;
/** Levha çizgisinin yüzeyin altındaki ekseni [mm]: çizgi jetin altında kalır. */
export const PLATE_OFFSET = -0.4;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** px/mm */
  scale: number;
  /** Yayın başladığı nokta (düz bölümün sonu) [px] */
  ox: number;
  oy: number;
  /** Düz bölümün boyu ve ağzın boyu [mm] */
  flat: number;
  nozzle: number;
  /** Tam ölçek ok boyları [px] */
  dpFull: number;
  fFull: number;
}

export type Point = readonly [number, number];

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const flat = compact ? 20 : 30;
  const nozzle = compact ? 10 : 16;
  const scale = compact ? Math.min(width / 105, height / 90) : Math.min(width / 120, height / 66);
  const dpFull = DP_FULL_OF_HEIGHT * height;
  const fFull = F_FULL_OF_HEIGHT * height;
  let ox = MARGIN + (nozzle + flat) * scale;
  if (!compact) {
    // Geniş ekranda sahne yatayda ortalanır: en sağdaki öğe, en keskin kıvrımdaki son basınç okunun ucu.
    const R = WALLJET_RADIUS_RANGE.min;
    const phi = ((L_MM / R) * (DP_ARROWS - 0.5)) / DP_ARROWS;
    const right = ox + R * Math.sin(phi) * scale + Math.sin(phi) * dpFull;
    ox += Math.max(0, (width - MARGIN - right) / 2);
  }
  // Basınç oklarının tam ölçeği yayın başının üstünde yer bulur.
  return { width, height, compact, scale, ox, oy: 12 + dpFull, flat, nozzle, dpFull, fFull };
}

/** Basınç düşüşü okunun boyu [px]: Δp ile orantılı, sıfırda sıfır, ölçek yalnızca tuvale bağlı. */
export function dpArrowLength(l: Layout, deltaP: number): number {
  return Number.isFinite(deltaP) ? (Math.max(0, deltaP) / DP_FULL_SCALE) * l.dpFull : 0;
}

/** Kuvvet okunun boyu [px], aynı kurallarla. */
export function forceArrowLength(l: Layout, forceMn: number): number {
  return Number.isFinite(forceMn) ? (Math.max(0, forceMn) / F_FULL_SCALE) * l.fFull : 0;
}

/** mm → px */
export function px(l: Layout, x: number, y: number): Point {
  return [l.ox + x * l.scale, l.oy - y * l.scale];
}

/** Yay üstünde φ açısındaki nokta, yüzeyden `off` mm dışarıda [mm] */
export function arcPoint(r: number, phi: number, off = 0): Point {
  const rr = r + off;
  return [rr * Math.sin(phi), -r + rr * Math.cos(phi)];
}

/** Jetin dönme açısı [rad] */
export const turnOf = (r: number): number => L_MM / r;

/** Yayın φ açısındaki dış normali, ekranda (y aşağı) */
const normalAt = (phi: number): Point => [Math.sin(phi), -Math.cos(phi)];

export interface Arrow {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Basınç düşüşü okları: yüzeyden dışarı, boyu Δp ile orantılı. Boyu yarım pikselden kısaysa ok yoktur. */
export function dpArrows(l: Layout, r: number, deltaP: number): Arrow[] {
  const len = dpArrowLength(l, deltaP);
  if (len < 0.5) return [];
  const theta = turnOf(r);
  return Array.from({ length: DP_ARROWS }, (_, i) => {
    const phi = (theta * (i + 0.5)) / DP_ARROWS;
    const [x0, y0] = px(l, ...arcPoint(r, phi));
    const [nx, ny] = normalAt(phi);
    return { x0, y0, x1: x0 + nx * len, y1: y0 + ny * len };
  });
}

/** Levhaya etkiyen net kuvvet: levhanın altından yayın ortasına, dışa doğru (jete doğru). */
export function forceArrow(l: Layout, r: number, forceMn: number): Arrow | null {
  const len = forceArrowLength(l, forceMn);
  if (len < 0.5) return null;
  const phi = turnOf(r) / 2;
  const [x1, y1] = px(l, ...arcPoint(r, phi, -0.8));
  const [nx, ny] = normalAt(phi);
  return { x0: x1 - nx * len, y0: y1 - ny * len, x1, y1 };
}

/** Bir yolun noktaları [mm]: düz bölüm, yay ve teğet ayrılan jet; yüzeyden `off` mm dışarıda. */
export function jetPath(r: number, off: number, flat: number, steps = 48): Point[] {
  const theta = turnOf(r);
  const pts: Point[] = [[-flat, off]];
  for (let i = 0; i <= steps; i++) pts.push(arcPoint(r, (theta * i) / steps, off));
  const end = arcPoint(r, theta, off);
  pts.push([end[0] + Math.cos(theta) * EXIT_MM, end[1] - Math.sin(theta) * EXIT_MM]);
  return pts;
}

/** Levhanın çizgisi [mm]: ağzın altından yayın ucuna. */
export function platePath(r: number, l: Layout, steps = 48): Point[] {
  const theta = turnOf(r);
  const pts: Point[] = [[-l.flat - l.nozzle, PLATE_OFFSET]];
  for (let i = 0; i <= steps; i++) pts.push(arcPoint(r, (theta * i) / steps, PLATE_OFFSET));
  return pts;
}

/** Ağzın köşeleri [mm] */
export function nozzleShape(l: Layout): Point[] {
  const exit = -l.flat;
  return [
    [exit - l.nozzle, 0],
    [exit, 0],
    [exit, T_MM + 1.2],
    [exit - l.nozzle, T_MM + 8],
  ];
}

/**
 * Bir doğru parçası boyunca, `half` px yarı genişlikte küçük kutular (çakışma denetimi için). Kutular
 * en çok kendi genişlikleri kadar aralıkla dizilir: çizgi boyunca boşluk kalmaz.
 */
function segmentBoxes(a: Point, b: Point, half: number): Box[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * Math.max(1, half))));
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = a[0] + ((b[0] - a[0]) * i) / n;
    const y = a[1] + ((b[1] - a[1]) * i) / n;
    return { left: x - half, right: x + half, top: y - half, bottom: y + half };
  });
}

/**
 * Fikri taşıyan çizimlerin kutuları: jet bandı, levha, ağız; kilitli değilse basınç okları ve kuvvet
 * oku. Yazılar bunların üstüne binmez (`labels.ts`).
 */
export function keyShapes(
  l: Layout,
  s: { r: number; deltaP: number; force: number; locked: boolean },
): Array<readonly [string, Box]> {
  const out: Array<readonly [string, Box]> = [];
  const halfJet = (T_MM * l.scale) / 2;
  const mid = jetPath(s.r, T_MM / 2, l.flat).map(([x, y]) => px(l, x, y));
  for (let i = 1; i < mid.length; i++) for (const b of segmentBoxes(mid[i - 1]!, mid[i]!, halfJet)) out.push(['jet', b]);
  const plate = platePath(s.r, l).map(([x, y]) => px(l, x, y));
  for (let i = 1; i < plate.length; i++) for (const b of segmentBoxes(plate[i - 1]!, plate[i]!, 2)) out.push(['levha', b]);
  const nz = nozzleShape(l).map(([x, y]) => px(l, x, y));
  out.push([
    'ağız',
    {
      left: Math.min(...nz.map((p) => p[0])),
      right: Math.max(...nz.map((p) => p[0])),
      top: Math.min(...nz.map((p) => p[1])),
      bottom: Math.max(...nz.map((p) => p[1])),
    },
  ]);
  if (!s.locked) {
    for (const a of dpArrows(l, s.r, s.deltaP)) for (const b of segmentBoxes([a.x0, a.y0], [a.x1, a.y1], 4)) out.push(['basınç oku', b]);
    const f = forceArrow(l, s.r, s.force);
    if (f) for (const b of segmentBoxes([f.x0, f.y0], [f.x1, f.y1], 5)) out.push(['kuvvet oku', b]);
  }
  const onCanvas = (b: Box) => b.right > 0 && b.left < l.width && b.bottom > 0 && b.top < l.height;
  return out.filter(([, b]) => onCanvas(b));
}
