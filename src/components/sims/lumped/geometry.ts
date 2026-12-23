import { AMBIENT, SPHERES, START, temperatureOf, type LumpedParams, type SphereId } from '@/lib/sim/lumped.sim';
import { mix, parseHex } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: yan yana üç küre kesiti, hepsi aynı çizim yarıçapında (gerçek çap yazıyla verilir). Halkalar
 * eş sıcaklık çizgileridir: merkezden dışarı her `RING_STEP` derecelik düşüşte bir halka.
 */
export const RING_STEP = 10;
/** Kesitin renk ölçeği: ortamın sıcaklığından başlangıç sıcaklığına */
export const COLD = '#4a6fa5';
export const HOT = '#c2410c';

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Sıcaklıkların adı ile değeri ayrı satırlarda mı (dar sahne) */
  stacked: boolean;
  /** Kürelerin merkezleri (bakır, çelik, patates) ve ortak çizim yarıçapı */
  centers: ReadonlyArray<{ id: SphereId; x: number }>;
  y: number;
  radius: number;
  /** Yazı satırlarının düşey ortaları */
  rows: { clock: number; name: number; center: number; surface: number; biot: number; medium: number };
  /** Ortamın bandı: kürelerin arkasında */
  band: { top: number; bottom: number };
}

export function computeLayout(width: number, height: number): Layout {
  const stacked = width < COMPACT_STAGE_BELOW;
  const font = stacked ? 12 : 14;
  const pitch = font + (stacked ? 4 : 6);
  const slot = width / SPHERES.length;
  const clock = font / 2 + 7;
  const name = clock + pitch + 8;
  const center = name + pitch;
  const medium = height - font / 2 - 4;
  const biot = medium - pitch - 5;
  /** Kürenin üstünde ve altında kalan satırlar */
  const ceiling = center + (stacked ? pitch : 0) + font / 2 + 6;
  const floor = biot - (stacked ? 2 : 1) * pitch - font / 2 - 6;
  const radius = Math.min(slot / 2 - (stacked ? 3 : 10), (floor - ceiling) / 2);
  const y = (ceiling + floor) / 2;
  // Kutu küreden uzunsa satırlar küreye yakın kalır; artan boşluk saatle ortam satırına düşer.
  const slack = (floor - ceiling) / 2 - radius;
  return {
    width, height, font, stacked,
    centers: SPHERES.map(({ id }, i) => ({ id, x: slot * (i + 0.5) })),
    y, radius,
    rows: { clock, name: name + slack, center: center + slack, surface: floor + font / 2 + 6 - slack, biot: biot - slack, medium },
    band: { top: y - radius - 4, bottom: y + radius + 4 },
  };
}

/** Sıcaklığın rengi */
export const heatColor = (t: number): string => mix(parseHex(COLD), parseHex(HOT), (t - AMBIENT) / (START - AMBIENT));

export interface Section {
  id: SphereId;
  /** r/R uzaklığındaki sıcaklık [°C] */
  at: (rho: number) => number;
  /** Halkaların r/R uzaklıkları, içeriden dışarıya */
  rings: number[];
}

/** Sıcaklık merkezden yüzeye hep iner; her halkanın yeri ikiye bölmeyle bulunur. */
function ringsOf(at: Section['at']): number[] {
  const [center, surface] = [at(0), at(1)];
  const rings: number[] = [];
  for (let t = center - RING_STEP; t > surface; t -= RING_STEP) {
    let [low, high] = [0, 1];
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2;
      if (at(middle) > t) low = middle;
      else high = middle;
    }
    rings.push(high);
  }
  return rings;
}

let drawn: { key: string; sections: Section[] } | null = null;
/** Üç kesit. Çizim, tuvalin adı ve özet aynı kareyi sorar: son durum bir kez hesaplanır. */
export function sectionsOf(p: LumpedParams): Section[] {
  const key = `${p.time} ${p.medium} ${p.d}`;
  if (drawn?.key !== key) {
    const sections = SPHERES.map(({ id, k }) => {
      const at = temperatureOf(p, k);
      return { id, at, rings: ringsOf(at) };
    });
    drawn = { key, sections };
  }
  return drawn.sections;
}

/** Halkaların çizgi kalınlığı: sık halkalar birbirine ve kenara yapışmasın diye en yakın aralığın yarısını aşmaz. */
export function ringWidths(l: Layout, rings: readonly number[]): number[] {
  const stops = [0, ...rings, 1];
  return rings.map((rho, i) => {
    const gap = Math.min(rho - stops[i]!, stops[i + 2]! - rho) * l.radius;
    return Math.max(0.4, Math.min(l.stacked ? 1.1 : 1.6, gap / 2));
  });
}
