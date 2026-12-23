import { V1, type BoundaryWorkResult, type State } from '@/lib/physics/boundarywork';
import { P1_RANGE, V2_RANGE } from '@/lib/sim/boundarywork.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte piston-silindir, ortada P-V diyagramı, altta kJ çubuğu. Ölçekler tuvalden gelir,
 * duruma bağlı değildir; iki eksen de sıfırdan başlar, yoksa yolun altındaki alan iş olmazdı. Silindir ile diyagram
 * aynı hacim ölçeğini paylaşır: piston her zaman çivinin üstündedir.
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
  font: number;
  /** Silindirin içi: `y` üst kenar, `h` yükseklik, `end` açık ucun x'i; sol duvarı P ekseninin üstündedir */
  cylinder: { y: number; h: number; end: number };
  /** P-V alanı: sol kenar P ekseni, alt kenar 0 kPa, sağ kenar en büyük hacim */
  plot: Rect;
  /** kJ çubuğu: `w` en büyük işin (`W_FULL`) boyu */
  bar: Rect;
  /** Çubuğun yazı satırlarının ortası: bu yolun işi, en üst yol (çubuğun üstünde), sabit sıcaklık (altında) */
  rows: { work: number; top: number; iso: number };
}

export const P_FULL = P1_RANGE.max;
export const V_FULL = V2_RANGE.max;
/** Izgaranın en büyük işi: 600 kPa × 0,2 m³ [kJ] */
export const W_FULL = P_FULL * (V_FULL - V1);
/** Bir karo: 100 kPa × 0,1 m³ = 10 kJ */
export const TILE = { p: 100, v: 0.1, work: 10 } as const;
/** Çivi başının yarıçapı [px] */
export const NAIL = 9;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const x = compact ? 72 : 76;
  const y = 66;
  const w = width - x - (compact ? 38 : 48);
  const pad = compact ? 8 : 14;
  return {
    width,
    height,
    font,
    cylinder: { y: 12, h: 24, end: x + w + 22 },
    plot: { x, y, w, h: height - 110 - y },
    bar: { x: pad, y: height - 45, w: width - 2 * pad, h: 16 },
    rows: { work: height - 78, top: height - 60, iso: height - 13 },
  };
}

export const volumeX = (l: Layout, v: number): number => l.plot.x + (v / V_FULL) * l.plot.w;
export const pressureY = (l: Layout, p: number): number => l.plot.y + l.plot.h * (1 - p / P_FULL);
export const place = (l: Layout, [v, p]: State): readonly [number, number] => [volumeX(l, v), pressureY(l, p)];
export const barLength = (l: Layout, work: number): number => (work / W_FULL) * l.bar.w;

export interface Tile {
  /** Köşeler, P-V düzleminde; kırpılmamış karo dikdörtgendir */
  outline: readonly State[];
  /** Karonun bütünü yolun altında mı? */
  whole: boolean;
}

const EPS = 1e-9;
const box = (v0: number, v1: number, p0: number, p1: number): State[] => [[v0, p0], [v1, p0], [v1, p1], [v0, p1]];

/**
 * Sabit karo örgüsünün (köşesi V₁ ve 0 kPa) yolun altına düşen parçaları (`full`) ve bu yol ile en üst yol arasında
 * kalan parçaları (`missing`). Örgü yola bağlı değildir: yol değişince karolar kaymaz, kırpılır. Basıncın düştüğü
 * hacim bir karonun içindeyse karo L biçimlidir.
 */
export function tiles(p1: number, v2: number, { p2, vm }: Pick<BoundaryWorkResult, 'p2' | 'vm'>): { full: Tile[]; missing: Tile[] } {
  const full: Tile[] = [];
  const missing: Tile[] = [];
  for (let j = 0; V1 + j * TILE.v < v2 - EPS; j++) {
    const left = V1 + j * TILE.v;
    const right = Math.min(left + TILE.v, v2);
    const drop = Math.min(right, Math.max(left, vm));
    for (let bottom = 0; bottom < p1 - EPS; bottom += TILE.p) {
      // Yolun karodaki yüksekliği: basınç düşmeden önce `high`, düştükten sonra `low`.
      const high = Math.min(p1, bottom + TILE.p);
      const low = Math.min(high, Math.max(bottom, p2));
      let outline: State[] | null;
      if (drop - left <= EPS) outline = low - bottom > EPS ? box(left, right, bottom, low) : null;
      else if (right - drop <= EPS || high - low <= EPS) outline = box(left, right, bottom, high);
      else if (low - bottom <= EPS) outline = box(left, drop, bottom, high);
      else outline = [[left, bottom], [right, bottom], [right, low], [drop, low], [drop, high], [left, high]];
      const work = (drop - left) * (high - bottom) + (right - drop) * (low - bottom);
      if (outline) full.push({ outline, whole: work > TILE.work - EPS });
      if (right - drop > EPS && high - low > EPS) missing.push({ outline: box(drop, right, low, high), whole: false });
    }
  }
  return { full, missing };
}
